"""Tests for training planning (including real ioai_planning_moussa.csv), student management, and /api/health."""
import asyncio
import sys
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import api.index as index  # noqa: E402
from waio import routes, security as sec  # noqa: E402

REPO_ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture()
def env():
    db = AsyncMongoMockClient()["plan_stu_test"]
    routes.init_db(db)
    client = TestClient(index.app)

    def auth(role="coach", country="ML", track="ai", cohort=None):
        uid = str(uuid.uuid4())
        asyncio.run(db["users"].insert_one({
            "_id": uid, "role": role, "status": "active", "country_code": country,
            "track": track, "cohort": cohort, "full_name": f"{role}-{country}", "email": f"{uid}@x.org",
        }))
        return {"Authorization": f"Bearer {sec.issue_token(uid, role, 600)}"}, uid

    return client, auth, db


def test_health_endpoint(env):
    client, _, _ = env
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_planning_csv_import_export_and_student_checkoff(env):
    client, auth, _ = env
    coach_ml, _ = auth("coach", "ML", track="ai")
    stu_ml, _ = auth("student", "ML", track="ai", cohort="2027-team")
    stu_other_cohort, _ = auth("student", "ML", track="ai", cohort="beginners")

    csv_path = REPO_ROOT / "ioai_planning_moussa.csv"
    assert csv_path.exists()
    up = client.post(
        "/api/coach/plans/import-csv",
        data={"title_en": "IOAI 5-Week Plan", "track": "ai", "cohort": "2027-team"},
        files={"file": ("ioai_planning_moussa.csv", csv_path.read_bytes(), "text/csv")},
        headers=coach_ml,
    )
    assert up.status_code == 201, up.text
    plan = up.json()
    assert len(plan["items"]) == 25
    assert plan["items"][0]["focus_area"] == "Data Foundations"

    # Cohort scoping: 2027-team sees it, beginners cohort does not
    assert len(client.get("/api/plans", headers=stu_ml).json()) == 1
    assert client.get("/api/plans", headers=stu_other_cohort).json() == []

    # Student marks Day 1 done
    item_id = plan["items"][0]["id"]
    assert client.post(f"/api/me/plan-progress/{plan['id']}/{item_id}", json={"completed": True}, headers=stu_ml).status_code == 200
    prog = client.get(f"/api/me/plan-progress/{plan['id']}", headers=stu_ml).json()
    assert prog["completed_ids"] == [item_id]

    # Export CSV round-trip
    exp = client.get(f"/api/coach/plans/{plan['id']}/export-csv", headers=coach_ml)
    assert exp.status_code == 200 and "Data Foundations" in exp.text


def test_enhanced_student_management(env):
    client, auth, _ = env
    coach_ml, _ = auth("coach", "ML")

    # CSV import
    csv_bytes = b"full_name,track,cohort\nFatoumata Sidibe,ai,2027-team\nIbrahim Coulibaly,informatics,beginners\n"
    imp = client.post(
        "/api/coach/students/import-csv",
        data={"default_track": "informatics"},
        files={"file": ("students.csv", csv_bytes, "text/csv")},
        headers=coach_ml,
    )
    assert imp.status_code == 201, imp.text
    created = imp.json()
    assert len(created) == 2 and created[0]["cohort"] == "2027-team"

    # Edit cohort & name
    sid0, sid1 = created[0]["id"], created[1]["id"]
    patched = client.patch(f"/api/coach/students/{sid0}", json={"cohort": "elite", "full_name": "Fatoumata S."}, headers=coach_ml)
    assert patched.status_code == 200 and patched.json()["cohort"] == "elite"

    # Pending code can be deleted
    assert client.delete(f"/api/coach/students/{sid1}", headers=coach_ml).status_code == 200

    # Activate sid0 -> now deleting returns 409
    act = client.post("/api/auth/activate", json={"code": created[0]["code"], "full_name": "Fatoumata Sidibe"})
    assert act.status_code == 200
    assert client.delete(f"/api/coach/students/{sid0}", headers=coach_ml).status_code == 409

    # Overview & CSV export
    ov = client.get(f"/api/coach/students/{sid0}/overview", headers=coach_ml)
    assert ov.status_code == 200 and ov.json()["student"]["cohort"] == "elite"
    exp = client.get("/api/coach/students/export-csv", headers=coach_ml)
    assert exp.status_code == 200 and "Fatoumata Sidibe" in exp.text and "elite" in exp.text

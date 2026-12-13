"""Tests for custom problems (code + AI prediction), ZIP upload, prediction grading, and coach contests."""
import asyncio
import io
import json
import sys
import uuid
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import api.index as index  # noqa: E402
from waio import judge as j, routes, routes_judge, security as sec  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fake_judge0 import FakeJudge0  # noqa: E402


@pytest.fixture()
def env():
    db = AsyncMongoMockClient()["prob_contest_test"]
    routes.init_db(db)
    routes_judge.judge_client = j.Judge0(url="http://judge0.test", transport=FakeJudge0().transport())
    client = TestClient(index.app)

    def auth(role="coach", country="ML", track="informatics"):
        uid = str(uuid.uuid4())
        asyncio.run(db["users"].insert_one({
            "_id": uid, "role": role, "status": "active", "country_code": country,
            "track": track, "full_name": f"{role}-{country}", "email": f"{uid}@x.org",
        }))
        return {"Authorization": f"Bearer {sec.issue_token(uid, role, 600)}"}

    return client, auth, db


def _make_zip(entries: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, data in entries.items():
            zf.writestr(name, data)
    return buf.getvalue()


def test_prediction_problem_and_grading_metrics(env):
    client, auth, db = env
    coach_ml = auth("coach", "ML", track="ai")
    stu_ml = auth("student", "ML", track="ai")
    stu_sn = auth("student", "SN", track="ai")

    gt_csv = "id,prediction,split\n1,cat,public\n2,dog,public\n3,cat,private\n4,dog,private\n"
    r = client.post("/api/coach/problems", json={
        "id": "ml-crop-cls",
        "title": {"en": "Crop Classification", "fr": "Classification"},
        "kind": "prediction",
        "dataset_url": "https://huggingface.co/datasets/waio/crop-cls",
        "metric": "accuracy",
        "statements": {"en": "Predict cat or dog."},
        "sample_submission": "id,prediction\n1,cat\n",
        "ground_truth_csv": gt_csv,
        "prediction_max_score": 100,
    }, headers=coach_ml)
    assert r.status_code == 201, r.text
    # Ground truth never exposed in public payload
    assert "ground_truth_csv" not in r.json()
    assert client.get("/api/problems/ml-crop-cls", headers=stu_sn).status_code == 404

    # Perfect CSV submission -> 100 AC
    sub = client.post(
        "/api/submissions/prediction",
        data={"problem_id": "ml-crop-cls"},
        files={"file": ("sub.csv", b"id,prediction\n1,cat\n2,dog\n3,cat\n4,dog\n", "text/csv")},
        headers=stu_ml,
    )
    assert sub.status_code == 201, sub.text
    body = sub.json()
    assert body["verdict"] == "AC" and body["score"] == 100 and body["public_score"] == 100

    # Partial JSON submission -> 50 WA (1/2 public, 1/2 private)
    sub2 = client.post(
        "/api/submissions/prediction",
        data={"problem_id": "ml-crop-cls"},
        files={"file": ("sub.json", json.dumps({"1": "cat", "2": "cat", "3": "cat", "4": "cat"}).encode(), "application/json")},
        headers=stu_ml,
    )
    assert sub2.status_code == 201
    assert sub2.json()["score"] == 50 and sub2.json()["verdict"] == "WA"

    # Malformed submission (missing id) -> 422
    bad = client.post(
        "/api/submissions/prediction",
        data={"problem_id": "ml-crop-cls"},
        files={"file": ("sub.csv", b"id,prediction\n1,cat\n", "text/csv")},
        headers=stu_ml,
    )
    assert bad.status_code == 422

    # Regression RMSE problem
    r_reg = client.post("/api/coach/problems", json={
        "id": "ml-yield-reg",
        "title": {"en": "Yield Regression"},
        "kind": "prediction",
        "metric": "rmse",
        "baseline": 10.0,
        "target": 0.0,
        "statements": {"en": "Predict yield."},
        "ground_truth_csv": "id,prediction\n1,10.0\n2,20.0\n",
    }, headers=coach_ml)
    assert r_reg.status_code == 201
    sub_reg = client.post(
        "/api/submissions/prediction",
        data={"problem_id": "ml-yield-reg"},
        files={"file": ("sub.csv", b"id,prediction\n1,10.0\n2,20.0\n", "text/csv")},
        headers=stu_ml,
    )
    assert sub_reg.status_code == 201 and sub_reg.json()["score"] == 100


def test_problem_zip_upload_zip_slip_and_coach_contest(env):
    client, auth, _ = env
    coach_ml = auth("coach", "ML")
    coach_sn = auth("coach", "SN")
    stu_ml = auth("student", "ML")
    stu_sn = auth("student", "SN")

    # Zip-slip attempt rejected
    evil_zip = _make_zip({"../evil.txt": b"boom"})
    assert client.post(
        "/api/coach/problems/upload-zip",
        files={"file": ("evil.zip", evil_zip, "application/zip")},
        headers=coach_ml,
    ).status_code == 422

    # Valid code problem ZIP
    good_zip = _make_zip({
        "double-it/problem.json": json.dumps({
            "id": "ml-double-it",
            "title": {"en": "Double It", "fr": "Double"},
            "subtasks": [{"points": 100, "tests": "all", "samples": True}],
        }).encode(),
        "double-it/statement.en.md": b"Output 2*n.",
        "double-it/tests/all/01.in": b"21\n",
        "double-it/tests/all/01.out": b"42\n",
    })
    up = client.post(
        "/api/coach/problems/upload-zip",
        files={"file": ("prob.zip", good_zip, "application/zip")},
        headers=coach_ml,
    )
    assert up.status_code == 201, up.text

    # Coach creates country-scoped contest using custom problem (ignores attempt to pass SN)
    t = datetime.now(timezone.utc)
    c = client.post("/api/coach/contests", json={
        "title": {"en": "Mali Trial", "fr": "Essai Mali"},
        "problems": ["ml-double-it"],
        "start_at": (t - timedelta(minutes=5)).isoformat(),
        "end_at": (t + timedelta(hours=2)).isoformat(),
        "duration_min": 60,
        "countries": ["SN"],
    }, headers=coach_ml)
    assert c.status_code == 201, c.text
    cid = c.json()["id"]
    assert c.json()["countries"] == ["ML"]  # locked to ML!

    # SN student/coach cannot see or delete ML contest
    assert client.get(f"/api/contests/{cid}", headers=stu_sn).status_code == 404
    assert client.delete(f"/api/coach/contests/{cid}", headers=coach_sn).status_code == 404

    # ML student starts contest and submits solution to custom problem
    assert client.post(f"/api/contests/{cid}/start", headers=stu_ml).status_code == 200
    sub = client.post("/api/submissions", json={
        "problem_id": "ml-double-it", "language": "python", "code": "print(int(input())*2)", "contest_id": cid,
    }, headers=stu_ml)
    assert sub.status_code == 201, sub.text
    res = client.get(f"/api/submissions/{sub.json()['id']}", headers=stu_ml).json()
    assert res["status"] == "done" and res["score"] == 100
    sb = client.get(f"/api/contests/{cid}/scoreboard", headers=stu_ml).json()
    assert sb["rows"][0]["total"] == 100

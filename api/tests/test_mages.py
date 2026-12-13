"""Mages portal API tests. Run: pip install -r requirements-dev.txt && pytest api/tests"""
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

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import migrate_legacy  # noqa: E402


@pytest.fixture()
def db():
    mock = AsyncMongoMockClient()["test_db"]
    routes.init_db(mock)
    index.accreditation_collection = mock["accreditation_requests"]
    return mock


@pytest.fixture()
def client(db):
    return TestClient(index.app)


def run(coro):
    return asyncio.run(coro)


def make_staff(db, role="coach", country="ML", email=None, password="correct-horse"):
    doc = {"_id": str(uuid.uuid4()), "role": role, "status": "active", "email": email or f"{uuid.uuid4().hex[:6]}@x.org",
           "full_name": "Staff", "country_code": country, "password_hash": sec.hash_password(password)}
    run(db["users"].insert_one(doc))
    return doc


def login(client, email, password="correct-horse"):
    r = client.post("/api/auth/staff-login", json={"email": email, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_full_student_flow(client, db):
    coach = make_staff(db)
    h = login(client, coach["email"])
    codes = client.post("/api/coach/codes", json={"track": "informatics", "names": ["Oumar Diarra", "Oumar Traoré"]}, headers=h).json()
    assert len(codes) == 2 and codes[0]["code"].startswith("ML-")

    # Two students with the same first name get distinct accounts (legacy bug).
    s1 = client.post("/api/auth/activate", json={"code": codes[0]["code"].lower(), "full_name": "Oumar Diarra"}).json()
    s2 = client.post("/api/auth/activate", json={"code": codes[1]["code"], "full_name": "Oumar Traoré"}).json()
    assert s1["user"]["id"] != s2["user"]["id"]
    assert client.post("/api/auth/activate", json={"code": codes[0]["code"], "full_name": "X Y"}).status_code == 409

    hs = {"Authorization": f"Bearer {s1['token']}"}
    assert client.post("/api/me/progress", json={"lesson_id": "p0-w0-d1", "track": "informatics", "status": "in_progress", "fail": True}, headers=hs).json()["fail_count"] == 1
    done = client.post("/api/me/progress", json={"lesson_id": "p0-w0-d1", "track": "informatics", "status": "completed"}, headers=hs).json()
    assert done["status"] == "completed" and done["fail_count"] == 1
    # Revisiting does not undo completion.
    again = client.post("/api/me/progress", json={"lesson_id": "p0-w0-d1", "track": "informatics", "status": "in_progress"}, headers=hs).json()
    assert again["status"] == "completed"
    assert len(client.get("/api/me/progress", headers=hs).json()) == 1

    # Sign in again with the code.
    assert client.post("/api/auth/code-login", json={"code": codes[0]["code"]}).status_code == 200

    # Coach sees both students with progress summaries.
    students = client.get("/api/coach/students", headers=h).json()
    by_id = {s["id"]: s for s in students}
    assert by_id[s1["user"]["id"]]["progress"]["completed"] == 1
    assert by_id[s1["user"]["id"]]["progress"]["fails"] == 1


def test_roles_and_country_scope(client, db):
    coach_ml = make_staff(db, country="ML")
    coach_sn = make_staff(db, country="SN")
    h_ml, h_sn = login(client, coach_ml["email"]), login(client, coach_sn["email"])
    code = client.post("/api/coach/codes", json={"track": "ai", "country_code": "SN"}, headers=h_ml).json()[0]
    assert code["code"].startswith("ML-")  # coaches cannot pick another country
    student_id = code["id"]

    assert client.post(f"/api/coach/students/{student_id}/reset-code", headers=h_sn).status_code == 404
    assert client.patch(f"/api/coach/students/{student_id}", json={"status": "disabled"}, headers=h_sn).status_code == 404
    assert client.get("/api/admin/staff", headers=h_ml).status_code == 403
    assert client.get("/api/coach/students").status_code == 401

    s = client.post("/api/auth/activate", json={"code": code["code"], "full_name": "Awa Keita"}).json()
    hs = {"Authorization": f"Bearer {s['token']}"}
    assert client.get("/api/coach/students", headers=hs).status_code == 403
    assert client.post("/api/coach/codes", json={"track": "ai"}, headers=hs).status_code == 403

    # Disabled students can no longer use their session or code.
    client.patch(f"/api/coach/students/{student_id}", json={"status": "disabled"}, headers=h_ml)
    assert client.get("/api/me", headers=hs).status_code == 401
    assert client.post("/api/auth/code-login", json={"code": code["code"]}).status_code == 403

    # Reset code: old code stops working, new one works.
    client.patch(f"/api/coach/students/{student_id}", json={"status": "active"}, headers=h_ml)
    new = client.post(f"/api/coach/students/{student_id}/reset-code", headers=h_ml).json()["code"]
    assert client.post("/api/auth/code-login", json={"code": code["code"]}).status_code == 404
    assert client.post("/api/auth/code-login", json={"code": new}).status_code == 200


def test_admin_staff_and_accreditation(client, db):
    admin = make_staff(db, role="admin")
    h = login(client, admin["email"])
    created = client.post("/api/admin/staff", json={"email": "Coach@SN.org", "full_name": "Coach SN", "country_code": "sn"}, headers=h).json()
    assert created["must_change_password"] and created["country_code"] == "SN"
    hc = login(client, "coach@sn.org", created["temporary_password"])
    assert client.post("/api/me/password", json={"current": created["temporary_password"], "new": "a-much-longer-pass"}, headers=hc).status_code == 200
    login(client, "coach@sn.org", "a-much-longer-pass")
    assert client.post("/api/admin/staff", json={"email": "coach@sn.org", "full_name": "Dup", "country_code": "SN"}, headers=h).status_code == 409

    # Admin needs an explicit country for student operations.
    assert client.get("/api/coach/students", headers=h).status_code == 422
    assert client.get("/api/coach/students?country=sn", headers=h).status_code == 200

    body = dict(type="guest", country_code="KE", organisation="KOI", organisation_type="ngo", contact_name="Jane D",
                contact_role="Lead", email="j@koi.org", national_selection="planned", expected_contestants=3)
    assert client.post("/api/accreditation", json=body).status_code == 201
    reqs = client.get("/api/admin/accreditation?status=pending", headers=h).json()
    assert len(reqs) == 1
    r = client.patch(f"/api/admin/accreditation/{reqs[0]['id']}", json={"status": "approved", "note": "Board 2026-11"}, headers=h).json()
    assert r["status"] == "approved"
    assert client.get("/api/admin/accreditation?status=pending", headers=h).json() == []
    assert client.patch("/api/admin/accreditation/nope", json={"status": "approved"}, headers=h).status_code == 404


def test_tokens_reject_tampering():
    t = sec.issue_token("u1", "student", 60)
    assert sec.read_token(t)["sub"] == "u1"
    body, sig = t.split(".")
    assert sec.read_token(body + "." + sig[:-2] + "AA") is None
    assert sec.read_token(sec.issue_token("u1", "student", -1)) is None


def test_migration(db):
    run(db["students"].insert_many([
        {"token": "inf-bacha-2026", "track": "informatics", "status": "active", "student_id": "bacha", "full_name": "Bacha K"},
        {"token": "inf-oumar-1", "track": "informatics", "status": "active", "student_id": "oumar", "full_name": "Oumar A"},
        {"token": "inf-oumar-2", "track": "informatics", "status": "active", "student_id": "oumar", "full_name": "Oumar B"},
        {"token": "ai-new-2026", "track": "ai", "status": "pending", "student_id": None},
    ]))
    run(db["student_progress"].insert_many([
        {"student_id": "bacha", "track": "informatics", "phase": 0, "week": 0, "day": 4, "status": "completed", "fail_count": 2},
        {"student_id": "oumar", "track": "informatics", "phase": 0, "week": 0, "day": 1, "status": "completed"},
        {"student_id": "ghost", "track": "informatics", "phase": 0, "week": 0, "day": 1, "status": "completed"},
    ]))
    report = run(migrate_legacy.migrate(db, "ML", dry_run=False))
    assert report["users_created"] == 4 and report["progress_written"] == 1
    assert report["ambiguous_names"] == ["oumar"] and report["orphan_progress"] == ["ghost"]
    bacha = run(db["users"].find_one({"legacy_student_id": "bacha"}))
    p = run(db["lesson_progress"].find_one({"user_id": bacha["_id"]}))
    assert p["lesson_id"] == "p0-w0-d3-1" and p["fail_count"] == 2
    # Legacy token works as a Mages access code (case-insensitive).
    assert bacha["code_hash"] == sec.hash_code("INF-BACHA-2026")
    # Idempotent.
    again = run(migrate_legacy.migrate(db, "ML", dry_run=False))
    assert again["users_created"] == 0 and again["users_updated"] == 4
    assert run(db["users"].count_documents({})) == 4

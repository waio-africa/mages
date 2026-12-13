"""Live demo accounts: isolated database, self-seeding, protected accounts."""
import asyncio
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import api.index as index  # noqa: E402
from waio import demo, routes, security as sec  # noqa: E402


@pytest.fixture()
def dbs():
    client = AsyncMongoMockClient()
    real, demo_db = client["real"], client["demo"]
    routes.init_db(real, demo_db)
    index.accreditation_collection = real["accreditation_requests"]
    asyncio.run(real["users"].insert_one({
        "_id": "real-student", "role": "student", "status": "active", "full_name": "Real Student",
        "country_code": "ML", "track": "informatics", "code_hash": sec.hash_code("ML-ABCD-EFGH")}))
    yield real, demo_db
    routes.init_db(real)


@pytest.fixture()
def client(dbs):
    return TestClient(index.app)


def bearer(r):
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def test_demo_codes_detected():
    assert demo.is_demo_code("ml-demo-awa1")
    assert not demo.is_demo_code("ML-ABCD-EFGH")
    assert not demo.is_demo_code(sec.generate_code("ML"))  # alphabet has no O
    assert demo.is_demo_email(" Admin@Demo.WAfricanIO.org ")
    assert not demo.is_demo_email("seb@wafricanio.org")


def test_demo_isolated_from_real_data(client, dbs):
    real, demo_db = dbs
    r = client.post("/api/auth/code-login", json={"code": "ML-DEMO-AWA1"})
    assert r.json()["user"]["demo"] is True
    h = bearer(r)
    assert client.get("/api/me", headers=h).json()["full_name"] == "Awa Keita"
    assert len(client.get("/api/me/progress", headers=h).json()) == 4

    # Demo coach sees only demo students — never the real Malian student.
    hc = bearer(client.post("/api/auth/staff-login", json={"email": "coach@demo.wafricanio.org", "password": "demo-coach-2027"}))
    names = {s["full_name"] for s in client.get("/api/coach/students", headers=hc).json()}
    assert "Awa Keita" in names and "Real Student" not in names

    ha = bearer(client.post("/api/auth/staff-login", json={"email": "admin@demo.wafricanio.org", "password": "demo-admin-2027"}))
    assert len(client.get("/api/admin/accreditation", headers=ha).json()) == 1
    assert len(client.get("/api/contests", headers=ha).json()) == 3

    # Nothing demo leaks into the real database; real sign-in still works.
    assert asyncio.run(real["users"].count_documents({})) == 1
    r = client.post("/api/auth/code-login", json={"code": "ML-ABCD-EFGH"})
    assert "demo" not in sec.read_token(r.json()["token"]) and r.json()["user"]["demo"] is False
    # A demo code is unknown to the real database even without demo routing.
    assert asyncio.run(demo_db["users"].count_documents({})) == 10


def test_demo_accounts_protected(client, dbs):
    ha = bearer(client.post("/api/auth/staff-login", json={"email": "admin@demo.wafricanio.org", "password": "demo-admin-2027"}))
    assert client.post("/api/me/password", json={"current": "demo-admin-2027", "new": "x" * 12}, headers=ha).status_code == 403
    assert client.patch("/api/admin/staff/demo-coach", json={"status": "disabled"}, headers=ha).status_code == 403
    assert client.post("/api/coach/students/demo-awa/reset-code", headers=ha).status_code == 403
    assert client.patch("/api/coach/students/demo-awa", json={"status": "disabled"}, headers=ha).status_code == 403
    # Visitors can still create their own demo codes.
    r = client.post("/api/coach/codes", json={"track": "ai", "names": ["Test Learner"], "country_code": "ML"}, headers=ha)
    assert r.status_code == 201


def test_demo_resets_after_a_day(client, dbs):
    _, demo_db = dbs
    client.post("/api/auth/activate", json={"code": "ML-DEMO-NEW1", "full_name": "Visitor One"})
    assert client.post("/api/auth/activate", json={"code": "ML-DEMO-NEW1", "full_name": "Visitor Two"}).status_code == 409
    old = datetime.now(timezone.utc) - timedelta(hours=25)
    asyncio.run(demo_db["demo_meta"].update_one({"_id": "seed"}, {"$set": {"at": old}}))
    assert client.post("/api/auth/activate", json={"code": "ML-DEMO-NEW1", "full_name": "Visitor Two"}).status_code == 200

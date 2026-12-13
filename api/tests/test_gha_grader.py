"""Tests for pluggable GitHub Actions Docker grader (dispatch, HMAC grade-bundle, callback)."""
import asyncio
import json
import sys
import time
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import api.index as index  # noqa: E402
from waio import gha_grader, routes, security as sec  # noqa: E402


@pytest.fixture()
def env(monkeypatch):
    db = AsyncMongoMockClient()["gha_test"]
    routes.init_db(db)
    monkeypatch.setenv("WAIO_JUDGE_BACKEND", "github_actions")
    monkeypatch.setenv("WAIO_BRIDGE_SECRET", "super-secret-bridge-key")
    dispatched: list[str] = []

    async def fake_dispatch(sub_id: str, **kwargs):
        dispatched.append(sub_id)

    monkeypatch.setattr(gha_grader, "dispatch_github_grader", fake_dispatch)
    client = TestClient(index.app)

    uid = str(uuid.uuid4())
    asyncio.run(db["users"].insert_one({
        "_id": uid, "role": "student", "status": "active", "country_code": "ML",
        "track": "informatics", "full_name": "Awa Keita",
    }))
    h = {"Authorization": f"Bearer {sec.issue_token(uid, 'student', 600)}"}
    return client, h, db, dispatched


def test_gha_grader_end_to_end_and_hmac_security(env):
    client, h, db, dispatched = env

    # Student submits code -> dispatched to GitHub Actions
    r = client.post("/api/submissions", json={
        "problem_id": "harvest-total", "language": "python", "code": "a,b=map(int,input().split());print(a+b)",
    }, headers=h)
    assert r.status_code == 201, r.text
    sid = r.json()["id"]
    assert dispatched == [sid]

    # Unsigned or bad signature rejected with 401
    assert client.get(f"/api/submissions/{sid}/grade-bundle").status_code == 401
    assert client.get(
        f"/api/submissions/{sid}/grade-bundle",
        headers={"X-Bridge-Timestamp": str(int(time.time())), "X-Bridge-Signature": "deadbeef"},
    ).status_code == 401
    # Expired timestamp rejected
    old_ts = str(int(time.time()) - 300)
    old_sig = gha_grader.sign_payload("super-secret-bridge-key", old_ts, sid.encode())
    assert client.get(
        f"/api/submissions/{sid}/grade-bundle",
        headers={"X-Bridge-Timestamp": old_ts, "X-Bridge-Signature": old_sig},
    ).status_code == 401

    # Valid HMAC fetches grading bundle
    ts = str(int(time.time()))
    sig = gha_grader.sign_payload("super-secret-bridge-key", ts, sid.encode())
    bundle = client.get(
        f"/api/submissions/{sid}/grade-bundle",
        headers={"X-Bridge-Timestamp": ts, "X-Bridge-Signature": sig},
    )
    assert bundle.status_code == 200, bundle.text
    assert bundle.json()["problem_id"] == "harvest-total" and len(bundle.json()["subtasks"]) >= 2

    # Valid HMAC callback updates submission & problem_scores
    cb_payload = {
        "verdict": "AC",
        "score": 100,
        "compile_output": "",
        "subtasks": [{"points": 100, "earned": 100, "verdict": "AC", "samples": False}],
        "tests": [{"subtask": 0, "name": "01", "verdict": "AC", "time_ms": 12, "sample": True}],
    }
    raw = json.dumps(cb_payload).encode()
    cb_sig = gha_grader.sign_payload("super-secret-bridge-key", ts, raw)
    cb = client.post(
        f"/api/submissions/{sid}/callback",
        content=raw,
        headers={"Content-Type": "application/json", "X-Bridge-Timestamp": ts, "X-Bridge-Signature": cb_sig},
    )
    assert cb.status_code == 200 and cb.json()["score"] == 100

    # Idempotent second callback
    cb2 = client.post(
        f"/api/submissions/{sid}/callback",
        content=raw,
        headers={"Content-Type": "application/json", "X-Bridge-Timestamp": ts, "X-Bridge-Signature": cb_sig},
    )
    assert cb2.status_code == 200 and cb2.json()["status"] == "already_done"

    # Student sees final score
    s = client.get(f"/api/submissions/{sid}", headers=h).json()
    assert s["status"] == "done" and s["verdict"] == "AC" and s["score"] == 100
    best = asyncio.run(db["problem_scores"].find_one({"problem_id": "harvest-total"}))
    assert best["score"] == 100

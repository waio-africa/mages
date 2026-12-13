"""Tests for coach custom lessons, file/link resources, visibility, and admin global review."""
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


@pytest.fixture()
def env():
    db = AsyncMongoMockClient()["content_test"]
    routes.init_db(db)
    client = TestClient(index.app)

    def auth(role="coach", country="ML", track="informatics"):
        uid = str(uuid.uuid4())
        asyncio.run(db["users"].insert_one({
            "_id": uid, "role": role, "status": "active", "country_code": country,
            "track": track, "full_name": f"{role}-{country}", "email": f"{uid}@x.org",
        }))
        return {"Authorization": f"Bearer {sec.issue_token(uid, role, 600)}"}

    return client, auth, db


def test_lesson_lifecycle_country_isolation_and_global_approval(env):
    client, auth, _ = env
    coach_ml = auth("coach", "ML")
    coach_sn = auth("coach", "SN")
    stu_ml = auth("student", "ML")
    stu_sn = auth("student", "SN")
    admin = auth("admin", "ML")

    # Draft lesson: visible to ML coach, NOT visible to ML student or SN.
    r = client.post("/api/coach/lessons", json={
        "track": "informatics", "unit": "p0-w2", "order": 1,
        "title": {"en": "Dynamic Programming Intro", "fr": "Intro DP"},
        "summary": {"en": "Memoization basics"},
        "content": {"en": "---\ntitle: DP\n---\n## Part 1\nHello DP!"},
        "status": "draft", "visibility": "country",
    }, headers=coach_ml)
    assert r.status_code == 201, r.text
    lid = r.json()["id"]
    assert client.get("/api/lessons", headers=stu_ml).json() == []
    assert len(client.get("/api/lessons", headers=coach_ml).json()) == 1
    assert client.get("/api/lessons", headers=coach_sn).json() == []

    # Publish & request global sharing (coach requesting 'global' becomes 'pending_global').
    upd = client.put(f"/api/coach/lessons/{lid}", json={
        "track": "informatics", "unit": "p0-w2", "order": 1,
        "title": {"en": "Dynamic Programming Intro", "fr": "Intro DP"},
        "summary": {"en": "Memoization basics"},
        "content": {"en": "---\ntitle: DP\n---\n## Part 1\nHello DP!"},
        "status": "published", "visibility": "global",
    }, headers=coach_ml)
    assert upd.status_code == 200 and upd.json()["visibility"] == "pending_global"

    # ML student sees it; SN student does not yet.
    assert [x["id"] for x in client.get("/api/lessons", headers=stu_ml).json()] == [lid]
    assert client.get("/api/lessons", headers=stu_sn).json() == []
    assert client.get(f"/api/lessons/{lid}", headers=stu_sn).status_code == 404
    assert client.delete(f"/api/coach/lessons/{lid}", headers=coach_sn).status_code == 404

    # Admin reviews and approves global sharing -> now SN student sees it.
    pending = client.get("/api/admin/content-review", headers=admin).json()
    assert any(p["id"] == lid and p["kind"] == "lesson" for p in pending)
    rev = client.patch(f"/api/admin/content-review/lesson/{lid}", json={"visibility": "global"}, headers=admin)
    assert rev.status_code == 200
    assert [x["id"] for x in client.get("/api/lessons", headers=stu_sn).json()] == [lid]
    assert "Hello DP!" in client.get(f"/api/lessons/{lid}", headers=stu_sn).json()["content"]["en"]

    # Delete by ML coach succeeds.
    assert client.delete(f"/api/coach/lessons/{lid}", headers=coach_ml).status_code == 200


def test_resource_links_and_chunked_file_upload_download(env, monkeypatch):
    client, auth, db = env
    coach_ml = auth("coach", "ML")
    stu_ml = auth("student", "ML")
    stu_sn = auth("student", "SN")

    # Link resource
    link = client.post("/api/coach/resources/link", json={
        "title": "HuggingFace Datasets", "url": "https://huggingface.co/datasets", "track": "ai",
    }, headers=coach_ml)
    assert link.status_code == 201
    assert client.post("/api/coach/resources/link", json={"title": "Bad", "url": "javascript:alert(1)"}, headers=coach_ml).status_code == 422

    # Disallowed file extension rejected
    bad = client.post(
        "/api/coach/resources/file",
        data={"title": "Bad script", "track": "ai"},
        files={"file": ("malware.exe", b"MZ...", "application/octet-stream")},
        headers=coach_ml,
    )
    assert bad.status_code == 422

    # Valid PDF upload & download
    pdf_bytes = b"%PDF-1.4\nhello waio mages\n" * 100
    up = client.post(
        "/api/coach/resources/file",
        data={"title": "Week 1 Slides", "track": "ai", "unit": "p1-w1"},
        files={"file": ("slides.pdf", pdf_bytes, "application/pdf")},
        headers=coach_ml,
    )
    assert up.status_code == 201, up.text
    rid = up.json()["id"]
    dl = client.get(f"/api/resources/{rid}/download", headers=stu_ml)
    assert dl.status_code == 200 and dl.content == pdf_bytes
    assert client.get(f"/api/resources/{rid}/download", headers=stu_sn).status_code == 404

    # Oversized upload rejected with 413
    monkeypatch.setenv("WAIO_MAX_UPLOAD_MB", "0.001")
    big = client.post(
        "/api/coach/resources/file",
        data={"title": "Too big"},
        files={"file": ("big.pdf", b"x" * 5000, "application/pdf")},
        headers=coach_ml,
    )
    assert big.status_code == 413

    # Delete cleans up chunks
    assert client.delete(f"/api/coach/resources/{rid}", headers=coach_ml).status_code == 200
    assert asyncio.run(db["resource_chunks"].count_documents({"file_id": rid})) == 0

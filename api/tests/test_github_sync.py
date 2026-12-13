"""Tests for GitHub repo auto-sync (tarball parsing, webhook HMAC, pruning)."""
import asyncio
import hashlib
import hmac
import io
import json
import sys
import tarfile
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import api.index as index  # noqa: E402
from waio import routes, security as sec, sync_github  # noqa: E402


def _make_tarball(files: dict[str, bytes], top: str = "org-repo-abc123") -> bytes:
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        for rel, data in files.items():
            info = tarfile.TarInfo(name=f"{top}/{rel}")
            info.size = len(data)
            tf.addfile(info, io.BytesIO(data))
    return buf.getvalue()


@pytest.fixture()
def env(monkeypatch):
    db = AsyncMongoMockClient()["sync_test"]
    routes.init_db(db)
    monkeypatch.setenv("WAIO_GITHUB_WEBHOOK_SECRET", "gh-webhook-secret")
    client = TestClient(index.app)

    def auth(role="coach", country="ML", track="ai"):
        uid = str(uuid.uuid4())
        asyncio.run(db["users"].insert_one({
            "_id": uid, "role": role, "status": "active", "country_code": country,
            "track": track, "full_name": f"{role}-{country}", "email": f"{uid}@x.org",
        }))
        return {"Authorization": f"Bearer {sec.issue_token(uid, role, 600)}"}

    return client, auth, db


def test_github_sync_webhook_and_pruning(env, monkeypatch):
    client, auth, db = env
    coach_ml = auth("coach", "ML", track="ai")
    stu_ml = auth("student", "ML", track="ai")
    stu_sn = auth("student", "SN", track="ai")

    src = client.post("/api/coach/sync-sources", json={
        "name": "Mali Repo", "repo": "WAIOl-OGR/ml-content", "branch": "main",
    }, headers=coach_ml)
    assert src.status_code == 201, src.text

    tar1 = _make_tarball({
        "lessons/ai/ml-git-lesson.en.md": b"---\ntitle: Git Synced Lesson\nunit: p1-w2\n---\n## Intro\nHello from Git!",
        "problems/ml-git-pred/problem.json": json.dumps({
            "id": "ml-git-pred", "title": {"en": "Git AI Task"}, "kind": "prediction",
            "metric": "accuracy", "dataset_url": "https://huggingface.co/datasets/waio/demo",
        }).encode(),
        "problems/ml-git-pred/statement.en.md": b"Predict 0 or 1.",
        "problems/ml-git-pred/ground_truth.csv": b"id,prediction\n1,1\n2,0\n",
        "resources/guide.pdf": b"%PDF-1.4 demo",
        "plans/ai-bootcamp.csv": b"Phase,Week,Day,Practical & Engineering,Theory & Mathematics,Key Focus Area\nPhase 1,Week 1,Day 1,Setup,Math,Intro\n",
    })

    async def fake_fetch(repo, branch, token="", transport=None):
        return tar1, "deadbeef1234"

    monkeypatch.setattr(sync_github, "fetch_github_tarball", fake_fetch)

    # Unsigned webhook rejected
    payload = json.dumps({"repository": {"full_name": "WAIOl-OGR/ml-content"}, "ref": "refs/heads/main"}).encode()
    assert client.post("/api/sync/github", content=payload).status_code == 401

    # Valid GitHub HMAC webhook syncs all 4 asset types
    sig = "sha256=" + hmac.new(b"gh-webhook-secret", payload, hashlib.sha256).hexdigest()
    res = client.post("/api/sync/github", content=payload, headers={"X-Hub-Signature-256": sig})
    assert res.status_code == 200, res.text
    summary = res.json()["results"][0]["summary"]
    assert summary["lessons"] == 1 and summary["problems"] == 1 and summary["resources"] == 1 and summary["plans"] == 1

    # ML student sees synced lesson, problem, resource, plan; SN student does not
    assert any(l["id"] == "ml-git-lesson" for l in client.get("/api/lessons", headers=stu_ml).json())
    assert not any(l["id"] == "ml-git-lesson" for l in client.get("/api/lessons", headers=stu_sn).json())
    assert any(p["id"] == "ml-git-pred" for p in client.get("/api/problems", headers=stu_ml).json())
    assert len(client.get("/api/plans", headers=stu_ml).json()) == 1

    # Second sync with empty repo prunes deleted items (via X-Sync-Secret header)
    tar2 = _make_tarball({"README.md": b"empty"})

    async def fake_fetch2(repo, branch, token="", transport=None):
        return tar2, "cafebabe5678"

    monkeypatch.setattr(sync_github, "fetch_github_tarball", fake_fetch2)
    res2 = client.post("/api/sync/github", content=payload, headers={"X-Sync-Secret": "gh-webhook-secret"})
    assert res2.status_code == 200
    assert res2.json()["results"][0]["summary"]["lessons"] == 0
    assert client.get("/api/lessons", headers=stu_ml).json() == []

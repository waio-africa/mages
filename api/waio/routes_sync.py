"""GitHub content sync API: webhook receiver + Coach/Admin source management."""
import hmac
import json
import os
import re
import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from . import sync_github
from .routes import _DB, require, scope_country
from .routes_content import can_edit_content

router = APIRouter(prefix="/api")

REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


def sources_col():
    return _DB.db["sync_sources"]


def public_source(doc: dict) -> dict:
    return {
        "id": doc["_id"],
        "name": doc["name"],
        "repo": doc["repo"],
        "branch": doc.get("branch", "main"),
        "country_code": doc.get("country_code"),
        "scope": doc.get("scope", "country"),
        "last_commit": doc.get("last_commit"),
        "last_synced_at": doc.get("last_synced_at"),
        "last_status": doc.get("last_status"),
        "last_summary": doc.get("last_summary"),
        "created_at": doc.get("created_at"),
    }


class SyncSourceIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    repo: str = Field(..., max_length=200)
    branch: str = Field(default="main", min_length=1, max_length=100)
    scope: Literal["country", "global"] = "country"
    country_code: str | None = None

    @field_validator("repo")
    @classmethod
    def valid_repo(cls, v: str) -> str:
        v = v.strip().removeprefix("https://github.com/").removesuffix(".git").strip("/")
        if not REPO_RE.match(v):
            raise ValueError("Repository must be in 'owner/repo' format.")
        return v


@router.get("/coach/sync-sources")
async def list_sources(user: dict = Depends(require("coach", "admin"))):
    out = [public_source(d) async for d in sources_col().find({}) if can_edit_content(d, user)]
    out.sort(key=lambda s: s["name"].lower())
    return out


@router.post("/coach/sync-sources", status_code=201)
async def create_source(body: SyncSourceIn, user: dict = Depends(require("coach", "admin"))):
    scope = body.scope if user["role"] == "admin" else "country"
    cc = None if scope == "global" else scope_country(user, body.country_code)
    doc = {
        "_id": str(uuid.uuid4()),
        "name": body.name.strip(),
        "repo": body.repo,
        "branch": body.branch.strip(),
        "scope": scope,
        "country_code": cc,
        "token_env": "GITHUB_TOKEN",
        "created_by": user["_id"],
        "created_at": datetime.now(timezone.utc),
    }
    await sources_col().insert_one(doc)
    return public_source(doc)


@router.delete("/coach/sync-sources/{source_id}")
async def delete_source(source_id: str, user: dict = Depends(require("coach", "admin"))):
    doc = await sources_col().find_one({"_id": source_id})
    if not doc or not can_edit_content(doc, user):
        raise HTTPException(404, "Sync source not found.")
    for col in ("custom_lessons", "custom_problems", "resources", "training_plans"):
        await _DB.db[col].delete_many({"sync_source_id": source_id})
    await sources_col().delete_one({"_id": source_id})
    return {"deleted": source_id}


@router.post("/coach/sync-sources/{source_id}/run")
async def trigger_sync(source_id: str, user: dict = Depends(require("coach", "admin"))):
    doc = await sources_col().find_one({"_id": source_id})
    if not doc or not can_edit_content(doc, user):
        raise HTTPException(404, "Sync source not found.")
    try:
        summary = await sync_github.sync_source(_DB.db, doc)
    except Exception as e:
        await sources_col().update_one({"_id": source_id}, {"$set": {"last_status": "error", "last_summary": {"error": str(e)}}})
        raise HTTPException(502, f"Sync failed: {e}")
    return {"id": source_id, "summary": summary}


@router.post("/sync/github")
async def github_webhook(
    request: Request,
    x_hub_signature_256: str = Header(default=""),
    x_sync_secret: str = Header(default=""),
):
    """Receives GitHub push webhooks (X-Hub-Signature-256) or GitHub Action triggers (X-Sync-Secret)."""
    secret = os.getenv("WAIO_GITHUB_WEBHOOK_SECRET", "")
    raw = await request.body()
    valid_hmac = sync_github.verify_github_webhook(secret, x_hub_signature_256, raw)
    valid_header = bool(secret and x_sync_secret and hmac.compare_digest(secret, x_sync_secret))
    if not (valid_hmac or valid_header):
        raise HTTPException(401, "Invalid webhook signature.")
    try:
        payload = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError):
        raise HTTPException(400, "Invalid JSON payload.")

    repo_name = ((payload.get("repository") or {}).get("full_name") or "").strip()
    ref = str(payload.get("ref") or "")
    branch = ref.removeprefix("refs/heads/") if ref.startswith("refs/heads/") else ref
    if not repo_name:
        raise HTTPException(422, "Missing repository.full_name.")

    matched = [
        d async for d in sources_col().find({"repo": repo_name})
        if not branch or d.get("branch", "main") == branch
    ]
    results = []
    for src in matched:
        summary = await sync_github.sync_source(_DB.db, src)
        results.append({"id": src["_id"], "repo": repo_name, "summary": summary})
    return {"synced": len(results), "results": results}

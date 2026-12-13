"""Coach & admin content management: custom Markdown lessons, file/link resources,
and admin global-sharing approval workflow.

Visibility model:
  - country        : visible only to coaches/students of `country_code` (and admins)
  - pending_global : visible to `country_code`, queued for WAIO admin approval
  - global         : visible to all countries across Mages
"""
import os
import re
import urllib.parse
import uuid
from datetime import datetime, timezone
from typing import Literal

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

from . import storage
from .routes import _DB, LESSON_ID_RE, Track, require, scope_country

router = APIRouter(prefix="/api")

Visibility = Literal["country", "pending_global", "global"]
LessonStatus = Literal["draft", "published"]
URL_RE = re.compile(r"^https?://[^\s]{3,2000}$", re.IGNORECASE)
SLUG_CLEAN_RE = re.compile(r"[^a-z0-9-]+")


def lessons_col():
    return _DB.db["custom_lessons"]


def resources_col():
    return _DB.db["resources"]


def now() -> datetime:
    return datetime.now(timezone.utc)


def can_view_content(doc: dict, user: dict, *, require_published: bool = False) -> bool:
    if user["role"] == "admin":
        return True
    if require_published and user["role"] == "student" and doc.get("status") != "published":
        return False
    if doc.get("visibility") == "global":
        return True
    return bool(doc.get("country_code") and doc.get("country_code") == user.get("country_code"))


def can_edit_content(doc: dict, user: dict) -> bool:
    if user["role"] == "admin":
        return True
    return user["role"] == "coach" and doc.get("country_code") == user.get("country_code")


def resolve_visibility(requested: Visibility, user: dict) -> str:
    """Coaches may request 'pending_global' but only admins can directly publish 'global'."""
    if requested == "global" and user["role"] != "admin":
        return "pending_global"
    return requested


def _slugify(text: str, country: str) -> str:
    base = SLUG_CLEAN_RE.sub("-", text.lower()).strip("-")[:36] or "lesson"
    suffix = uuid.uuid4().hex[:6]
    return f"c-{country.lower()}-{base}-{suffix}"[:64]


def public_lesson_summary(doc: dict) -> dict:
    return {
        "id": doc["_id"],
        "track": doc["track"],
        "unit": doc.get("unit", "custom"),
        "order": doc.get("order", 100),
        "title": doc["title"],
        "summary": doc.get("summary", {}),
        "status": doc.get("status", "draft"),
        "visibility": doc.get("visibility", "country"),
        "country_code": doc.get("country_code"),
        "source": doc.get("source", "custom"),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }


def public_lesson_detail(doc: dict) -> dict:
    return {**public_lesson_summary(doc), "content": doc.get("content", {})}


def public_resource(doc: dict) -> dict:
    return {
        "id": doc["_id"],
        "kind": doc["kind"],  # "file" | "link" | "github_file"
        "title": doc["title"],
        "description": doc.get("description", ""),
        "track": doc.get("track"),
        "unit": doc.get("unit"),
        "lesson_id": doc.get("lesson_id"),
        "url": doc.get("url"),
        "filename": doc.get("filename"),
        "mime_type": doc.get("mime_type"),
        "size_bytes": doc.get("size_bytes"),
        "visibility": doc.get("visibility", "country"),
        "country_code": doc.get("country_code"),
        "source": doc.get("source", "custom"),
        "created_at": doc.get("created_at"),
    }


# ─── Custom Lessons ───
class LessonIn(BaseModel):
    id: str | None = None
    track: Track
    unit: str = Field(default="custom", min_length=1, max_length=64)
    order: int = Field(default=100, ge=0, le=10000)
    title: dict[str, str]
    summary: dict[str, str] = Field(default_factory=dict)
    content: dict[str, str]
    status: LessonStatus = "draft"
    visibility: Visibility = "country"
    country_code: str | None = None

    @field_validator("title")
    @classmethod
    def valid_title(cls, v: dict[str, str]) -> dict[str, str]:
        if not (v.get("en", "").strip() or v.get("fr", "").strip()):
            raise ValueError("title.en or title.fr is required")
        return v

    @field_validator("content")
    @classmethod
    def valid_content(cls, v: dict[str, str]) -> dict[str, str]:
        if not any(val.strip() for val in v.values()):
            raise ValueError("Lesson Markdown content cannot be empty")
        return v


@router.get("/lessons")
async def list_lessons(track: Track | None = None, user: dict = Depends(require("student", "coach", "admin"))):
    q: dict = {"track": track} if track else {}
    out = [
        public_lesson_summary(doc)
        async for doc in lessons_col().find(q)
        if can_view_content(doc, user, require_published=True)
    ]
    out.sort(key=lambda d: (d["track"], d["unit"], d["order"], d["id"]))
    return out


@router.get("/lessons/{lesson_id}")
async def get_lesson(lesson_id: str, user: dict = Depends(require("student", "coach", "admin"))):
    doc = await lessons_col().find_one({"_id": lesson_id})
    if not doc or not can_view_content(doc, user, require_published=True):
        raise HTTPException(404, "Lesson not found.")
    return public_lesson_detail(doc)


@router.post("/coach/lessons", status_code=201)
async def create_lesson(body: LessonIn, user: dict = Depends(require("coach", "admin"))):
    cc = scope_country(user, body.country_code) if (user["role"] == "coach" or body.country_code) else None
    if body.id:
        lid = body.id.strip().lower()
        if not LESSON_ID_RE.match(lid):
            raise HTTPException(422, "Invalid lesson id.")
        if await lessons_col().find_one({"_id": lid}):
            raise HTTPException(409, "A lesson with this id already exists.")
    else:
        lid = _slugify(body.title.get("en") or body.title.get("fr") or "lesson", cc or "waio")
    t = now()
    doc = {
        "_id": lid,
        "track": body.track,
        "unit": body.unit.strip(),
        "order": body.order,
        "title": body.title,
        "summary": body.summary,
        "content": body.content,
        "status": body.status,
        "visibility": resolve_visibility(body.visibility, user),
        "country_code": cc,
        "source": "custom",
        "created_by": user["_id"],
        "created_at": t,
        "updated_at": t,
    }
    await lessons_col().insert_one(doc)
    return public_lesson_detail(doc)


@router.put("/coach/lessons/{lesson_id}")
async def update_lesson(lesson_id: str, body: LessonIn, user: dict = Depends(require("coach", "admin"))):
    doc = await lessons_col().find_one({"_id": lesson_id})
    if not doc or not can_edit_content(doc, user):
        raise HTTPException(404, "Lesson not found.")
    changes = {
        "track": body.track,
        "unit": body.unit.strip(),
        "order": body.order,
        "title": body.title,
        "summary": body.summary,
        "content": body.content,
        "status": body.status,
        "visibility": resolve_visibility(body.visibility, user),
        "updated_at": now(),
    }
    await lessons_col().update_one({"_id": lesson_id}, {"$set": changes})
    return public_lesson_detail({**doc, **changes})


@router.delete("/coach/lessons/{lesson_id}")
async def delete_lesson(lesson_id: str, user: dict = Depends(require("coach", "admin"))):
    doc = await lessons_col().find_one({"_id": lesson_id})
    if not doc or not can_edit_content(doc, user):
        raise HTTPException(404, "Lesson not found.")
    await lessons_col().delete_one({"_id": lesson_id})
    return {"deleted": lesson_id}


# ─── Resources (Links & Files) ───
class LinkResourceIn(BaseModel):
    title: str = Field(..., min_length=2, max_length=200)
    description: str = Field(default="", max_length=1000)
    url: str = Field(..., max_length=2000)
    track: Track | None = None
    unit: str | None = Field(default=None, max_length=64)
    lesson_id: str | None = Field(default=None, max_length=64)
    visibility: Visibility = "country"
    country_code: str | None = None

    @field_validator("url")
    @classmethod
    def valid_url(cls, v: str) -> str:
        v = v.strip()
        if not URL_RE.match(v):
            raise ValueError("URL must start with http:// or https://")
        return v


@router.get("/resources")
async def list_resources(
    track: Track | None = None,
    unit: str | None = None,
    lesson_id: str | None = None,
    user: dict = Depends(require("student", "coach", "admin")),
):
    q: dict = {}
    if track:
        q["track"] = track
    if unit:
        q["unit"] = unit
    if lesson_id:
        q["lesson_id"] = lesson_id
    out = [public_resource(d) async for d in resources_col().find(q) if can_view_content(d, user)]
    out.sort(key=lambda r: r.get("created_at") or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
    return out


@router.post("/coach/resources/link", status_code=201)
async def create_link_resource(body: LinkResourceIn, user: dict = Depends(require("coach", "admin"))):
    cc = scope_country(user, body.country_code) if (user["role"] == "coach" or body.country_code) else None
    doc = {
        "_id": str(uuid.uuid4()),
        "kind": "link",
        "title": body.title.strip(),
        "description": body.description.strip(),
        "url": body.url,
        "track": body.track,
        "unit": body.unit.strip() if body.unit else None,
        "lesson_id": body.lesson_id.strip() if body.lesson_id else None,
        "visibility": resolve_visibility(body.visibility, user),
        "country_code": cc,
        "source": "custom",
        "created_by": user["_id"],
        "created_at": now(),
    }
    await resources_col().insert_one(doc)
    return public_resource(doc)


@router.post("/coach/resources/file", status_code=201)
async def upload_file_resource(
    file: UploadFile = File(...),
    title: str = Form(...),
    description: str = Form(default=""),
    track: str = Form(default=""),
    unit: str = Form(default=""),
    lesson_id: str = Form(default=""),
    visibility: str = Form(default="country"),
    country_code: str = Form(default=""),
    user: dict = Depends(require("coach", "admin")),
):
    if visibility not in ("country", "pending_global", "global"):
        raise HTTPException(422, "Invalid visibility.")
    if track and track not in ("informatics", "ai"):
        raise HTTPException(422, "Invalid track.")
    try:
        safe_name, ext = storage.validate_filename(file.filename or "")
    except storage.StorageError as e:
        raise HTTPException(422, str(e))
    data = await file.read()
    limit = storage.max_upload_bytes()
    if len(data) == 0:
        raise HTTPException(422, "Uploaded file is empty.")
    if len(data) > limit:
        raise HTTPException(413, f"File exceeds maximum upload size ({limit // (1024 * 1024)} MB). Use a link or GitHub sync for larger files.")

    cc = scope_country(user, country_code or None) if (user["role"] == "coach" or country_code) else None
    rid = str(uuid.uuid4())
    await storage.save_chunks(_DB.db, rid, data)
    doc = {
        "_id": rid,
        "kind": "file",
        "title": title.strip() or safe_name,
        "description": description.strip(),
        "filename": safe_name,
        "mime_type": storage.mime_for(ext),
        "size_bytes": len(data),
        "track": track or None,
        "unit": unit.strip() or None,
        "lesson_id": lesson_id.strip() or None,
        "visibility": resolve_visibility(visibility, user),  # type: ignore[arg-type]
        "country_code": cc,
        "source": "custom",
        "created_by": user["_id"],
        "created_at": now(),
    }
    await resources_col().insert_one(doc)
    return public_resource(doc)


@router.get("/resources/{resource_id}/download")
async def download_resource(resource_id: str, user: dict = Depends(require("student", "coach", "admin"))):
    doc = await resources_col().find_one({"_id": resource_id})
    if not doc or not can_view_content(doc, user):
        raise HTTPException(404, "Resource not found.")
    if doc["kind"] == "link":
        raise HTTPException(400, "Link resources cannot be downloaded directly.")

    filename = doc.get("filename") or "resource"
    disp = f"attachment; filename*=UTF-8''{urllib.parse.quote(filename)}"
    media = doc.get("mime_type") or "application/octet-stream"

    if doc["kind"] == "github_file":
        repo = doc.get("github_repo", "")
        ref = doc.get("github_ref", "main")
        path = doc.get("github_path", "")
        token = os.getenv(doc.get("token_env") or "GITHUB_TOKEN", "")
        headers = {"Accept": "application/vnd.github.raw"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        url = f"https://api.github.com/repos/{repo}/contents/{urllib.parse.quote(path)}?ref={urllib.parse.quote(ref)}"

        async def gh_stream():
            async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
                async with client.stream("GET", url, headers=headers) as r:
                    if r.status_code != 200:
                        raise HTTPException(502, "Could not fetch file from GitHub.")
                    async for chunk in r.aiter_bytes(65536):
                        yield chunk

        return StreamingResponse(gh_stream(), media_type=media, headers={"Content-Disposition": disp})

    return StreamingResponse(
        storage.iter_chunks(_DB.db, resource_id),
        media_type=media,
        headers={"Content-Disposition": disp},
    )


@router.delete("/coach/resources/{resource_id}")
async def delete_resource(resource_id: str, user: dict = Depends(require("coach", "admin"))):
    doc = await resources_col().find_one({"_id": resource_id})
    if not doc or not can_edit_content(doc, user):
        raise HTTPException(404, "Resource not found.")
    if doc["kind"] == "file":
        await storage.delete_chunks(_DB.db, resource_id)
    await resources_col().delete_one({"_id": resource_id})
    return {"deleted": resource_id}


# ─── Admin: Global Sharing Review ───
class ReviewDecision(BaseModel):
    visibility: Literal["global", "country"]
    note: str = Field(default="", max_length=1000)


@router.get("/admin/content-review")
async def list_pending_global(_: dict = Depends(require("admin"))):
    items = []
    async for d in lessons_col().find({"visibility": "pending_global"}):
        items.append({"kind": "lesson", "id": d["_id"], "title": d["title"], "country_code": d.get("country_code"),
                      "track": d.get("track"), "updated_at": d.get("updated_at")})
    async for d in resources_col().find({"visibility": "pending_global"}):
        items.append({"kind": "resource", "id": d["_id"], "title": {"en": d["title"]}, "country_code": d.get("country_code"),
                      "track": d.get("track"), "updated_at": d.get("created_at")})
    async for d in _DB.db["custom_problems"].find({"visibility": "pending_global"}):
        items.append({"kind": "problem", "id": d["_id"], "title": d["title"], "country_code": d.get("country_code"),
                      "track": d.get("kind"), "updated_at": d.get("updated_at")})
    return items


@router.patch("/admin/content-review/{kind}/{item_id}")
async def review_global_item(
    kind: Literal["lesson", "resource", "problem"],
    item_id: str,
    body: ReviewDecision,
    admin: dict = Depends(require("admin")),
):
    col = {"lesson": lessons_col(), "resource": resources_col(), "problem": _DB.db["custom_problems"]}[kind]
    res = await col.update_one(
        {"_id": item_id},
        {"$set": {"visibility": body.visibility, "review_note": body.note, "reviewed_by": admin["_id"], "reviewed_at": now()}},
    )
    if not res.matched_count:
        raise HTTPException(404, "Item not found.")
    return {"kind": kind, "id": item_id, "visibility": body.visibility}

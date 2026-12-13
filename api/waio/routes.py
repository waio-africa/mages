"""Mages portal API: authentication, roles, progress, coach and admin tools.

Roles
  student — signs in with an access code; sees only their own progress.
  coach   — national team leader; manages students of their own country.
  admin   — WAIO committee; manages coaches, all countries and accreditation requests.
"""
import csv
import io
import re
import secrets
import uuid
from datetime import datetime, timezone
from typing import Literal

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, Response, UploadFile, status
from pydantic import BaseModel, Field, field_validator

from . import demo, mailer, security as sec

router = APIRouter(prefix="/api")

Track = Literal["informatics", "ai"]
Role = Literal["student", "coach", "admin"]
LESSON_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class _Store:
    """Set by api/index.py (Motor) or by tests (mongomock-motor).
    `db` is the demo database during demo requests (see waio/demo.py)."""

    def __init__(self):
        self.real = None
        self.demo = None

    @property
    def db(self):
        return self.demo if demo.ACTIVE.get() and self.demo is not None else self.real

    @db.setter
    def db(self, value):
        self.real = value


_DB = _Store()


def init_db(db, demo_db=None) -> None:
    _DB.real = db
    _DB.demo = demo_db


async def enter_demo(is_demo: bool) -> None:
    """Route the rest of this sign-in request to the demo database (seeding it if needed)."""
    if is_demo and _DB.demo is not None:
        demo.ACTIVE.set(True)
        await demo.ensure_seeded(_DB.demo)


def users():
    return _DB.db["users"]


def progress():
    return _DB.db["lesson_progress"]


def accreditations():
    return _DB.db["accreditation_requests"]


def now() -> datetime:
    return datetime.now(timezone.utc)


def public_user(u: dict) -> dict:
    return {
        "id": u["_id"],
        "role": u["role"],
        "full_name": u.get("full_name"),
        "country_code": u.get("country_code"),
        "track": u.get("track"),
        "cohort": u.get("cohort"),
        "email": u.get("email"),
        "status": u.get("status"),
        "avatar_url": u.get("avatar_url"),
        "phone": u.get("phone"),
        "discord_url": u.get("discord_url"),
        "must_change_password": u.get("must_change_password", False),
        "demo": demo.ACTIVE.get(),  # sample account (separate database)
    }


# ─── Auth dependencies ───
async def current_user(authorization: str = Header(default="")) -> dict:
    token = authorization.removeprefix("Bearer ").strip()
    payload = sec.read_token(token) if token else None
    if not payload:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not signed in.")
    user = await users().find_one({"_id": payload["sub"]})
    if not user or user.get("status") != "active":
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account not active.")
    return user


def require(*roles: str):
    async def dep(user: dict = Depends(current_user)) -> dict:
        if user["role"] not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed.")
        return user

    return dep


def session(user: dict) -> dict:
    ttl = sec.STUDENT_TTL if user["role"] == "student" else sec.STAFF_TTL
    token = sec.issue_token(user["_id"], user["role"], ttl, demo=demo.ACTIVE.get())
    return {"token": token, "user": public_user(user)}


# ─── Student sign-in ───
class CodeLogin(BaseModel):
    code: str = Field(..., min_length=4, max_length=64)


class Activate(CodeLogin):
    full_name: str = Field(..., min_length=2, max_length=120)


@router.post("/auth/activate")
async def activate(body: Activate):
    await enter_demo(demo.is_demo_code(body.code))
    user = await users().find_one({"code_hash": sec.hash_code(body.code), "role": "student"})
    if not user:
        raise HTTPException(404, "Unknown access code.")
    if user["status"] == "active":
        raise HTTPException(409, "This code is already activated. Use Sign in.")
    if user["status"] == "disabled":
        raise HTTPException(403, "This account is disabled. Contact your coach.")
    update = {"status": "active", "full_name": " ".join(body.full_name.split()), "activated_at": now()}
    await users().update_one({"_id": user["_id"]}, {"$set": update})
    user.update(update)
    return session(user)


@router.post("/auth/code-login")
async def code_login(body: CodeLogin):
    await enter_demo(demo.is_demo_code(body.code))
    user = await users().find_one({"code_hash": sec.hash_code(body.code), "role": "student"})
    if not user:
        raise HTTPException(404, "Unknown access code.")
    if user["status"] == "pending":
        raise HTTPException(409, "This code has not been activated yet.")
    if user["status"] != "active":
        raise HTTPException(403, "This account is disabled. Contact your coach.")
    await users().update_one({"_id": user["_id"]}, {"$set": {"last_login": now()}})
    return session(user)


# ─── Staff sign-in ───
class StaffLogin(BaseModel):
    email: str = Field(..., max_length=200)
    password: str = Field(..., min_length=1, max_length=200)


@router.post("/auth/staff-login")
async def staff_login(body: StaffLogin):
    await enter_demo(demo.is_demo_email(body.email))
    user = await users().find_one({"email": body.email.strip().lower(), "role": {"$in": ["coach", "admin"]}})
    if not user or not sec.verify_password(body.password, user.get("password_hash", "")):
        raise HTTPException(401, "Wrong email or password.")
    if user["status"] != "active":
        raise HTTPException(403, "This account is disabled.")
    await users().update_one({"_id": user["_id"]}, {"$set": {"last_login": now()}})
    return session(user)


class ForgotPasswordIn(BaseModel):
    email: str = Field(..., max_length=200)

    @field_validator("email")
    @classmethod
    def valid_email(cls, v: str) -> str:
        v = v.strip().lower()
        if not EMAIL_RE.match(v):
            raise ValueError("invalid email address")
        return v


class ResetPasswordIn(BaseModel):
    token: str = Field(..., min_length=16, max_length=600)
    new_password: str = Field(..., min_length=8, max_length=200)


@router.post("/auth/forgot-password")
async def forgot_password(body: ForgotPasswordIn):
    """Sends a time-limited, single-use reset link if an active staff account matches."""
    if not demo.is_demo_email(body.email):
        user = await users().find_one({"email": body.email, "role": {"$in": ["coach", "admin"]}, "status": "active"})
        if user:
            tok = sec.issue_reset_token(user["_id"], user.get("password_hash", ""))
            reset_url = f"{mailer.mages_url()}/?reset={tok}"
            await mailer.send_password_reset_link_email(
                body.email, full_name=user.get("full_name") or body.email, reset_url=reset_url,
            )
    return {"ok": True, "message": "If an active staff account matches this email, a reset link has been sent."}


@router.post("/auth/reset-password")
async def reset_password(body: ResetPasswordIn):
    payload = sec.read_reset_token(body.token)
    if not payload:
        raise HTTPException(400, "This password reset link is invalid or has expired.")
    user = await users().find_one({"_id": payload["sub"], "role": {"$in": ["coach", "admin"]}})
    if not user or user.get("status") != "active":
        raise HTTPException(400, "This password reset link is invalid or has expired.")
    if sec.password_fingerprint(user.get("password_hash", "")) != payload.get("fp"):
        raise HTTPException(400, "This password reset link has already been used.")
    await users().update_one(
        {"_id": user["_id"]},
        {"$set": {"password_hash": sec.hash_password(body.new_password), "must_change_password": False}},
    )
    return {"ok": True}


class PasswordChange(BaseModel):
    current: str
    new: str = Field(..., min_length=10, max_length=200)


@router.post("/me/password")
async def change_password(body: PasswordChange, user: dict = Depends(require("coach", "admin"))):
    demo.guard(user["_id"])
    if not sec.verify_password(body.current, user.get("password_hash", "")):
        raise HTTPException(401, "Current password is wrong.")
    await users().update_one(
        {"_id": user["_id"]},
        {"$set": {"password_hash": sec.hash_password(body.new), "must_change_password": False}},
    )
    return {"status": "ok"}


@router.get("/me")
async def me(user: dict = Depends(current_user)):
    return public_user(user)


# ─── Progress ───
class ProgressEvent(BaseModel):
    lesson_id: str
    track: Track
    status: Literal["in_progress", "completed"]
    fail: bool = False

    @field_validator("lesson_id")
    @classmethod
    def valid_id(cls, v: str) -> str:
        if not LESSON_ID_RE.match(v):
            raise ValueError("invalid lesson id")
        return v


def public_progress(p: dict) -> dict:
    return {
        "lesson_id": p["lesson_id"],
        "track": p["track"],
        "status": p["status"],
        "fail_count": p.get("fail_count", 0),
        "updated_at": p.get("updated_at"),
        "completed_at": p.get("completed_at"),
    }


@router.get("/me/progress")
async def my_progress(user: dict = Depends(require("student"))):
    return [public_progress(p) async for p in progress().find({"user_id": user["_id"]})]


@router.post("/me/progress")
async def record_progress(ev: ProgressEvent, user: dict = Depends(require("student"))):
    key = {"user_id": user["_id"], "lesson_id": ev.lesson_id}
    existing = await progress().find_one(key)
    t = now()
    update: dict = {"$set": {"track": ev.track, "updated_at": t}, "$setOnInsert": {"started_at": t}}
    # A completed lesson stays completed when revisited.
    if ev.status == "completed":
        update["$set"].update({"status": "completed", "completed_at": t})
    elif not existing or existing.get("status") != "completed":
        update["$set"]["status"] = "in_progress"
    if ev.fail:
        update["$inc"] = {"fail_count": 1}
    elif not existing:
        update["$setOnInsert"]["fail_count"] = 0
    await progress().update_one(key, update, upsert=True)
    return public_progress(await progress().find_one(key))


# ─── Coach tools (admins can act on any country) ───
def scope_country(user: dict, requested: str | None) -> str:
    if user["role"] == "admin":
        if not requested or not re.fullmatch(r"[A-Za-z]{2}", requested):
            raise HTTPException(422, "country_code is required.")
        return requested.upper()
    return user["country_code"]


async def student_in_scope(user: dict, student_id: str) -> dict:
    student = await users().find_one({"_id": student_id, "role": "student"})
    if not student or (user["role"] == "coach" and student.get("country_code") != user["country_code"]):
        raise HTTPException(404, "Student not found.")
    return student


@router.get("/coach/students")
async def list_students(country: str | None = None, user: dict = Depends(require("coach", "admin"))):
    cc = scope_country(user, country)
    students = [s async for s in users().find({"role": "student", "country_code": cc})]
    ids = [s["_id"] for s in students]
    summary: dict[str, dict] = {
        i: {"completed": 0, "in_progress": 0, "fails": 0, "last_activity": None, "practice_score": 0, "contests_taken": 0}
        for i in ids
    }
    async for p in progress().find({"user_id": {"$in": ids}}):
        s = summary[p["user_id"]]
        s["completed" if p["status"] == "completed" else "in_progress"] += 1
        s["fails"] += p.get("fail_count", 0)
        if p.get("updated_at") and (not s["last_activity"] or p["updated_at"] > s["last_activity"]):
            s["last_activity"] = p["updated_at"]
    async for sc in _DB.db["problem_scores"].find({"user_id": {"$in": ids}}):
        summary[sc["user_id"]]["practice_score"] += int(sc.get("score") or 0)
    async for cp in _DB.db["contest_participations"].find({"user_id": {"$in": ids}}):
        summary[cp["user_id"]]["contests_taken"] += 1
    out = []
    for s in students:
        out.append({**public_user(s), "created_at": s.get("created_at"), "activated_at": s.get("activated_at"),
                    "code_hint": s.get("code_hint"), "progress": summary[s["_id"]]})
    out.sort(key=lambda s: ((s["full_name"] or "~").lower(), s["id"]))
    return out


@router.get("/coach/students/{student_id}/progress")
async def student_progress(student_id: str, user: dict = Depends(require("coach", "admin"))):
    student = await student_in_scope(user, student_id)
    return [public_progress(p) async for p in progress().find({"user_id": student["_id"]})]


@router.get("/coach/students/{student_id}/overview")
async def student_overview(student_id: str, user: dict = Depends(require("coach", "admin"))):
    student = await student_in_scope(user, student_id)
    uid = student["_id"]
    lessons = [public_progress(p) async for p in progress().find({"user_id": uid})]
    scores = [
        {"problem_id": s["problem_id"], "score": s.get("score", 0), "max_score": s.get("max_score", 100), "updated_at": s.get("updated_at")}
        async for s in _DB.db["problem_scores"].find({"user_id": uid})
    ]
    parts = [p async for p in _DB.db["contest_participations"].find({"user_id": uid})]
    contest_docs = {c["_id"]: c async for c in _DB.db["contests"].find({"_id": {"$in": [p["contest_id"] for p in parts]}})}
    contests_out = []
    for p in parts:
        cid = p["contest_id"]
        c = contest_docs.get(cid)
        best: dict[str, int] = {}
        async for sub in _DB.db["submissions"].find({"user_id": uid, "contest_id": cid, "status": "done"}):
            best[sub["problem_id"]] = max(best.get(sub["problem_id"], 0), int(sub.get("score") or 0))
        contests_out.append({
            "contest_id": cid,
            "title": (c or {}).get("title", {"en": cid}),
            "started_at": p.get("started_at"),
            "total": sum(best.values()),
        })
    return {"student": public_user(student), "lessons": lessons, "problem_scores": scores, "contests": contests_out}


class CodeBatch(BaseModel):
    track: Track
    count: int = Field(default=1, ge=1, le=50)
    names: list[str] = Field(default_factory=list, max_length=50)
    emails: list[str] = Field(default_factory=list, max_length=50)
    cohort: str | None = Field(default=None, max_length=80)
    country_code: str | None = None


async def _new_code(country: str) -> tuple[str, str]:
    for _ in range(5):
        code = sec.generate_code(country)
        h = sec.hash_code(code)
        if not await users().find_one({"code_hash": h}):
            return code, h
    raise HTTPException(500, "Could not generate a unique code.")


def _clean_email(raw: str | None) -> str | None:
    v = (raw or "").strip().lower()
    return v if v and EMAIL_RE.match(v) else None


@router.post("/coach/codes", status_code=201)
async def create_codes(body: CodeBatch, user: dict = Depends(require("coach", "admin"))):
    cc = scope_country(user, body.country_code)
    names = [" ".join(n.split()) for n in body.names if n.strip()]
    cohort = body.cohort.strip() if body.cohort and body.cohort.strip() else None
    count = max(body.count, len(names), len(body.emails))
    created = []
    for i in range(min(count, 50)):
        code, h = await _new_code(cc)
        email = _clean_email(body.emails[i] if i < len(body.emails) else None)
        full_name = names[i] if i < len(names) else None
        doc = {
            "_id": str(uuid.uuid4()),
            "role": "student",
            "status": "pending",
            "full_name": full_name,
            "email": email,
            "country_code": cc,
            "track": body.track,
            "cohort": cohort,
            "code_hash": h,
            "code_hint": code[-4:],
            "created_at": now(),
            "created_by": user["_id"],
        }
        await users().insert_one(doc)
        mail_res = await mailer.send_student_code_email(email, full_name=full_name, code=code, track=body.track) if email else {"sent": False}
        created.append({
            "id": doc["_id"], "full_name": full_name, "email": email, "track": body.track,
            "cohort": cohort, "code": code, "email_sent": bool(mail_res.get("sent")),
        })
    return created


@router.post("/coach/students/import-csv", status_code=201)
async def import_students_csv(
    file: UploadFile = File(...),
    default_track: str = Form(default="informatics"),
    default_cohort: str = Form(default=""),
    country_code: str = Form(default=""),
    user: dict = Depends(require("coach", "admin")),
):
    if default_track not in ("informatics", "ai"):
        raise HTTPException(422, "Invalid default_track.")
    cc = scope_country(user, country_code or None)
    raw = await file.read()
    try:
        text = raw.decode("utf-8").lstrip("\ufeff")
    except UnicodeDecodeError:
        raise HTTPException(422, "CSV must be UTF-8 encoded.")
    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise HTTPException(422, "CSV file is empty or missing headers.")
    created = []
    for row in reader:
        if len(created) >= 100:
            break
        norm = {(k or "").strip().lower(): (v or "").strip() for k, v in row.items()}
        name = norm.get("full_name") or norm.get("name") or norm.get("nom") or ""
        if not name:
            continue
        tr = (norm.get("track") or default_track).lower()
        if tr not in ("informatics", "ai"):
            tr = default_track
        coh = norm.get("cohort") or default_cohort.strip() or None
        email = _clean_email(norm.get("email"))
        code, h = await _new_code(cc)
        full_name = " ".join(name.split())
        doc = {
            "_id": str(uuid.uuid4()),
            "role": "student",
            "status": "pending",
            "full_name": full_name,
            "email": email,
            "country_code": cc,
            "track": tr,
            "cohort": coh,
            "code_hash": h,
            "code_hint": code[-4:],
            "created_at": now(),
            "created_by": user["_id"],
        }
        await users().insert_one(doc)
        mail_res = await mailer.send_student_code_email(email, full_name=full_name, code=code, track=tr) if email else {"sent": False}
        created.append({"id": doc["_id"], "full_name": full_name, "email": email, "track": tr, "cohort": coh, "code": code, "email_sent": bool(mail_res.get("sent"))})
    if not created:
        raise HTTPException(422, "No valid student rows found (expected a 'full_name' or 'name' column).")
    return created


@router.get("/coach/students/export-csv")
async def export_students_csv(country: str | None = None, user: dict = Depends(require("coach", "admin"))):
    rows = await list_students(country=country, user=user)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["full_name", "track", "cohort", "status", "completed_lessons", "fails", "practice_score", "contests_taken", "last_activity", "code_hint"])
    for s in rows:
        p = s["progress"]
        w.writerow([
            s.get("full_name") or "",
            s.get("track") or "",
            s.get("cohort") or "",
            s.get("status") or "",
            p["completed"],
            p["fails"],
            p["practice_score"],
            p["contests_taken"],
            p["last_activity"].isoformat() if p.get("last_activity") else "",
            s.get("code_hint") or "",
        ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="students.csv"'},
    )


@router.post("/coach/students/{student_id}/reset-code")
async def reset_code(student_id: str, user: dict = Depends(require("coach", "admin"))):
    student = await student_in_scope(user, student_id)
    demo.guard(student["_id"])
    code, h = await _new_code(student["country_code"])
    await users().update_one({"_id": student["_id"]}, {"$set": {"code_hash": h, "code_hint": code[-4:]}})
    email = student.get("email")
    mail_res = (
        await mailer.send_student_code_email(email, full_name=student.get("full_name"), code=code, track=student.get("track") or "informatics", is_reset=True)
        if email else {"sent": False}
    )
    return {"id": student["_id"], "code": code, "email_sent": bool(mail_res.get("sent"))}


class StudentPatch(BaseModel):
    status: Literal["active", "disabled"] | None = None
    track: Track | None = None
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    cohort: str | None = Field(default=None, max_length=80)
    email: str | None = Field(default=None, max_length=200)


@router.patch("/coach/students/{student_id}")
async def update_student(student_id: str, body: StudentPatch, user: dict = Depends(require("coach", "admin"))):
    student = await student_in_scope(user, student_id)
    demo.guard(student["_id"])
    changes = body.model_dump(exclude_unset=True)
    if "cohort" in changes:
        changes["cohort"] = (changes["cohort"] or "").strip() or None
    if "email" in changes:
        changes["email"] = _clean_email(changes["email"])
    if changes.get("status") == "active" and not student.get("activated_at"):
        changes["status"] = "pending"  # re-enabling a never-activated code
    if changes:
        await users().update_one({"_id": student["_id"]}, {"$set": changes})
    return public_user({**student, **changes})


@router.delete("/coach/students/{student_id}")
async def delete_student(student_id: str, user: dict = Depends(require("coach", "admin"))):
    student = await student_in_scope(user, student_id)
    demo.guard(student["_id"])
    if student.get("status") != "pending":
        raise HTTPException(409, "Only unactivated (pending) student codes can be deleted. Disable active students instead.")
    await users().delete_one({"_id": student["_id"]})
    return {"deleted": student["_id"]}


# ─── Admin: coaches ───
def _clean_optional_url(v: str | None, *, allow_handle: bool = False) -> str | None:
    if v is None:
        return None
    s = v.strip()
    if not s:
        return None
    low = s.lower()
    if low.startswith(("http://", "https://")) or (not allow_handle and s.startswith("/")):
        return s
    if allow_handle and "://" not in s and not low.startswith("javascript:"):
        return s
    raise ValueError("must be an http(s) URL")


def _clean_optional_text(v: str | None) -> str | None:
    if v is None:
        return None
    s = v.strip()
    return s or None


class CoachCreate(BaseModel):
    email: str = Field(..., max_length=200)
    full_name: str = Field(..., min_length=2, max_length=120)
    country_code: str = Field(..., min_length=2, max_length=2)
    role: Literal["coach", "admin"] = "coach"
    avatar_url: str | None = Field(default=None, max_length=500)
    phone: str | None = Field(default=None, max_length=40)
    discord_url: str | None = Field(default=None, max_length=300)

    @field_validator("email")
    @classmethod
    def valid_email(cls, v: str) -> str:
        v = v.strip().lower()
        if not EMAIL_RE.match(v):
            raise ValueError("invalid email address")
        return v

    @field_validator("avatar_url")
    @classmethod
    def valid_avatar(cls, v: str | None) -> str | None:
        return _clean_optional_url(v, allow_handle=False)

    @field_validator("phone")
    @classmethod
    def valid_phone(cls, v: str | None) -> str | None:
        return _clean_optional_text(v)

    @field_validator("discord_url")
    @classmethod
    def valid_discord(cls, v: str | None) -> str | None:
        return _clean_optional_url(v, allow_handle=True)


@router.get("/admin/staff")
async def list_staff(_: dict = Depends(require("admin"))):
    out = [public_user(u) async for u in users().find({"role": {"$in": ["coach", "admin"]}})]
    out.sort(key=lambda u: (u["country_code"] or "", u["full_name"] or ""))
    return out


@router.post("/admin/staff", status_code=201)
async def create_staff(body: CoachCreate, admin: dict = Depends(require("admin"))):
    if await users().find_one({"email": body.email}):
        raise HTTPException(409, "An account with this email already exists.")
    temp = secrets.token_urlsafe(9)
    doc = {
        "_id": str(uuid.uuid4()),
        "role": body.role,
        "status": "active",
        "email": body.email,
        "full_name": body.full_name.strip(),
        "country_code": body.country_code.upper(),
        "avatar_url": body.avatar_url,
        "phone": body.phone,
        "discord_url": body.discord_url,
        "password_hash": sec.hash_password(temp),
        "must_change_password": True,
        "created_at": now(),
        "created_by": admin["_id"],
    }
    await users().insert_one(doc)
    mail_res = await mailer.send_staff_welcome_email(
        body.email, full_name=body.full_name, role=body.role, country_code=body.country_code.upper(), temporary_password=temp,
    )
    return {**public_user(doc), "temporary_password": temp, "email_sent": bool(mail_res.get("sent"))}


class TestEmailIn(BaseModel):
    to: str = Field(default="root@wafricanio.org", max_length=200)
    code: str = Field(default="ML-TEST-2027", max_length=64)


@router.post("/admin/test-email")
async def admin_test_email(body: TestEmailIn, _: dict = Depends(require("admin"))):
    """Sends a sample HTML confirmation email to verify SMTP/Resend configuration."""
    res = await mailer.send_student_code_email(body.to, full_name="WAIO Admin", code=body.code, track="informatics")
    return res


class StaffPatch(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    email: str | None = Field(default=None, max_length=200)
    country_code: str | None = Field(default=None, min_length=2, max_length=2)
    role: Literal["coach", "admin"] | None = None
    status: Literal["active", "disabled"] | None = None
    avatar_url: str | None = Field(default=None, max_length=500)
    phone: str | None = Field(default=None, max_length=40)
    discord_url: str | None = Field(default=None, max_length=300)

    @field_validator("email")
    @classmethod
    def valid_email(cls, v: str | None) -> str | None:
        if v is None:
            return None
        v = v.strip().lower()
        if not EMAIL_RE.match(v):
            raise ValueError("invalid email address")
        return v

    @field_validator("avatar_url")
    @classmethod
    def valid_avatar(cls, v: str | None) -> str | None:
        return _clean_optional_url(v, allow_handle=False)

    @field_validator("phone")
    @classmethod
    def valid_phone(cls, v: str | None) -> str | None:
        return _clean_optional_text(v)

    @field_validator("discord_url")
    @classmethod
    def valid_discord(cls, v: str | None) -> str | None:
        return _clean_optional_url(v, allow_handle=True)


@router.patch("/admin/staff/{staff_id}")
async def update_staff(staff_id: str, body: StaffPatch, admin: dict = Depends(require("admin"))):
    demo.guard(staff_id)
    existing = await users().find_one({"_id": staff_id, "role": {"$in": ["coach", "admin"]}})
    if not existing:
        raise HTTPException(404, "Account not found.")
    fields = body.model_fields_set
    if staff_id == admin["_id"]:
        if "status" in fields and body.status != existing.get("status"):
            raise HTTPException(400, "You cannot change your own status.")
        if "role" in fields and body.role != existing.get("role"):
            raise HTTPException(400, "You cannot change your own role.")
    updates: dict = {}
    if "full_name" in fields and body.full_name is not None:
        updates["full_name"] = body.full_name.strip()
    if "email" in fields and body.email is not None:
        if body.email != existing.get("email"):
            if await users().find_one({"email": body.email, "_id": {"$ne": staff_id}}):
                raise HTTPException(409, "An account with this email already exists.")
        updates["email"] = body.email
    if "country_code" in fields and body.country_code is not None:
        updates["country_code"] = body.country_code.upper()
    if "role" in fields and body.role is not None:
        updates["role"] = body.role
    if "status" in fields and body.status is not None:
        updates["status"] = body.status
    if "avatar_url" in fields:
        updates["avatar_url"] = body.avatar_url
    if "phone" in fields:
        updates["phone"] = body.phone
    if "discord_url" in fields:
        updates["discord_url"] = body.discord_url
    if updates:
        await users().update_one({"_id": staff_id}, {"$set": updates})
        existing = {**existing, **updates}
    return public_user(existing)


class StaffPasswordReset(BaseModel):
    mode: Literal["link", "set"] = "link"
    new_password: str | None = Field(default=None, min_length=8, max_length=200)


@router.post("/admin/staff/{staff_id}/reset-password")
async def admin_reset_staff_password(staff_id: str, body: StaffPasswordReset, _: dict = Depends(require("admin"))):
    demo.guard(staff_id)
    user = await users().find_one({"_id": staff_id, "role": {"$in": ["coach", "admin"]}})
    if not user:
        raise HTTPException(404, "Account not found.")
    email = (user.get("email") or "").strip().lower()
    has_valid_email = bool(EMAIL_RE.match(email))
    if body.mode == "link":
        if not has_valid_email:
            raise HTTPException(400, "This account does not have a valid email address.")
        tok = sec.issue_reset_token(user["_id"], user.get("password_hash", ""))
        reset_url = f"{mailer.mages_url()}/?reset={tok}"
        mail_res = await mailer.send_password_reset_link_email(
            email, full_name=user.get("full_name") or email, reset_url=reset_url,
        )
        return {"mode": "link", "email": email, "email_sent": bool(mail_res.get("sent")), "reset_url": reset_url}

    temp = body.new_password or secrets.token_urlsafe(9)
    await users().update_one(
        {"_id": staff_id},
        {"$set": {"password_hash": sec.hash_password(temp), "must_change_password": True}},
    )
    mail_res = (
        await mailer.send_password_changed_by_admin_email(
            email, full_name=user.get("full_name") or email, temporary_password=temp,
        )
        if has_valid_email
        else {"sent": False}
    )
    return {"mode": "set", "email": email or None, "temporary_password": temp, "email_sent": bool(mail_res.get("sent"))}


@router.delete("/admin/staff/{staff_id}")
async def delete_staff(staff_id: str, admin: dict = Depends(require("admin"))):
    if staff_id == admin["_id"]:
        raise HTTPException(400, "You cannot delete your own account.")
    demo.guard(staff_id)
    res = await users().delete_one({"_id": staff_id, "role": {"$in": ["coach", "admin"]}})
    if not res.deleted_count:
        raise HTTPException(404, "Account not found.")
    return {"deleted": staff_id}


# ─── Admin: accreditation review ───
def public_accreditation(a: dict) -> dict:
    a = dict(a)
    a["id"] = str(a.pop("_id"))
    return a


@router.get("/admin/accreditation")
async def list_accreditation(
    status_: str | None = Query(default=None, alias="status"), _: dict = Depends(require("admin"))
):
    query = {"status": status_} if status_ else {}
    out = [public_accreditation(a) async for a in accreditations().find(query)]
    out.sort(key=lambda a: a.get("created_at") or datetime.min, reverse=True)
    return out


class AccreditationReview(BaseModel):
    status: Literal["pending", "approved", "rejected"]
    note: str = Field(default="", max_length=2000)


@router.patch("/admin/accreditation/{request_id}")
async def review_accreditation(request_id: str, body: AccreditationReview, admin: dict = Depends(require("admin"))):
    try:
        oid = ObjectId(request_id)
    except InvalidId:
        raise HTTPException(404, "Request not found.")
    res = await accreditations().update_one(
        {"_id": oid},
        {"$set": {"status": body.status, "review_note": body.note, "reviewed_by": admin["_id"], "reviewed_at": now()}},
    )
    if not res.matched_count:
        raise HTTPException(404, "Request not found.")
    return public_accreditation(await accreditations().find_one({"_id": oid}))

"""Mock contests, scoreboards and the practice leaderboard.

A contest has a window [start_at, end_at] and a personal duration: each student
starts when they want inside the window and gets `duration_min` minutes (cut at end_at),
like a virtual participation. Contest submissions go through the normal judge flow
with a contest_id; only the best total per problem counts (WAIO Regulations §8.2).

Admins can manage global/multi-country contests; coaches can manage contests scoped
to their own country using built-in, global, and their country's custom problems.
"""
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator, model_validator

from .medals import medal_cutoffs, medal_for, rank
from .problems import resolve_problems
from .routes import _DB, require, scope_country, users

router = APIRouter(prefix="/api")

# Countries that take part as WAIO members (others are guests for medal cut-offs).
MEMBER_COUNTRIES = {"ML", "SN", "GM", "TG", "BF", "NE", "NG", "GH"}


def contests():
    return _DB.db["contests"]


def participations():
    return _DB.db["contest_participations"]


def submissions():
    return _DB.db["submissions"]


def now() -> datetime:
    return datetime.now(timezone.utc)


def aware(d: datetime | None) -> datetime | None:
    """Mongo returns naive UTC datetimes; make them comparable."""
    return d.replace(tzinfo=timezone.utc) if d is not None and d.tzinfo is None else d


def display_name(u: dict | None) -> str:
    """First name + initial: contestants are minors, full names stay with coaches."""
    parts = ((u or {}).get("full_name") or "?").split()
    return parts[0] if len(parts) == 1 else f"{parts[0]} {parts[-1][0]}."


def phase(c: dict) -> str:
    t = now()
    if t < aware(c["start_at"]):
        return "upcoming"
    if t >= aware(c["end_at"]):
        return "ended"
    return "running"


def visible_to(c: dict, user: dict) -> bool:
    return user["role"] == "admin" or not c.get("countries") or user.get("country_code") in c["countries"]


def public_contest(c: dict, part: dict | None = None) -> dict:
    out = {
        "id": c["_id"],
        "title": c["title"],
        "description": c.get("description", {}),
        "start_at": aware(c["start_at"]),
        "end_at": aware(c["end_at"]),
        "duration_min": c["duration_min"],
        "format": c.get("format", "mock"),
        "countries": c.get("countries", []),
        "scoreboard": c.get("scoreboard", "live"),
        "problem_count": len(c["problems"]),
        "phase": phase(c),
        "created_by": c.get("created_by"),
    }
    if part:
        out["participation"] = {
            "started_at": aware(part["started_at"]),
            "ends_at": aware(part["ends_at"]),
            "active": now() < aware(part["ends_at"]),
        }
    return out


async def get_contest(contest_id: str, user: dict) -> dict:
    c = await contests().find_one({"_id": contest_id})
    if not c or not visible_to(c, user):
        raise HTTPException(404, "Contest not found.")
    return c


async def active_participation(contest_id: str, user: dict) -> dict:
    """Used by the judge router: raises unless the student may submit in this contest now."""
    c = await get_contest(contest_id, user)
    part = await participations().find_one({"contest_id": contest_id, "user_id": user["_id"]})
    if not part or now() >= aware(part["ends_at"]):
        raise HTTPException(403, "Your time for this contest is over.")
    return c


@router.get("/contests")
async def list_contests(user: dict = Depends(require("student", "coach", "admin"))):
    parts = {p["contest_id"]: p async for p in participations().find({"user_id": user["_id"]})}
    out = [public_contest(c, parts.get(c["_id"])) async for c in contests().find({}) if visible_to(c, user)]
    out.sort(key=lambda c: c["start_at"], reverse=True)
    return out


@router.get("/contests/{contest_id}")
async def contest_detail(contest_id: str, user: dict = Depends(require("student", "coach", "admin"))):
    c = await get_contest(contest_id, user)
    part = await participations().find_one({"contest_id": contest_id, "user_id": user["_id"]})
    out = public_contest(c, part)
    # Tasks stay secret until the student has started (staff and finished contests: always visible).
    if part or user["role"] != "student" or out["phase"] == "ended":
        probs = await resolve_problems(_DB.db, user)
        out["problems"] = [{**probs[pid].summary(), "letter": chr(65 + i)} for i, pid in enumerate(c["problems"]) if pid in probs]
    return out


@router.post("/contests/{contest_id}/start")
async def start_contest(contest_id: str, user: dict = Depends(require("student"))):
    c = await get_contest(contest_id, user)
    if phase(c) != "running":
        raise HTTPException(409, "This contest is not open.")
    existing = await participations().find_one({"contest_id": contest_id, "user_id": user["_id"]})
    if existing:
        return public_contest(c, existing)
    t = now()
    part = {
        "_id": str(uuid.uuid4()),
        "contest_id": contest_id,
        "user_id": user["_id"],
        "country_code": user.get("country_code"),
        "started_at": t,
        "ends_at": min(t + timedelta(minutes=c["duration_min"]), aware(c["end_at"])),
    }
    await participations().insert_one(part)
    return public_contest(c, part)


@router.get("/contests/{contest_id}/scoreboard")
async def scoreboard(contest_id: str, user: dict = Depends(require("student", "coach", "admin"))):
    c = await get_contest(contest_id, user)
    if c.get("scoreboard") == "after" and phase(c) != "ended" and user["role"] == "student":
        raise HTTPException(403, "The scoreboard opens when the contest ends.")
    best: dict[tuple[str, str], int] = {}
    async for s in submissions().find({"contest_id": contest_id, "status": "done"}):
        key = (s["user_id"], s["problem_id"])
        best[key] = max(best.get(key, 0), s.get("score") or 0)
    parts = [p async for p in participations().find({"contest_id": contest_id})]
    people = {u["_id"]: u async for u in users().find({"_id": {"$in": [p["user_id"] for p in parts]}})}
    rows = []
    for p in parts:
        scores = [best.get((p["user_id"], pid)) for pid in c["problems"]]
        rows.append({
            "user_id": p["user_id"],
            "name": display_name(people.get(p["user_id"])),
            "country_code": p.get("country_code"),
            "scores": scores,
            "total": sum(x or 0 for x in scores),
            "me": p["user_id"] == user["_id"],
        })
    rows = rank(rows)
    cut = medal_cutoffs([r["total"] for r in rows if r["country_code"] in MEMBER_COUNTRIES])
    for r in rows:
        r["medal"] = medal_for(r["total"], cut)
        if user["role"] == "student" and not r["me"]:
            r.pop("user_id")
    probs = await resolve_problems(_DB.db, {"role": "admin"})
    return {
        "contest": public_contest(c),
        "problems": [
            {"id": pid, "letter": chr(65 + i), "max_score": probs[pid].max_score}
            for i, pid in enumerate(c["problems"]) if pid in probs
        ],
        "cutoffs": cut,
        "rows": rows,
    }


@router.get("/leaderboard")
async def leaderboard(country: str | None = None, user: dict = Depends(require("student", "coach", "admin"))):
    """Practice ranking: sum of each student's best score on every problem."""
    q = {"country_code": country.upper()} if country else {}
    totals: dict[str, dict] = {}
    async for s in _DB.db["problem_scores"].find(q):
        t = totals.setdefault(s["user_id"], {"total": 0, "solved": 0, "country_code": s.get("country_code")})
        t["total"] += s.get("score", 0)
        t["solved"] += 1 if s.get("score", 0) >= s.get("max_score", 100) else 0
    people = {u["_id"]: u async for u in users().find({"_id": {"$in": list(totals)}})}
    rows = [
        {"name": display_name(people.get(uid)), "country_code": t["country_code"], "total": t["total"], "solved": t["solved"], "me": uid == user["_id"]}
        for uid, t in totals.items() if people.get(uid, {}).get("status") != "disabled"
    ]
    probs = await resolve_problems(_DB.db, user)
    return {"max_total": sum(p.max_score for p in probs.values()), "rows": rank(rows)[:200]}


# ─── Admin & Coach Contest Management ───
class ContestIn(BaseModel):
    title: dict[str, str]
    description: dict[str, str] = Field(default_factory=dict)
    problems: list[str] = Field(..., min_length=1, max_length=8)
    start_at: datetime
    end_at: datetime
    duration_min: int = Field(..., ge=5, le=600)
    countries: list[str] = Field(default_factory=list)
    scoreboard: Literal["live", "after"] = "live"
    format: Literal["mock", "paio-day"] = "mock"

    @field_validator("title")
    @classmethod
    def has_en(cls, v: dict) -> dict:
        if not v.get("en", "").strip():
            raise ValueError("an English title is required")
        return v

    @model_validator(mode="after")
    def window(self):
        self.start_at, self.end_at = aware(self.start_at), aware(self.end_at)
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be after start_at")
        self.countries = [c.upper() for c in self.countries]
        return self


async def _validate_problems(problem_ids: list[str], user: dict) -> None:
    probs = await resolve_problems(_DB.db, user)
    unknown = [p for p in problem_ids if p not in probs]
    if unknown:
        raise HTTPException(422, f"Unknown or inaccessible problems: {unknown}")


def _coach_owns_contest(c: dict, user: dict) -> bool:
    if user["role"] == "admin":
        return True
    return c.get("countries") == [user.get("country_code")]


@router.post("/admin/contests", status_code=201)
async def create_contest(body: ContestIn, admin: dict = Depends(require("admin"))):
    await _validate_problems(body.problems, admin)
    doc = {"_id": str(uuid.uuid4()), **body.model_dump(), "created_by": admin["_id"], "created_at": now()}
    await contests().insert_one(doc)
    return public_contest(doc)


@router.put("/admin/contests/{contest_id}")
async def update_contest(contest_id: str, body: ContestIn, admin: dict = Depends(require("admin"))):
    await _validate_problems(body.problems, admin)
    res = await contests().update_one({"_id": contest_id}, {"$set": body.model_dump()})
    if not res.matched_count:
        raise HTTPException(404, "Contest not found.")
    return public_contest(await contests().find_one({"_id": contest_id}))


@router.delete("/admin/contests/{contest_id}")
async def delete_contest(contest_id: str, _: dict = Depends(require("admin"))):
    if await participations().find_one({"contest_id": contest_id}):
        raise HTTPException(409, "Students have already taken part; the contest cannot be deleted.")
    await contests().delete_one({"_id": contest_id})
    return {"deleted": contest_id}


@router.get("/admin/contests/{contest_id}")
async def admin_contest(contest_id: str, _: dict = Depends(require("admin"))):
    c = await contests().find_one({"_id": contest_id})
    if not c:
        raise HTTPException(404, "Contest not found.")
    return {**public_contest(c), "problems": c["problems"]}


@router.post("/coach/contests", status_code=201)
async def coach_create_contest(body: ContestIn, user: dict = Depends(require("coach", "admin"))):
    await _validate_problems(body.problems, user)
    cc = scope_country(user, body.countries[0] if body.countries else None)
    data = body.model_dump()
    data["countries"] = [cc]
    doc = {"_id": str(uuid.uuid4()), **data, "created_by": user["_id"], "created_at": now()}
    await contests().insert_one(doc)
    return public_contest(doc)


@router.put("/coach/contests/{contest_id}")
async def coach_update_contest(contest_id: str, body: ContestIn, user: dict = Depends(require("coach", "admin"))):
    c = await contests().find_one({"_id": contest_id})
    if not c or not _coach_owns_contest(c, user):
        raise HTTPException(404, "Contest not found.")
    await _validate_problems(body.problems, user)
    data = body.model_dump()
    data["countries"] = c["countries"] if user["role"] == "coach" else data["countries"]
    await contests().update_one({"_id": contest_id}, {"$set": data})
    return public_contest(await contests().find_one({"_id": contest_id}))


@router.delete("/coach/contests/{contest_id}")
async def coach_delete_contest(contest_id: str, user: dict = Depends(require("coach", "admin"))):
    c = await contests().find_one({"_id": contest_id})
    if not c or not _coach_owns_contest(c, user):
        raise HTTPException(404, "Contest not found.")
    if await participations().find_one({"contest_id": contest_id}):
        raise HTTPException(409, "Students have already taken part; the contest cannot be deleted.")
    await contests().delete_one({"_id": contest_id})
    return {"deleted": contest_id}

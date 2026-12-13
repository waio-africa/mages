"""Training plans & schedules (Phase / Week / Day), with CSV import/export.

Directly supports the `ioai_planning_moussa.csv` column layout:
  Phase, Week, Day, Completed (Y/N), Practical & Engineering (...), Theory & Mathematics (...), Key Focus Area
plus optional columns: Date / Target Date, Lesson IDs, Problem IDs, Resource IDs.
"""
import csv
import io
import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field

from .routes import _DB, Track, require, scope_country
from .routes_content import Visibility, can_edit_content, can_view_content, resolve_visibility

router = APIRouter(prefix="/api")


def plans_col():
    return _DB.db["training_plans"]


def plan_progress_col():
    return _DB.db["plan_progress"]


def now() -> datetime:
    return datetime.now(timezone.utc)


class PlanItemIn(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:8], max_length=64)
    phase: str = Field(default="", max_length=64)
    week: str = Field(default="", max_length=64)
    day: str = Field(default="", max_length=64)
    target_date: str | None = Field(default=None, max_length=32)
    practical: str = Field(default="", max_length=2000)
    theory: str = Field(default="", max_length=2000)
    focus_area: str = Field(default="", max_length=200)
    lesson_ids: list[str] = Field(default_factory=list, max_length=20)
    problem_ids: list[str] = Field(default_factory=list, max_length=20)
    resource_ids: list[str] = Field(default_factory=list, max_length=20)


class PlanIn(BaseModel):
    title: dict[str, str]
    track: Track
    cohort: str | None = Field(default=None, max_length=80)
    visibility: Visibility = "country"
    country_code: str | None = None
    items: list[PlanItemIn] = Field(default_factory=list, max_length=365)


def public_plan(doc: dict) -> dict:
    return {
        "id": doc["_id"],
        "title": doc["title"],
        "track": doc["track"],
        "cohort": doc.get("cohort"),
        "country_code": doc.get("country_code"),
        "visibility": doc.get("visibility", "country"),
        "source": doc.get("source", "custom"),
        "items": doc.get("items", []),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }


def _col_match(fieldnames: list[str], *prefixes: str) -> str | None:
    for f in fieldnames:
        low = f.strip().lower()
        for p in prefixes:
            if low == p or low.startswith(p):
                return f
    return None


def parse_planning_csv(text: str) -> list[dict]:
    """Parses a training plan CSV (including ioai_planning_moussa.csv) into PlanItem dicts."""
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    if not reader.fieldnames:
        raise ValueError("CSV file is empty or missing headers.")
    fields = [f for f in reader.fieldnames if f is not None]
    c_phase = _col_match(fields, "phase")
    c_week = _col_match(fields, "week", "semaine")
    c_day = _col_match(fields, "day", "jour")
    c_date = _col_match(fields, "target_date", "target date", "date")
    c_prac = _col_match(fields, "practical", "pratique", "engineering")
    c_theo = _col_match(fields, "theory", "théorie", "theorie", "math")
    c_focus = _col_match(fields, "key focus", "focus", "topic", "sujet")
    c_lessons = _col_match(fields, "lesson_ids", "lessons")
    c_problems = _col_match(fields, "problem_ids", "problems")
    c_resources = _col_match(fields, "resource_ids", "resources")

    if not any([c_phase, c_week, c_day, c_prac, c_theo, c_focus]):
        raise ValueError("Could not recognize planning CSV columns (expected Phase/Week/Day/Practical/Theory/Focus).")

    def split_ids(val: str | None) -> list[str]:
        if not val:
            return []
        return [x.strip() for x in val.replace(";", ",").split(",") if x.strip()]

    items: list[dict] = []
    for idx, row in enumerate(reader):
        get = lambda col: (row.get(col) or "").strip() if col else ""
        phase, week, day = get(c_phase), get(c_week), get(c_day)
        prac, theo, focus = get(c_prac), get(c_theo), get(c_focus)
        if not any([phase, week, day, prac, theo, focus]):
            continue
        items.append({
            "id": f"d{idx + 1}",
            "phase": phase,
            "week": week,
            "day": day,
            "target_date": get(c_date) or None,
            "practical": prac,
            "theory": theo,
            "focus_area": focus,
            "lesson_ids": split_ids(get(c_lessons)),
            "problem_ids": split_ids(get(c_problems)),
            "resource_ids": split_ids(get(c_resources)),
        })
    if not items:
        raise ValueError("CSV contains no valid planning rows.")
    return items


def export_planning_csv(items: list[dict]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Phase", "Week", "Day", "Target Date", "Practical & Engineering", "Theory & Mathematics", "Key Focus Area", "Lesson IDs", "Problem IDs"])
    for it in items:
        writer.writerow([
            it.get("phase", ""),
            it.get("week", ""),
            it.get("day", ""),
            it.get("target_date") or "",
            it.get("practical", ""),
            it.get("theory", ""),
            it.get("focus_area", ""),
            ",".join(it.get("lesson_ids", [])),
            ",".join(it.get("problem_ids", [])),
        ])
    return buf.getvalue()


@router.get("/plans")
async def list_plans(track: Track | None = None, user: dict = Depends(require("student", "coach", "admin"))):
    q: dict = {"track": track} if track else {}
    out = []
    async for doc in plans_col().find(q):
        if not can_view_content(doc, user):
            continue
        if user["role"] == "student":
            if user.get("track") and doc.get("track") != user["track"]:
                continue
            if doc.get("cohort") and doc.get("cohort") != user.get("cohort"):
                continue
        out.append(public_plan(doc))
    out.sort(key=lambda p: p.get("updated_at") or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
    return out


@router.post("/coach/plans", status_code=201)
async def create_plan(body: PlanIn, user: dict = Depends(require("coach", "admin"))):
    if not (body.title.get("en", "").strip() or body.title.get("fr", "").strip()):
        raise HTTPException(422, "Plan title (en or fr) is required.")
    cc = scope_country(user, body.country_code) if (user["role"] == "coach" or body.country_code) else None
    t = now()
    doc = {
        "_id": str(uuid.uuid4()),
        "title": body.title,
        "track": body.track,
        "cohort": body.cohort.strip() if body.cohort else None,
        "country_code": cc,
        "visibility": resolve_visibility(body.visibility, user),
        "source": "custom",
        "items": [it.model_dump() for it in body.items],
        "created_by": user["_id"],
        "created_at": t,
        "updated_at": t,
    }
    await plans_col().insert_one(doc)
    return public_plan(doc)


@router.put("/coach/plans/{plan_id}")
async def update_plan(plan_id: str, body: PlanIn, user: dict = Depends(require("coach", "admin"))):
    doc = await plans_col().find_one({"_id": plan_id})
    if not doc or not can_edit_content(doc, user):
        raise HTTPException(404, "Training plan not found.")
    changes = {
        "title": body.title,
        "track": body.track,
        "cohort": body.cohort.strip() if body.cohort else None,
        "visibility": resolve_visibility(body.visibility, user),
        "items": [it.model_dump() for it in body.items],
        "updated_at": now(),
    }
    await plans_col().update_one({"_id": plan_id}, {"$set": changes})
    return public_plan({**doc, **changes})


@router.delete("/coach/plans/{plan_id}")
async def delete_plan(plan_id: str, user: dict = Depends(require("coach", "admin"))):
    doc = await plans_col().find_one({"_id": plan_id})
    if not doc or not can_edit_content(doc, user):
        raise HTTPException(404, "Training plan not found.")
    await plans_col().delete_one({"_id": plan_id})
    await plan_progress_col().delete_many({"plan_id": plan_id})
    return {"deleted": plan_id}


@router.post("/coach/plans/import-csv", status_code=201)
async def import_plan_csv(
    file: UploadFile = File(...),
    title_en: str = Form(...),
    title_fr: str = Form(default=""),
    track: str = Form(default="ai"),
    cohort: str = Form(default=""),
    visibility: str = Form(default="country"),
    country_code: str = Form(default=""),
    user: dict = Depends(require("coach", "admin")),
):
    if track not in ("informatics", "ai"):
        raise HTTPException(422, "Invalid track.")
    if visibility not in ("country", "pending_global", "global"):
        raise HTTPException(422, "Invalid visibility.")
    raw = await file.read()
    try:
        items = parse_planning_csv(raw.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as e:
        raise HTTPException(422, str(e))
    cc = scope_country(user, country_code or None) if (user["role"] == "coach" or country_code) else None
    t = now()
    doc = {
        "_id": str(uuid.uuid4()),
        "title": {"en": title_en.strip(), "fr": (title_fr or title_en).strip()},
        "track": track,
        "cohort": cohort.strip() or None,
        "country_code": cc,
        "visibility": resolve_visibility(visibility, user),  # type: ignore[arg-type]
        "source": "custom",
        "items": items,
        "created_by": user["_id"],
        "created_at": t,
        "updated_at": t,
    }
    await plans_col().insert_one(doc)
    return public_plan(doc)


@router.get("/coach/plans/{plan_id}/export-csv")
async def export_plan(plan_id: str, user: dict = Depends(require("coach", "admin"))):
    doc = await plans_col().find_one({"_id": plan_id})
    if not doc or not can_view_content(doc, user):
        raise HTTPException(404, "Training plan not found.")
    csv_text = export_planning_csv(doc.get("items", []))
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="plan-{plan_id[:8]}.csv"'},
    )


# ─── Student plan completion check-offs ───
class PlanCheckIn(BaseModel):
    completed: bool = True


@router.get("/me/plan-progress/{plan_id}")
async def get_plan_progress(plan_id: str, user: dict = Depends(require("student"))):
    done = [
        d["item_id"]
        async for d in plan_progress_col().find({"user_id": user["_id"], "plan_id": plan_id, "completed": True})
    ]
    return {"plan_id": plan_id, "completed_ids": done}


@router.post("/me/plan-progress/{plan_id}/{item_id}")
async def set_plan_progress(plan_id: str, item_id: str, body: PlanCheckIn, user: dict = Depends(require("student"))):
    plan = await plans_col().find_one({"_id": plan_id})
    if not plan or not can_view_content(plan, user):
        raise HTTPException(404, "Training plan not found.")
    await plan_progress_col().update_one(
        {"user_id": user["_id"], "plan_id": plan_id, "item_id": item_id},
        {"$set": {"completed": body.completed, "updated_at": now()}},
        upsert=True,
    )
    return {"plan_id": plan_id, "item_id": item_id, "completed": body.completed}

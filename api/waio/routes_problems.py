"""Coach & admin custom practice problem CRUD + ZIP upload.

Supports both Informatics ('code') and AI / IOAI ('prediction') problems.
"""
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field, field_validator

from . import storage
from .grading import SUPPORTED_METRICS
from .problems import PROBLEM_ID_RE, Problem, Subtask, TestCase, all_problems, parse_problem_files
from .routes import _DB, require, scope_country
from .routes_content import Visibility, can_edit_content, resolve_visibility

router = APIRouter(prefix="/api")


def custom_problems():
    return _DB.db["custom_problems"]


def now() -> datetime:
    return datetime.now(timezone.utc)


class TestCaseIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=64)
    input: str = Field(default="")
    output: str = Field(default="")


class SubtaskIn(BaseModel):
    points: int = Field(..., ge=0, le=1000)
    group: str = Field(default="tests", min_length=1, max_length=64)
    samples: bool = False
    description: dict[str, str] = Field(default_factory=dict)
    tests: list[TestCaseIn] = Field(..., min_length=1)


class ProblemIn(BaseModel):
    id: str = Field(..., min_length=2, max_length=64)
    title: dict[str, str]
    difficulty: int = Field(default=1, ge=1, le=5)
    tags: list[str] = Field(default_factory=list, max_length=12)
    lesson: str | None = Field(default=None, max_length=64)
    time_limit_ms: int = Field(default=1000, ge=100, le=15000)
    memory_mb: int = Field(default=256, ge=32, le=2048)
    statements: dict[str, str]
    kind: Literal["code", "prediction"] = "code"
    visibility: Visibility = "country"
    country_code: str | None = None
    # Code problem subtasks
    subtasks: list[SubtaskIn] = Field(default_factory=list)
    # Prediction problem fields
    dataset_url: str | None = Field(default=None, max_length=2000)
    colab_url: str | None = Field(default=None, max_length=2000)
    kaggle_url: str | None = Field(default=None, max_length=2000)
    metric: str = "accuracy"
    id_column: str = Field(default="id", max_length=64)
    target_column: str = Field(default="prediction", max_length=64)
    positive_label: str = Field(default="1", max_length=64)
    baseline: float | None = None
    target: float = 0.0
    sample_submission: str = ""
    ground_truth_csv: str = ""
    prediction_max_score: int = Field(default=100, ge=1, le=1000)

    @field_validator("id")
    @classmethod
    def valid_id(cls, v: str) -> str:
        v = v.strip().lower()
        if not PROBLEM_ID_RE.match(v):
            raise ValueError("Invalid problem id (lowercase letters, digits, hyphens).")
        return v

    @field_validator("title")
    @classmethod
    def valid_title(cls, v: dict[str, str]) -> dict[str, str]:
        if not v.get("en", "").strip():
            raise ValueError("title.en is required.")
        return v

    @field_validator("statements")
    @classmethod
    def valid_statements(cls, v: dict[str, str]) -> dict[str, str]:
        if not v.get("en", "").strip():
            raise ValueError("statements.en is required.")
        return v


def _build_problem(body: ProblemIn, user: dict, country_code: str | None) -> Problem:
    if body.kind == "code" and not body.subtasks:
        raise HTTPException(422, "At least one subtask with test cases is required for code problems.")
    if body.kind == "prediction":
        if body.metric.lower() not in SUPPORTED_METRICS:
            raise HTTPException(422, f"Unsupported metric '{body.metric}'.")
        if not body.ground_truth_csv.strip():
            raise HTTPException(422, "ground_truth_csv is required for prediction problems.")

    subtasks = [
        Subtask(
            points=s.points,
            group=s.group,
            samples=s.samples,
            description=s.description,
            tests=[TestCase(t.name, t.input, t.output) for t in s.tests],
        )
        for s in body.subtasks
    ]
    return Problem(
        id=body.id,
        title=body.title,
        difficulty=body.difficulty,
        tags=body.tags,
        lesson=body.lesson,
        time_limit_ms=body.time_limit_ms,
        memory_mb=body.memory_mb,
        statements=body.statements,
        subtasks=subtasks,
        kind=body.kind,
        source="custom",
        country_code=country_code,
        visibility=resolve_visibility(body.visibility, user),
        dataset_url=body.dataset_url,
        colab_url=body.colab_url,
        kaggle_url=body.kaggle_url,
        metric=body.metric.lower(),
        id_column=body.id_column,
        target_column=body.target_column,
        positive_label=body.positive_label,
        baseline=body.baseline,
        target=body.target,
        sample_submission=body.sample_submission,
        ground_truth_csv=body.ground_truth_csv,
        prediction_max_score=body.prediction_max_score,
    )


@router.get("/coach/problems")
async def list_editable_problems(user: dict = Depends(require("coach", "admin"))):
    out = []
    async for doc in custom_problems().find({}):
        if can_edit_content(doc, user):
            out.append(Problem.from_doc(doc).summary())
    out.sort(key=lambda p: p["id"])
    return out


@router.get("/coach/problems/{problem_id}")
async def get_editable_problem(problem_id: str, user: dict = Depends(require("coach", "admin"))):
    doc = await custom_problems().find_one({"_id": problem_id})
    if not doc or not can_edit_content(doc, user):
        raise HTTPException(404, "Custom problem not found.")
    return {**doc, "id": doc["_id"]}


@router.post("/coach/problems", status_code=201)
async def create_problem(body: ProblemIn, user: dict = Depends(require("coach", "admin"))):
    if body.id in all_problems() or await custom_problems().find_one({"_id": body.id}):
        raise HTTPException(409, "A problem with this id already exists.")
    cc = scope_country(user, body.country_code) if (user["role"] == "coach" or body.country_code) else None
    prob = _build_problem(body, user, cc)
    t = now()
    doc = {**prob.to_doc(), "created_by": user["_id"], "created_at": t, "updated_at": t}
    await custom_problems().insert_one(doc)
    return prob.public()


@router.put("/coach/problems/{problem_id}")
async def update_problem(problem_id: str, body: ProblemIn, user: dict = Depends(require("coach", "admin"))):
    existing = await custom_problems().find_one({"_id": problem_id})
    if not existing or not can_edit_content(existing, user):
        raise HTTPException(404, "Custom problem not found.")
    body.id = problem_id
    prob = _build_problem(body, user, existing.get("country_code"))
    doc = {**prob.to_doc(), "updated_at": now()}
    await custom_problems().update_one({"_id": problem_id}, {"$set": doc})
    return prob.public()


@router.post("/coach/problems/upload-zip", status_code=201)
async def upload_problem_zip(
    file: UploadFile = File(...),
    visibility: str = Form(default="country"),
    country_code: str = Form(default=""),
    user: dict = Depends(require("coach", "admin")),
):
    if visibility not in ("country", "pending_global", "global"):
        raise HTTPException(422, "Invalid visibility.")
    raw = await file.read()
    limit = storage.max_upload_bytes()
    if not raw:
        raise HTTPException(422, "Uploaded ZIP is empty.")
    if len(raw) > limit:
        raise HTTPException(413, f"ZIP exceeds maximum upload size ({limit // (1024 * 1024)} MB).")
    try:
        files = storage.read_zip_safe(raw)
        cc = scope_country(user, country_code or None) if (user["role"] == "coach" or country_code) else None
        prob = parse_problem_files(
            files,
            source="custom",
            country_code=cc,
            visibility=resolve_visibility(visibility, user),  # type: ignore[arg-type]
        )
    except (storage.StorageError, ValueError, UnicodeDecodeError) as e:
        raise HTTPException(422, str(e))

    if prob.id in all_problems():
        raise HTTPException(409, "Cannot overwrite a built-in problem id.")
    existing = await custom_problems().find_one({"_id": prob.id})
    if existing and not can_edit_content(existing, user):
        raise HTTPException(409, "A problem with this id already exists.")

    t = now()
    doc = {**prob.to_doc(), "created_by": user["_id"], "updated_at": t}
    if existing:
        await custom_problems().update_one({"_id": prob.id}, {"$set": doc})
    else:
        doc["created_at"] = t
        await custom_problems().insert_one(doc)
    return prob.public()


@router.delete("/coach/problems/{problem_id}")
async def delete_problem(problem_id: str, user: dict = Depends(require("coach", "admin"))):
    doc = await custom_problems().find_one({"_id": problem_id})
    if not doc or not can_edit_content(doc, user):
        raise HTTPException(404, "Custom problem not found.")
    if await _DB.db["submissions"].find_one({"problem_id": problem_id}):
        raise HTTPException(409, "Students have already submitted to this problem; it cannot be deleted.")
    if await _DB.db["contests"].find_one({"problems": problem_id}):
        raise HTTPException(409, "This problem is used in an existing contest.")
    await custom_problems().delete_one({"_id": problem_id})
    return {"deleted": problem_id}

"""Practice problems and graded submissions (Informatics code + AI predictions).

Code flow:
  - WAIO_JUDGE_BACKEND=judge0 (default):
      POST /api/submissions        -> Judge0 batch
      GET  /api/submissions/{id}   -> collects results & scores subtasks
  - WAIO_JUDGE_BACKEND=github_actions ($0 Docker runner in private repo):
      POST /api/submissions                    -> dispatches workflow_dispatch(submission_id)
      GET  /api/submissions/{id}/grade-bundle  -> HMAC-signed runner fetches code + tests
      POST /api/submissions/{id}/callback      -> HMAC-signed runner posts scored verdicts

Prediction flow (AI / IOAI):
  POST /api/submissions/prediction -> grades CSV/JSON against hidden ground_truth.csv in pure Python
"""
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field

from . import gha_grader, grading, judge as j, storage
from .problems import Problem, resolve_problem, resolve_problems
from .routes import _DB, require
from .routes_contest import active_participation

router = APIRouter(prefix="/api")
judge_client = j.Judge0()

MAX_CODE_BYTES = 64 * 1024
MAX_PER_HOUR = 60


def submissions():
    return _DB.db["submissions"]


def best_scores():
    return _DB.db["problem_scores"]


def now() -> datetime:
    return datetime.now(timezone.utc)


async def get_problem_for(problem_id: str, user: dict) -> Problem:
    p = await resolve_problem(_DB.db, problem_id, user)
    if not p:
        raise HTTPException(404, "Problem not found.")
    return p


@router.get("/problems")
async def list_problems(user: dict = Depends(require("student", "coach", "admin"))):
    best = {}
    async for s in best_scores().find({"user_id": user["_id"]}):
        best[s["problem_id"]] = s["score"]
    probs = await resolve_problems(_DB.db, user)
    return [{**p.summary(), "best_score": best.get(p.id)} for p in probs.values()]


@router.get("/problems/{problem_id}")
async def problem_detail(problem_id: str, user: dict = Depends(require("student", "coach", "admin"))):
    return (await get_problem_for(problem_id, user)).public()


class SubmissionIn(BaseModel):
    problem_id: str = Field(..., max_length=64)
    language: Literal["cpp", "python"]
    code: str = Field(..., min_length=1)
    contest_id: str | None = Field(default=None, max_length=64)


def public_submission(s: dict, with_code: bool = False) -> dict:
    out = {
        "id": s["_id"],
        "problem_id": s["problem_id"],
        "contest_id": s.get("contest_id"),
        "kind": s.get("kind", "code"),
        "backend": s.get("backend", "judge0"),
        "language": s.get("language"),
        "status": s["status"],
        "verdict": s.get("verdict"),
        "score": s.get("score"),
        "max_score": s.get("max_score"),
        "created_at": s["created_at"],
        "compile_output": s.get("compile_output", ""),
        "error": s.get("error"),
        "subtasks": s.get("subtasks", []),
        "tests": [
            {k: t.get(k) for k in ("subtask", "name", "verdict", "time_ms", "memory_kb", "sample", "stdout")}
            for t in s.get("tests", [])
        ],
    }
    if s.get("kind") == "prediction":
        out.update({
            "metric": s.get("metric"),
            "metric_value": s.get("metric_value"),
            "public_score": s.get("public_score"),
            "rows_evaluated": s.get("rows_evaluated"),
            "message": s.get("message", ""),
        })
    if with_code and "code" in s:
        out["code"] = s["code"]
    return out


async def _check_rate_limits(user: dict) -> None:
    if await submissions().find_one({"user_id": user["_id"], "status": "judging", "created_at": {"$gt": now() - timedelta(minutes=2)}}):
        raise HTTPException(429, "Wait for your previous submission to finish.")
    if await submissions().count_documents({"user_id": user["_id"], "created_at": {"$gt": now() - timedelta(hours=1)}}) >= MAX_PER_HOUR:
        raise HTTPException(429, "Too many submissions this hour. Take a break and re-read the problem!")


@router.post("/submissions", status_code=201)
async def create_submission(body: SubmissionIn, user: dict = Depends(require("student"))):
    problem = await get_problem_for(body.problem_id, user)
    if problem.kind != "code":
        raise HTTPException(400, "This is a prediction problem; upload a CSV/JSON file instead.")
    if body.contest_id:
        contest = await active_participation(body.contest_id, user)
        if problem.id not in contest["problems"]:
            raise HTTPException(404, "This problem is not part of the contest.")
    if len(body.code.encode()) > MAX_CODE_BYTES:
        raise HTTPException(413, "Code is too long (64 KB maximum).")
    await _check_rate_limits(user)

    tests = [(si, st, t) for si, st in enumerate(problem.subtasks) for t in st.tests]
    backend = gha_grader.judge_backend()
    sub_id = str(uuid.uuid4())

    if backend == "github_actions":
        doc = {
            "_id": sub_id,
            "user_id": user["_id"],
            "country_code": user.get("country_code"),
            "problem_id": problem.id,
            "contest_id": body.contest_id,
            "kind": "code",
            "backend": "github_actions",
            "language": body.language,
            "code": body.code,
            "status": "judging",
            "created_at": now(),
            "max_score": problem.max_score,
            "tests": [{"subtask": si, "name": t.name, "verdict": "PENDING", "sample": st.samples} for si, st, t in tests],
        }
        await submissions().insert_one(doc)
        try:
            await gha_grader.dispatch_github_grader(sub_id)
        except gha_grader.GraderUnavailable:
            await submissions().delete_one({"_id": sub_id})
            raise HTTPException(503, "The judge is not available right now. Please try again later.")
        return {"id": sub_id}

    runs = [j.RunSpec(body.code, body.language, t.input, problem.time_limit_ms, problem.memory_mb) for _, _, t in tests]
    try:
        tokens = await judge_client.submit(runs)
    except j.JudgeUnavailable:
        raise HTTPException(503, "The judge is not available right now. Please try again later.")

    doc = {
        "_id": sub_id,
        "user_id": user["_id"],
        "country_code": user.get("country_code"),
        "problem_id": problem.id,
        "contest_id": body.contest_id,
        "kind": "code",
        "backend": "judge0",
        "language": body.language,
        "code": body.code,
        "status": "judging",
        "created_at": now(),
        "max_score": problem.max_score,
        "tests": [
            {"subtask": si, "name": t.name, "token": tok, "verdict": "PENDING", "sample": st.samples}
            for (si, st, t), tok in zip(tests, tokens)
        ],
    }
    await submissions().insert_one(doc)
    return {"id": sub_id}


@router.post("/submissions/prediction", status_code=201)
async def create_prediction_submission(
    problem_id: str = Form(...),
    contest_id: str = Form(default=""),
    file: UploadFile = File(...),
    user: dict = Depends(require("student")),
):
    problem = await get_problem_for(problem_id, user)
    if problem.kind != "prediction":
        raise HTTPException(400, "This is a code problem; submit C++ or Python source code.")
    cid = contest_id.strip() or None
    if cid:
        contest = await active_participation(cid, user)
        if problem.id not in contest["problems"]:
            raise HTTPException(404, "This problem is not part of the contest.")
    await _check_rate_limits(user)

    raw = await file.read()
    limit = storage.max_upload_bytes()
    if not raw:
        raise HTTPException(422, "Uploaded prediction file is empty.")
    if len(raw) > limit:
        raise HTTPException(413, f"Prediction file exceeds maximum size ({limit // (1024 * 1024)} MB).")

    spec = grading.PredictionSpec(
        metric=problem.metric,
        id_column=problem.id_column,
        target_column=problem.target_column,
        max_score=problem.max_score,
        positive_label=problem.positive_label,
        baseline=problem.baseline,
        target=problem.target,
    )
    try:
        res = grading.grade_prediction(raw, file.filename or "submission.csv", problem.ground_truth_csv, spec)
    except grading.GradingFormatError as e:
        raise HTTPException(422, str(e))

    t = now()
    doc = {
        "_id": str(uuid.uuid4()),
        "user_id": user["_id"],
        "country_code": user.get("country_code"),
        "problem_id": problem.id,
        "contest_id": cid,
        "kind": "prediction",
        "backend": "python",
        "language": None,
        "status": "done",
        "verdict": res.verdict,
        "score": res.score,
        "max_score": res.max_score,
        "metric": res.metric,
        "metric_value": res.metric_value,
        "public_score": res.public_score,
        "private_score": res.private_score,
        "rows_evaluated": res.rows_evaluated,
        "message": res.message,
        "created_at": t,
        "judged_at": t,
        "subtasks": [],
        "tests": [],
    }
    await submissions().insert_one(doc)
    await best_scores().update_one(
        {"user_id": user["_id"], "problem_id": problem.id},
        {"$max": {"score": res.score}, "$set": {"max_score": res.max_score, "updated_at": t, "country_code": user.get("country_code")}},
        upsert=True,
    )
    return public_submission(doc)


# ─── GitHub Actions Runner HMAC endpoints ───
def _require_bridge_hmac(timestamp: str, signature: str, body: bytes) -> None:
    secret = gha_grader.bridge_secret()
    if not gha_grader.verify_signature(secret, timestamp, signature, body):
        raise HTTPException(401, "Invalid bridge signature.")


@router.get("/submissions/{submission_id}/grade-bundle")
async def get_grade_bundle(
    submission_id: str,
    x_bridge_timestamp: str = Header(default=""),
    x_bridge_signature: str = Header(default=""),
):
    """HMAC-authenticated endpoint for the private GitHub Actions runner to fetch code + tests."""
    _require_bridge_hmac(x_bridge_timestamp, x_bridge_signature, submission_id.encode())
    sub = await submissions().find_one({"_id": submission_id})
    if not sub or sub.get("status") != "judging":
        raise HTTPException(404, "Pending submission not found.")
    # Admin-level lookup so country-scoped problems are always resolvable by the runner.
    problem = await resolve_problem(_DB.db, sub["problem_id"], {"role": "admin"})
    if not problem or problem.kind != "code":
        raise HTTPException(404, "Problem not found.")
    return {
        "id": sub["_id"],
        "problem_id": problem.id,
        "language": sub["language"],
        "code": sub["code"],
        "time_limit_ms": problem.time_limit_ms,
        "memory_mb": problem.memory_mb,
        "subtasks": [
            {
                "points": s.points,
                "samples": s.samples,
                "tests": [{"name": t.name, "input": t.input, "output": t.output} for t in s.tests],
            }
            for s in problem.subtasks
        ],
    }


class RunnerCallbackIn(BaseModel):
    verdict: str
    score: int = Field(..., ge=0)
    compile_output: str = ""
    subtasks: list[dict] = Field(default_factory=list)
    tests: list[dict] = Field(default_factory=list)
    error: str | None = None


@router.post("/submissions/{submission_id}/callback")
async def runner_callback(
    submission_id: str,
    request: Request,
    x_bridge_timestamp: str = Header(default=""),
    x_bridge_signature: str = Header(default=""),
):
    """HMAC-authenticated callback from the private GitHub Actions Docker runner."""
    raw = await request.body()
    _require_bridge_hmac(x_bridge_timestamp, x_bridge_signature, raw)
    sub = await submissions().find_one({"_id": submission_id})
    if not sub:
        raise HTTPException(404, "Submission not found.")
    if sub.get("status") == "done":
        return {"status": "already_done", "id": submission_id}
    body = RunnerCallbackIn.model_validate_json(raw)
    t = now()
    score = min(body.score, int(sub.get("max_score") or 100))
    update = {
        "status": "error" if body.error else "done",
        "verdict": body.verdict,
        "score": score,
        "compile_output": body.compile_output[:5000],
        "subtasks": body.subtasks,
        "tests": body.tests,
        "error": body.error,
        "judged_at": t,
    }
    await submissions().update_one({"_id": submission_id}, {"$set": update})
    if not body.error:
        await best_scores().update_one(
            {"user_id": sub["user_id"], "problem_id": sub["problem_id"]},
            {"$max": {"score": score}, "$set": {"max_score": sub["max_score"], "updated_at": t, "country_code": sub.get("country_code")}},
            upsert=True,
        )
    return {"status": "ok", "id": submission_id, "score": score}


async def refresh(sub: dict) -> dict:
    """Pulls finished results from Judge0 and scores the submission once every test is done."""
    if sub["status"] != "judging":
        return sub
    if sub.get("backend") == "github_actions":
        if datetime.now(timezone.utc) - sub["created_at"].replace(tzinfo=timezone.utc) > timedelta(minutes=10):
            await submissions().update_one({"_id": sub["_id"]}, {"$set": {"status": "error", "error": "judge-timeout"}})
            sub.update(status="error", error="judge-timeout")
        return sub

    problem = await resolve_problem(_DB.db, sub["problem_id"], {"role": "admin"})
    if not problem:
        return sub
    expected = {(si, t.name): t.output for si, st in enumerate(problem.subtasks) for t in st.tests}
    pending = [t for t in sub["tests"] if t["verdict"] == "PENDING"]
    try:
        results = {r["token"]: r for r in await judge_client.fetch([t["token"] for t in pending])}
    except j.JudgeUnavailable:
        if datetime.now(timezone.utc) - sub["created_at"].replace(tzinfo=timezone.utc) > timedelta(minutes=10):
            await submissions().update_one({"_id": sub["_id"]}, {"$set": {"status": "error", "error": "judge-timeout"}})
            sub.update(status="error", error="judge-timeout")
        return sub
    for t in pending:
        r = results.get(t["token"])
        if not r:
            continue
        v = j.verdict_for(r, expected[(t["subtask"], t["name"])])
        if v == "PENDING":
            continue
        t.update(verdict=v, time_ms=r["time_ms"], memory_kb=r["memory_kb"])
        if t.get("sample"):
            t["stdout"] = r["stdout"][:2000]
        if v == "CE" and not sub.get("compile_output"):
            sub["compile_output"] = r["compile_output"][:5000]
        if v == "RE" and t.get("sample") and r["stderr"]:
            t["stdout"] = (t.get("stdout") or "") + r["stderr"][:1000]

    update: dict = {"tests": sub["tests"], "compile_output": sub.get("compile_output", "")}
    if all(t["verdict"] != "PENDING" for t in sub["tests"]):
        subtasks = []
        for si, st in enumerate(problem.subtasks):
            vs = [t["verdict"] for t in sub["tests"] if t["subtask"] == si]
            ok = all(v == "AC" for v in vs)
            subtasks.append({"points": st.points, "earned": st.points if ok else 0, "verdict": j.overall_verdict(vs), "samples": st.samples})
        score = sum(s["earned"] for s in subtasks)
        update.update(status="done", score=score, subtasks=subtasks, verdict=j.overall_verdict([t["verdict"] for t in sub["tests"]]),
                      judged_at=now())
        await best_scores().update_one(
            {"user_id": sub["user_id"], "problem_id": sub["problem_id"]},
            {"$max": {"score": score}, "$set": {"max_score": problem.max_score, "updated_at": now(), "country_code": sub.get("country_code")}},
            upsert=True,
        )
    await submissions().update_one({"_id": sub["_id"]}, {"$set": update})
    sub.update(update)
    return sub


async def visible_submission(submission_id: str, user: dict) -> dict:
    sub = await submissions().find_one({"_id": submission_id})
    if not sub:
        raise HTTPException(404, "Submission not found.")
    if user["role"] == "student" and sub["user_id"] != user["_id"]:
        raise HTTPException(404, "Submission not found.")
    if user["role"] == "coach" and sub.get("country_code") != user.get("country_code"):
        raise HTTPException(404, "Submission not found.")
    return sub


@router.get("/submissions/{submission_id}")
async def get_submission(submission_id: str, user: dict = Depends(require("student", "coach", "admin"))):
    sub = await visible_submission(submission_id, user)
    return public_submission(await refresh(sub), with_code=True)


@router.get("/submissions")
async def my_submissions(problem_id: str | None = None, contest_id: str | None = None, user: dict = Depends(require("student"))):
    q: dict = {"user_id": user["_id"]}
    if problem_id:
        q["problem_id"] = problem_id
    if contest_id:
        q["contest_id"] = contest_id
    subs = [s async for s in submissions().find(q)]
    subs.sort(key=lambda s: s["created_at"], reverse=True)
    return [public_submission(s) for s in subs[:20]]

"""Practice problems: built-in repo problems (api/problems/<id>/) + DB custom/synced problems.

Supports two problem kinds:
  - "code"       : Informatics C++/Python tasks with subtasks and hidden .in/.out tests.
  - "prediction" : AI / IOAI tasks with an optional Hugging Face dataset URL, evaluation
                   metric, and hidden ground_truth.csv graded in pure Python.

Hidden tests and ground_truth.csv NEVER leave the server via public API endpoints.
"""
import json
import re
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Literal

from .grading import SUPPORTED_METRICS

PROBLEMS_DIR = Path(__file__).resolve().parents[1] / "problems"
PROBLEM_ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{1,63}$")


@dataclass
class TestCase:
    name: str
    input: str
    output: str


@dataclass
class Subtask:
    points: int
    group: str
    samples: bool
    description: dict
    tests: list[TestCase] = field(default_factory=list)


@dataclass
class Problem:
    id: str
    title: dict
    difficulty: int
    tags: list[str]
    lesson: str | None
    time_limit_ms: int
    memory_mb: int
    statements: dict
    subtasks: list[Subtask]
    kind: Literal["code", "prediction"] = "code"
    source: Literal["builtin", "custom", "github"] = "builtin"
    country_code: str | None = None
    visibility: str = "global"
    # Prediction-problem fields (only used when kind == "prediction")
    dataset_url: str | None = None
    colab_url: str | None = None
    kaggle_url: str | None = None
    metric: str = "accuracy"
    id_column: str = "id"
    target_column: str = "prediction"
    positive_label: str = "1"
    baseline: float | None = None
    target: float = 0.0
    sample_submission: str = ""
    ground_truth_csv: str = ""
    prediction_max_score: int = 100

    @property
    def max_score(self) -> int:
        if self.kind == "prediction":
            return self.prediction_max_score
        return sum(s.points for s in self.subtasks)

    def summary(self) -> dict:
        return {
            "id": self.id,
            "title": self.title,
            "difficulty": self.difficulty,
            "tags": self.tags,
            "lesson": self.lesson,
            "max_score": self.max_score,
            "kind": self.kind,
            "source": self.source,
            "country_code": self.country_code,
            "visibility": self.visibility,
            **({"dataset_url": self.dataset_url, "colab_url": self.colab_url, "kaggle_url": self.kaggle_url, "metric": self.metric} if self.kind == "prediction" else {}),
        }

    def public(self) -> dict:
        base = {
            **self.summary(),
            "time_limit_ms": self.time_limit_ms,
            "memory_mb": self.memory_mb,
            "statements": self.statements,
            "subtasks": [
                {"points": s.points, "samples": s.samples, "description": s.description, "tests": len(s.tests)}
                for s in self.subtasks
            ],
            "samples": [
                {"input": t.input, "output": t.output}
                for s in self.subtasks if s.samples for t in s.tests
            ],
        }
        if self.kind == "prediction":
            base.update({
                "dataset_url": self.dataset_url,
                "colab_url": self.colab_url,
                "kaggle_url": self.kaggle_url,
                "metric": self.metric,
                "id_column": self.id_column,
                "target_column": self.target_column,
                "sample_submission": self.sample_submission,
            })
        return base

    def to_doc(self) -> dict:
        """Serializes a custom/synced problem for MongoDB storage."""
        return {
            "_id": self.id,
            "title": self.title,
            "difficulty": self.difficulty,
            "tags": self.tags,
            "lesson": self.lesson,
            "time_limit_ms": self.time_limit_ms,
            "memory_mb": self.memory_mb,
            "statements": self.statements,
            "kind": self.kind,
            "source": self.source,
            "country_code": self.country_code,
            "visibility": self.visibility,
            "subtasks": [
                {
                    "points": s.points,
                    "group": s.group,
                    "samples": s.samples,
                    "description": s.description,
                    "tests": [{"name": t.name, "input": t.input, "output": t.output} for t in s.tests],
                }
                for s in self.subtasks
            ],
            "dataset_url": self.dataset_url,
            "colab_url": self.colab_url,
            "kaggle_url": self.kaggle_url,
            "metric": self.metric,
            "id_column": self.id_column,
            "target_column": self.target_column,
            "positive_label": self.positive_label,
            "baseline": self.baseline,
            "target": self.target,
            "sample_submission": self.sample_submission,
            "ground_truth_csv": self.ground_truth_csv,
            "prediction_max_score": self.prediction_max_score,
        }

    @classmethod
    def from_doc(cls, doc: dict) -> "Problem":
        subtasks = [
            Subtask(
                points=int(s.get("points", 0)),
                group=str(s.get("group", f"g{i}")),
                samples=bool(s.get("samples", False)),
                description=s.get("description", {}),
                tests=[TestCase(t["name"], t["input"], t["output"]) for t in s.get("tests", [])],
            )
            for i, s in enumerate(doc.get("subtasks", []))
        ]
        return cls(
            id=doc["_id"],
            title=doc["title"],
            difficulty=int(doc.get("difficulty", 1)),
            tags=list(doc.get("tags", [])),
            lesson=doc.get("lesson"),
            time_limit_ms=int(doc.get("time_limit_ms", 1000)),
            memory_mb=int(doc.get("memory_mb", 256)),
            statements=dict(doc.get("statements", {})),
            subtasks=subtasks,
            kind=doc.get("kind", "code"),
            source=doc.get("source", "custom"),
            country_code=doc.get("country_code"),
            visibility=doc.get("visibility", "country"),
            dataset_url=doc.get("dataset_url"),
            colab_url=doc.get("colab_url"),
            kaggle_url=doc.get("kaggle_url"),
            metric=doc.get("metric", "accuracy"),
            id_column=doc.get("id_column", "id"),
            target_column=doc.get("target_column", "prediction"),
            positive_label=str(doc.get("positive_label", "1")),
            baseline=doc.get("baseline"),
            target=float(doc.get("target", 0.0)),
            sample_submission=doc.get("sample_submission", ""),
            ground_truth_csv=doc.get("ground_truth_csv", ""),
            prediction_max_score=int(doc.get("prediction_max_score", 100)),
        )


def _load(dir_: Path) -> Problem:
    meta = json.loads((dir_ / "problem.json").read_text(encoding="utf-8"))
    statements = {p.stem.split(".")[1]: p.read_text(encoding="utf-8") for p in sorted(dir_.glob("statement.*.md"))}
    subtasks = []
    for s in meta.get("subtasks", []):
        tdir = dir_ / "tests" / s["tests"]
        tests = [
            TestCase(f.stem, f.read_text(encoding="utf-8"), f.with_suffix(".out").read_text(encoding="utf-8"))
            for f in sorted(tdir.glob("*.in"))
        ]
        if not tests:
            raise ValueError(f"{dir_.name}: no tests in {tdir}")
        subtasks.append(Subtask(s["points"], s["tests"], bool(s.get("samples")), s.get("description", {}), tests))
    if "en" not in statements:
        raise ValueError(f"{dir_.name}: statement.en.md is required")
    return Problem(
        meta["id"], meta["title"], meta.get("difficulty", 1), meta.get("tags", []), meta.get("lesson"),
        meta.get("time_limit_ms", 1000), meta.get("memory_mb", 256), statements, subtasks,
    )


def parse_problem_files(
    files: dict[str, bytes],
    *,
    source: Literal["custom", "github"] = "custom",
    country_code: str | None = None,
    visibility: str = "country",
) -> Problem:
    """Parses a problem directory map {rel_path: bytes} (from ZIP upload or GitHub tarball)."""
    # Allow a single wrapping folder inside a ZIP (e.g. my-prob/problem.json).
    if "problem.json" not in files:
        tops = {p.split("/", 1)[0] for p in files if "/" in p}
        if len(tops) == 1:
            prefix = next(iter(tops)) + "/"
            files = {p[len(prefix):]: v for p, v in files.items() if p.startswith(prefix)}
    if "problem.json" not in files:
        raise ValueError("problem.json is required.")
    meta = json.loads(files["problem.json"].decode("utf-8"))
    pid = str(meta.get("id", "")).strip().lower()
    if not PROBLEM_ID_RE.match(pid):
        raise ValueError("Invalid problem id (use lowercase letters, digits, hyphens).")
    title = meta.get("title") or {}
    if not isinstance(title, dict) or not str(title.get("en", "")).strip():
        raise ValueError("title.en is required in problem.json.")

    statements: dict[str, str] = {}
    for rel, raw in sorted(files.items()):
        m = re.fullmatch(r"statement\.(en|fr|pt)\.md", rel)
        if m:
            statements[m.group(1)] = raw.decode("utf-8")
    if "en" not in statements:
        raise ValueError("statement.en.md is required.")

    kind = meta.get("kind", "code")
    if kind not in ("code", "prediction"):
        raise ValueError(f"Unsupported problem kind: {kind}")

    subtasks: list[Subtask] = []
    ground_truth_csv = ""
    sample_submission = ""
    if kind == "code":
        for s in meta.get("subtasks", []):
            grp = s["tests"]
            prefix = f"tests/{grp}/"
            ins = sorted(p for p in files if p.startswith(prefix) and p.endswith(".in"))
            tests = []
            for inp_path in ins:
                out_path = inp_path[:-3] + ".out"
                if out_path not in files:
                    raise ValueError(f"Missing matching .out file for {inp_path}")
                name = Path(inp_path).stem
                tests.append(TestCase(name, files[inp_path].decode("utf-8"), files[out_path].decode("utf-8")))
            if not tests:
                raise ValueError(f"No tests found in {prefix}")
            subtasks.append(Subtask(int(s["points"]), grp, bool(s.get("samples")), s.get("description", {}), tests))
        if not subtasks:
            raise ValueError("At least one subtask with test cases is required for code problems.")
    else:
        metric = str(meta.get("metric", "accuracy")).lower()
        if metric not in SUPPORTED_METRICS:
            raise ValueError(f"Unsupported prediction metric: {metric}")
        if "ground_truth.csv" not in files:
            raise ValueError("ground_truth.csv is required for prediction problems.")
        ground_truth_csv = files["ground_truth.csv"].decode("utf-8")
        if "sample_submission.csv" in files:
            sample_submission = files["sample_submission.csv"].decode("utf-8")

    return Problem(
        id=pid,
        title=title,
        difficulty=int(meta.get("difficulty", 1)),
        tags=list(meta.get("tags", [])),
        lesson=meta.get("lesson"),
        time_limit_ms=int(meta.get("time_limit_ms", 1000)),
        memory_mb=int(meta.get("memory_mb", 256)),
        statements=statements,
        subtasks=subtasks,
        kind=kind,
        source=source,
        country_code=country_code,
        visibility=visibility,
        dataset_url=meta.get("dataset_url"),
        colab_url=meta.get("colab_url"),
        kaggle_url=meta.get("kaggle_url"),
        metric=str(meta.get("metric", "accuracy")).lower(),
        id_column=str(meta.get("id_column", "id")),
        target_column=str(meta.get("target_column", "prediction")),
        positive_label=str(meta.get("positive_label", "1")),
        baseline=meta.get("baseline"),
        target=float(meta.get("target", 0.0)),
        sample_submission=sample_submission,
        ground_truth_csv=ground_truth_csv,
        prediction_max_score=int(meta.get("max_score", 100)),
    )


@lru_cache(maxsize=1)
def all_problems() -> dict[str, Problem]:
    out = {}
    for d in sorted(PROBLEMS_DIR.iterdir()) if PROBLEMS_DIR.exists() else []:
        if (d / "problem.json").exists():
            p = _load(d)
            out[p.id] = p
    return out


def problem_visible(doc: dict, user: dict) -> bool:
    if user.get("role") == "admin":
        return True
    if doc.get("visibility") == "global":
        return True
    return bool(doc.get("country_code") and doc.get("country_code") == user.get("country_code"))


async def resolve_problems(db, user: dict) -> dict[str, Problem]:
    """Merges built-in repo problems with visible MongoDB custom/synced problems."""
    out = dict(all_problems())
    if db is not None:
        async for doc in db["custom_problems"].find({}):
            if problem_visible(doc, user):
                p = Problem.from_doc(doc)
                out[p.id] = p
    return out


async def resolve_problem(db, problem_id: str, user: dict) -> Problem | None:
    if db is not None:
        doc = await db["custom_problems"].find_one({"_id": problem_id})
        if doc:
            return Problem.from_doc(doc) if problem_visible(doc, user) else None
    return all_problems().get(problem_id)

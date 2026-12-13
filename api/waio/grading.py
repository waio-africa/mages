"""Pure-Python AI / IOAI prediction-file grader (stdlib only).

Grades student `submission.csv` or `submission.json` files against hidden
`ground_truth.csv` without requiring numpy/scikit-learn or Judge0.

Supported metrics:
  - accuracy     : fraction of exact label matches -> [0, max_score]
  - exact_match  : whitespace/case-normalized string match -> [0, max_score]
  - f1_binary    : positive-class F1 (positive label defaults to '1') -> [0, max_score]
  - f1_macro     : unweighted mean F1 across all ground-truth classes -> [0, max_score]
  - rmse         : root mean squared error (lower is better; scaled via baseline/target)
  - mae          : mean absolute error (lower is better; scaled via baseline/target)

Optional `split` column in ground_truth.csv ('public' | 'private'):
  computes both public_score and private_score alongside overall score.
"""
import csv
import io
import json
import math
from dataclasses import dataclass

SUPPORTED_METRICS = {"accuracy", "exact_match", "f1_binary", "f1_macro", "rmse", "mae"}


class GradingFormatError(ValueError):
    """Raised when the student's submission file has invalid format/columns/IDs."""


@dataclass
class PredictionSpec:
    metric: str = "accuracy"
    id_column: str = "id"
    target_column: str = "prediction"
    max_score: int = 100
    positive_label: str = "1"
    # For error metrics (rmse/mae): error >= baseline -> 0 pts, error <= target -> max_score.
    baseline: float | None = None
    target: float = 0.0


@dataclass
class GradeResult:
    verdict: str  # "AC" | "WA"
    score: int
    max_score: int
    metric: str
    metric_value: float
    public_score: int | None
    private_score: int | None
    rows_evaluated: int
    message: str


def _parse_csv_rows(text: str, id_col: str, target_col: str, allow_split: bool = False) -> tuple[dict[str, str], dict[str, str]]:
    reader = csv.DictReader(io.StringIO(text.lstrip("\ufeff")))
    if not reader.fieldnames:
        raise GradingFormatError("CSV file is empty or missing a header row.")
    fields = [f.strip() for f in reader.fieldnames if f is not None]
    if id_col not in fields or target_col not in fields:
        raise GradingFormatError(f"Expected columns '{id_col}' and '{target_col}', got {fields}.")
    rows: dict[str, str] = {}
    splits: dict[str, str] = {}
    for line_no, raw in enumerate(reader, start=2):
        clean = {k.strip(): (v.strip() if v is not None else "") for k, v in raw.items() if k is not None}
        rid = clean.get(id_col, "")
        val = clean.get(target_col, "")
        if not rid:
            raise GradingFormatError(f"Empty '{id_col}' on line {line_no}.")
        if rid in rows:
            raise GradingFormatError(f"Duplicate id '{rid}' on line {line_no}.")
        rows[rid] = val
        if allow_split and "split" in clean and clean["split"]:
            splits[rid] = clean["split"].lower()
    if not rows:
        raise GradingFormatError("Submission contains no data rows.")
    return rows, splits


def _parse_submission(raw: bytes, filename: str, id_col: str, target_col: str) -> dict[str, str]:
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as e:
        raise GradingFormatError("Submission must be UTF-8 encoded text (CSV or JSON).") from e
    if filename.lower().endswith(".json"):
        try:
            parsed = json.loads(text)
        except json.JSONDecodeError as e:
            raise GradingFormatError(f"Invalid JSON: {e.msg}") from e
        if isinstance(parsed, dict):
            return {str(k).strip(): str(v).strip() for k, v in parsed.items()}
        if isinstance(parsed, list):
            rows: dict[str, str] = {}
            for i, item in enumerate(parsed):
                if not isinstance(item, dict) or id_col not in item or target_col not in item:
                    raise GradingFormatError(f"JSON item {i} must contain '{id_col}' and '{target_col}'.")
                rid = str(item[id_col]).strip()
                if rid in rows:
                    raise GradingFormatError(f"Duplicate id '{rid}' in JSON submission.")
                rows[rid] = str(item[target_col]).strip()
            if not rows:
                raise GradingFormatError("JSON submission is empty.")
            return rows
        raise GradingFormatError("JSON submission must be an object or array of objects.")
    rows, _ = _parse_csv_rows(text, id_col, target_col, allow_split=False)
    return rows


def _to_float(val: str, ctx: str) -> float:
    try:
        x = float(val)
    except ValueError as e:
        raise GradingFormatError(f"Non-numeric value '{val}' for {ctx}.") from e
    if not math.isfinite(x):
        raise GradingFormatError(f"Non-finite numeric value '{val}' for {ctx}.")
    return x


def _f1_for_label(y_true: list[str], y_pred: list[str], label: str) -> float:
    tp = sum(1 for t, p in zip(y_true, y_pred) if t == label and p == label)
    fp = sum(1 for t, p in zip(y_true, y_pred) if t != label and p == label)
    fn = sum(1 for t, p in zip(y_true, y_pred) if t == label and p != label)
    denom = 2 * tp + fp + fn
    return (2.0 * tp / denom) if denom else 0.0


def _compute_metric(y_true: list[str], y_pred: list[str], spec: PredictionSpec) -> tuple[float, int]:
    metric = spec.metric.lower()
    if metric not in SUPPORTED_METRICS:
        raise ValueError(f"Unsupported metric: {metric}")
    n = len(y_true)
    if n == 0:
        return 0.0, 0

    if metric == "accuracy":
        val = sum(1 for t, p in zip(y_true, y_pred) if t == p) / n
        return val, round(val * spec.max_score)

    if metric == "exact_match":
        norm = lambda s: " ".join(s.lower().split())
        val = sum(1 for t, p in zip(y_true, y_pred) if norm(t) == norm(p)) / n
        return val, round(val * spec.max_score)

    if metric == "f1_binary":
        val = _f1_for_label(y_true, y_pred, spec.positive_label)
        return val, round(val * spec.max_score)

    if metric == "f1_macro":
        labels = sorted(set(y_true))
        val = sum(_f1_for_label(y_true, y_pred, lbl) for lbl in labels) / max(len(labels), 1)
        return val, round(val * spec.max_score)

    # Regression metrics: rmse / mae
    yt = [_to_float(t, "ground truth") for t in y_true]
    yp = [_to_float(p, "prediction") for p in y_pred]
    if metric == "rmse":
        err = math.sqrt(sum((a - b) ** 2 for a, b in zip(yt, yp)) / n)
    else:
        err = sum(abs(a - b) for a, b in zip(yt, yp)) / n

    if spec.baseline is not None and spec.baseline > spec.target:
        ratio = max(0.0, min(1.0, (spec.baseline - err) / (spec.baseline - spec.target)))
    else:
        # Smooth fallback when no baseline is configured: 1 / (1 + err)
        ratio = 1.0 / (1.0 + max(0.0, err))
    return err, round(ratio * spec.max_score)


def grade_prediction(submission_bytes: bytes, filename: str, ground_truth_csv: str, spec: PredictionSpec) -> GradeResult:
    """Validates and grades a prediction file against ground_truth_csv."""
    truth, splits = _parse_csv_rows(ground_truth_csv, spec.id_column, spec.target_column, allow_split=True)
    preds = _parse_submission(submission_bytes, filename, spec.id_column, spec.target_column)

    missing = [rid for rid in truth if rid not in preds]
    if missing:
        sample = ", ".join(missing[:5])
        raise GradingFormatError(f"Missing {len(missing)} required id(s), e.g. {sample}.")
    extra = [rid for rid in preds if rid not in truth]
    if extra:
        sample = ", ".join(extra[:5])
        raise GradingFormatError(f"Found {len(extra)} unknown id(s), e.g. {sample}.")

    ids = list(truth.keys())
    y_true = [truth[i] for i in ids]
    y_pred = [preds[i] for i in ids]
    metric_val, score = _compute_metric(y_true, y_pred, spec)

    pub_score: int | None = None
    priv_score: int | None = None
    if splits:
        pub_ids = [i for i in ids if splits.get(i) == "public"]
        priv_ids = [i for i in ids if splits.get(i) == "private"]
        if pub_ids:
            _, pub_score = _compute_metric([truth[i] for i in pub_ids], [preds[i] for i in pub_ids], spec)
        if priv_ids:
            _, priv_score = _compute_metric([truth[i] for i in priv_ids], [preds[i] for i in priv_ids], spec)

    verdict = "AC" if score >= spec.max_score else "WA"
    return GradeResult(
        verdict=verdict,
        score=score,
        max_score=spec.max_score,
        metric=spec.metric,
        metric_value=round(metric_val, 6),
        public_score=pub_score,
        private_score=priv_score,
        rows_evaluated=len(ids),
        message=f"{spec.metric}={metric_val:.4f} ({score}/{spec.max_score})",
    )

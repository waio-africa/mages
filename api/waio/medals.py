"""Medal cut-offs — WAIO Regulations §9 (same rules as PAIO §10).

  Gold:   highest score such that at least 1/12 of member-country contestants get gold
  Silver: highest score such that at least 1/4 get gold or silver
  Bronze: highest score such that at least 1/2 get a medal
Guest-country contestants are not counted when computing the cut-offs (§9.6) but
receive the award matching their score. A score of 0 never earns a medal (local rule
for mock contests: the regulations are silent on zero scores).
"""
import math


def cutoff(scores_desc: list[float], fraction: float) -> float | None:
    """Highest score s such that at least ceil(n * fraction) contestants score ≥ s."""
    n = len(scores_desc)
    if n == 0:
        return None
    k = max(1, math.ceil(n * fraction))
    return scores_desc[k - 1]


def medal_cutoffs(counted_scores: list[float]) -> dict:
    s = sorted(counted_scores, reverse=True)
    return {"gold": cutoff(s, 1 / 12), "silver": cutoff(s, 1 / 4), "bronze": cutoff(s, 1 / 2)}


def medal_for(score: float, cutoffs: dict) -> str | None:
    if score <= 0:
        return None
    for medal in ("gold", "silver", "bronze"):
        c = cutoffs.get(medal)
        if c is not None and score >= c:
            return medal
    return None


def rank(rows: list[dict], key: str = "total") -> list[dict]:
    """Competition ranking (1, 2, 2, 4): equal scores share a rank."""
    rows = sorted(rows, key=lambda r: -r[key])
    prev, place = None, 0
    for i, r in enumerate(rows, 1):
        if r[key] != prev:
            place, prev = i, r[key]
        r["rank"] = place
    return rows

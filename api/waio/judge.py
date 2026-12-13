"""Judge0 client (self-hosted Judge0 CE, or the hosted RapidAPI edition).

Environment
  JUDGE0_URL            e.g. http://judge.wafricanio.org:2358   (required to grade)
  JUDGE0_AUTH_TOKEN     sent as X-Auth-Token (matches AUTHN_TOKEN in judge0.conf)
  JUDGE0_RAPIDAPI_KEY   alternative: hosted Judge0 on RapidAPI
  JUDGE0_LANG_CPP       language id for C++ (default 54 = GCC 9.2.0 in Judge0 CE 1.13)
  JUDGE0_LANG_PYTHON    language id for Python 3 (default 71 = Python 3.8.1)
  JUDGE_PY_TIME_FACTOR  time-limit multiplier for Python (default 2.0)

We never send expected_output: Judge0 only runs the program, and the score is
computed here with a whitespace-insensitive comparison (see outputs_match).
"""
import base64
import os
from dataclasses import dataclass

import httpx

LANGUAGES = {
    "cpp": int(os.getenv("JUDGE0_LANG_CPP", "54")),
    "python": int(os.getenv("JUDGE0_LANG_PYTHON", "71")),
}
PY_TIME_FACTOR = float(os.getenv("JUDGE_PY_TIME_FACTOR", "2.0"))

# Judge0 status ids → our verdicts (before output comparison).
FINISHED_OK = 3  # program ran and exited normally ("Accepted" in Judge0 terms)
STATUS_VERDICT = {
    4: "WA",  # only if expected_output was sent; kept for completeness
    5: "TLE",
    6: "CE",
    7: "RE", 8: "RE", 9: "RE", 10: "RE", 11: "RE", 12: "RE",
    13: "IE", 14: "IE",
}
PENDING = {1, 2}


# Judge0's default MAX_SUBMISSION_BATCH_SIZE is 20 (and fixed on the hosted edition).
BATCH_SIZE = 20


def _chunks(items: list, size: int | None = None):
    size = size or BATCH_SIZE
    for i in range(0, len(items), size):
        yield items[i:i + size]


class JudgeUnavailable(Exception):
    pass


@dataclass
class RunSpec:
    source: str
    language: str
    stdin: str
    time_limit_ms: int
    memory_mb: int


def _b64(s: str) -> str:
    return base64.b64encode(s.encode()).decode()


def _unb64(s: str | None) -> str:
    return base64.b64decode(s).decode(errors="replace") if s else ""


class Judge0:
    def __init__(self, url: str | None = None, transport: httpx.AsyncBaseTransport | None = None):
        self.url = (url or os.getenv("JUDGE0_URL", "")).rstrip("/")
        self.transport = transport
        self.headers = {"Content-Type": "application/json"}
        if token := os.getenv("JUDGE0_AUTH_TOKEN"):
            self.headers["X-Auth-Token"] = token
        if key := os.getenv("JUDGE0_RAPIDAPI_KEY"):
            self.headers["X-RapidAPI-Key"] = key
            self.headers["X-RapidAPI-Host"] = httpx.URL(self.url).host

    @property
    def configured(self) -> bool:
        return bool(self.url)

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(base_url=self.url, headers=self.headers, timeout=20, transport=self.transport)

    async def submit(self, runs: list[RunSpec]) -> list[str]:
        if not self.configured:
            raise JudgeUnavailable("JUDGE0_URL is not set")
        subs = []
        for r in runs:
            factor = PY_TIME_FACTOR if r.language == "python" else 1.0
            subs.append({
                "source_code": _b64(r.source),
                "language_id": LANGUAGES[r.language],
                "stdin": _b64(r.stdin),
                "cpu_time_limit": round(r.time_limit_ms / 1000 * factor, 3),
                "wall_time_limit": round(r.time_limit_ms / 1000 * factor * 3, 3),
                "memory_limit": r.memory_mb * 1024,
            })
        tokens: list[str] = []
        try:
            async with self._client() as c:
                for chunk in _chunks(subs):
                    res = await c.post("/submissions/batch", params={"base64_encoded": "true"}, json={"submissions": chunk})
                    res.raise_for_status()
                    got = [x.get("token") for x in res.json()]
                    if not all(got):
                        raise JudgeUnavailable(f"Judge0 rejected the batch: {res.text[:300]}")
                    tokens += got
        except httpx.HTTPError as e:
            raise JudgeUnavailable(str(e)) from e
        return tokens

    async def fetch(self, tokens: list[str]) -> list[dict]:
        """Returns [{token, status_id, time_ms, memory_kb, stdout, stderr, compile_output}]."""
        if not tokens:
            return []
        fields = "token,status,time,memory,stdout,stderr,compile_output"
        raw: list[dict] = []
        try:
            async with self._client() as c:
                for chunk in _chunks(tokens):
                    res = await c.get("/submissions/batch", params={"tokens": ",".join(chunk), "base64_encoded": "true", "fields": fields})
                    res.raise_for_status()
                    raw += res.json().get("submissions", [])
        except httpx.HTTPError as e:
            raise JudgeUnavailable(str(e)) from e
        out = []
        for s in raw:
            if not s:
                continue
            out.append({
                "token": s["token"],
                "status_id": (s.get("status") or {}).get("id", 13),
                "time_ms": round(float(s.get("time") or 0) * 1000),
                "memory_kb": int(s.get("memory") or 0),
                "stdout": _unb64(s.get("stdout")),
                "stderr": _unb64(s.get("stderr")),
                "compile_output": _unb64(s.get("compile_output")),
            })
        return out


def outputs_match(actual: str, expected: str) -> bool:
    """Token-wise comparison: ignores spaces, tabs, line endings and trailing newlines."""
    return actual.split() == expected.split()


def verdict_for(result: dict, expected: str) -> str:
    sid = result["status_id"]
    if sid in PENDING:
        return "PENDING"
    if sid == FINISHED_OK:
        return "AC" if outputs_match(result["stdout"], expected) else "WA"
    return STATUS_VERDICT.get(sid, "IE")


# Shown when several tests fail: the most informative verdict wins.
VERDICT_PRIORITY = ["CE", "IE", "RE", "TLE", "WA", "AC"]


def overall_verdict(verdicts: list[str]) -> str:
    for v in VERDICT_PRIORITY:
        if v in verdicts:
            return v
    return "AC"

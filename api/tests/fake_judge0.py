"""A stand-in for Judge0's batch API that runs code locally (g++ / python3).

TESTING ONLY — there is no sandbox. Used by the pytest suite (as an httpx
transport) and by local end-to-end tests.
"""
import base64
import hashlib
import json
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

import httpx

CPP, PY = 54, 71
_compiled: dict[str, Path | str] = {}
_tmp = Path(tempfile.mkdtemp(prefix="fake-judge0-"))


def _b(s: str | None) -> str:
    return base64.b64decode(s).decode() if s else ""


def _e(s: str) -> str | None:
    return base64.b64encode(s.encode()).decode() if s else None


def _compile(source: str) -> Path | str:
    key = hashlib.sha256(source.encode()).hexdigest()
    if key not in _compiled:
        src, exe = _tmp / f"{key}.cpp", _tmp / key
        src.write_text(source)
        r = subprocess.run(["g++", "-O2", "-std=c++17", "-o", str(exe), str(src)], capture_output=True, text=True)
        _compiled[key] = exe if r.returncode == 0 else r.stderr
    return _compiled[key]


def execute(sub: dict) -> dict:
    source, stdin, lang = _b(sub["source_code"]), _b(sub.get("stdin")), sub["language_id"]
    limit = float(sub.get("cpu_time_limit") or 2)
    if lang == CPP:
        exe = _compile(source)
        if isinstance(exe, str):
            return {"status": {"id": 6}, "compile_output": _e(exe)}
        cmd = [str(exe)]
    else:
        cmd = [sys.executable, "-c", source]
    t0 = time.perf_counter()
    try:
        r = subprocess.run(cmd, input=stdin, capture_output=True, text=True, timeout=limit)
    except subprocess.TimeoutExpired:
        return {"status": {"id": 5}, "time": str(limit)}
    elapsed = time.perf_counter() - t0
    status = 3 if r.returncode == 0 else 11
    return {"status": {"id": status}, "time": f"{elapsed:.3f}", "memory": 1024, "stdout": _e(r.stdout), "stderr": _e(r.stderr)}


class FakeJudge0:
    """httpx transport implementing POST/GET /submissions/batch."""

    def __init__(self):
        self.results: dict[str, dict] = {}
        self.calls = 0

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.calls += 1
        if request.method == "POST" and request.url.path == "/submissions/batch":
            out = []
            for sub in json.loads(request.content)["submissions"]:
                token = uuid.uuid4().hex
                self.results[token] = {"token": token, **execute(sub)}
                out.append({"token": token})
            return httpx.Response(201, json=out)
        if request.method == "GET" and request.url.path == "/submissions/batch":
            tokens = request.url.params["tokens"].split(",")
            return httpx.Response(200, json={"submissions": [self.results.get(t) for t in tokens]})
        return httpx.Response(404)

    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.handler)

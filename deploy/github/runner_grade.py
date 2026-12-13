#!/usr/bin/env python3
"""Ephemeral Docker-isolated grader for GitHub Actions (WAIO_JUDGE_BACKEND=github_actions).

Security invariants:
  - Runs in a PRIVATE GitHub repo.
  - Fetches code & hidden test cases via HMAC-signed GET /api/submissions/{id}/grade-bundle.
  - Compiles & executes student code inside `docker run --rm --network=none --read-only
    --memory=<mb>m --cpus=1 --pids-limit=64 --tmpfs /tmp:rw,noexec,nosuid,size=64m`
    with ZERO secrets and ZERO expected outputs mounted inside the container.
  - Compares outputs on the host runner and posts HMAC-signed results to
    POST /api/submissions/{id}/callback.
"""
import hashlib
import hmac
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

VERDICT_PRIORITY = ["CE", "IE", "RE", "TLE", "WA", "AC"]


def sign(secret: str, ts: str, body: bytes) -> str:
    return hmac.new(secret.encode(), ts.encode() + b"." + body, hashlib.sha256).hexdigest()


def overall(verdicts: list[str]) -> str:
    for v in VERDICT_PRIORITY:
        if v in verdicts:
            return v
    return "AC"


def fetch_bundle(base_url: str, secret: str, submission_id: str) -> dict:
    ts = str(int(time.time()))
    sig = sign(secret, ts, submission_id.encode())
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/api/submissions/{submission_id}/grade-bundle",
        headers={"X-Bridge-Timestamp": ts, "X-Bridge-Signature": sig},
    )
    with urllib.request.urlopen(req, timeout=30) as res:
        return json.loads(res.read().decode("utf-8"))


def post_callback(base_url: str, secret: str, submission_id: str, payload: dict) -> None:
    raw = json.dumps(payload).encode("utf-8")
    ts = str(int(time.time()))
    sig = sign(secret, ts, raw)
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/api/submissions/{submission_id}/callback",
        data=raw,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Bridge-Timestamp": ts,
            "X-Bridge-Signature": sig,
        },
    )
    with urllib.request.urlopen(req, timeout=30) as res:
        res.read()


def grade_bundle(bundle: dict) -> dict:
    lang = bundle["language"]
    code = bundle["code"]
    tl_sec = max(1.0, (bundle.get("time_limit_ms", 1000) / 1000.0) * (2.0 if lang == "python" else 1.0))
    mem_mb = int(bundle.get("memory_mb", 256))
    work = tempfile.mkdtemp(prefix="waio-grade-")
    try:
        compile_output = ""
        image = "gcc:13" if lang == "cpp" else "python:3.12-slim"
        if lang == "cpp":
            src = os.path.join(work, "main.cpp")
            with open(src, "w", encoding="utf-8") as f:
                f.write(code)
            comp = subprocess.run(
                [
                    "docker", "run", "--rm", "--network=none", "--cpus=1", "--memory=512m", "--pids-limit=64",
                    "-v", f"{work}:/work:rw", "-w", "/work", image,
                    "g++", "-O2", "-std=gnu++17", "main.cpp", "-o", "main",
                ],
                capture_output=True, text=True, timeout=30,
            )
            if comp.returncode != 0:
                compile_output = (comp.stderr or comp.stdout)[:5000]
                tests_out = []
                subtasks_out = []
                for si, st in enumerate(bundle["subtasks"]):
                    subtasks_out.append({"points": st["points"], "earned": 0, "verdict": "CE", "samples": st["samples"]})
                    for t in st["tests"]:
                        tests_out.append({"subtask": si, "name": t["name"], "verdict": "CE", "sample": st["samples"]})
                return {"verdict": "CE", "score": 0, "compile_output": compile_output, "subtasks": subtasks_out, "tests": tests_out}
            run_cmd = ["./main"]
        else:
            src = os.path.join(work, "main.py")
            with open(src, "w", encoding="utf-8") as f:
                f.write(code)
            run_cmd = ["python3", "-I", "main.py"]

        tests_out = []
        subtasks_out = []
        for si, st in enumerate(bundle["subtasks"]):
            vs = []
            for t in st["tests"]:
                t0 = time.monotonic()
                try:
                    proc = subprocess.run(
                        [
                            "docker", "run", "--rm", "-i", "--network=none", "--read-only",
                            f"--memory={mem_mb}m", "--cpus=1", "--pids-limit=64",
                            "--tmpfs", "/tmp:rw,noexec,nosuid,size=64m",
                            "-v", f"{work}:/work:ro", "-w", "/work", image,
                            *run_cmd,
                        ],
                        input=t["input"], capture_output=True, text=True, timeout=tl_sec + 1.0,
                    )
                    elapsed_ms = round((time.monotonic() - t0) * 1000)
                    if proc.returncode != 0:
                        verdict = "RE"
                    elif proc.stdout.split() == t["output"].split():
                        verdict = "AC"
                    else:
                        verdict = "WA"
                    entry = {"subtask": si, "name": t["name"], "verdict": verdict, "time_ms": elapsed_ms, "sample": st["samples"]}
                    if st["samples"]:
                        entry["stdout"] = (proc.stdout + (proc.stderr if verdict == "RE" else ""))[:2000]
                except subprocess.TimeoutExpired:
                    verdict = "TLE"
                    entry = {"subtask": si, "name": t["name"], "verdict": "TLE", "time_ms": int(tl_sec * 1000), "sample": st["samples"]}
                vs.append(verdict)
                tests_out.append(entry)
            ok = all(v == "AC" for v in vs)
            subtasks_out.append({"points": st["points"], "earned": st["points"] if ok else 0, "verdict": overall(vs), "samples": st["samples"]})

        score = sum(s["earned"] for s in subtasks_out)
        return {
            "verdict": overall([t["verdict"] for t in tests_out]),
            "score": score,
            "compile_output": compile_output,
            "subtasks": subtasks_out,
            "tests": tests_out,
        }
    finally:
        shutil.rmtree(work, ignore_errors=True)


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit("Usage: runner_grade.py <submission_id>")
    sub_id = sys.argv[1]
    base_url = os.environ["MAGES_URL"]
    secret = os.environ["WAIO_BRIDGE_SECRET"]
    bundle = fetch_bundle(base_url, secret, sub_id)
    result = grade_bundle(bundle)
    post_callback(base_url, secret, sub_id, result)


if __name__ == "__main__":
    main()

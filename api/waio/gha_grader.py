"""Pluggable GitHub Actions Docker grader client and HMAC authentication.

When WAIO_JUDGE_BACKEND=github_actions, Mages dispatches an ephemeral workflow
in a private repository (`GITHUB_GRADER_REPO`) passing ONLY `submission_id`.
The runner calls back with HMAC-signed requests (`X-Bridge-Timestamp` and
`X-Bridge-Signature`) using `WAIO_BRIDGE_SECRET`.
"""
import hashlib
import hmac
import os
import time

import httpx


class GraderUnavailable(Exception):
    pass


def bridge_secret() -> str:
    return os.getenv("WAIO_BRIDGE_SECRET", "")


def judge_backend() -> str:
    return os.getenv("WAIO_JUDGE_BACKEND", "judge0").strip().lower()


def sign_payload(secret: str, timestamp: str, body: bytes) -> str:
    msg = timestamp.encode() + b"." + body
    return hmac.new(secret.encode(), msg, hashlib.sha256).hexdigest()


def verify_signature(secret: str, timestamp: str, signature: str, body: bytes, max_skew_sec: int = 60) -> bool:
    if not secret or not timestamp or not signature:
        return False
    try:
        ts = int(timestamp)
    except ValueError:
        return False
    if abs(int(time.time()) - ts) > max_skew_sec:
        return False
    expected = sign_payload(secret, timestamp, body)
    return hmac.compare_digest(expected, signature.strip().lower())


async def dispatch_github_grader(
    submission_id: str,
    *,
    repo: str | None = None,
    workflow: str | None = None,
    ref: str | None = None,
    token: str | None = None,
    transport: httpx.AsyncBaseTransport | None = None,
) -> None:
    """Triggers workflow_dispatch on the private grader repo with only submission_id."""
    repo = (repo or os.getenv("GITHUB_GRADER_REPO", "")).strip()
    workflow = (workflow or os.getenv("GITHUB_GRADER_WORKFLOW", "grade-submission.yml")).strip()
    ref = (ref or os.getenv("GITHUB_GRADER_REF", "main")).strip()
    token = (token or os.getenv("GITHUB_TOKEN", "")).strip()
    if not repo or not token:
        raise GraderUnavailable("GITHUB_GRADER_REPO and GITHUB_TOKEN must be configured for github_actions grading.")

    url = f"https://api.github.com/repos/{repo}/actions/workflows/{workflow}/dispatches"
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    try:
        async with httpx.AsyncClient(timeout=15, transport=transport) as client:
            res = await client.post(url, headers=headers, json={"ref": ref, "inputs": {"submission_id": submission_id}})
            if res.status_code not in (200, 201, 204):
                raise GraderUnavailable(f"GitHub Actions dispatch failed ({res.status_code}): {res.text[:200]}")
    except httpx.HTTPError as e:
        raise GraderUnavailable(str(e)) from e

"""GitHub repository content synchronization engine (stateless HTTPS Tarball API).

Expected repository layout:
  global/                                   (optional; admin sources only)
    lessons/<track>/<id>.<lang>.md
    problems/<id>/{problem.json,statement.<lang>.md,tests/...,ground_truth.csv}
    resources/{manifest.json, <files>}
    plans/<track>-<slug>.csv
  countries/<CC>/                           (country-scoped)
    lessons/...  problems/...  resources/...  plans/...

A single-country repo may also place lessons/, problems/, resources/, plans/
directly at the repo root (bound to the source's `country_code`).
"""
import hashlib
import hmac
import json
import os
import posixpath
import re
from datetime import datetime, timezone

import httpx

from . import storage
from .problems import all_problems, parse_problem_files
from .routes_planning import parse_planning_csv

LESSON_PATH_RE = re.compile(r"^lessons/(informatics|ai)/([a-z0-9][a-z0-9-]{0,63})\.(en|fr|pt)\.md$")
PLAN_PATH_RE = re.compile(r"^plans/(informatics|ai)-([a-z0-9][a-z0-9-]{0,63})\.csv$")


def verify_github_webhook(secret: str, signature_header: str, body: bytes) -> bool:
    if not secret or not signature_header.startswith("sha256="):
        return False
    expected = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature_header.strip().lower())


def _parse_frontmatter(md: str) -> dict[str, str]:
    m = re.match(r"^---\n([\s\S]*?)\n---\n?", md.replace("\r\n", "\n"))
    if not m:
        return {}
    out: dict[str, str] = {}
    for line in m.group(1).split("\n"):
        if ":" in line:
            k, v = line.split(":", 1)
            out[k.strip()] = v.strip()
    return out


async def fetch_github_tarball(
    repo: str,
    branch: str,
    token: str = "",
    transport: httpx.AsyncBaseTransport | None = None,
) -> tuple[bytes, str]:
    """Downloads repo tarball via GitHub REST API. Returns (tarball_bytes, commit_sha)."""
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    async with httpx.AsyncClient(timeout=30, follow_redirects=True, transport=transport) as client:
        commit_sha = ""
        try:
            ref_res = await client.get(f"https://api.github.com/repos/{repo}/commits/{branch}", headers=headers)
            if ref_res.status_code == 200:
                commit_sha = str(ref_res.json().get("sha", ""))[:12]
        except httpx.HTTPError:
            pass
        res = await client.get(f"https://api.github.com/repos/{repo}/tarball/{branch}", headers=headers)
        res.raise_for_status()
        return res.content, commit_sha


def _split_scopes(files: dict[str, bytes], source: dict) -> list[tuple[str | None, str, dict[str, bytes], str]]:
    """Partitions repo files into (country_code, visibility, subfiles_map, path_prefix) tuples."""
    scope = source.get("scope", "country")
    default_cc = source.get("country_code")
    groups: dict[tuple[str | None, str, str], dict[str, bytes]] = {}

    for path, raw in files.items():
        parts = path.split("/")
        if parts[0] == "global" and len(parts) > 1:
            if scope != "global":
                continue  # country-scoped sources cannot publish global content
            key = (None, "global", "global/")
            groups.setdefault(key, {})["/".join(parts[1:])] = raw
        elif parts[0] == "countries" and len(parts) > 2 and re.fullmatch(r"[A-Za-z]{2}", parts[1]):
            cc = parts[1].upper()
            if scope == "country" and default_cc and cc != default_cc:
                continue  # country source may only sync its own country
            key = (cc, "country", f"countries/{parts[1]}/")
            groups.setdefault(key, {})["/".join(parts[2:])] = raw
        elif parts[0] in ("lessons", "problems", "resources", "plans"):
            vis = "global" if scope == "global" else "country"
            cc = None if scope == "global" else default_cc
            key = (cc, vis, "")
            groups.setdefault(key, {})[path] = raw

    return [(cc, vis, sub, prefix) for (cc, vis, prefix), sub in groups.items()]


async def sync_source(
    db,
    source: dict,
    *,
    tarball_bytes: bytes | None = None,
    commit_sha: str = "",
    transport: httpx.AsyncBaseTransport | None = None,
) -> dict:
    """Syncs a GitHub repository snapshot into MongoDB collections for `source`."""
    sid = source["_id"]
    repo = source["repo"]
    branch = source.get("branch", "main")
    token_env = source.get("token_env") or "GITHUB_TOKEN"
    token = os.getenv(token_env, "")

    if tarball_bytes is None:
        tarball_bytes, commit_sha = await fetch_github_tarball(repo, branch, token=token, transport=transport)

    files = storage.read_tar_safe(tarball_bytes, strip_top_dir=True)
    now_ts = datetime.now(timezone.utc)

    seen_lessons: set[str] = set()
    seen_problems: set[str] = set()
    seen_resources: set[str] = set()
    seen_plans: set[str] = set()
    errors: list[str] = []

    for cc, vis, subfiles, prefix in _split_scopes(files, source):
        # 1. Lessons
        lesson_buckets: dict[tuple[str, str], dict[str, str]] = {}
        for rel, raw in subfiles.items():
            m = LESSON_PATH_RE.match(rel)
            if m:
                lesson_buckets.setdefault((m.group(1), m.group(2)), {})[m.group(3)] = raw.decode("utf-8", errors="replace")
        for idx, ((track, lid), contents) in enumerate(sorted(lesson_buckets.items())):
            title: dict[str, str] = {}
            summary: dict[str, str] = {}
            unit = "synced"
            order = 100 + idx
            for lang, md in contents.items():
                fm = _parse_frontmatter(md)
                if fm.get("title"):
                    title[lang] = fm["title"]
                if fm.get("lead"):
                    summary[lang] = fm["lead"]
                if fm.get("unit"):
                    unit = fm["unit"]
                if fm.get("order") and fm["order"].isdigit():
                    order = int(fm["order"])
            if not title:
                title = {"en": lid}
            doc = {
                "_id": lid,
                "track": track,
                "unit": unit,
                "order": order,
                "title": title,
                "summary": summary,
                "content": contents,
                "status": "published",
                "visibility": vis,
                "country_code": cc,
                "source": "github",
                "sync_source_id": sid,
                "updated_at": now_ts,
            }
            await db["custom_lessons"].update_one({"_id": lid}, {"$set": doc, "$setOnInsert": {"created_at": now_ts}}, upsert=True)
            seen_lessons.add(lid)

        # 2. Problems
        prob_dirs: dict[str, dict[str, bytes]] = {}
        for rel, raw in subfiles.items():
            if rel.startswith("problems/"):
                rest = rel[len("problems/"):]
                if "/" in rest:
                    pdir, inner = rest.split("/", 1)
                    prob_dirs.setdefault(pdir, {})[inner] = raw
        for pdir, pfiles in sorted(prob_dirs.items()):
            if "problem.json" not in pfiles:
                continue
            try:
                prob = parse_problem_files(pfiles, source="github", country_code=cc, visibility=vis)
                if prob.id in all_problems():
                    errors.append(f"problem {prob.id}: skips built-in id")
                    continue
                doc = {**prob.to_doc(), "sync_source_id": sid, "updated_at": now_ts}
                await db["custom_problems"].update_one({"_id": prob.id}, {"$set": doc, "$setOnInsert": {"created_at": now_ts}}, upsert=True)
                seen_problems.add(prob.id)
            except Exception as e:
                errors.append(f"problem {pdir}: {e}")

        # 3. Resources (optional manifest.json + raw files streamed via GitHub API)
        manifest_items: dict[str, dict] = {}
        if "resources/manifest.json" in subfiles:
            try:
                mdata = json.loads(subfiles["resources/manifest.json"].decode("utf-8"))
                for entry in mdata if isinstance(mdata, list) else mdata.get("resources", []):
                    if entry.get("url"):
                        rid = f"gh-{sid[:8]}-link-{hashlib.sha1(entry['url'].encode()).hexdigest()[:10]}"
                        doc = {
                            "_id": rid,
                            "kind": "link",
                            "title": entry.get("title") or entry["url"],
                            "description": entry.get("description", ""),
                            "url": entry["url"],
                            "track": entry.get("track"),
                            "unit": entry.get("unit"),
                            "lesson_id": entry.get("lesson_id"),
                            "visibility": vis,
                            "country_code": cc,
                            "source": "github",
                            "sync_source_id": sid,
                            "updated_at": now_ts,
                        }
                        await db["resources"].update_one({"_id": rid}, {"$set": doc, "$setOnInsert": {"created_at": now_ts}}, upsert=True)
                        seen_resources.add(rid)
                    elif entry.get("file"):
                        manifest_items[entry["file"]] = entry
            except Exception as e:
                errors.append(f"resources/manifest.json: {e}")

        for rel, raw in subfiles.items():
            if not rel.startswith("resources/") or rel == "resources/manifest.json":
                continue
            fname = posixpath.basename(rel)
            try:
                safe_name, ext = storage.validate_filename(fname)
            except storage.StorageError:
                continue
            meta = manifest_items.get(rel[len("resources/"):], manifest_items.get(fname, {}))
            full_gh_path = f"{prefix}{rel}"
            rid = f"gh-{sid[:8]}-{hashlib.sha1(full_gh_path.encode()).hexdigest()[:12]}"
            doc = {
                "_id": rid,
                "kind": "github_file",
                "title": meta.get("title") or safe_name,
                "description": meta.get("description", ""),
                "filename": safe_name,
                "mime_type": storage.mime_for(ext),
                "size_bytes": len(raw),
                "track": meta.get("track"),
                "unit": meta.get("unit"),
                "lesson_id": meta.get("lesson_id"),
                "github_repo": repo,
                "github_ref": commit_sha or branch,
                "github_path": full_gh_path,
                "token_env": token_env,
                "visibility": vis,
                "country_code": cc,
                "source": "github",
                "sync_source_id": sid,
                "updated_at": now_ts,
            }
            await db["resources"].update_one({"_id": rid}, {"$set": doc, "$setOnInsert": {"created_at": now_ts}}, upsert=True)
            seen_resources.add(rid)

        # 4. Planning CSVs
        for rel, raw in subfiles.items():
            m = PLAN_PATH_RE.match(rel)
            if not m:
                continue
            track, slug = m.group(1), m.group(2)
            try:
                items = parse_planning_csv(raw.decode("utf-8"))
                pid = f"gh-{sid[:8]}-{track}-{slug}"
                nice_title = slug.replace("-", " ").title()
                doc = {
                    "_id": pid,
                    "title": {"en": nice_title, "fr": nice_title},
                    "track": track,
                    "cohort": None,
                    "country_code": cc,
                    "visibility": vis,
                    "source": "github",
                    "sync_source_id": sid,
                    "items": items,
                    "updated_at": now_ts,
                }
                await db["training_plans"].update_one({"_id": pid}, {"$set": doc, "$setOnInsert": {"created_at": now_ts}}, upsert=True)
                seen_plans.add(pid)
            except Exception as e:
                errors.append(f"plan {rel}: {e}")

    # Prune items previously synced from this source that were deleted in Git.
    for col_name, seen in [
        ("custom_lessons", seen_lessons),
        ("custom_problems", seen_problems),
        ("resources", seen_resources),
        ("training_plans", seen_plans),
    ]:
        await db[col_name].delete_many({"sync_source_id": sid, "_id": {"$nin": list(seen)}})

    summary = {
        "lessons": len(seen_lessons),
        "problems": len(seen_problems),
        "resources": len(seen_resources),
        "plans": len(seen_plans),
        "errors": errors,
        "commit": commit_sha,
    }
    await db["sync_sources"].update_one(
        {"_id": sid},
        {"$set": {"last_commit": commit_sha, "last_synced_at": now_ts, "last_status": "ok" if not errors else "partial", "last_summary": summary}},
    )
    return summary

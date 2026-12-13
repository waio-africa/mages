"""Migrate the legacy Mage Academy data to the Mages portal model.

  students          → users (role=student, country=ML by default)
  student_progress  → lesson_progress (keyed by user id + lesson id)

* Students keep their existing token as their access code, so they can sign in
  to Mages with the same code they use today.
* Legacy progress was keyed by first name; when two students share a first
  name the records cannot be told apart, so they are reported and skipped.
* Idempotent: re-running updates the same documents.

Usage (dry run first):
  MONGODB_URI=... python api/scripts/migrate_legacy.py --dry-run
  MONGODB_URI=... python api/scripts/migrate_legacy.py [--country ML]
"""
import argparse
import asyncio
import json
import os
import sys
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "api"))

from waio import security as sec  # noqa: E402
from waio.mongo import DB_NAME, mongo_uri  # noqa: E402

CURRICULUM = ROOT / "web" / "content" / "curriculum.json"


def legacy_lesson_map() -> dict[tuple, str]:
    data = json.loads(CURRICULUM.read_text(encoding="utf-8"))
    out = {}
    for track in data["tracks"]:
        for lesson in track["lessons"]:
            lg = lesson["legacy"]
            out[(track["id"], lg["phase"], lg["week"], lg["day"])] = lesson["id"]
    return out


async def migrate(db, country: str, dry_run: bool) -> dict:
    lessons = legacy_lesson_map()
    report = {"users_created": 0, "users_updated": 0, "progress_written": 0,
              "ambiguous_names": [], "unmapped_progress": [], "orphan_progress": []}

    by_legacy_id: dict[str, list[str]] = defaultdict(list)
    async for s in db["students"].find({}):
        token = s.get("token")
        if not token:
            continue
        code_hash = sec.hash_code(token)
        existing = await db["users"].find_one({"$or": [{"legacy_token_id": str(s["_id"])}, {"code_hash": code_hash}]})
        doc = {
            "role": "student",
            "status": "active" if s.get("status") == "active" else "pending",
            "full_name": s.get("full_name"),
            "country_code": country,
            "track": s.get("track") if s.get("track") in ("informatics", "ai") else "informatics",
            "code_hash": code_hash,
            "code_hint": token[-4:].upper(),
            "activated_at": s.get("activated_at"),
            "legacy_student_id": s.get("student_id"),
            "legacy_token_id": str(s["_id"]),
        }
        if existing:
            user_id = existing["_id"]
            report["users_updated"] += 1
            if not dry_run:
                await db["users"].update_one({"_id": user_id}, {"$set": doc})
        else:
            user_id = str(uuid.uuid4())
            report["users_created"] += 1
            if not dry_run:
                await db["users"].insert_one({"_id": user_id, "created_at": datetime.now(timezone.utc), **doc})
        if s.get("student_id"):
            by_legacy_id[s["student_id"].lower()].append(user_id)

    async for p in db["student_progress"].find({}):
        sid = (p.get("student_id") or "").lower()
        targets = by_legacy_id.get(sid, [])
        if not targets:
            report["orphan_progress"].append(sid)
            continue
        if len(targets) > 1:
            report["ambiguous_names"].append(sid)
            continue
        lesson_id = lessons.get((p.get("track"), p.get("phase"), p.get("week"), p.get("day")))
        if not lesson_id:
            report["unmapped_progress"].append(f'{p.get("track")}-{p.get("phase")}-{p.get("week")}-{p.get("day")}')
            continue
        status = p.get("status", "in_progress")
        doc = {
            "track": p["track"],
            "status": status,
            "fail_count": p.get("fail_count", 0),
            "updated_at": p.get("last_updated"),
            "started_at": p.get("last_updated"),
            "completed_at": p.get("last_updated") if status == "completed" else None,
        }
        report["progress_written"] += 1
        if not dry_run:
            await db["lesson_progress"].update_one(
                {"user_id": targets[0], "lesson_id": lesson_id}, {"$set": doc}, upsert=True
            )

    for k in ("ambiguous_names", "unmapped_progress", "orphan_progress"):
        report[k] = sorted(set(report[k]))
    return report


async def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--country", default="ML", help="ISO code for migrated students (default ML, Mali)")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    from motor.motor_asyncio import AsyncIOMotorClient

    if not os.getenv("MONGODB_URI"):
        sys.exit("Set MONGODB_URI first.")
    client = AsyncIOMotorClient(mongo_uri())
    report = await migrate(client[DB_NAME], args.country.upper(), args.dry_run)
    print(json.dumps(report, indent=2, default=str))
    if args.dry_run:
        print("Dry run: nothing written.")


if __name__ == "__main__":
    asyncio.run(main())

"""Create (or reset the password of) a WAIO admin account for the Mages portal.

Usage:
  MONGODB_URI=... python api/scripts/create_admin.py admin@wafricanio.org "Full Name" ML
  MONGODB_URI=... python api/scripts/create_admin.py admin@wafricanio.org "Full Name" ML --generate-password
Prompts for the password (min. 10 characters), or with --generate-password prints a random
temporary one that must be changed at first sign-in (Mages → Account).
"""
import asyncio
import getpass
import os
import sys
import uuid
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import secrets  # noqa: E402

from waio import security as sec  # noqa: E402
from waio.mongo import DB_NAME, mongo_uri  # noqa: E402


async def main(email: str, name: str, country: str, generate: bool) -> None:
    from motor.motor_asyncio import AsyncIOMotorClient

    if not os.getenv("MONGODB_URI"):
        sys.exit("Set MONGODB_URI first.")
    if generate:
        password = secrets.token_urlsafe(12)
    else:
        password = getpass.getpass("Password (min 10 chars): ")
        if len(password) < 10 or password != getpass.getpass("Repeat: "):
            sys.exit("Passwords too short or do not match.")
    users = AsyncIOMotorClient(mongo_uri())[DB_NAME]["users"]
    email = email.strip().lower()
    fields = {"role": "admin", "status": "active", "email": email, "full_name": name,
              "country_code": country.upper(), "password_hash": sec.hash_password(password),
              "must_change_password": generate}
    existing = await users.find_one({"email": email})
    if existing:
        await users.update_one({"_id": existing["_id"]}, {"$set": fields})
        print(f"Updated admin {email}")
    else:
        await users.insert_one({"_id": str(uuid.uuid4()), "created_at": datetime.now(timezone.utc), **fields})
        print(f"Created admin {email}")
    if generate:
        print(f"Temporary password: {password}   (you will be asked to change it at first sign-in)")


if __name__ == "__main__":
    flag = "--generate-password" in sys.argv
    args = [a for a in sys.argv[1:] if a != "--generate-password"]
    if len(args) != 3:
        sys.exit(__doc__)
    asyncio.run(main(*args, generate=flag))

"""Live demo accounts, isolated from real data.

Demo requests use a separate database (DEMO_DB_NAME, default "mage_academy_demo")
on the same cluster. A request is a demo request when:
  * it signs in with a demo access code  (XX-DEMO-…; real codes can never contain
    "DEMO" because the code alphabet has no letter O), or a demo email
    (…@demo.wafricanio.org), or
  * it carries a session token issued to a demo account ("demo": true, signed).
Demo staff therefore only ever see demo students, contests and requests.

The demo database seeds itself on the first demo sign-in and resets every
RESET_AFTER, so visitors cannot break it for long. The seeded accounts cannot
have their password/code changed or be disabled.
"""
import contextvars
import re
from datetime import datetime, timedelta, timezone

from bson import ObjectId
from fastapi import HTTPException

from . import security as sec

ACTIVE = contextvars.ContextVar("waio_demo", default=False)

DEMO_EMAIL_DOMAIN = "@demo.wafricanio.org"
_DEMO_CODE = re.compile(r"^[A-Z]{2}-DEMO-")
RESET_AFTER = timedelta(hours=24)
COLLECTIONS = ("users", "lesson_progress", "problem_scores", "contests", "contest_participations",
               "submissions", "accreditation_requests", "demo_meta")

ACCOUNTS = {
    "student": "ML-DEMO-AWA1",
    "student_ai": "SN-DEMO-FATOU",
    "new_student": "ML-DEMO-NEW1",
    "coach": ("coach@demo.wafricanio.org", "demo-coach-2027"),
    "admin": ("admin@demo.wafricanio.org", "demo-admin-2027"),
}
# Seeded accounts visitors must not lock, disable or re-key.
PROTECTED = {"demo-admin", "demo-coach", "demo-awa", "demo-fatou", "demo-new"}


def is_demo_code(code: str) -> bool:
    return bool(_DEMO_CODE.match(sec.normalize_code(code)))


def is_demo_email(email: str) -> bool:
    return email.strip().lower().endswith(DEMO_EMAIL_DOMAIN)


def guard(target_id: str) -> None:
    """Refuse changes that would break a seeded demo account."""
    if ACTIVE.get() and target_id in PROTECTED:
        raise HTTPException(403, "This demo account cannot be changed.")


class DemoRouting:
    """ASGI middleware: marks requests carrying a demo session token."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        auth = dict(scope.get("headers") or []).get(b"authorization", b"").decode("latin-1")
        token = auth.removeprefix("Bearer ").strip()
        payload = sec.read_token(token) if token else None
        reset = ACTIVE.set(bool(payload and payload.get("demo")))
        try:
            await self.app(scope, receive, send)
        finally:
            ACTIVE.reset(reset)


async def ensure_seeded(db) -> None:
    """Seed the demo database if empty or older than RESET_AFTER."""
    meta = await db["demo_meta"].find_one({"_id": "seed"})
    now = datetime.now(timezone.utc)
    if meta:
        at = meta["at"] if meta["at"].tzinfo else meta["at"].replace(tzinfo=timezone.utc)
        if now - at < RESET_AFTER:
            return
    for name in COLLECTIONS:
        await db[name].delete_many({})
    await seed(db)
    await db["demo_meta"].replace_one({"_id": "seed"}, {"_id": "seed", "at": now}, upsert=True)


def _ago(**kw):
    return datetime.now(timezone.utc) - timedelta(**kw)


async def seed(db) -> None:
    """Demo data: 2 staff, 8 students in 6 countries, progress, practice scores,
    a finished / an open / an upcoming contest, one accreditation request.
    Fixed ids, so concurrent seeds converge instead of duplicating."""
    async def put(col, doc):
        await db[col].replace_one({"_id": doc["_id"]}, doc, upsert=True)

    async def staff(uid, role, email, name, cc, password):
        await put("users", {"_id": uid, "role": role, "status": "active", "email": email, "full_name": name,
                            "country_code": cc, "password_hash": sec.hash_password(password), "created_at": _ago(days=30)})

    async def student(uid, name, cc, track, code, status="active"):
        await put("users", {"_id": uid, "role": "student", "status": status,
                            "full_name": name if status == "active" else None, "country_code": cc, "track": track,
                            "code_hash": sec.hash_code(code), "code_hint": code[-4:], "created_at": _ago(days=20),
                            "activated_at": _ago(days=19) if status == "active" else None})

    admin_email, admin_pw = ACCOUNTS["admin"]
    coach_email, coach_pw = ACCOUNTS["coach"]
    await staff("demo-admin", "admin", admin_email, "Demo Admin", "ML", admin_pw)
    await staff("demo-coach", "coach", coach_email, "Moussa Coulibaly", "ML", coach_pw)
    await student("demo-awa", "Awa Keita", "ML", "informatics", ACCOUNTS["student"])
    await student("demo-fatou", "Fatou Diallo", "SN", "ai", ACCOUNTS["student_ai"])
    await student("demo-new", "", "ML", "informatics", ACCOUNTS["new_student"], status="pending")
    others = [("demo-ibrahim", "Ibrahim Sow", "ML", "ML-DEMO-IBRA"), ("demo-kofi", "Kofi Mensah", "GH", "GH-DEMO-KOFI"),
              ("demo-aminata", "Aminata Ouédraogo", "BF", "BF-DEMO-AMI1"), ("demo-chinedu", "Chinedu Okafor", "NG", "NG-DEMO-CHI1"),
              ("demo-jane", "Jane Wanjiru", "KE", "KE-DEMO-JANE")]  # KE: guest country
    for uid, name, cc, code in others:
        await student(uid, name, cc, "informatics", code)

    # Lesson progress: Awa is a few lessons in; Fatou finished the first AI lesson.
    for i, lid in enumerate(["p0-w0-d1", "p0-w0-d2", "p0-w0-d3"]):
        await put("lesson_progress", {"_id": f"demo-awa-{lid}", "user_id": "demo-awa", "lesson_id": lid, "track": "informatics",
                                      "status": "completed", "fail_count": i, "started_at": _ago(days=10 - i),
                                      "updated_at": _ago(days=9 - i), "completed_at": _ago(days=9 - i)})
    await put("lesson_progress", {"_id": "demo-awa-p0-w0-d3-1", "user_id": "demo-awa", "lesson_id": "p0-w0-d3-1",
                                  "track": "informatics", "status": "in_progress", "fail_count": 2,
                                  "started_at": _ago(hours=5), "updated_at": _ago(hours=4)})
    await put("lesson_progress", {"_id": "demo-fatou-p1-w1-d1", "user_id": "demo-fatou", "lesson_id": "p1-w1-d1", "track": "ai",
                                  "status": "completed", "fail_count": 0, "started_at": _ago(days=3),
                                  "updated_at": _ago(days=3), "completed_at": _ago(days=3)})

    # Practice scores (leaderboard).
    table = {
        "demo-awa": ("ML", {"harvest-total": 100, "best-field": 30}),
        "demo-ibrahim": ("ML", {"harvest-total": 100, "best-field": 100, "palindrome-words": 40}),
        "demo-kofi": ("GH", {"harvest-total": 100, "best-field": 100, "palindrome-words": 100, "kth-harvest": 30}),
        "demo-aminata": ("BF", {"harvest-total": 30}),
        "demo-chinedu": ("NG", {"harvest-total": 100, "count-below": 40}),
        "demo-jane": ("KE", {"harvest-total": 100, "best-field": 100}),
    }
    for uid, (cc, probs) in table.items():
        for pid, sc in probs.items():
            await put("problem_scores", {"_id": f"{uid}-{pid}", "user_id": uid, "problem_id": pid, "score": sc,
                                         "max_score": 100, "country_code": cc, "updated_at": _ago(days=2)})

    # Contests: one finished (with a scoreboard), one open now, one upcoming.
    past = {"_id": "demo-mock-1", "title": {"en": "Mock Contest #1", "fr": "Concours blanc n°1"}, "description": {},
            "problems": ["harvest-total", "best-field", "palindrome-words", "kth-harvest"],
            "start_at": _ago(days=7), "end_at": _ago(days=6), "duration_min": 300, "countries": [], "scoreboard": "live",
            "format": "paio-day", "created_at": _ago(days=8)}
    now_open = {"_id": "demo-mock-2", "title": {"en": "Weekly Practice Contest", "fr": "Concours d'entraînement de la semaine"},
                "description": {}, "problems": ["harvest-total", "best-field", "count-below"], "start_at": _ago(hours=1),
                "end_at": _ago(days=-6), "duration_min": 90, "countries": [], "scoreboard": "live", "format": "mock",
                "created_at": _ago(days=1)}
    upcoming = {"_id": "demo-mock-3", "title": {"en": "WAIO 2027 Selection Rehearsal", "fr": "Répétition de la sélection WAIO 2027"},
                "description": {}, "problems": ["harvest-total", "best-field", "kth-harvest", "count-below"],
                "start_at": _ago(days=-10), "end_at": _ago(days=-11), "duration_min": 300, "countries": [],
                "scoreboard": "after", "format": "paio-day", "created_at": _ago(days=1)}
    for c in (past, now_open, upcoming):
        await put("contests", c)
    results = {
        "demo-awa": ("ML", [100, 30, 40, 30]), "demo-ibrahim": ("ML", [100, 100, 40, 0]),
        "demo-kofi": ("GH", [100, 100, 100, 30]), "demo-aminata": ("BF", [30, 0, 0, 0]),
        "demo-chinedu": ("NG", [100, 30, 100, 0]), "demo-jane": ("KE", [100, 100, 0, 30]),
        "demo-fatou": ("SN", [30, 0, 40, 0]),
    }
    start = _ago(days=7, hours=-1)
    for uid, (cc, row) in results.items():
        await put("contest_participations", {"_id": f"demo-mock-1-{uid}", "contest_id": "demo-mock-1", "user_id": uid,
                                             "country_code": cc, "started_at": start,
                                             "ends_at": start + timedelta(minutes=300)})
        for pid, sc in zip(past["problems"], row):
            if sc:
                await put("submissions", {"_id": f"demo-mock-1-{uid}-{pid}", "user_id": uid, "country_code": cc,
                                          "problem_id": pid, "contest_id": "demo-mock-1", "language": "cpp",
                                          "code": "// demo", "status": "done", "score": sc, "max_score": 100,
                                          "verdict": "AC" if sc == 100 else "WA", "created_at": start + timedelta(hours=1),
                                          "tests": [], "subtasks": []})

    # One accreditation request waiting for the Board (fictitious contact).
    await put("accreditation_requests", {
        "_id": ObjectId("0000000000000000000000de"), "type": "member", "country_code": "CI",
        "organisation": "Olympiade Ivoirienne d'Informatique", "organisation_type": "ngo", "website": "",
        "contact_name": "Aya Kouassi", "contact_role": "Coordinatrice", "email": "aya@example.org", "phone": "",
        "national_selection": "planned", "expected_contestants": 4, "message": "Nous souhaitons participer dès 2027.",
        "locale": "fr", "status": "pending", "created_at": _ago(days=1)})

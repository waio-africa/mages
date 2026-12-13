"""Contests, scoreboard, medal cut-offs and leaderboard."""
import asyncio
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import api.index as index  # noqa: E402
from waio import judge as j, routes, routes_judge, security as sec  # noqa: E402
from waio.medals import medal_cutoffs, medal_for, rank  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fake_judge0 import FakeJudge0  # noqa: E402

PROBLEMS = Path(__file__).resolve().parents[1] / "problems"
REF = (PROBLEMS / "harvest-total" / "solutions" / "ref.py").read_text()
INT_VERSION = "a,b=map(int,input().split())\nprint(a+b if abs(a)<=1000 and abs(b)<=1000 else 0)"


# ─── Medal rules (Regulations §9) ───
def test_cutoffs_follow_the_regulations():
    scores = [100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 5, 0]  # 12 member contestants
    cut = medal_cutoffs(scores)
    assert cut == {"gold": 100, "silver": 80, "bronze": 50}  # ceil(12/12)=1st, ceil(12/4)=3rd, ceil(12/2)=6th
    medals = [medal_for(s, cut) for s in scores]
    assert medals.count("gold") == 1 and medals.count("silver") == 2 and medals.count("bronze") == 3
    assert medal_for(0, {"gold": 0, "silver": 0, "bronze": 0}) is None


def test_ties_share_medals_and_ranks():
    cut = medal_cutoffs([80, 80, 80, 10])
    assert cut["gold"] == 80  # all three tied at the top get gold
    rows = rank([{"total": 50}, {"total": 80}, {"total": 80}, {"total": 10}])
    assert [r["rank"] for r in rows] == [1, 1, 3, 4]


# ─── API ───
@pytest.fixture()
def env():
    db = AsyncMongoMockClient()["contest_test"]
    routes.init_db(db)
    routes_judge.judge_client = j.Judge0(url="http://judge0.test", transport=FakeJudge0().transport())
    client = TestClient(index.app)

    def account(role="student", country="ML", name="Awa Keita"):
        uid = str(uuid.uuid4())
        asyncio.run(db["users"].insert_one({"_id": uid, "role": role, "status": "active", "country_code": country,
                                            "track": "informatics", "full_name": name, "email": f"{uid}@x.org"}))
        return {"Authorization": f"Bearer {sec.issue_token(uid, role, 600)}"}

    return client, account, db


def iso(dt):
    return dt.isoformat()


def make_contest(client, admin, **kw):
    t = datetime.now(timezone.utc)
    body = {"title": {"en": "Mock 1", "fr": "Blanc 1"}, "problems": ["harvest-total", "best-field"],
            "start_at": iso(t - timedelta(minutes=5)), "end_at": iso(t + timedelta(hours=2)), "duration_min": 60, **kw}
    r = client.post("/api/admin/contests", json=body, headers=admin)
    assert r.status_code == 201, r.text
    return r.json()["id"]


def submit(client, h, contest_id, code, problem="harvest-total"):
    r = client.post("/api/submissions", json={"problem_id": problem, "language": "python", "code": code, "contest_id": contest_id}, headers=h)
    if r.status_code != 201:
        return r
    for _ in range(20):
        s = client.get(f"/api/submissions/{r.json()['id']}", headers=h).json()
        if s["status"] != "judging":
            return s
    raise AssertionError("not judged")


def test_contest_flow_and_scoreboard(env):
    client, account, db = env
    admin = account("admin")
    cid = make_contest(client, admin)
    awa, moussa, kofi, guest = account(), account(name="Moussa Traoré"), account(country="GH", name="Kofi Mensah"), account(country="KE", name="Jane Doe")

    # tasks hidden until the student starts
    assert "problems" not in client.get(f"/api/contests/{cid}", headers=awa).json()
    assert submit(client, awa, cid, REF).status_code == 403  # not started yet
    started = client.post(f"/api/contests/{cid}/start", headers=awa).json()
    assert started["participation"]["active"]
    assert [p["letter"] for p in client.get(f"/api/contests/{cid}", headers=awa).json()["problems"]] == ["A", "B"]

    for h in (moussa, kofi, guest):
        client.post(f"/api/contests/{cid}/start", headers=h)
    assert submit(client, awa, cid, REF)["score"] == 100
    assert submit(client, awa, cid, "print(0)")["score"] == 0  # a worse later submission doesn't lower the best
    assert submit(client, moussa, cid, INT_VERSION)["score"] == 30
    assert submit(client, guest, cid, REF)["score"] == 100
    assert submit(client, kofi, cid, REF, problem="kth-harvest").status_code == 404  # not in this contest

    sb = client.get(f"/api/contests/{cid}/scoreboard", headers=awa).json()
    rows = {r["name"]: r for r in sb["rows"]}
    assert rows["Awa K."]["total"] == 100 and rows["Awa K."]["rank"] == 1 and rows["Awa K."]["me"]
    assert rows["Jane D."]["rank"] == 1  # guests are ranked…
    # …but not counted for cut-offs: members are Awa 100, Moussa 30, Kofi 0 → gold 100, silver 100, bronze 30
    assert sb["cutoffs"] == {"gold": 100, "silver": 100, "bronze": 30}
    assert rows["Awa K."]["medal"] == "gold" and rows["Jane D."]["medal"] == "gold"
    assert rows["Moussa T."]["medal"] == "bronze" and rows["Kofi M."]["medal"] is None
    assert "user_id" not in rows["Moussa T."]  # students don't see other ids
    assert rows["Awa K."]["scores"] == [100, None]


def test_time_limit_and_window(env):
    client, account, db = env
    admin, awa = account("admin"), account()
    cid = make_contest(client, admin)
    client.post(f"/api/contests/{cid}/start", headers=awa)
    asyncio.run(db["contest_participations"].update_one({"contest_id": cid}, {"$set": {"ends_at": datetime.now(timezone.utc) - timedelta(seconds=1)}}))
    assert submit(client, awa, cid, REF).status_code == 403

    t = datetime.now(timezone.utc)
    future = make_contest(client, admin, start_at=iso(t + timedelta(days=1)), end_at=iso(t + timedelta(days=2)))
    assert client.post(f"/api/contests/{future}/start", headers=awa).status_code == 409
    # personal end time never goes past the window
    short = make_contest(client, admin, end_at=iso(t + timedelta(minutes=10)), duration_min=60)
    p = client.post(f"/api/contests/{short}/start", headers=awa).json()["participation"]
    assert datetime.fromisoformat(p["ends_at"]) <= t + timedelta(minutes=10, seconds=1)


def test_country_restriction_and_admin_rules(env):
    client, account, _ = env
    admin = account("admin")
    cid = make_contest(client, admin, countries=["sn"], scoreboard="after")
    ml, sn = account(country="ML"), account(country="SN")
    assert client.get(f"/api/contests/{cid}", headers=ml).status_code == 404
    assert [c["id"] for c in client.get("/api/contests", headers=sn).json()] == [cid]
    client.post(f"/api/contests/{cid}/start", headers=sn)
    assert client.get(f"/api/contests/{cid}/scoreboard", headers=sn).status_code == 403  # opens after the contest
    assert client.post("/api/admin/contests", json={"title": {"en": "x"}, "problems": ["nope"], "start_at": "2027-01-01T00:00:00Z",
                                                     "end_at": "2027-01-02T00:00:00Z", "duration_min": 60}, headers=admin).status_code == 422
    assert client.post("/api/admin/contests", json={}, headers=sn).status_code in (403, 422)
    assert client.delete(f"/api/admin/contests/{cid}", headers=admin).status_code == 409  # someone took part


def test_leaderboard(env):
    client, account, _ = env
    awa, kofi = account(), account(country="GH", name="Kofi Mensah")
    for h, code in ((awa, REF), (kofi, INT_VERSION)):
        r = client.post("/api/submissions", json={"problem_id": "harvest-total", "language": "python", "code": code}, headers=h).json()
        for _ in range(20):
            if client.get(f"/api/submissions/{r['id']}", headers=h).json()["status"] != "judging":
                break
    lb = client.get("/api/leaderboard", headers=awa).json()
    assert [(r["name"], r["total"], r["solved"], r["rank"]) for r in lb["rows"]] == [("Awa K.", 100, 1, 1), ("Kofi M.", 30, 0, 2)]
    assert lb["max_total"] == 500
    assert [r["name"] for r in client.get("/api/leaderboard?country=gh", headers=awa).json()["rows"]] == ["Kofi M."]

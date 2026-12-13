"""Judge / problems API tests, against a local fake Judge0 (runs g++ / python3)."""
import asyncio
import sys
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import api.index as index  # noqa: E402
from waio import judge as j, routes, routes_judge, security as sec  # noqa: E402
from waio.problems import all_problems  # noqa: E402

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fake_judge0 import FakeJudge0  # noqa: E402

PROBLEMS = Path(__file__).resolve().parents[1] / "problems"


@pytest.fixture()
def env():
    db = AsyncMongoMockClient()["judge_test"]
    routes.init_db(db)
    fake = FakeJudge0()
    routes_judge.judge_client = j.Judge0(url="http://judge0.test", transport=fake.transport())
    client = TestClient(index.app)

    def student(country="ML"):
        uid = str(uuid.uuid4())
        asyncio.run(db["users"].insert_one({"_id": uid, "role": "student", "status": "active", "country_code": country,
                                            "track": "informatics", "full_name": "S"}))
        return {"Authorization": f"Bearer {sec.issue_token(uid, 'student', 60)}"}

    return client, student, fake, db


def submit_and_wait(client, h, problem_id, language, code):
    r = client.post("/api/submissions", json={"problem_id": problem_id, "language": language, "code": code}, headers=h)
    assert r.status_code == 201, r.text
    for _ in range(20):
        s = client.get(f"/api/submissions/{r.json()['id']}", headers=h).json()
        if s["status"] != "judging":
            return s
    raise AssertionError("submission never finished")


def test_problem_set_is_valid():
    probs = all_problems()
    assert set(probs) == {"harvest-total", "best-field", "palindrome-words", "kth-harvest", "count-below"}
    for p in probs.values():
        assert p.max_score == 100, p.id
        assert {"en", "fr"} <= set(p.statements), p.id
        assert p.subtasks[0].samples and p.subtasks[0].points == 0
        pub = p.public()
        assert pub["samples"] and "tests" not in str(pub["samples"][0].keys())
        # hidden test data never appears in the public payload
        hidden = p.subtasks[-1].tests[0].input
        assert hidden[:50] not in str(pub) or len(hidden) < 20


@pytest.mark.parametrize("pid", ["harvest-total", "best-field", "palindrome-words", "kth-harvest", "count-below"])
@pytest.mark.parametrize("lang", ["cpp", "python"])
def test_reference_solutions_score_100(env, pid, lang):
    client, student, _, _ = env
    code = (PROBLEMS / pid / "solutions" / ("ref.cpp" if lang == "cpp" else "ref.py")).read_text()
    s = submit_and_wait(client, student(), pid, lang, code)
    assert (s["verdict"], s["score"]) == ("AC", 100), s["subtasks"]


def test_partial_scores_and_verdicts(env):
    client, student, _, db = env
    h = student()
    # int overflow: passes the small subtask only
    s = submit_and_wait(client, h, "harvest-total", "cpp", "#include <iostream>\nint main(){int a,b;std::cin>>a>>b;std::cout<<a+b;}")
    assert s["score"] == 30 and s["verdict"] == "WA"
    assert [x["earned"] for x in s["subtasks"]] == [0, 30, 0]
    # max initialised at 0: fails when every value is negative
    s = submit_and_wait(client, h, "best-field", "python",
                        "n=int(input());v=list(map(int,input().split()));b=0;i=0\nfor k,x in enumerate(v):\n  if x>b:b=x;i=k\nprint(b,i+1)")
    assert s["score"] == 30
    sample = [t for t in s["tests"] if t["sample"]]
    assert sample and all("stdout" in t for t in sample)  # students see their output on samples
    assert all("stdout" not in t or t["stdout"] is None for t in s["tests"] if not t["sample"])
    # compile error
    s = submit_and_wait(client, h, "harvest-total", "cpp", "int main( {")
    assert s["verdict"] == "CE" and s["score"] == 0 and "error" in s["compile_output"]
    # runtime error
    s = submit_and_wait(client, h, "harvest-total", "python", "raise SystemExit(3)")
    assert s["verdict"] == "RE"
    # best score keeps the maximum
    best = asyncio.run(db["problem_scores"].find_one({"problem_id": "harvest-total"}))
    assert best["score"] == 30
    listed = {p["id"]: p["best_score"] for p in client.get("/api/problems", headers=h).json()}
    assert listed["harvest-total"] == 30 and listed["kth-harvest"] is None


def test_too_slow_solution_times_out(env):
    client, student, _, _ = env
    brute = ("import sys\nd=sys.stdin.read().split();n,q=int(d[0]),int(d[1]);p=list(map(int,d[2:2+n]))\n"
             "print('\\n'.join(str(sum(1 for v in p if v<=int(x))) for x in d[2+n:2+n+q]))")
    s = submit_and_wait(client, student(), "count-below", "python", brute)
    assert s["subtasks"][1]["earned"] == 40 and s["subtasks"][2]["verdict"] == "TLE" and s["score"] == 40


def test_access_rules(env):
    client, student, _, _ = env
    h1, h2 = student(), student("SN")
    sub = client.post("/api/submissions", json={"problem_id": "harvest-total", "language": "python", "code": "print(1)"}, headers=h1).json()
    assert client.get(f"/api/submissions/{sub['id']}", headers=h2).status_code == 404
    assert client.post("/api/submissions", json={"problem_id": "nope", "language": "python", "code": "x"}, headers=h1).status_code == 404
    assert client.post("/api/submissions", json={"problem_id": "harvest-total", "language": "java", "code": "x"}, headers=h1).status_code == 422
    assert client.get("/api/problems").status_code == 401
    assert client.get("/api/problems/harvest-total", headers=h1).json()["samples"][0] == {"input": "3 5\n", "output": "8\n"}


def test_judge_unavailable(env):
    client, student, _, _ = env
    routes_judge.judge_client = j.Judge0(url="")
    r = client.post("/api/submissions", json={"problem_id": "harvest-total", "language": "python", "code": "print(1)"}, headers=student())
    assert r.status_code == 503


def test_large_problems_are_sent_in_batches_of_20(env, monkeypatch):
    client, student, fake, _ = env
    original = fake.handler
    batches = []

    def strict(request):
        import json as _json
        if request.method == "POST":
            assert len(_json.loads(request.content)["submissions"]) <= j.BATCH_SIZE
            batches.append(1)
        else:
            assert len(request.url.params["tokens"].split(",")) <= j.BATCH_SIZE
        return original(request)

    import httpx
    routes_judge.judge_client = j.Judge0(url="http://judge0.test", transport=httpx.MockTransport(strict))
    monkeypatch.setattr(j, "BATCH_SIZE", 5)  # force several chunks with the 19-test problem
    code = (PROBLEMS / "harvest-total" / "solutions" / "ref.py").read_text()
    s = submit_and_wait(client, student(), "harvest-total", "python", code)
    assert s["score"] == 100 and len(s["tests"]) == 19
    assert len(batches) == 4  # 19 tests / 5 per batch


def test_output_comparison():
    assert j.outputs_match("1 2\r\n3\n\n", "1 2 3")
    assert not j.outputs_match("1 2", "1 2 3")
    assert j.overall_verdict(["AC", "WA", "TLE"]) == "TLE"

"""Local demo of Mages with ready-made accounts — no MongoDB or Judge0 needed.

  pip install -r requirements-dev.txt
  python api/scripts/demo_server.py          # API on http://127.0.0.1:8000
  cd web && npm run dev                      # open http://localhost:5173/mages/

Data lives in memory (reset at every restart). Submissions are judged with your
local g++ / python3 and NO sandbox — only run code you trust. Never deploy this.
"""
import asyncio
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "api"))
sys.path.insert(0, str(ROOT / "api" / "tests"))
os.environ.setdefault("WAIO_SECRET", "local-demo-secret-not-for-production")

import uvicorn  # noqa: E402
from mongomock_motor import AsyncMongoMockClient  # noqa: E402

import api.index as index  # noqa: E402
from fake_judge0 import FakeJudge0  # noqa: E402
from waio import demo, judge as j, routes, routes_judge  # noqa: E402

ACCOUNTS = """
  Demo accounts (open http://localhost:5173/mages/)
  ─────────────────────────────────────────────────────────────────────────────
  Student (Mali, informatics) ... tab "Sign in"      code  ML-DEMO-AWA1
  Student (Senegal, AI) ......... tab "Sign in"      code  SN-DEMO-FATOU
  New student ................... tab "First time"   code  ML-DEMO-NEW1  + any name
  Coach (Mali) .................. tab "Coaches"      coach@demo.wafricanio.org / demo-coach-2027
  Admin (WAIO committee) ........ tab "Coaches"      admin@demo.wafricanio.org / demo-admin-2027
  ─────────────────────────────────────────────────────────────────────────────
"""


def main():
    db = AsyncMongoMockClient()["mages_demo"]
    routes.init_db(db)
    index.accreditation_collection = db["accreditation_requests"]
    routes_judge.judge_client = j.Judge0(url="http://local-demo-judge", transport=FakeJudge0().transport())
    asyncio.run(demo.seed(db))
    print(ACCOUNTS)
    uvicorn.run(index.app, host="127.0.0.1", port=8000, log_level="warning")


if __name__ == "__main__":
    main()

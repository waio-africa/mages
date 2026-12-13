"""Tests for HTML email templates, Resend/SMTP delivery, and route triggers."""
import asyncio
import json
import sys
import uuid
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient
from mongomock_motor import AsyncMongoMockClient

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import api.index as index  # noqa: E402
from waio import mailer, routes, security as sec  # noqa: E402


@pytest.fixture()
def env(monkeypatch):
    db = AsyncMongoMockClient()["mail_test"]
    routes.init_db(db)
    index.accreditation_collection = db["accreditation_requests"]
    sent: list[dict] = []

    async def fake_send(to, subject, html_body, text_body, **kw):
        sent.append({"to": to, "subject": subject, "html": html_body, "text": text_body})
        return {"sent": True, "provider": "mock"}

    monkeypatch.setattr(mailer, "send_email", fake_send)
    client = TestClient(index.app)

    def auth(role="admin", country="ML"):
        uid = str(uuid.uuid4())
        asyncio.run(db["users"].insert_one({
            "_id": uid, "role": role, "status": "active", "country_code": country,
            "full_name": "Root Admin", "email": f"{uid}@wafricanio.org",
        }))
        return {"Authorization": f"Bearer {sec.issue_token(uid, role, 600)}"}

    return client, auth, sent


def test_resend_transport_and_html_escaping(monkeypatch):
    captured = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("Authorization")
        captured["body"] = json.loads(request.content.decode())
        return httpx.Response(200, json={"id": "re_123"})

    monkeypatch.setenv("RESEND_API_KEY", "re_test_key")
    monkeypatch.setenv("MAIL_FROM", "WAIO Mages <root@wafricanio.org>")
    res = asyncio.run(
        mailer.send_email(
            "root@wafricanio.org",
            "Test",
            mailer._render_layout("Hi <script>alert(1)</script>", "Test", "<p>Body</p>", "Open", "https://mages.wafricanio.org"),
            "Plain body",
            transport=httpx.MockTransport(handler),
        )
    )
    assert res["sent"] and res["provider"] == "resend"
    assert captured["body"]["from"] == "WAIO Mages <root@wafricanio.org>"
    assert "<script>" not in captured["body"]["html"]
    assert "&lt;script&gt;" in captured["body"]["html"]


def test_unconfigured_mailer_is_graceful(monkeypatch):
    monkeypatch.delenv("RESEND_API_KEY", raising=False)
    monkeypatch.delenv("SMTP_HOST", raising=False)
    res = asyncio.run(mailer.send_email("root@wafricanio.org", "Hi", "<p>Hi</p>", "Hi"))
    assert res == {"sent": False, "reason": "not_configured"}


def test_route_email_triggers(env):
    client, auth, sent = env
    admin_h = auth("admin", "ML")
    coach_h = auth("coach", "ML")

    # 1. Admin test-email to root@wafricanio.org
    t_res = client.post("/api/admin/test-email", json={"to": "root@wafricanio.org", "code": "ML-ROOT-2027"}, headers=admin_h)
    assert t_res.status_code == 200 and t_res.json()["sent"] is True
    assert sent[-1]["to"] == "root@wafricanio.org" and "ML-ROOT-2027" in sent[-1]["html"]

    # 2. Student code creation + reset sends HTML emails
    codes = client.post(
        "/api/coach/codes",
        json={"track": "ai", "names": ["Awa Keita"], "emails": ["awa@example.org"]},
        headers=coach_h,
    )
    assert codes.status_code == 201 and codes.json()[0]["email_sent"] is True
    sid, code = codes.json()[0]["id"], codes.json()[0]["code"]
    assert sent[-1]["to"] == "awa@example.org" and code in sent[-1]["html"]

    rst = client.post(f"/api/coach/students/{sid}/reset-code", headers=coach_h)
    assert rst.status_code == 200 and rst.json()["email_sent"] is True
    assert sent[-1]["to"] == "awa@example.org" and rst.json()["code"] in sent[-1]["html"]

    # 3. Staff creation sends welcome email with temporary password
    st = client.post(
        "/api/admin/staff",
        json={"email": "coach.sn@wafricanio.org", "full_name": "Coach SN", "country_code": "SN", "role": "coach"},
        headers=admin_h,
    )
    assert st.status_code == 201 and st.json()["email_sent"] is True
    assert sent[-1]["to"] == "coach.sn@wafricanio.org" and st.json()["temporary_password"] in sent[-1]["html"]

    # 4. Accreditation receipt email
    acc = client.post("/api/accreditation", json={
        "type": "member", "country_code": "ML", "organisation": "RobotsMali", "organisation_type": "ngo",
        "contact_name": "Moussa", "contact_role": "Lead", "email": "root@wafricanio.org",
        "national_selection": "planned", "expected_contestants": 4,
    })
    assert acc.status_code == 201 and acc.json()["email_sent"] is True
    assert sent[-1]["to"] == "root@wafricanio.org" and "RobotsMali" in sent[-1]["html"]

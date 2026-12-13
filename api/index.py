import os
import re
import sys
from datetime import datetime
from typing import Literal

from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, field_validator

app = FastAPI()

_origins_env = os.getenv("WAIO_ALLOWED_ORIGINS", "").strip()
_allowed_origins = [o.strip() for o in _origins_env.split(",") if o.strip()] if _origins_env else ["*"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── MONGODB SERVICE CONNECTION ───
# api/ is not a package on Vercel, so make sibling modules importable both there and under uvicorn.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from waio.mongo import DB_NAME, DEMO_DB_NAME, mongo_uri  # noqa: E402

client = AsyncIOMotorClient(mongo_uri())
db = client[DB_NAME]
accreditation_collection = db["accreditation_requests"]

# ─── WAIO / Mages portal API (roles, sessions, progress, coach studio, judge, contests, sync) ───
from waio import routes as waio_routes  # noqa: E402
from waio import routes_judge as waio_judge  # noqa: E402
from waio import routes_contest as waio_contest  # noqa: E402
from waio import routes_content as waio_content  # noqa: E402
from waio import routes_problems as waio_problems  # noqa: E402
from waio import routes_planning as waio_planning  # noqa: E402
from waio import routes_sync as waio_sync  # noqa: E402
from waio import mailer as waio_mailer  # noqa: E402
from waio.demo import DemoRouting  # noqa: E402

# Demo accounts (…-DEMO-… codes, @demo.wafricanio.org) live in their own database.
waio_routes.init_db(db, client[DEMO_DB_NAME])
app.add_middleware(DemoRouting)
app.include_router(waio_routes.router)
app.include_router(waio_judge.router)
app.include_router(waio_contest.router)
app.include_router(waio_content.router)
app.include_router(waio_problems.router)
app.include_router(waio_planning.router)
app.include_router(waio_sync.router)


@app.get("/api/health")
async def health():
    return {"status": "ok", "service": "mages-api"}


# ─── WAIO: COUNTRY ACCREDITATION ───
WEST_AFRICA = {"BJ", "BF", "CV", "CI", "GM", "GH", "GN", "GW", "LR", "ML", "MR", "NE", "NG", "SN", "SL", "TG"}
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class AccreditationRequest(BaseModel):
    """Application from a national organisation to join WAIO as a member (West Africa)
    or as a guest country (elsewhere, subject to the International Committee's approval)."""
    type: Literal["member", "guest"]
    country_code: str = Field(..., min_length=2, max_length=2)
    organisation: str = Field(..., min_length=2, max_length=200)
    organisation_type: Literal["ioi", "ministry", "university", "ngo", "other"]
    website: str = Field(default="", max_length=300)
    contact_name: str = Field(..., min_length=2, max_length=120)
    contact_role: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., max_length=200)
    phone: str = Field(default="", max_length=40)
    national_selection: Literal["existing", "planned", "none"]
    expected_contestants: int = Field(..., ge=1, le=6)
    message: str = Field(default="", max_length=3000)
    locale: Literal["en", "fr", "pt"] = "en"
    company: str = Field(default="", max_length=200)  # honeypot: humans leave it empty

    @field_validator("country_code")
    @classmethod
    def upper_code(cls, v: str) -> str:
        v = v.strip().upper()
        if not v.isalpha():
            raise ValueError("country_code must be an ISO 3166-1 alpha-2 code")
        return v

    @field_validator("email")
    @classmethod
    def valid_email(cls, v: str) -> str:
        v = v.strip()
        if not EMAIL_RE.match(v):
            raise ValueError("invalid email address")
        return v.lower()


@app.post("/api/accreditation", status_code=status.HTTP_201_CREATED)
async def submit_accreditation(payload: AccreditationRequest):
    """Stores an accreditation request with status 'pending' for review by the International Committee."""
    if payload.company:
        # Bot filled the honeypot: pretend success, store nothing.
        return {"status": "received"}
    if payload.type == "member" and payload.country_code not in WEST_AFRICA:
        raise HTTPException(status_code=422, detail="Membership is open to West African countries; apply as a guest country.")
    if payload.type == "guest" and payload.country_code in WEST_AFRICA:
        raise HTTPException(status_code=422, detail="West African countries apply as members.")

    doc = payload.model_dump(exclude={"company"})
    doc.update({"status": "pending", "created_at": datetime.utcnow()})
    await accreditation_collection.insert_one(doc)
    mail_res = await waio_mailer.send_accreditation_receipt_email(
        payload.email,
        contact_name=payload.contact_name,
        organisation=payload.organisation,
        country_code=payload.country_code,
        app_type=payload.type,
    )
    return {"status": "received", "email_sent": bool(mail_res.get("sent"))}


static_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "static")
if os.path.exists(static_path):
    app.mount("/", StaticFiles(directory=static_path, html=True), name="static")

import os
import sys
import urllib.parse
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from typing import Literal
import re
from pydantic import BaseModel, Field, field_validator
from motor.motor_asyncio import AsyncIOMotorClient
from datetime import datetime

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
students_collection = db["students"]
progress_collection = db["student_progress"]
accreditation_collection = db["accreditation_requests"]

# ─── WAIO / Mages portal API (roles, sessions, progress by lesson id) ───
from waio import routes as waio_routes  # noqa: E402
from waio import routes_judge as waio_judge  # noqa: E402
from waio import routes_contest as waio_contest  # noqa: E402
from waio import routes_content as waio_content  # noqa: E402
from waio import routes_problems as waio_problems  # noqa: E402
from waio import routes_planning as waio_planning  # noqa: E402
from waio import routes_sync as waio_sync  # noqa: E402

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

# ─── DATA MODELS ───
class AdminCreateCode(BaseModel):
    token: str = Field(..., example="inf-custom-token-2026")
    track: str = Field(..., example="informatics") # 'ai' or 'informatics'

class StudentActivate(BaseModel):
    token: str = Field(..., example="inf-custom-token-2026")
    full_name: str = Field(..., example="Oumar Diarra")

# ─── UPDATED PYDANTIC SCHEMA ───
class ProgressPayload(BaseModel):
    student_id: str = Field(..., example="oumar")
    track: str = Field(..., example="informatics")
    phase: int = Field(default=0)
    week: int = Field(default=0)
    day: int = Field(default=1)
    status: str = Field(..., example="in_progress") # "in_progress" or "completed"
    record_fail: bool = Field(default=False)         # Set True when a quiz check fails

# ─── API ENDPOINTS ───

@app.post("/api/admin/generate-code", status_code=status.HTTP_201_CREATED)
async def admin_generate_code(payload: AdminCreateCode):
    """
    Endpoint for administrators to seed authorized signup tokens into MongoDB.
    """
    token_clean = payload.token.strip().lower()
    
    # Avoid duplicate tokens
    existing = await students_collection.find_one({"token": token_clean})
    if existing:
        raise HTTPException(status_code=400, detail="Ce jeton d'inscription existe déjà.")
        
    new_code = {
        "token": token_clean,
        "track": payload.track,
        "status": "pending",
        "student_id": None,
        "full_name": None,
        "activated_at": None
    }
    await students_collection.insert_one(new_code)
    return {"status": "success", "message": f"Token '{token_clean}' registered by Admin."}


@app.post("/api/students/activate")
async def activate_profile(payload: StudentActivate):
    """
    Allows a student to claim a pre-generated administrative token.
    """
    token_clean = payload.token.strip().lower()
    name_clean = payload.full_name.strip()
    
    if not name_clean:
        raise HTTPException(status_code=400, detail="Le nom complet est requis.")

    # Locate the target token
    account = await students_collection.find_one({"token": token_clean})
    
    if not account:
        raise HTTPException(status_code=404, detail="Code d'inscription invalide ou introuvable.")
        
    if account["status"] == "active":
        raise HTTPException(
            status_code=400, 
            detail=f"Ce code a déjà été activé par {account['full_name']}. Veuillez l'utiliser dans l'onglet Connexion."
        )

    # Derive student_id from first name segment
    student_id = name_clean.split()[0].lower()

    # Update pending token blueprint with real structural profile attributes
    await students_collection.update_one(
        {"token": token_clean},
        {
            "$set": {
                "status": "active",
                "student_id": student_id,
                "full_name": name_clean,
                "activated_at": datetime.utcnow()
            }
        }
    )

    return {
        "status": "activated",
        "student_id": student_id,
        "track": account["track"],
        "token": token_clean
    }


@app.get("/api/students/verify/{token}")
async def verify_token(token: str):
    """
    Validates established active sessions.
    """
    student = await students_collection.find_one({"token": token.strip().lower(), "status": "active"})
    if not student:
        raise HTTPException(status_code=401, detail="Sceau d'accès invalide ou non activé.")
    
    return {
        "student_id": student["student_id"],
        "full_name": student["full_name"],
        "track": student["track"]
    }


# ─── UPDATED POST ENDPOINT ───
@app.post("/api/progress")
async def save_progress(payload: ProgressPayload):
    # Legacy lessons opened inside the Mages portal have no legacy session and post as
    # "anonymous_apprentice"; Mages records that progress itself, so drop these.
    if payload.student_id.strip().lower() == "anonymous_apprentice":
        return {"status": "ignored"}
    try:
        # Match pattern for specific student and lesson unit
        query = {
            "student_id": payload.student_id.lower(),
            "track": payload.track,
            "phase": payload.phase,
            "week": payload.week,
            "day": payload.day
        }
        
        # State updates
        update_operations = {
            "$set": {
                "status": payload.status,
                "last_updated": datetime.utcnow()
            }
        }
        
        # If the document is newly created, initialize the failure log to 0
        update_operations["$setOnInsert"] = {"fail_count": 0}
        
        # If an error event was triggered, increment the value by 1
        if payload.record_fail:
            update_operations["$inc"] = {"fail_count": 1}
            
        await progress_collection.update_one(query, update_operations, upsert=True)
        return {"status": "success", "message": "Indicateurs de performance mis à jour."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ─── UPDATED GET ENDPOINT ───
@app.get("/api/progress/{student_id}")
async def get_student_progress(student_id: str):
    """
    Returns every lesson unit this student has touched (in_progress or completed),
    keyed in a shape the dashboard can match directly against the syllabus.
    """
    cursor = progress_collection.find({"student_id": student_id.lower()})
    completed_quests = []
    async for doc in cursor:
        completed_quests.append({
            "track": doc["track"],
            "phase": doc["phase"],
            "week": doc["week"],
            "day": doc["day"],
            "status": doc.get("status", "in_progress"),
            "fail_count": doc.get("fail_count", 0)
        })
    return {"student_id": student_id, "completed_quests": completed_quests}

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
    return {"status": "received"}


static_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "static")
if os.path.exists(static_path):
    app.mount("/", StaticFiles(directory=static_path, html=True), name="static")
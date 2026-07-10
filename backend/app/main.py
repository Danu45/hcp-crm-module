from dotenv import load_dotenv
load_dotenv()
from typing import Dict, Any

from fastapi import FastAPI, Depends, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .db import get_db, Interaction
from .agent import run_agent

app = FastAPI(title="HCP CRM — AI Log Interaction API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # tighten this to your frontend origin in production
    allow_methods=["*"],
    allow_headers=["*"],
)

FIELD_MAP = {
    "hcpName": "hcp_name",
    "interactionType": "interaction_type",
    "date": "date",
    "time": "time",
    "location": "location",
    "attendees": "attendees",
    "topicsDiscussed": "topics_discussed",
    "materialsShared": "materials_shared",
    "sentiment": "sentiment",
    "followUpAction": "follow_up_action",
    "complianceFlag": "compliance_flag",
}


class AssistantRequest(BaseModel):
    message: str
    form: Dict[str, Any] = {}


class AssistantResponse(BaseModel):
    action: str
    updates: Dict[str, Any]
    trace: Dict[str, Any]
    complianceFlag: str = ""
    reply: str


@app.post("/api/assistant/message", response_model=AssistantResponse)
async def assistant_message(payload: AssistantRequest):
    """The LangGraph agent's single conversational entry point — this is what
    the chat panel on the right calls on every message, whether it's a fresh
    log or an edit to what's already on the form."""
    return await run_agent(payload.message, payload.form)


class InteractionIn(BaseModel):
    hcpName: str = ""
    interactionType: str = ""
    date: str = ""
    time: str = ""
    location: str = ""
    attendees: str = ""
    topicsDiscussed: str = ""
    materialsShared: str = ""
    sentiment: str = ""
    followUpAction: str = ""
    complianceFlag: str = ""


@app.post("/api/interactions")
def create_interaction(payload: InteractionIn, db: Session = Depends(get_db)):
    """Log Interaction tool: persists a finalized interaction record."""
    record = Interaction(**{FIELD_MAP[k]: v for k, v in payload.dict().items()})
    db.add(record)
    db.commit()
    db.refresh(record)
    return {"id": record.id, "status": "created"}


@app.get("/api/interactions")
def list_interactions(db: Session = Depends(get_db)):
    rows = db.query(Interaction).order_by(Interaction.id.desc()).all()
    return [
        {
            "id": r.id,
            "hcpName": r.hcp_name,
            "interactionType": r.interaction_type,
            "date": r.date,
            "time": r.time,
            "location": r.location,
            "attendees": r.attendees,
            "topicsDiscussed": r.topics_discussed,
            "materialsShared": r.materials_shared,
            "sentiment": r.sentiment,
            "followUpAction": r.follow_up_action,
            "complianceFlag": r.compliance_flag,
        }
        for r in rows
    ]


@app.patch("/api/interactions/{interaction_id}")
def edit_interaction(interaction_id: int, payload: InteractionIn, db: Session = Depends(get_db)):
    """Edit Interaction tool: patches an existing record. In production this
    would also write an audit_log row per changed field (see design doc)."""
    record = db.query(Interaction).filter(Interaction.id == interaction_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Interaction not found")
    for key, value in payload.dict(exclude_unset=True).items():
        setattr(record, FIELD_MAP[key], value)
    db.commit()
    return {"id": record.id, "status": "updated"}


@app.get("/api/health")
def health():
    return {"status": "ok"}

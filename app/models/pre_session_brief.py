"""Pydantic schemas for the Pre-Session Brief (PRD-5)."""

from typing import List, Optional

from pydantic import BaseModel, Field


class LastSessionInfo(BaseModel):
    date: Optional[str] = None
    days_ago: Optional[int] = None
    summary: Optional[str] = None


class HomeworkStatus(BaseModel):
    assigned: Optional[str] = None
    from_session_date: Optional[str] = None


class RiskHistory(BaseModel):
    flags: List[str] = Field(default_factory=list)
    last_mentioned: Optional[str] = None
    context: Optional[str] = None


class MedicationEntry(BaseModel):
    name: str
    dosage: Optional[str] = None
    notes: Optional[str] = None


class TreatmentContext(BaseModel):
    modality: Optional[str] = None
    diagnosis: List[str] = Field(default_factory=list)
    session_count: Optional[int] = None


class PreSessionBrief(BaseModel):
    """Structured brief returned by the LLM and served to the frontend."""

    client_name: str
    last_session: Optional[LastSessionInfo] = None
    active_threads: List[str] = Field(default_factory=list)
    homework_status: Optional[HomeworkStatus] = None
    risk_history: Optional[RiskHistory] = None
    medications: List[MedicationEntry] = Field(default_factory=list)
    treatment_context: Optional[TreatmentContext] = None

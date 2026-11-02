from datetime import datetime
from typing import Any, Dict, Optional
from pydantic import BaseModel, Field


class ArtifactType:
    ANALYSIS = "analysis"
    SUMMARY = "summary"
    DOCUMENTATION = "documentation"
    CASE_CONCEPTUALIZATION = "case_conceptualization"


class ArtifactInDB(BaseModel):
    """
    Generic artifact document for AI-generated outputs.
    Each artifact lives in its own collection based on `artifact_type`,
    or all share a single `artifacts` collection differentiated by type.
    """

    id: str = Field(default="", alias="_id")
    session_id: Optional[str] = None
    client_id: Optional[str] = None
    artifact_type: str
    content: Dict[str, Any] = Field(default_factory=dict)
    status: str = "pending"
    created_at: datetime = Field(default_factory=datetime.utcnow)

    model_config = {"populate_by_name": True, "arbitrary_types_allowed": True}


class ArtifactResponse(BaseModel):
    id: str
    session_id: Optional[str] = None
    client_id: Optional[str] = None
    artifact_type: str
    content: Dict[str, Any]
    status: str
    created_at: datetime

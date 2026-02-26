from datetime import datetime
from typing import List, Dict, Any
from pydantic import BaseModel, Field


class TranscriptionInDB(BaseModel):
    id: str = Field(default="", alias="_id")
    session_id: str
    provider: str
    transcript: List[Dict[str, Any]] = Field(default_factory=list)
    raw_audio_path: str
    status: str = "pending"
    created_at: datetime = Field(default_factory=datetime.utcnow)

    model_config = {"populate_by_name": True, "arbitrary_types_allowed": True}


class TranscriptionResponse(BaseModel):
    id: str
    session_id: str
    provider: str
    transcript: List[Dict[str, Any]]
    status: str
    created_at: datetime

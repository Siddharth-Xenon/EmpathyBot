from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class SessionCreate(BaseModel):
    client_name: str
    session_date: Optional[datetime] = None
    notes: Optional[str] = None


class SessionInDB(BaseModel):
    id: str = Field(default="", alias="_id")
    client_name: str
    session_date: datetime = Field(default_factory=datetime.utcnow)
    notes: Optional[str] = None
    audio_file_path: Optional[str] = None
    status: str = "created"
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    model_config = {"populate_by_name": True, "arbitrary_types_allowed": True}


class SessionResponse(BaseModel):
    id: str
    client_name: str
    session_date: datetime
    notes: Optional[str] = None
    audio_file_path: Optional[str] = None
    status: str
    created_at: datetime
    updated_at: datetime

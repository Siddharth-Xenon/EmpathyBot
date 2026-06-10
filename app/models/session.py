from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class SessionCreate(BaseModel):
    client_name: Optional[str] = None  # Now optional, will be auto-filled if client_id provided
    client_id: Optional[str] = Field(None, description="ID of the client this session belongs to")
    session_date: Optional[datetime] = None
    notes: Optional[str] = None


class SessionInDB(BaseModel):
    id: str = Field(default="", alias="_id")
    client_name: str
    client_id: Optional[str] = Field(default=None, description="Reference to the clients collection")
    session_date: datetime = Field(default_factory=datetime.utcnow)
    notes: Optional[str] = None
    audio_file_path: Optional[str] = None
    status: str = "created"
    is_archived: bool = False
    archived_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    model_config = {"populate_by_name": True, "arbitrary_types_allowed": True}


class SessionResponse(BaseModel):
    id: str = Field(..., validation_alias="_id")
    client_name: str
    client_id: Optional[str] = None
    session_date: datetime
    notes: Optional[str] = None
    audio_file_path: Optional[str] = None
    status: str
    is_archived: bool = False
    archived_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    
    model_config = {
        "populate_by_name": True,
        "arbitrary_types_allowed": True
    }

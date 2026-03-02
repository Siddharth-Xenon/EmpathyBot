from datetime import date, datetime
from typing import Optional

from pydantic import BaseModel, EmailStr, Field


class ClientCreate(BaseModel):
    """Schema for creating a new client."""
    name: str = Field(..., description="Full name of the client")
    phone: str = Field(..., description="Primary contact phone number")
    email: Optional[EmailStr] = Field(None, description="Optional email address")
    date_of_birth: Optional[date] = Field(None, description="Optional date of birth")


class ClientUpdate(BaseModel):
    """Schema for updating an existing client. All fields are optional."""
    name: Optional[str] = Field(None, description="Full name of the client")
    phone: Optional[str] = Field(None, description="Primary contact phone number")
    email: Optional[EmailStr] = Field(None, description="Optional email address")
    date_of_birth: Optional[date] = Field(None, description="Optional date of birth")
    status: Optional[str] = Field(None, description="Client status (active/inactive)")


class ClientInDB(BaseModel):
    """Schema representing a client document as stored in MongoDB."""
    id: str = Field(default="", alias="_id", description="MongoDB ObjectId string")
    name: str
    phone: str
    email: Optional[str] = None
    date_of_birth: Optional[date] = None
    status: str = Field(default="active", description="Status of the client")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)

    model_config = {
        "populate_by_name": True,
        "arbitrary_types_allowed": True
    }


class ClientResponse(BaseModel):
    """Schema for returning client details in API responses."""
    id: str = Field(..., validation_alias="_id", description="Unique client identifier")
    name: str = Field(..., description="Full name of the client")
    phone: str = Field(..., description="Primary contact phone number")
    email: Optional[str] = Field(None, description="Optional email address")
    date_of_birth: Optional[date] = Field(None, description="Optional date of birth")
    status: str = Field(..., description="Status of the client (active/inactive)")
    created_at: datetime = Field(..., description="When the client was created")
    updated_at: datetime = Field(..., description="When the client was last updated")
    
    model_config = {
        "populate_by_name": True,
        "arbitrary_types_allowed": True
    }

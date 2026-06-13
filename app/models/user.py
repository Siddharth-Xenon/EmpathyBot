"""Pydantic models for therapist user accounts (authentication)."""

from datetime import datetime

from pydantic import BaseModel, EmailStr, Field


class UserRegister(BaseModel):
    """Request body for creating a new therapist account."""
    email: EmailStr = Field(..., description="Login email (case-insensitive)")
    password: str = Field(..., min_length=8, max_length=128, description="Plaintext password (min 8 chars)")
    name: str = Field(..., min_length=1, description="Therapist's full name")


class UserLogin(BaseModel):
    """Request body for logging in."""
    email: EmailStr = Field(..., description="Account email")
    password: str = Field(..., description="Account password")


class UserInDB(BaseModel):
    """A user document as stored in MongoDB (includes the password hash)."""
    id: str = Field(default="", alias="_id")
    email: EmailStr
    name: str
    hashed_password: str
    is_active: bool = True
    created_at: datetime = Field(default_factory=datetime.utcnow)

    model_config = {"populate_by_name": True}


class UserResponse(BaseModel):
    """A user as returned to the client — never includes the password hash."""
    id: str = Field(..., description="Unique user (therapist) identifier")
    email: EmailStr
    name: str
    created_at: datetime


class TokenResponse(BaseModel):
    """Issued on successful register/login."""
    access_token: str = Field(..., description="JWT bearer token")
    token_type: str = Field(default="bearer", description="Always 'bearer'")
    user: UserResponse

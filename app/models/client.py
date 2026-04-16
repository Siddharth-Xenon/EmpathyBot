from datetime import date, datetime
from typing import List, Optional

from pydantic import BaseModel, EmailStr, Field


class Medication(BaseModel):
    """A single medication entry on a client's profile."""
    name: str = Field(..., description="Medication name")
    dosage: Optional[str] = Field(None, description="Dosage (e.g., '10mg daily')")
    notes: Optional[str] = Field(None, description="Additional notes")


class EmergencyContact(BaseModel):
    """Emergency contact information for a client."""
    name: str = Field(..., description="Contact person's name")
    phone: str = Field(..., description="Contact phone number")
    relationship: Optional[str] = Field(None, description="Relationship to client")


class ClientCreate(BaseModel):
    """Schema for creating a new client."""
    name: str = Field(..., description="Full name of the client")
    phone: str = Field(..., description="Primary contact phone number")
    email: Optional[EmailStr] = Field(None, description="Optional email address")
    date_of_birth: Optional[date] = Field(None, description="Optional date of birth")
    gender: Optional[str] = Field(None, description="Gender identity")
    pronouns: Optional[str] = Field(None, description="Preferred pronouns (e.g., she/her)")
    diagnosis: Optional[List[str]] = Field(None, description="Diagnosis codes or labels")
    treatment_modality: Optional[str] = Field(None, description="Treatment approach (e.g., CBT, DBT)")
    medications: Optional[List[Medication]] = Field(None, description="Current medications")
    risk_flags: Optional[List[str]] = Field(None, description="Risk indicators: SI, SH, abuse_history, substance_use")
    emergency_contact: Optional[EmergencyContact] = Field(None, description="Emergency contact info")
    referral_source: Optional[str] = Field(None, description="Referral source")
    insurance_reference: Optional[str] = Field(None, description="Insurance or billing reference")
    intake_notes: Optional[str] = Field(None, description="Free-form intake notes")


class ClientUpdate(BaseModel):
    """Schema for updating an existing client. All fields are optional."""
    name: Optional[str] = Field(None, description="Full name of the client")
    phone: Optional[str] = Field(None, description="Primary contact phone number")
    email: Optional[EmailStr] = Field(None, description="Optional email address")
    date_of_birth: Optional[date] = Field(None, description="Optional date of birth")
    status: Optional[str] = Field(None, description="Client status (active/inactive)")
    gender: Optional[str] = Field(None, description="Gender identity")
    pronouns: Optional[str] = Field(None, description="Preferred pronouns")
    diagnosis: Optional[List[str]] = Field(None, description="Diagnosis codes or labels")
    treatment_modality: Optional[str] = Field(None, description="Treatment approach")
    medications: Optional[List[Medication]] = Field(None, description="Current medications")
    risk_flags: Optional[List[str]] = Field(None, description="Risk indicators")
    emergency_contact: Optional[EmergencyContact] = Field(None, description="Emergency contact info")
    referral_source: Optional[str] = Field(None, description="Referral source")
    insurance_reference: Optional[str] = Field(None, description="Insurance or billing reference")
    intake_notes: Optional[str] = Field(None, description="Free-form intake notes")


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
    gender: Optional[str] = None
    pronouns: Optional[str] = None
    diagnosis: Optional[List[str]] = None
    treatment_modality: Optional[str] = None
    medications: Optional[List[Medication]] = None
    risk_flags: Optional[List[str]] = None
    emergency_contact: Optional[EmergencyContact] = None
    referral_source: Optional[str] = None
    insurance_reference: Optional[str] = None
    intake_notes: Optional[str] = None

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
    gender: Optional[str] = Field(None, description="Gender identity")
    pronouns: Optional[str] = Field(None, description="Preferred pronouns")
    diagnosis: Optional[List[str]] = Field(None, description="Diagnosis codes or labels")
    treatment_modality: Optional[str] = Field(None, description="Treatment approach")
    medications: Optional[List[Medication]] = Field(None, description="Current medications")
    risk_flags: Optional[List[str]] = Field(None, description="Risk indicators")
    emergency_contact: Optional[EmergencyContact] = Field(None, description="Emergency contact info")
    referral_source: Optional[str] = Field(None, description="Referral source")
    insurance_reference: Optional[str] = Field(None, description="Insurance or billing reference")
    intake_notes: Optional[str] = Field(None, description="Free-form intake notes")

    model_config = {
        "populate_by_name": True,
        "arbitrary_types_allowed": True
    }

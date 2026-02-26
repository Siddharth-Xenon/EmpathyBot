from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime


class TemplateSection(BaseModel):
    name: str = Field(
        ..., description="Name of the section (e.g., 'Subjective', 'Objective')"
    )
    description: Optional[str] = Field(
        None, description="Instructions for the clinical documentation"
    )
    required: bool = Field(True, description="Whether this section must be filled out")


class NoteTemplate(BaseModel):
    id: Optional[str] = Field(None, alias="_id")
    name: str = Field(..., description="Name of the template (e.g., 'SOAP Note')")
    description: Optional[str] = Field(
        None, description="Description of when to use this template"
    )
    sections: List[TemplateSection] = Field(
        ..., description="Sections that make up the note"
    )
    is_default: bool = Field(
        False, description="Whether this is the default template for the therapist"
    )
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class NoteTemplateCreate(BaseModel):
    name: str
    description: Optional[str] = None
    sections: List[TemplateSection]
    is_default: bool = False


class NoteTemplateUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    sections: Optional[List[TemplateSection]] = None
    is_default: Optional[bool] = None

from datetime import datetime
from typing import List, Optional
import uuid
from pydantic import BaseModel, Field
from enum import Enum


class TranscriptionStatus(str, Enum):
    PENDING = "pending"
    QUEUED = "queued"
    SUBMITTING = "submitting"
    PROVIDER_PROCESSING = "provider_processing"
    COMPLETED = "completed"
    FAILED = "failed"


class TranscriptSegment(BaseModel):
    id: str = Field(
        default_factory=lambda: uuid.uuid4().hex[:5], 
        description="Auto-generated unique identifier for the transcript segment"
    )
    speaker: str = Field(..., description="The label of the speaker, e.g., 'Speaker 0' or 'Speaker 1'")
    text: str = Field(..., description="The transcribed text spoken by the speaker")
    start_time: Optional[float] = Field(default=None, description="Start time of the utterance in seconds")
    end_time: Optional[float] = Field(default=None, description="End time of the utterance in seconds")


class TranscriptionInDB(BaseModel):
    id: str = Field(default="", alias="_id", description="MongoDB Document ID")
    session_id: str = Field(..., description="The ID of the session this transcription belongs to")
    provider: str = Field(
        ..., description="The transcription provider used, e.g., 'sarvam', 'google'"
    )
    transcript: List[TranscriptSegment] = Field(
        default_factory=list, description="The parsed and standardized transcript segments"
    )
    raw_audio_path: str = Field(..., description="Path to the uploaded raw audio file")
    status: TranscriptionStatus = Field(
        default=TranscriptionStatus.PENDING, description="Current status of the transcription"
    )
    error: Optional[str] = Field(
        default=None, description="Error message when the transcription failed"
    )
    attempts: int = Field(default=0, description="Number of submit attempts")
    poll_attempts: int = Field(default=0, description="Number of provider status polls")
    provider_job_id: Optional[str] = Field(
        default=None, description="Provider batch job identifier"
    )
    provider_state: Optional[str] = Field(
        default=None, description="Last observed provider job state"
    )
    next_poll_at: Optional[datetime] = Field(
        default=None, description="When the next status poll is due"
    )
    last_error: Optional[str] = Field(
        default=None, description="Most recent retryable error"
    )
    queued_at: Optional[datetime] = Field(
        default=None, description="When the job was queued for submission"
    )
    started_at: Optional[datetime] = Field(
        default=None, description="When the submit attempt started"
    )
    finished_at: Optional[datetime] = Field(
        default=None, description="When the job reached a terminal state"
    )
    lease_expires_at: Optional[datetime] = Field(
        default=None, description="Submit lease expiry"
    )
    poll_lease_expires_at: Optional[datetime] = Field(
        default=None, description="Poll lease expiry"
    )
    created_at: datetime = Field(
        default_factory=datetime.utcnow,
        description="Timestamp when the transcription record was created",
    )

    model_config = {"populate_by_name": True, "arbitrary_types_allowed": True}


class TranscriptionResponse(BaseModel):
    id: str = Field(..., description="Transcription record ID")
    session_id: str = Field(..., description="The ID of the session this transcription belongs to")
    provider: str = Field(..., description="The transcription provider used")
    transcript: List[TranscriptSegment] = Field(..., description="The parsed and standardized transcript segments")
    status: TranscriptionStatus = Field(..., description="Current status of the transcription")
    error: Optional[str] = Field(default=None, description="Error message when the transcription failed")
    attempts: int = Field(default=0, description="Number of submit attempts")
    poll_attempts: int = Field(default=0, description="Number of provider status polls")
    provider_job_id: Optional[str] = Field(default=None, description="Provider batch job identifier")
    provider_state: Optional[str] = Field(default=None, description="Last observed provider job state")
    next_poll_at: Optional[datetime] = Field(default=None, description="When the next status poll is due")
    last_error: Optional[str] = Field(default=None, description="Most recent retryable error")
    queued_at: Optional[datetime] = Field(default=None, description="When the job was queued for submission")
    started_at: Optional[datetime] = Field(default=None, description="When the submit attempt started")
    finished_at: Optional[datetime] = Field(default=None, description="When the job reached a terminal state")
    lease_expires_at: Optional[datetime] = Field(default=None, description="Submit lease expiry")
    poll_lease_expires_at: Optional[datetime] = Field(default=None, description="Poll lease expiry")
    created_at: datetime = Field(..., description="Timestamp when the transcription record was created")


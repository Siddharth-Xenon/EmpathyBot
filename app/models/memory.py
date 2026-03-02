"""
Pydantic response models for client memory endpoints.

These models shape the API responses for memories stored in mem0.
Memories are scoped per client and contain clinically relevant facts
extracted from therapy transcripts.
"""

from pydantic import BaseModel, Field


class MemoryResponse(BaseModel):
    """Schema for a single memory returned from mem0."""

    id: str = Field(..., description="Unique memory ID assigned by mem0")
    memory: str = Field(..., description="The extracted clinical fact text")
    user_id: str = Field(..., description="Client ID this memory belongs to")
    created_at: str = Field(..., description="ISO timestamp when the memory was created")
    updated_at: str = Field(..., description="ISO timestamp when the memory was last updated")
    metadata: dict = Field(
        default_factory=dict,
        description="Additional context (session_id, session_date)",
    )


class MemorySearchResponse(BaseModel):
    """Schema for a memory result from semantic search, includes relevance score."""

    id: str = Field(..., description="Unique memory ID assigned by mem0")
    memory: str = Field(..., description="The extracted clinical fact text")
    score: float = Field(..., description="Relevance score from vector search (0.0–1.0)")
    metadata: dict = Field(
        default_factory=dict,
        description="Additional context (session_id, session_date)",
    )
    created_at: str = Field(
        default="",
        description="ISO timestamp when the memory was created",
    )

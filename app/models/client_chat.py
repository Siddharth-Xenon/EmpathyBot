"""
Models for the client chat agent — a RAG chat where psychologists ask
questions about a specific client, grounded in session transcripts and
mem0 memories.
"""

from typing import List, Optional

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.chat import Message


class ClientChatRequest(BaseModel):
    """Chat request scoped to a single client."""

    messages: List[Message] = Field(
        ...,
        min_length=1,
        description="Conversation history, oldest first. Last message must be from the user.",
    )

    model_config = ConfigDict(
        json_schema_extra={
            "example": {
                "messages": [
                    {"role": "user", "content": "How has her sleep been over the last few sessions?"}
                ]
            }
        }
    )


class ChatSourceSession(BaseModel):
    """A session whose transcript was included in the chat context."""

    session_id: str = Field(..., description="MongoDB session ID")
    session_date: Optional[str] = Field(None, description="Date of the therapy session")


class ClientChatSources(BaseModel):
    """What grounding data was retrieved for this answer."""

    memories_used: int = Field(0, description="Number of mem0 memories retrieved")
    transcript_sessions: List[ChatSourceSession] = Field(
        default_factory=list,
        description="Sessions whose transcripts were provided as context",
    )


class ClientChatResponse(BaseModel):
    """The assistant's grounded answer plus retrieval provenance."""

    answer: str = Field(..., description="The assistant's response text")
    sources: ClientChatSources = Field(
        default_factory=ClientChatSources,
        description="Provenance of the retrieved context",
    )

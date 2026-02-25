from pydantic import BaseModel, Field
from typing import List


class Message(BaseModel):
    role: str = Field(..., description="Role of the sender (e.g., 'user', 'assistant')")
    content: str = Field(..., description="Content of the message")


class ChatRequest(BaseModel):
    messages: List[Message]
    prompt_version: str = Field(
        default="default", description="Version of the system prompt to use"
    )


class ChatResponse(BaseModel):
    response: str
    model_used: str
    prompt_version_used: str

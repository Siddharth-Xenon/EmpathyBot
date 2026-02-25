from google import genai
from google.genai import types
from app.services.base_llm import BaseLLM
from app.schemas.chat import Message
from typing import List
from app.config import settings


class GeminiService(BaseLLM):
    def __init__(self):
        self.client = genai.Client(
            api_key=settings.gemini_api_key if settings.gemini_api_key else None
        )

    async def chat(self, messages: List[Message], system_prompt: str) -> str:
        contents = []
        for msg in messages:
            role = "model" if msg.role == "assistant" else "user"
            contents.append(
                types.Content(role=role, parts=[types.Part.from_text(text=msg.content)])
            )

        config = types.GenerateContentConfig(
            system_instruction=system_prompt,
        )

        response = await self.client.aio.models.generate_content(
            model=settings.default_model,
            contents=contents,
            config=config,
        )

        return response.text

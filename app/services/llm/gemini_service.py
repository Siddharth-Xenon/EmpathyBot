from google import genai
from google.genai import types
from app.services.llm.base_llm import BaseLLM
from app.schemas.chat import Message
from typing import List, Type, Optional
from pydantic import BaseModel
from app.config import settings


class GeminiService(BaseLLM):
    def __init__(self):
        if settings.vertex_ai_enabled:
            kwargs = {}
            if settings.google_cloud_project:
                kwargs["project"] = settings.google_cloud_project
            if settings.gcp_region:
                kwargs["location"] = settings.gcp_region
            self.client = genai.Client(vertexai=True, **kwargs)
        else:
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

    async def generate_structured(
        self,
        prompt: str,
        schema: Type[BaseModel],
        system_prompt: Optional[str] = None,
        temperature: float = 0.2,
    ) -> BaseModel:
        config = types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=schema,
            temperature=temperature,
        )
        if system_prompt:
            config.system_instruction = system_prompt

        response = await self.client.aio.models.generate_content(
            model=settings.default_model,
            contents=[prompt],
            config=config,
        )

        try:
            return schema.model_validate_json(response.text)
        except Exception as e:
            raise ValueError(
                f"Failed to parse LLM structured output: {e}\nResponse: {response.text}"
            )

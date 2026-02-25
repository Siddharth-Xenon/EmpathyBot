from app.services.base_llm import BaseLLM
from app.services.gemini_service import GeminiService


def get_llm_service() -> BaseLLM:
    return GeminiService()

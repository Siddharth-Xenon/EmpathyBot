from app.services.llm.base_llm import BaseLLM
from app.services.llm.gemini_service import GeminiService


def get_llm_service() -> BaseLLM:
    return GeminiService()

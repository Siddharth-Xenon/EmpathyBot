from app.services.llm.base_llm import BaseLLM
from app.services.llm.gemini_service import GeminiService


def get_llm(provider: str = "gemini") -> BaseLLM:
    """
    Factory function to get an instance of an LLM provider.
    Currently defaults to Gemini.
    """
    provider = provider.lower()
    if provider == "gemini":
        return GeminiService()

    raise ValueError(f"Unknown LLM provider: {provider}")

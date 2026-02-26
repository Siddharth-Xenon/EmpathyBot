from abc import ABC, abstractmethod
from typing import List, Type, Optional
from app.schemas.chat import Message
from pydantic import BaseModel


class BaseLLM(ABC):
    @abstractmethod
    async def chat(self, messages: List[Message], system_prompt: str) -> str:
        """
        Abstract method for generating a chat response.
        """
        pass

    @abstractmethod
    async def generate_structured(
        self,
        prompt: str,
        schema: Type[BaseModel],
        system_prompt: Optional[str] = None,
        temperature: float = 0.2,
    ) -> BaseModel:
        """
        Abstract method for generating structured output matching a Pydantic schema.
        """
        pass

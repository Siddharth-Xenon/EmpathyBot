from abc import ABC, abstractmethod
from typing import List
from app.schemas.chat import Message


class BaseLLM(ABC):
    @abstractmethod
    async def chat(self, messages: List[Message], system_prompt: str) -> str:
        """
        Abstract method for generating a chat response.
        """
        pass

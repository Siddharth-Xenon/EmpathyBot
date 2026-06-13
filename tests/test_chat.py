from fastapi.testclient import TestClient
from app.main import app
from app.api.dependencies import get_llm_service
from app.security import create_access_token
from app.services.llm.base_llm import BaseLLM
from typing import List, Type, Optional
from app.schemas.chat import Message
from pydantic import BaseModel

client = TestClient(app)


def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


class MockLLMService(BaseLLM):
    async def chat(self, messages: List[Message], system_prompt: str) -> str:
        return "This is a mocked response."

    async def generate_structured(
        self,
        prompt: str,
        schema: Type[BaseModel],
        system_prompt: Optional[str] = None,
        temperature: float = 0.2,
    ) -> BaseModel:
        raise NotImplementedError("MockLLMService.generate_structured is not implemented")


app.dependency_overrides[get_llm_service] = MockLLMService


def test_websocket_chat():
    # The chat WebSocket now requires a valid JWT via the ?token= query param.
    token = create_access_token("test-user")
    with client.websocket_connect(f"/chat/ws?token={token}") as websocket:
        # Mock request
        websocket.send_json(
            {
                "messages": [{"role": "user", "content": "Hello"}],
                "prompt_version": "default",
            }
        )

        data = websocket.receive_json()
        assert "response" in data
        assert data["response"] == "This is a mocked response."
        assert data["prompt_version_used"] == "default"

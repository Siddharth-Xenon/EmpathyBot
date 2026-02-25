import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.api.dependencies import get_llm_service
from app.services.base_llm import BaseLLM
from typing import List
from app.schemas.chat import Message

client = TestClient(app)


def test_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


class MockLLMService(BaseLLM):
    async def chat(self, messages: List[Message], system_prompt: str) -> str:
        return "This is a mocked response."


app.dependency_overrides[get_llm_service] = MockLLMService


def test_websocket_chat():
    with client.websocket_connect("/chat/ws") as websocket:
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

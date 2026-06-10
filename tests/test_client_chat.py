import pytest
import pytest_asyncio
from bson import ObjectId
from httpx import AsyncClient, ASGITransport

from app.main import app


@pytest_asyncio.fixture
async def async_client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


@pytest.mark.asyncio
async def test_chat_unknown_client_returns_404(async_client: AsyncClient):
    missing_id = str(ObjectId())
    response = await async_client.post(
        f"/clients/{missing_id}/chat",
        json={"messages": [{"role": "user", "content": "How is the client doing?"}]},
    )
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_chat_empty_messages_returns_422(async_client: AsyncClient):
    missing_id = str(ObjectId())
    response = await async_client.post(
        f"/clients/{missing_id}/chat",
        json={"messages": []},
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_chat_last_message_must_be_user(async_client: AsyncClient):
    # Use any existing client so we get past the existence check
    list_response = await async_client.get("/clients/?limit=1")
    assert list_response.status_code == 200
    clients = list_response.json()
    if not clients:
        pytest.skip("No clients in database to test against")
    client_id = clients[0]["id"]

    response = await async_client.post(
        f"/clients/{client_id}/chat",
        json={"messages": [{"role": "assistant", "content": "Hello"}]},
    )
    assert response.status_code == 400
    assert "user" in response.json()["detail"].lower()

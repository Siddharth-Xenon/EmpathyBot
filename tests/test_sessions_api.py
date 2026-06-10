import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from app.main import app


@pytest_asyncio.fixture
async def async_client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


async def _create_client_and_session(async_client: AsyncClient) -> tuple[str, str]:
    """Helper: create a client and a session linked to it, return (client_id, session_id)."""
    client_resp = await async_client.post(
        "/clients/",
        json={"name": "Archive Tester", "phone": "555-4242"},
    )
    assert client_resp.status_code == 201
    client_id = client_resp.json()["id"]

    session_resp = await async_client.post(
        "/sessions/",
        json={"client_id": client_id, "notes": "Session to archive"},
    )
    assert session_resp.status_code == 200
    session_id = session_resp.json()["session"]["_id"]
    return client_id, session_id


@pytest.mark.asyncio
async def test_session_archive_and_restore_lifecycle(async_client: AsyncClient):
    client_id, session_id = await _create_client_and_session(async_client)

    # New sessions are not archived
    create_check = await async_client.get(f"/sessions/{session_id}")
    assert create_check.status_code == 200
    assert create_check.json()["session"].get("is_archived") is False

    # 1. Archive (soft delete) the session
    archive_resp = await async_client.delete(f"/sessions/{session_id}")
    assert archive_resp.status_code == 200
    archived = archive_resp.json()["session"]
    assert archived["is_archived"] is True
    assert archived["archived_at"] is not None

    # 2. Session still retrievable directly (not hard-deleted)
    get_resp = await async_client.get(f"/sessions/{session_id}")
    assert get_resp.status_code == 200
    assert get_resp.json()["session"]["is_archived"] is True

    # 3. Excluded from the default session list
    list_resp = await async_client.get("/sessions/")
    assert list_resp.status_code == 200
    assert not any(s["_id"] == session_id for s in list_resp.json()["sessions"])

    # 4. Included when include_archived=true
    list_all_resp = await async_client.get("/sessions/?include_archived=true")
    assert list_all_resp.status_code == 200
    assert any(s["_id"] == session_id for s in list_all_resp.json()["sessions"])

    # 5. Excluded from the client's session list by default
    client_sessions = await async_client.get(f"/clients/{client_id}/sessions")
    assert client_sessions.status_code == 200
    assert not any(s["_id"] == session_id for s in client_sessions.json())

    # 6. Included in the client's session list with include_archived=true
    client_sessions_all = await async_client.get(
        f"/clients/{client_id}/sessions?include_archived=true"
    )
    assert client_sessions_all.status_code == 200
    assert any(s["_id"] == session_id for s in client_sessions_all.json())

    # 7. Restore the session
    restore_resp = await async_client.post(f"/sessions/{session_id}/restore")
    assert restore_resp.status_code == 200
    restored = restore_resp.json()["session"]
    assert restored["is_archived"] is False
    assert restored["archived_at"] is None

    # 8. Back in the default lists
    list_after = await async_client.get("/sessions/")
    assert any(s["_id"] == session_id for s in list_after.json()["sessions"])
    client_sessions_after = await async_client.get(f"/clients/{client_id}/sessions")
    assert any(s["_id"] == session_id for s in client_sessions_after.json())


@pytest.mark.asyncio
async def test_archive_nonexistent_session_returns_404(async_client: AsyncClient):
    missing_id = "0123456789abcdef01234567"  # valid ObjectId shape, doesn't exist
    archive_resp = await async_client.delete(f"/sessions/{missing_id}")
    assert archive_resp.status_code == 404

    restore_resp = await async_client.post(f"/sessions/{missing_id}/restore")
    assert restore_resp.status_code == 404

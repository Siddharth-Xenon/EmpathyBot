import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from app.main import app

# Use an async fixture for the test client to test FastAPI endpoints
@pytest_asyncio.fixture
async def async_client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client

@pytest.mark.asyncio
async def test_client_crud_lifecycle(async_client: AsyncClient):
    # 1. Create a client
    create_response = await async_client.post(
        "/clients/",
        json={"name": "John Doe", "phone": "555-0100", "email": "john@example.com"}
    )
    if create_response.status_code != 201:
        print(f"FAILED TO CREATE CLIENT: {create_response.text}")
    assert create_response.status_code == 201
    
    client_data = create_response.json()
    assert client_data["name"] == "John Doe"
    assert client_data["phone"] == "555-0100"
    assert client_data["status"] == "active"
    assert "id" in client_data
    
    client_id = client_data["id"]

    # 2. Get the client
    get_response = await async_client.get(f"/clients/{client_id}")
    assert get_response.status_code == 200
    assert get_response.json()["name"] == "John Doe"

    # 3. Update the client
    update_response = await async_client.put(
        f"/clients/{client_id}",
        json={"phone": "555-0200"} # Only update phone
    )
    assert update_response.status_code == 200
    updated_data = update_response.json()
    assert updated_data["phone"] == "555-0200"
    assert updated_data["name"] == "John Doe" # Name should remain unchanged

    # 4. Search for the client
    search_response = await async_client.get("/clients/search?q=John")
    assert search_response.status_code == 200
    search_results = search_response.json()
    assert len(search_results) >= 1
    assert any(c["id"] == client_id for c in search_results)

    # 5. Delete the client (soft delete)
    delete_response = await async_client.delete(f"/clients/{client_id}")
    assert delete_response.status_code == 200
    
    # Verify soft delete by fetching again (it should still exist but have status 'inactive')
    get_deleted_response = await async_client.get(f"/clients/{client_id}")
    assert get_deleted_response.status_code == 200
    assert get_deleted_response.json()["status"] == "inactive"
    
    # 6. Verify client is excluded from list all
    list_response = await async_client.get("/clients/")
    assert list_response.status_code == 200
    list_results = list_response.json()
    assert not any(c["id"] == client_id for c in list_results)


@pytest.mark.asyncio
async def test_create_client_validation_error(async_client: AsyncClient):
    # Try to create a client without the required phone field
    create_response = await async_client.post(
        "/clients/",
        json={"name": "Jane Doe"} # Missing phone
    )
    # Pydantic should catch the validation error and return a 422
    assert create_response.status_code == 422


@pytest.mark.asyncio
async def test_session_client_relationship(async_client: AsyncClient):
    """Test creating a session linked to a client, then fetching it via the client's sessions route."""
    # 1. Create a client
    create_client_resp = await async_client.post(
        "/clients/",
        json={"name": "Session Tester", "phone": "555-9999"}
    )
    assert create_client_resp.status_code == 201
    client_id = create_client_resp.json()["id"]

    # 2. Create a session using the client_id
    create_session_resp = await async_client.post(
        "/sessions/",
        json={"client_id": client_id, "notes": "Test session notes"}
    )
    
    if create_session_resp.status_code != 200:
        print(f"FAILED TO CREATE SESSION: {create_session_resp.text}")
        
    assert create_session_resp.status_code == 200
    session_data = create_session_resp.json()["session"]
    assert session_data["client_id"] == client_id
    assert session_data["client_name"] == "Session Tester" # Auto-populated name
    
    session_id = session_data["_id"] # Session still uses _id convention from legacy code

    # 3. Retrieve the session via the client sessions endpoint
    get_sessions_resp = await async_client.get(f"/clients/{client_id}/sessions")
    assert get_sessions_resp.status_code == 200
    sessions_list = get_sessions_resp.json()
    assert len(sessions_list) >= 1
    
    found = any(s.get("id", s.get("_id")) == session_id for s in sessions_list)
    assert found


@pytest.mark.asyncio
async def test_expanded_fields_roundtrip(async_client: AsyncClient):
    """Test that new clinical fields round-trip correctly through create and get."""
    payload = {
        "name": "Clinical Test",
        "phone": "555-7777",
        "gender": "female",
        "pronouns": "she/her",
        "diagnosis": ["F41.1 - GAD", "F33.1 - MDD Recurrent"],
        "treatment_modality": "CBT",
        "medications": [
            {"name": "Escitalopram", "dosage": "10mg", "notes": "Morning"},
        ],
        "risk_flags": ["SI"],
        "emergency_contact": {"name": "Dr. Sharma", "phone": "555-0001", "relationship": "Psychiatrist"},
        "referral_source": "Self-referred",
        "insurance_reference": "POL-12345",
        "intake_notes": "Initial intake notes here.",
    }
    resp = await async_client.post("/clients/", json=payload)
    assert resp.status_code == 201
    data = resp.json()

    assert data["pronouns"] == "she/her"
    assert data["diagnosis"] == ["F41.1 - GAD", "F33.1 - MDD Recurrent"]
    assert data["treatment_modality"] == "CBT"
    assert data["risk_flags"] == ["SI"]
    assert data["medications"][0]["name"] == "Escitalopram"
    assert data["emergency_contact"]["name"] == "Dr. Sharma"
    assert data["referral_source"] == "Self-referred"
    assert data["intake_notes"] == "Initial intake notes here."

    # Verify GET returns the same
    get_resp = await async_client.get(f"/clients/{data['id']}")
    assert get_resp.status_code == 200
    get_data = get_resp.json()
    assert get_data["diagnosis"] == payload["diagnosis"]
    assert get_data["risk_flags"] == ["SI"]


@pytest.mark.asyncio
async def test_partial_update_expanded_fields(async_client: AsyncClient):
    """Test partial update: only update diagnosis, verify other new fields stay null."""
    resp = await async_client.post("/clients/", json={"name": "Partial Tester", "phone": "555-8888"})
    assert resp.status_code == 201
    client_id = resp.json()["id"]

    # Initially all new fields should be null
    get_data = (await async_client.get(f"/clients/{client_id}")).json()
    assert get_data["diagnosis"] is None
    assert get_data["risk_flags"] is None

    # Partial update: add diagnosis only
    update_resp = await async_client.put(
        f"/clients/{client_id}",
        json={"diagnosis": ["F41.1 - GAD"]}
    )
    assert update_resp.status_code == 200
    updated = update_resp.json()
    assert updated["diagnosis"] == ["F41.1 - GAD"]
    assert updated["risk_flags"] is None  # Untouched

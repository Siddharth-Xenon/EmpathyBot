"""Authentication and per-therapist data isolation tests.

These run against the REAL auth dependency (marked ``real_auth`` so the global
override in conftest is skipped). The DB-touching tests require a reachable
MongoDB, like the other integration tests.
"""

import uuid

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport

from app.main import app


@pytest_asyncio.fixture
async def async_client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


def _unique_email() -> str:
    return f"therapist-{uuid.uuid4().hex[:12]}@example.com"


@pytest.mark.asyncio
@pytest.mark.real_auth
async def test_protected_routes_reject_unauthenticated(async_client: AsyncClient):
    """Data routes must return 401 without a bearer token (no DB needed)."""
    assert (await async_client.get("/clients/")).status_code == 401
    assert (await async_client.get("/sessions/")).status_code == 401
    create = await async_client.post("/clients/", json={"name": "X", "phone": "1"})
    assert create.status_code == 401


@pytest.mark.asyncio
@pytest.mark.real_auth
async def test_register_login_me_flow(async_client: AsyncClient):
    email = _unique_email()
    password = "supersecret123"

    reg = await async_client.post(
        "/auth/register", json={"name": "Dr. A", "email": email, "password": password}
    )
    assert reg.status_code == 201, reg.text
    body = reg.json()
    assert body["token_type"] == "bearer"
    assert body["user"]["email"] == email.lower()
    token = body["access_token"]
    assert token

    # /auth/me with the token returns the same user
    me = await async_client.get(
        "/auth/me", headers={"Authorization": f"Bearer {token}"}
    )
    assert me.status_code == 200
    assert me.json()["email"] == email.lower()

    # Duplicate registration is rejected
    dup = await async_client.post(
        "/auth/register", json={"name": "Dr. A2", "email": email, "password": password}
    )
    assert dup.status_code == 409

    # Login returns a working token
    login = await async_client.post(
        "/auth/login", json={"email": email, "password": password}
    )
    assert login.status_code == 200
    assert login.json()["access_token"]

    # Wrong password -> 401
    bad = await async_client.post(
        "/auth/login", json={"email": email, "password": "wrong-password"}
    )
    assert bad.status_code == 401


@pytest.mark.asyncio
@pytest.mark.real_auth
async def test_client_data_isolated_between_therapists(async_client: AsyncClient):
    # Two separate therapist accounts
    a = (
        await async_client.post(
            "/auth/register",
            json={"name": "A", "email": _unique_email(), "password": "password123"},
        )
    ).json()
    a_headers = {"Authorization": f"Bearer {a['access_token']}"}

    b = (
        await async_client.post(
            "/auth/register",
            json={"name": "B", "email": _unique_email(), "password": "password123"},
        )
    ).json()
    b_headers = {"Authorization": f"Bearer {b['access_token']}"}

    # A creates a client
    created = await async_client.post(
        "/clients/",
        json={"name": "A's Patient", "phone": "555-1111"},
        headers=a_headers,
    )
    assert created.status_code == 201
    a_client_id = created.json()["id"]

    # B cannot see A's client in their list
    b_list = await async_client.get("/clients/", headers=b_headers)
    assert b_list.status_code == 200
    assert all(c["id"] != a_client_id for c in b_list.json())

    # B cannot fetch A's client by id -> 404
    b_get = await async_client.get(f"/clients/{a_client_id}", headers=b_headers)
    assert b_get.status_code == 404

    # A can still see their own client
    a_get = await async_client.get(f"/clients/{a_client_id}", headers=a_headers)
    assert a_get.status_code == 200
    assert a_get.json()["name"] == "A's Patient"

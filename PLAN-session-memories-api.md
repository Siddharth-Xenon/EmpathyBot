# Intern Task: Create Session Memories API Endpoint

## Overview
Currently, the application extracts and stores clinically relevant facts (memories) into mem0 during therapy sessions. While we have an endpoint to retrieve all memories for a specific client (`GET /{client_id}/memories`), we lack the ability to fetch memories that were generated during a specific session. 

**Your Task**: Implement a backend API endpoint that retrieves memories from `mem0` filtered by both `client_id` and `session_id`.

## Context & File Locations
1. **Memory Service** (`app/services/memory_service.py`): This file wraps the mem0 `AsyncMemoryClient`. It currently adds memories using `add_from_transcript`, passing metadata like `session_id` and `session_date`.
2. **Client Routes** (`app/api/routes/clients.py`): This file handles all client-related API endpoints.
3. **Tests** (`tests/api/test_clients_api.py` and `tests/services/test_memory_service.py`): The existing test suites where you will add your assertions.

---

## Step-by-Step Implementation Guide

### Step 1: Update the Memory Service
**File**: `app/services/memory_service.py`

You need to add a new method to the `MemoryService` class that fetches memories filtered by session.

1. Create an asynchronous method `get_by_session(self, client_id: str, session_id: str) -> List[Dict[str, Any]]`.
2. Determine how to filter mem0 results:
   - **Option A (Preferred)**: Check the mem0 documentation to see if `get_all` or `search` accepts a `filters` parameter (e.g., `filters={"session_id": session_id}`). If so, pass it in. Example:
     ```python
     await self.client.get_all(user_id=client_id, filters={"session_id": session_id})
     ```
   - **Option B (Fallback)**: If filter queries fail due to the vector store setup, simply use `await self.get_all(client_id, page_size=100)` and manually filter the results in Python by checking if `memory.get("metadata", {}).get("session_id") == session_id`.
3. Extract and return the final list of Memory models (dict representations).

### Step 2: Add the API Route
**File**: `app/api/routes/clients.py`

Create a new `GET` route under the client router.

1. **Path decorator**: `@router.get("/{client_id}/sessions/{session_id}/memories", response_model=List[MemoryResponse])`
2. **Function signature**:
    ```python
    async def get_session_memories(
        client_id: str,
        session_id: str,
        service: ClientService = Depends(get_client_service)
    ):
    ```
3. **Logic flow**:
   - Call `_require_mem0_enabled()` just like the other memory routes.
   - Verify the `client_id` exists using `await service.get_client(client_id)`. Raise a `404 Not Found` if the client doesn't exist.
   - Instantiate the `MemoryService` and call your new `get_by_session(client_id, session_id)` method.
   - Return the memories.

### Step 3: Write Unit Tests
**Files**: `tests/services/test_memory_service.py` and `tests/api/test_clients_api.py`

1. **Service Test**: Mock the mem0 SDK client and assert your new `get_by_session` method correctly routes variables and parses output.
2. **API Test**: Hit the endpoint `GET /api/v1/clients/{client_id}/sessions/{session_id}/memories` and assert you get a 200 OK with the correct mocked memory data. Ensure you also write a negative test for a non-existent client returning a 404.

---

## Acceptance Criteria
- [ ] New `MemoryService.get_by_session` method is strictly typed and documented using docstrings.
- [ ] New `GET /{client_id}/sessions/{session_id}/memories` route exists and returns HTTP 200 with accurate data format.
- [ ] The route gracefully handles missing credentials or inactive clients by returning standard 4xx/5xx responses.
- [ ] At least 1 positive and 1 negative unit test is added to the relevant test files. 
- [ ] Code passes all linters (`flake8`, `ruff`, etc.).

# Client Management Implementation Guide

This document defines the architecture, rules, and conventions for the Client Management feature in Empathy. **Read this document carefully before making any modifications to `client_service.py` or related files.**

---

## 🏗️ Architecture

The client management feature follows the standard project conventions with a clear separation of concerns across four layers:

1. **Routing (`app/api/routes/clients.py`)**: Handles HTTP requests, input validation via dependencies, and mapping to service methods.
2. **Business Logic (`app/services/client_service.py`)**: The `ClientService` orchestrates interactions. This is the **only layer** that should contain conditional logic (e.g. verifying a client exists before linking a session). It must never query MongoDB directly.
3. **Data Access (`app/repositories/client_repository.py`)**: The `ClientRepository` encapsulates all MongoDB interactions for the `clients` collection. 
4. **Data Models (`app/models/client.py`)**: Pydantic models (`ClientCreate`, `ClientUpdate`, `ClientResponse`, `ClientInDB`) define the data schemas for API requests, MongoDB storage, and API responses.

## 🔗 The Client-Session Relationship

**Rule: Clients must exist before a Session can be linked to them.**
- A Session is linked to a Client via the `client_id` foreign key stored on the Session document.
- The `client_name` attribute on the Session is primarily **denormalized** for fast frontend rendering and backwards compatibility with earlier versions of Empathy.
- **Auto-population**: When `POST /sessions` receives a `client_id`, the `SessionService` will look up the `Client` via `ClientRepository` and automatically override/populate `Session.client_name`. This guarantees truthfulness at the time of session creation.

## 🛑 Strict Rules for Modifying `ClientService`

When adding new features or changing existing logic in `client_service.py`, you **MUST** adhere to the following:

1. **Validation & Exception Handling**:
    Service methods must raise standard Python exceptions (e.g., `ValueError`) when business rules are violated (such as a client not found). The Routing layer (`clients.py` or `sessions.py`) is responsible for catching these and raising `HTTPException` (e.g. `400 Bad Request` or `404 Not Found`). **Never import or throw `fastapi.HTTPException` inside `client_service.py`**.

2. **Soft Deletes**:
    Clients are **never** hard-deleted from the database.
    - `ClientService.delete_client` changes the `status` string from `active` to `inactive`.
    - `ClientService.list_clients`, `ClientService.search_clients`, and the underlying `ClientRepository` queries must always strictly filter for `{"status": "active"}`.
    - Do **not** inadvertently restore deleted clients unless a specific "restore" business feature is being built.

3. **No Circular Dependencies**:
    `SessionService` inherently depends on `ClientRepository` (to resolve `client_id` to `client_name`). Therefore, `ClientService` must **NEVER** depend on `SessionRepository` or `SessionService` to avoid circular imports.
    - **Current Implementation**: When fetching sessions for a specific client (`get_client_sessions`), `ClientService` handles it by having its own dependency on `SessionRepository`. This flow is strictly unidirectional down to the repos:
      ```
      Routes -> ClientService -> SessionRepository (ALLOWED)
      Routes -> SessionService -> ClientService (NOT ALLOWED, use ClientRepository instead)
      Routes -> SessionService -> ClientRepository (ALLOWED)
      ```
      Do not break this pattern.

4. **Response Serialization (The `id` vs `_id` problem)**:
    When parsing MongoDB dictionaries into Pydantic Response schemas in the service layer, remember that MongoDB uses `_id` and the frontend expects `id`. 
    - The Pydantic `ClientResponse` model natively handles this using `id: str = Field(..., validation_alias="_id")` and `model_config = {"populate_by_name": True}`. 
    - Do not manually construct `{"id": str(doc["_id"])}` dictionaries in the Service. Let Pydantic do its job.

5. **Search Logic Context**:
    `ClientService.search_clients` delegates a regex search to `ClientRepository`. This operation is currently unoptimized (no compound text indexes on MongoDB). If scaling, this is the first method that will require database indexing and query updates.

---

## 🧪 Testing Guidelines

Any changes to `ClientService` must be accompanied by updates to `tests/test_clients_api.py`.

- The test suite uses `httpx.AsyncClient`.
- Async test fixtures are decorated with `@pytest_asyncio.fixture`.
- To test the database relation, you must mock or instantiate the DB connection and assert `client_id` strictly.
- **Important Note**: When asserting test dictionaries parsed via `response.json()`, assert on `"id"` (not `"_id"`), as the `validation_alias` standardizes the output to `id`.

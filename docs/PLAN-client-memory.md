# Plan: Client Memory Backend — Option A (Vector Memory via mem0 Platform)

## Context

Psychologists have no way to carry knowledge forward across sessions. After implementing client profiles and session linking, the next step is **Longitudinal Client Memory** — automatically extracting and storing key facts from therapy transcripts so they can be retrieved across sessions.

We're implementing **Option A** from the brainstorm: auto-extract with custom instructions using **mem0 Platform API (free tier)**, **vector memory only** (graph memory deferred).

**Trigger:** After transcription completes → send transcript to mem0 → memories auto-extracted and stored
**Surfacing:** API endpoints on the client route to search/list/delete memories

---

## Architecture Decision: Standalone Service (NOT IAServiceFeature)

Memory extraction is **not** an `IAServiceFeatsure` because:
- It doesn't produce an artifact stored in MongoDB's `artifacts` collection
- It stores data in an external system (mem0), not locally
- It's scoped to a **client** (cross-session), not to a single session like other features
- It should run automatically after transcription, not via `run-feature` endpoint

Instead: a standalone `MemoryService` that wraps the mem0 `AsyncMemoryClient`.

---

## Implementation Steps

### Step 1: Config & Dependencies

**File: `app/config.py`** — Add mem0 settings
```
mem0_api_key: str = ""
mem0_enabled: bool = False
```

**File: `.env`** — Add credentials
```
MEM0_API_KEY=<from app.mem0.ai>
MEM0_ENABLED=true
```

**Install:** `pip install mem0ai`

---

### Step 2: Memory Service (core integration layer)

**New file: `app/services/memory_service.py`**

Wraps `AsyncMemoryClient` from mem0. Scopes all memories by `user_id = client_id`.

Methods:
- `add_from_transcript(client_id, transcript, session_id, session_date)` — Formats transcript as messages, calls `mem0.add()` with therapy custom instructions and `metadata={"session_id": ..., "session_date": ...}`
- `search(client_id, query, limit=10)` — Calls `mem0.search()` filtered by user_id
- `get_all(client_id, page=1, page_size=50)` — Calls `mem0.get_all()` for a client
- `delete_memory(memory_id)` — Deletes a single memory
- `delete_all_for_client(client_id)` — Deletes all memories for a client (used on client deletion)

**Custom instructions** (passed per-call or set at project level):
```
Extract clinically relevant facts from therapy session transcripts:
- Client biographical facts (family members, occupation, living situation, relationships)
- Diagnoses, symptoms, and severity changes
- Medications (name, dosage, changes, side effects)
- Treatment goals, progress, and homework assignments
- Risk factors (suicidal ideation, self-harm, abuse disclosures)
- Key emotional themes and triggers

Do NOT extract:
- Session logistics (scheduling, payment, insurance)
- Greetings, small talk, filler conversation
- Therapist's own reflections or countertransference notes
```

**Key details:**
- Use `AsyncMemoryClient(api_key=settings.mem0_api_key)`
- Pass `enable_graph=False` on all calls (graph deferred)
- Transcript formatted as `[{"role": "user", "content": "Speaker X: text"}]` messages for mem0's `add()`
- Service initialized lazily (not if `mem0_enabled=False`)

---

### Step 3: Trigger Memory Extraction After Transcription

**File: `app/services/session_service.py`** — Modify `upload_audio()`

After line 109 (`update_status → "transcribed"`), add:
```python
# Auto-extract memories if mem0 is enabled and session has a client_id
if settings.mem0_enabled and session.get("client_id"):
    try:
        memory_service = MemoryService()
        await memory_service.add_from_transcript(
            client_id=session["client_id"],
            transcript=transcript,
            session_id=session_id,
            session_date=str(session.get("session_date", ""))
        )
    except Exception as e:
        logger.warning(f"Memory extraction failed for session {session_id}: {e}")
```

**Important:** Memory extraction is fire-and-forget with error logging — it must never block or fail the transcription flow.

---

### Step 4: API Endpoints for Memory (on client routes)

**File: `app/api/routes/clients.py`** — Add 4 new endpoints under the client router:

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/clients/{client_id}/memories` | List all memories for a client (paginated) |
| GET | `/clients/{client_id}/memories/search?q=...` | Semantic search across client's memories |
| DELETE | `/clients/{client_id}/memories/{memory_id}` | Delete a specific memory |
| DELETE | `/clients/{client_id}/memories` | Delete all memories for a client |

These live on the **client router** (not sessions) because memories are scoped to clients, not individual sessions.

---

### Step 5: Pydantic Response Models

**New file: `app/models/memory.py`**

```python
class MemoryResponse(BaseModel):
    id: str
    memory: str              # The extracted fact text
    user_id: str             # = client_id
    created_at: str
    updated_at: str
    metadata: dict = {}      # Contains session_id, session_date

class MemorySearchResponse(BaseModel):
    id: str
    memory: str
    score: float             # Relevance score from vector search
    metadata: dict = {}
    created_at: str
```

---

### Step 6: Cascade Delete — Client Deletion Clears Memories

**File: `app/services/client_service.py`** — Modify `delete_client()`

When a client is soft-deleted, also delete their mem0 memories:
```python
if settings.mem0_enabled:
    memory_service = MemoryService()
    await memory_service.delete_all_for_client(client_id)
```

---

## Files to Create/Modify

| File | Action | Purpose |
|------|--------|---------|
| `app/config.py` | Modify | Add `mem0_api_key`, `mem0_enabled` |
| `app/services/memory_service.py` | **Create** | mem0 AsyncMemoryClient wrapper |
| `app/models/memory.py` | **Create** | Pydantic response models |
| `app/services/session_service.py` | Modify | Trigger memory extraction after transcription |
| `app/api/routes/clients.py` | Modify | Add 4 memory endpoints |
| `app/services/client_service.py` | Modify | Cascade delete memories on client deletion |
| `.env` | Modify | Add MEM0_API_KEY, MEM0_ENABLED |
| `requirements.txt` | Modify | Add `mem0ai` dependency |

---

## Verification

1. **Unit test:** Mock `AsyncMemoryClient` → test `MemoryService` methods
2. **Integration test:**
   - Create client → Create session → Upload audio → Verify mem0 `add` was called with correct `user_id` and custom instructions
   - Call `GET /clients/{id}/memories` → Verify memories returned
   - Call `GET /clients/{id}/memories/search?q=medication` → Verify semantic search works
   - Delete client → Verify `delete_all` called on mem0
3. **Manual test via Swagger:**
   - Upload audio for a session linked to a client
   - Check memories via `GET /clients/{client_id}/memories`
   - Search via `GET /clients/{client_id}/memories/search?q=family`
   - Delete a memory, verify it's gone

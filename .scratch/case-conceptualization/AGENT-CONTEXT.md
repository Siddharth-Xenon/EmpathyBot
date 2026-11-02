# Case Conceptualization — Shared Implementation Context

> Read this **and** your assigned issue file before writing code. This is the distilled, code-level map of the existing patterns you must clone. All paths are relative to repo root `D:\project\Empathy`.

## Product framing (one line)
A **living, per-Client CBT formulation** the AI drafts from the Client's whole history; the Therapist owns and refines it over time. It is a **client-scoped Artifact**, NOT a session-scoped `IAServiceFeature`. (ADR-0001.)

## House rules
- Follow `CLAUDE.md`: typed Pydantic models, FastAPI conventions, self-documenting names, structured errors. Match the surrounding code's style.
- Backend tests use `@pytest.mark.asyncio` explicitly (pytest-asyncio strict mode, no `asyncio_mode=auto`).
- `"Session"` = therapy session. `"Client"` is the preferred term.

---

## The locked schema (slice 01 defines it; later slices FILL it, never reshape it)

New file: `app/models/case_conceptualization.py`. Every formulation element gets an `id` so it is addressable by `PATCH` edits (slice 05) and `ProposedRevision.target_id` (slices 07–08). IDs are assigned **deterministically by the service after generation**, never trusted to the LLM.

```python
from __future__ import annotations
from datetime import datetime
from typing import List, Optional, Literal
from pydantic import BaseModel, Field

Confidence       = Literal["tentative", "supported", "well_established"]
SourceType       = Literal["transcript", "note", "memory"]
ConceptStatus    = Literal["ai_draft", "therapist_reviewed"]
ChangeType       = Literal["add", "strengthen", "contradict", "modify"]
RevisionStatus   = Literal["pending", "accepted", "rejected"]
RiskIndicatorType= Literal["SI", "SH", "abuse", "substance"]
RiskSource       = Literal["profile", "session_risk_flag"]

class Evidence(BaseModel):
    quote: Optional[str] = None
    source_type: SourceType
    session_id: Optional[str] = None
    segment_id: Optional[str] = None          # transcript segment -> click-to-verify

class Hypothesis(BaseModel):
    id: Optional[str] = None                  # assigned by service, addressable
    text: str
    confidence: Confidence = "tentative"
    evidence: List[Evidence] = Field(default_factory=list)
    edited_by_therapist: bool = False

class BeliefNode(Hypothesis):
    links: List[str] = Field(default_factory=list)   # ids of related belief nodes

class MaintenanceCycle(Hypothesis):
    name: str = ""
    steps: List[str] = Field(default_factory=list)

class SituationLink(Hypothesis):
    situation: str = ""
    automatic_thought: str = ""
    meaning: str = ""
    emotion: str = ""
    behaviour: str = ""

class RiskIndicator(BaseModel):
    type: RiskIndicatorType
    source: RiskSource
    session_id: Optional[str] = None
    detail: Optional[str] = None              # explanation text (no score/level ever)

class RiskFormulation(BaseModel):
    indicators: List[RiskIndicator] = Field(default_factory=list)
    understanding: str = ""                   # when no indicators -> not-a-risk-assessment statement
    linked_factor_ids: List[str] = Field(default_factory=list)

class FivePs(BaseModel):
    predisposing: List[Hypothesis] = Field(default_factory=list)
    precipitating: List[Hypothesis] = Field(default_factory=list)
    perpetuating: List[MaintenanceCycle] = Field(default_factory=list)
    protective: List[Hypothesis] = Field(default_factory=list)

class CognitiveModel(BaseModel):
    core_beliefs: List[BeliefNode] = Field(default_factory=list)
    intermediate_beliefs: List[BeliefNode] = Field(default_factory=list)
    coping_strategies: List[Hypothesis] = Field(default_factory=list)
    situations: List[SituationLink] = Field(default_factory=list)

DISCLAIMER = (
    "AI-drafted hypothesis — requires clinical review. This is not a clinical "
    "assessment or diagnosis; verify every inference against your own clinical judgement."
)

class CaseConceptualization(BaseModel):
    version: int = 1
    status: ConceptStatus = "ai_draft"
    generated_at: datetime = Field(default_factory=datetime.utcnow)
    model_used: Optional[str] = None
    source_fingerprint: Optional[str] = None
    disclaimer: str = DISCLAIMER
    presenting_problems: List[Hypothesis] = Field(default_factory=list)
    five_ps: FivePs = Field(default_factory=FivePs)
    cognitive_model: CognitiveModel = Field(default_factory=CognitiveModel)
    risk: RiskFormulation = Field(default_factory=RiskFormulation)

class ProposedRevision(BaseModel):
    target_id: str                            # element id, or the literal "new"
    target_section: Optional[str] = None      # which list a "new" element joins
    change_type: ChangeType
    text: str
    rationale: str = ""
    evidence: List[Evidence] = Field(default_factory=list)
    status: RevisionStatus = "pending"
```

> **Gemini structured-output caveat:** the real `generate_structured` passes `response_schema=schema` to Gemini, which dislikes some `Optional`/union/`default` shapes. All tests use a **FakeLLM**, so this never bites in tests. Real-generation schema-compat tuning is slice 02's concern (HITL). If the LLM must emit a slightly looser schema than the persisted one, generate into a permissive shape then normalize — but keep the persisted `CaseConceptualization` exactly as above.

---

## Backend: the service to clone — `PreSessionBriefService`
`app/services/pre_session_brief_service.py`. Build `app/services/case_conceptualization_service.py` modeled on it.

- Module constant: `ARTIFACT_TYPE = "case_conceptualization"`.
- Constructor `__init__(self, db: AsyncIOMotorDatabase, user_id: str)`: store `self.user_id = user_id`; build `ClientRepository(db)`, `SessionRepository(db)`, `ArtifactRepository(db)`; `self.llm = get_llm()`. **Import `from app.services.llm.llm_factory import get_llm`** so tests can monkeypatch `app.services.case_conceptualization_service.get_llm`.
- **Ownership FIRST, always:** `client = await self.client_repo.get_by_id(client_id, self.user_id)`; if `None`, return `None` (route → 404 or 204 per issue). The artifact repo does NOT scope by `user_id` — ownership is enforced here. This is non-negotiable for cross-therapist isolation.
- **Deterministic overlay AFTER the LLM:** factual fields (diagnosis, modality, risk indicators) come from the Client profile, never trusted to the model. Mirror brief lines 145-172 (overwrite modality/diagnosis; **union** risk so profile risk is never dropped).
- **LLM call shape:** `rendered = prompt_manager.get("case_conceptualization", **vars)` → then `await self.llm.generate_structured(prompt="<trigger>", schema=CaseConceptualization, system_prompt=rendered.text, temperature=rendered.temperature)`.

### Empty case
Return `None` when the Client has **no transcribed sessions** (issue 01 wants 204 specifically for *no transcribed sessions*). A session is transcribed when its `status == "transcribed"`. Check the client's session log for at least one transcribed session before generating.

### Persistence & versioning (DIVERGES from the brief — read carefully)
The brief does **delete-then-create** (one artifact). Case Conceptualization **keeps history**:
- `_persist_new_version(client_id, concept, fingerprint)`: `await self.artifact_repo.create(client_id=client_id, artifact_type=ARTIFACT_TYPE, content=concept.model_dump(), user_id=self.user_id, source_fingerprint=fingerprint)` — **does NOT delete** prior artifacts.
- "Current" = newest = `get_by_client_and_type(client_id, ARTIFACT_TYPE)[0]` (repo sorts `created_at` desc).
- Version history (slice 08) = the full list from `get_by_client_and_type`, newest-first.
- `content.version` is the version integer (lives inside the artifact `content`, since the Mongo artifact doc has no top-level `version`).
- **PATCH edits (slice 05) mutate the current version in place** — you must add `ArtifactRepository.update_content(self, artifact_id: str, content: dict) -> bool` (see repo section). Do NOT create a new version on a plain edit; new versions come only from accepting revisions (slice 08).

### Staleness / fingerprint (slice 06 — reuse the brief's mechanism verbatim)
`_compute_session_fingerprint(client_id)` (brief lines 97-112): `sessions = await self.session_repo.list_by_client(client_id, self.user_id)`; `parts = sorted(f"{s['_id']}:{s['status']}:{s['updated_at']}" for s in sessions)`; `sha256("|".join(parts))`. Store as the artifact `source_fingerprint`. Stale ⇔ stored fingerprint ≠ current fingerprint. A newly added or (re-)transcribed session changes `status`/`updated_at` → hash changes → stale.

---

## Backend: data sources for generation (slice 02 / 03 / 04)
- **Client profile (dict):** `await client_repo.get_by_id(client_id, user_id)`. Fields: `name`, `diagnosis: List[str]`, `treatment_modality: str` (NOTE the name), `risk_flags: List[str]` (values: `SI, SH, abuse_history, substance_use`), `medications`. Access with `.get(...)`.
- **Sessions (client log):** `await session_repo.list_by_client(client_id, user_id, limit=50)` → list of dicts newest-first; each has `_id`, `status`, `session_date`, `created_at`, `updated_at`. "Recent" = front of list.
- **Clinical Notes (documentation artifacts):** keyed by **session_id**, type `"documentation"`. To get a client's notes: list sessions → for each `sid`: `await artifact_repo.get_by_session_and_type(sid, "documentation")`. Content shape: `content["content"]` = list of `{section_name, content_blocks:[{text, source_line_ids: {segment_id: excerpt}, has_unverified_claims}]}`; `content["risk_flags"]` = per-session risk (see below); `content["document_format"]`.
- **mem0 Memory:** guard `if settings.mem0_enabled`; `from app.services.memory_service import MemoryService`; `await MemoryService().get_all(client_id, page=1, page_size=50)`; wrap in try/except → `[]`. Each item: `{memory, metadata:{session_id, session_date}, categories, ...}`.
- **Transcripts (verbatim + segment refs):** `from app.repositories.artifact_repository import TranscriptionRepository` (it lives in the same file as `ArtifactRepository`). `await transcription_repo.get_by_session(session_id)` → `{transcript: [TranscriptSegment]}`; segment = `{id, speaker, text, start_time, end_time}`. **`segment.id` is the `segment_id`** for evidence/click-to-transcript. Skip transcriptions whose status != completed. Pattern to copy: `ClientChatService._fetch_recent_transcripts` (`app/services/client_chat_service.py:128-165`).
- **Risk — two sources, consolidate deterministically (slice 04):**
  1. Profile: `client["risk_flags"]` (`List[str]`).
  2. Per-session doc-gen: in each `"documentation"` artifact, `content["risk_flags"]` = `{risk_detected: bool, risk_type: List[str] ("SI"/"SH"/"Abuse"), explanation: str, flagged_line_ids: List[int]}`. `flagged_line_ids` are POSITIONAL ints into `transcription["transcript"]` — map `transcript[i]["id"]` to get the `segment_id`.
  Consolidate = union of profile flags (`source="profile"`) + per-session `risk_type` (`source="session_risk_flag"`, with `session_id` + `detail=explanation`). Normalize labels to the `RiskIndicatorType` literals (`SI`/`SH`/`abuse`/`substance`).

---

## Backend: Artifact model & repository
`app/models/artifacts.py`: `ArtifactType` is a plain constants class (`ANALYSIS/SUMMARY/DOCUMENTATION`). Add `CASE_CONCEPTUALIZATION = "case_conceptualization"` to it for discoverability (the brief uses a service-level constant; do both — add to the class AND keep `ARTIFACT_TYPE` in the service). `ArtifactInDB`/`ArtifactResponse` lack `user_id`/`source_fingerprint`/`version` (those live only in the raw Mongo doc) — you don't need to round-trip through these models; read raw dicts like the brief does.

`app/repositories/artifact_repository.py` (collection `"artifacts"`). Existing methods you'll use:
- `create(artifact_type, content, session_id=None, client_id=None, user_id=None, status="completed", source_fingerprint=None) -> str`
- `get_by_client_and_type(client_id, artifact_type) -> List[dict]` (newest-first)
- `get_by_session_and_type(session_id, artifact_type) -> List[dict]`
- `delete(artifact_id) -> bool`

**Add for this feature (slice 05):**
```python
async def update_content(self, artifact_id: str, content: Dict[str, Any]) -> bool:
    result = await self.collection.update_one(
        {"_id": ObjectId(artifact_id)}, {"$set": {"content": content}}
    )
    return result.modified_count > 0
```
(`ObjectId` is already imported in that module.)

---

## Backend: routes — `app/api/routes/clients.py` (router mounted at `/clients`)
Mirror the pre-session-brief handler (lines 176-205): `Depends(get_current_user_id)`, `db = await get_database()`, lazy service import inside the handler, `Response(status_code=204)` for `None`, else a dict envelope. Auth dependency is overridden to `TEST_USER` in tests automatically.

Endpoints to add across slices (all `Depends(get_current_user_id)`, ownership verified in service):
- `GET  /clients/{client_id}/conceptualization` → current version; `204` when no transcribed sessions / none yet. Envelope: `{"status":"success","conceptualization": {...}, "stale": bool}` (slice 06 adds `stale`).
- `POST /clients/{client_id}/conceptualization` → if none exists, generate v1 and return it; if one exists, return `ProposedRevision`s (slice 07). Support `?force=true`/`regenerate`.
- `POST /clients/{client_id}/conceptualization/revisions` → apply accept/reject; accepted merge into a NEW version (slice 08).
- `PATCH /clients/{client_id}/conceptualization` → save therapist edits to current version; flips `status` to `therapist_reviewed` (slice 05).
- `GET  /clients/{client_id}/conceptualization/versions` → history newest-first (slice 08).

Use a true `404` (not 204) for a missing/unowned client on the mutating routes; reserve `204` for "owned client but no transcribed sessions / no formulation yet" on `GET`.

### LOCKED API CONTRACT (backend + frontend must agree exactly)
All bodies are JSON. `<concept>` = `CaseConceptualization.model_dump()`. `<revision>` = `ProposedRevision.model_dump()`.
- `GET /clients/{id}/conceptualization`
  - `404` unowned/missing client · `204` owned but no transcribed sessions / none yet
  - `200` → `{"status":"success","conceptualization": <concept>, "stale": <bool>, "version": <int>}`  (slice 06 supplies `stale`; until then `stale` may be `false`)
- `POST /clients/{id}/conceptualization?force=<bool>`
  - `404` unowned · `204` no transcribed sessions
  - When NO current version exists, OR `force=true` → generate and return `200 {"status":"success","conceptualization": <concept>, "stale": false, "version": <int>}`
  - When a current version exists and `force` is absent/false → **propose, do not overwrite**: `200 {"status":"success","revisions": [<revision>...], "based_on_version": <int>}` (slice 07). Before slice 07 lands this branch may return the current concept; frontend must handle BOTH a `conceptualization` key and a `revisions` key in the POST response.
- `POST /clients/{id}/conceptualization/revisions`
  - Request body: `{"revisions": [<revision with status set to "accepted" or "rejected">...]}`
  - `200` → `{"status":"success","conceptualization": <new-version concept>, "version": <int>}` (accepted merged into a NEW version; prior retained)
- `PATCH /clients/{id}/conceptualization`
  - Request body: `{"conceptualization": <full edited concept>}`
  - Backend diffs against current, sets `edited_by_therapist=true` on changed `Hypothesis` elements, flips `status` to `therapist_reviewed`, updates the CURRENT version in place (no new version)
  - `200` → `{"status":"success","conceptualization": <updated concept>}`
- `GET /clients/{id}/conceptualization/versions`
  - `200` → `{"status":"success","versions": [<concept>...]}` newest-first

---

## Backend: prompts — `app/prompts/definitions/*.toml` (auto-registered by glob)
Create `app/prompts/definitions/case_conceptualization.toml`. Read `app/prompts/definitions/pre_session_brief.toml` for the EXACT TOML shape (`[[prompts]]` with `name`, a `[[prompts.versions]]` block carrying `version`, `is_latest = true`, `temperature`, and a `content` template). Placeholders are substituted via `str.format_map`, so escape any literal braces as `{{ }}`. Consume via `prompt_manager.get("case_conceptualization", client_profile=..., notes=..., memories=..., transcripts=...)` → `.text`, `.temperature`. Slice 07 adds `case_conceptualization_revisions.toml`.

---

## Backend tests (TDD) — patterns to clone
Three seams (per PRD). NO `FakeLLM` exists yet — you write it.

**1. Service + fake-repo seam (no Mongo, no LLM)** — clone `tests/test_pre_session_brief.py`. Build the service via `object.__new__(CaseConceptualizationService)` and set EVERY attribute the methods reference: `service.user_id`, `service.client_repo`, `service.session_repo`, `service.artifact_repo`, `service.llm`. **GOTCHA (cost me real debugging):** if you bypass `__init__` you MUST set `service.user_id` and a `_FakeClientRepo` (ownership check runs on the live path), and `_FakeArtifactRepo.create` MUST accept a `user_id` kwarg. Clone `_FakeArtifactRepo`/`_FakeSessionRepo`/`_FakeClientRepo` from `tests/test_pre_session_brief.py` (already fixed there) and extend the artifact fake with `update_content` and version-aware listing as needed.

**2. HTTP-API seam (real `empathy_test` Mongo, auth auto-overridden to `TEST_USER`)** — clone the local `async_client` fixture (4 lines) used in `tests/test_clients_api.py`. Create clients/sessions **via the API** (`POST /clients/` → 201, id in `["id"]`; `POST /sessions/` → 200, id in `["session"]["_id"]`). To make a session "transcribed", you'll need to set its status — inspect how `tests/test_sessions_api.py` and the sessions routes mark transcription state; if no API path exists, insert/patch the transcription + session status via the repositories directly in the test setup (a documented exception to "via API"). Monkeypatch the LLM: `monkeypatch.setattr("app.services.case_conceptualization_service.get_llm", lambda *a, **k: FakeLLM(canned_payload))`.

**3. Auth/isolation seam** — clone `test_client_data_isolated_between_therapists` (`tests/test_auth.py:81-123`) with `@pytest.mark.real_auth`: register A and B, A generates a conceptualization, assert B gets **404** on `GET`/`POST` of A's conceptualization and A still gets 200.

**Canonical FakeLLM to drop into the test module:**
```python
from typing import List, Type, Optional
from pydantic import BaseModel
from app.services.llm.base_llm import BaseLLM
from app.schemas.chat import Message

class FakeLLM(BaseLLM):
    """Returns canned structured payloads; real prompt assembly/overlay/persist still run."""
    def __init__(self, structured):
        self._structured = structured            # a schema instance OR a dict
    async def chat(self, messages: List[Message], system_prompt: str) -> str:
        return ""
    async def generate_structured(self, prompt: str, schema: Type[BaseModel],
                                  system_prompt: Optional[str] = None,
                                  temperature: float = 0.2) -> BaseModel:
        if isinstance(self._structured, schema):
            return self._structured
        return schema.model_validate(self._structured)
```

**Assert only on observable behaviour:** HTTP status, response JSON, persisted-then-refetched state. Never assert prompt text or model wording.

**Run:** `source venv/Scripts/activate && pytest tests/test_case_conceptualization*.py -q`. Mongo is reachable; DB name is pinned to `empathy_test` by conftest. Tests are tolerant of pre-existing rows (use `>= 1` / `any(...)`, never exact global counts).

---

## Frontend — `frontend_next/`
- **Add the tab:** `app/clients/[id]/page.tsx`. Line ~42 extend the inline union → `useState<"sessions" | "memory" | "chat" | "conceptualization">(...)`. Add a `<TabButton label="Conceptualization" icon="schema" active={activeTab==="conceptualization"} onClick={...}/>` in the tab bar (~357-376). Add a leading branch to the render ternary (~398-412) → `<ClientConceptualizationTab clientId={clientId} clientName={client.name} />`.
- **New component:** `app/components/clients/ClientConceptualizationTab.tsx`, mirroring `app/components/clients/ClientMemoryTab.tsx` + `app/components/session/PreSessionBriefCard.tsx`. Fetch on mount, loading skeleton, 204 → empty state, render sections as structured text.
- **API client:** add methods to `clientsService` in `lib/api/clients.ts`. Clone `getPreSessionBrief` (raw `fetch`, handles 204 → `null`) for `getConceptualization`; clone `sessionsService.runFeature` (POST) for `generateConceptualization`/`applyRevisions`; add `patchConceptualization`, `getConceptualizationVersions`.
- **Types:** add to `lib/types/api.ts` next to `PreSessionBrief` (~line 209): `CaseConceptualization`, `Hypothesis`, `Evidence`, `RiskFormulation`, etc., and a `CaseConceptualizationResponse { status; conceptualization; stale? }` wrapper.
- **Disclaimer (issue 01, non-dismissible):** no shared component exists; inline a prominent static block (not dismissible). Use the AA-passing muted token `text-stone-400` for secondary text. Existing inline examples: `session/page.tsx:998-1003`, `ClientChatTab.tsx:155-157`.
- **Copy-as-text (issue 03):** clone `handleExport` (`session/page.tsx:335-359`) — serialize to Markdown, `navigator.clipboard.writeText`, 2s "Copied!" feedback.
- **Click-to-transcript (issue 03) — IMPORTANT CAVEAT:** the existing source-jump (`SourceTag` + `handleSourceClick`, `session/page.tsx:837-875, 361-373`) is **intra-page only** (Documentation tab → Transcript tab within one session page, keyed on `segment.start_time` + audio seek). There is **no** cross-page route/query/hash mechanism today and no `data-segment-id` attributes. Conceptualization → a session's transcript is **cross-page**, so you must build the navigation: link to the session page (`/session?...` or the session route) carrying `session_id` + `segment_id`, and on the session side consume it to switch to the transcript tab and scroll/seek to that segment. Reuse the `SourceTag` visual + the `Record<segmentId, excerpt>` data shape; build the new plumbing minimally. Confirm the session route path before wiring.
- **Verify frontend:** `cd frontend_next && npm run lint && npm run build`.

---

## Definition of done per slice
1. Tests written first (red), then code (green), then refactor — via the `mattpocock-skills:tdd` skill.
2. Your slice's acceptance criteria in the issue file are met and demonstrated by tests.
3. `pytest tests/test_case_conceptualization*.py -q` is green AND you did not break `tests/test_pre_session_brief.py`, `tests/test_clients_api.py`.
4. If you touched the frontend, `npm run lint` and `npm run build` pass.
5. Append a short "Done by agent" note to your issue file's bottom recording what you built and any deviations.

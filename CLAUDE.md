# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Product Context

AI assistant for **psychologists** running multiple therapy sessions per day. MVP scope — not a CRM.

- **Session** = one therapy session (never an API/login session). It is the unit a transcript attaches to.
- **Client** = the person in therapy. **Therapist** = the psychologist using the product. When code says `user`/`user_id`, it means the therapist — never the client.
- **The transcript is the source of truth.** Every other output (clinical notes, briefs, memories, formulations) is derived from it.
- First AI feature: **Documentation generation** — clinical notes (SOAP/DAP) from a transcript, saving 15–20 min per session.
- Scope test for new work: *does a psychologist need this to get through their day?*

`GLOSSARY.md` is the domain glossary (Clinical Note vs Case Conceptualization, Pre-Session Brief, Risk Formulation). Use its vocabulary. Decisions and their rationale live in `docs/adr/`.

## Commands

### Backend (repo root, venv first)

```bash
source venv/Scripts/activate          # Windows Git Bash
uvicorn app.main:app --reload --port 8001

pytest                                # full suite
pytest tests/test_chat.py::test_health_check
pytest tests/test_case_conceptualization.py -q
```

`pytest` is integration-heavy: it uses the real MongoDB at `MONGO_DB_CONN_STR`, but `tests/conftest.py` forces the database name to `empathy_test` (`TEST_MONGO_DB_NAME` overrides). Never point it at `empathy` or `empathy_staging`. All requests are authenticated as a fixed `TEST_USER` unless the test is marked `@pytest.mark.real_auth`.

Service-seam tests (e.g. `tests/test_case_conceptualization.py`) use in-memory repository fakes and a stubbed LLM — no Mongo and no network.

### Frontend

```bash
cd frontend_next
npm run dev                    # :3000
npm run build
npm run lint
npm run test:conceptualization # Node's built-in test runner, not Jest/Vitest
```

`next.config.ts` ignores ESLint during builds but **not** TypeScript errors, so `npm run build` is the real type check.

`./init.ps1` (PowerShell) starts backend and frontend together on Windows.

## Environment

Backend `.env` at repo root (pydantic-settings, `extra="ignore"`):

```
GEMINI_API_KEY=
SARVAM_API_KEY=
MONGO_DB_CONN_STR=
MONGO_DB_NAME=empathy              # staging/test use separate DBs
DEFAULT_MODEL=gemini-3-flash-preview
TRANSCRIPTION_PROVIDER=sarvam      # or google
JWT_SECRET=                        # required in prod; blank => ephemeral per-process secret
CORS_ALLOW_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
REGISTRATION_ENABLED=true
MEM0_API_KEY=
MEM0_ENABLED=false
VERTEX_AI_ENABLED=false            # alternative to GEMINI_API_KEY
GOOGLE_CLOUD_PROJECT=
GCP_REGION=asia-south1
```

Frontend `frontend_next/.env.local`:

```
NEXT_PUBLIC_API_URL=http://127.0.0.1:8001
```

## Architecture

### Request path

- Backend: FastAPI (`app/main.py`), routers mounted at `/auth`, `/clients`, `/sessions`, `/templates`, `/transcribe`, `/chat`. Dev port `8001`; Docker/Cloud Run `8080`.
- Frontend: Next.js App Router (`frontend_next/app`). `lib/api/client.ts` sends requests to `NEXT_PUBLIC_API_URL` when it is set; otherwise to `/api/*`, which `next.config.ts` rewrites to `127.0.0.1:8001`. All service modules (`lib/api/*.ts`) go through `fetchClient`, which attaches the JWT and, on a 401, clears local auth and redirects to `/login`.
- Auth is client-side: JWT + user in `localStorage` (`lib/auth.ts`), route gating in `app/components/AuthGuard.tsx`. Public paths are `/`, `/welcome`, `/login`, `/register`; everything else requires a token.
- `next.config.ts` raises the dev-proxy timeout to 900 s for long transcription uploads.

### Backend layers

```
app/api/routes/          HTTP handlers — parse, call a service, map errors
app/api/dependencies.py  auth + owner-scoped service factories
app/services/            business logic / orchestration
app/repositories/        MongoDB access
app/models/              Pydantic request/response/DB shapes
app/prompts/             TOML prompt definitions + PromptManager
```

Services obtained through dependency injection are already scoped to the authenticated therapist: `get_client_service` / `get_session_service` build `ClientService(db, user_id)` and `SessionService(db, user_id)`. Other client-scoped services take `(db, user_id)` in their constructor.

### Multi-tenancy — do not bypass

Every document in `clients`, `sessions`, `transcriptions`, `artifacts`, `templates` carries `user_id`. `ClientRepository` and `SessionRepository` filter every user-facing query by it. Child collections (transcripts, artifacts, mem0 memory) have no independent ownership check — reach them only after an owner-scoped parent lookup. New queries and routes must follow the same pattern.

mem0 memories are keyed by the globally unique `client_id`, not `user_id`, so the ownership check must happen before any memory call.

Ownerless legacy records need `python -m app.scripts.backfill_user_id <email>` or they stay invisible.

### Auth

- JWT HS256 (`app/security.py`), bearer token resolved by `get_current_user` in `app/api/dependencies.py`.
- Passwords use bcrypt directly (no passlib).
- `/auth/register` can be disabled with `REGISTRATION_ENABLED=false`; seed accounts with `python -m app.scripts.create_user --email ... --name ... --password ...`.
- WebSocket `/chat/ws` takes the JWT as `?token=` because browsers cannot set handshake headers.
- CORS is an explicit origin allowlist. Never `*` — this app serves PHI.

### Session → transcript pipeline

1. `POST /sessions/` creates the session (`status: created`).
2. `POST /sessions/{id}/upload-audio` uploads to GCS (`GCS_BUCKET_NAME` in `app/services/session_service.py`) and returns **202** with a `transcription_id`. Transcription runs as a background task (`asyncio.to_thread`; Sarvam jobs can take 15 min).
3. The client polls `GET /sessions/{id}/transcriptions/{transcription_id}` until `status` is `completed` or `failed`. On success the session becomes `transcribed`, and if `MEM0_ENABLED` and the session has a client, memories are extracted fire-and-forget.
4. `GET /sessions/{id}/audio` streams from GCS with HTTP Range support.

`POST /transcribe/` is a legacy standalone endpoint: it writes to local `uploads/` and blocks. Do not use it as a model for new flows.

### AI generation — two distinct patterns

**1. Session-scoped features** (`app/services/ai_features/`)

- Interface: `IAServiceFeature.execute(transcript, session_metadata) -> dict`.
- Registered in `FEATURE_REGISTRY` in `session_service.py`; run via `POST /sessions/{id}/run-feature?feature=...` and persisted as a session-scoped artifact.
- Current features: `analysis`, `summary`, `documentation`.
- Adding one: implement the class, register it in `FEATURE_REGISTRY`, and add the type constant to `ArtifactType` in `app/models/artifacts.py`.
- `DocumentationFeature` is a two-pass pipeline: risk detection (`RiskDetectionResult`) then structured note generation (`NoteGenerationResult`), with source-line IDs verified against the transcript. Templates come from the `templates` collection; no template falls back to SOAP. Client diagnosis/modality/pronouns are injected as context.

**2. Client-scoped services** (`PreSessionBriefService`, `CaseConceptualizationService`, `ClientChatService`)

- Constructed `(db, user_id)`, served from the clients router, synthesizing across a client's whole history (profile + mem0 memory + recent transcripts + clinical notes).
- `PreSessionBriefService`: cached client artifact invalidated by a session-log fingerprint (hash of session id/status/`updated_at`).
- `CaseConceptualizationService`: living CBT formulation (5 Ps + Beck cognitive model) with **version history**, **proposed revisions** the therapist accepts/rejects, and **therapist edits as authoritative**. `GET` auto-generates the first version; `POST` proposes revisions unless `?force=true`. Risk is consolidated deterministically from profile flags + doc-gen risk flags, never from the LLM. See `docs/adr/0001-case-conceptualization-shape.md`: do **not** simplify this onto the `FEATURE_REGISTRY` / note-template path.
- `ClientChatService`: RAG Q&A scoped to one client, grounded in profile + mem0 search + recent transcripts; does not persist artifacts.
- mem0 calls must be guarded by `settings.mem0_enabled` and must never fail the surrounding flow.

### Prompts and LLMs

- Prompt text lives in `app/prompts/definitions/*.toml`, loaded at import by `prompt_manager` (`app/prompts/manager.py`). Change wording there, not in service code.
- `prompt_manager.get(name, **variables)` renders `{variable}` placeholders; duplicate prompt names across TOML files raise at startup. Per-prompt versions are supported.
- `get_llm()` → `GeminiService` (`app/services/llm/`). `generate_structured` uses Gemini `response_schema` with a Pydantic model — prefer it over parsing free text.

### Frontend

- Pages: `/` marketing landing (public), `/dashboard` caseload, `/clients/[id]` (tabs: sessions, memory, chat, conceptualization), `/session?id=...` session detail (transcript, notes, audio), `/login`, `/register`.
- API service modules live in `lib/api/`; shared types in `lib/types/api.ts` (keep in sync with backend models).
- Components live under `app/components/{clients,common,layout,session}`. Shared primitives (e.g. `Modal`) go in `app/components/common/` — `.gitignore` has a bare `ui` rule that silently ignores any `components/ui/` directory.
- Tailwind v4 theme tokens are in `app/globals.css` (`@theme`); fonts Inter + Merriweather are loaded in `app/layout.tsx`. Use the existing semantic tokens (`--color-stone-400`, `--color-sage-*`, etc.) instead of raw colors.
- Frontend tests use Node's built-in test runner with a small TypeScript transpile shim (`frontend_next/tests/*.cjs`).

### MongoDB

Collections: `users`, `clients`, `sessions`, `transcriptions`, `artifacts`, `templates`. Indexes are created at startup in `app/database.py::ensure_indexes` — add new query indexes there.

Artifacts are one generic collection differentiated by `artifact_type`. `session_id` is set for session-scoped outputs and `client_id` for client-scoped ones (pre-session brief, conceptualization versions). `source_fingerprint` records the source state an artifact was derived from.

### Deployment

- Backend: `Dockerfile` (Python 3.12, port 8080); `cloudbuild.yaml` builds, pushes, and deploys `empathy-backend` to Cloud Run in `asia-south1`.
- Frontend: `output: 'standalone'` in `next.config.ts`; no deployment config is checked in.

## Repository Conventions

- **Issue tracker**: markdown under `.scratch/<feature-slug>/` — `spec.md`, `issues/NN-<slug>.md`, and a `Status:` triage line. See `docs/agents/issue-tracker.md` and `docs/agents/triage-labels.md`.
- **Domain docs**: single-context — root `GLOSSARY.md` + `docs/adr/`. See `docs/agents/domain.md`.
- **Agent kit**: `.agent/` holds the Antigravity Kit (rules/agents/skills/workflows). Rule priority: `.agent/rules/GEMINI.md` (P0) > agent file (P1) > `SKILL.md` (P2). Load only the sections relevant to the task.
- Validation scripts: `.agent/scripts/checklist.py` and `.agent/scripts/verify_all.py`.

## Agent skills

### Issue tracker

Issues and specs live as markdown files under `.scratch/<feature-slug>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Five canonical triage roles (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`), recorded as a `Status:` line in each issue file. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context — one `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Gotchas

- `.gitignore` contains a bare `ui` line — any path segment named `ui` is ignored (this already bit `components/ui/`).
- Transcription state and `Session.status` are separate: a completed transcript sets the session to `transcribed`.
- With a blank `JWT_SECRET`, tokens die on every restart (ephemeral secret); acceptable in dev only.
- `frontend_next/.eslintrc.json` and `eslint.config.mjs` coexist; the flat config is the one `npm run lint` uses.

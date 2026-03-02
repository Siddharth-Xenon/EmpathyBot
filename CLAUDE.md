# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Product Context

AI assistant for **psychologists** running multiple therapy sessions per day. MVP scope — not a CRM.

- **"Session"** = therapy session, not a technical/API session.
- Client Session Management exists only to attach transcripts to a client/date. Keep it minimal.
- Transcription converts therapy audio recordings to diarized text (source of truth).
- First AI feature: **Documentation generation** auto-writes clinical notes from a transcript, saving 15–20 min per session.

## Dev Commands

```bash
# Backend (from repo root) — always activate venv first
source venv/Scripts/activate
uvicorn app.main:app --reload --port 8001

# Tests
pytest
pytest tests/test_chat.py::test_health_check

# Frontend
cd frontend_next && npm run dev   # port 3000
npm run build
npm run lint
```

## Required Environment Variables

Backend `.env` at repo root:
```
GEMINI_API_KEY=
SARVAM_API_KEY=
MONGO_DB_CONN_STR=
DEFAULT_MODEL=gemini-3-flash-preview
TRANSCRIPTION_PROVIDER=sarvam
```

Frontend `frontend_next/.env.local`:
```
NEXT_PUBLIC_API_URL=http://127.0.0.1:8001
```
Without this, Next.js proxies `/api/*` to `http://127.0.0.1:8001` (configured in `next.config.ts`).

## Architecture & Non-Obvious Decisions

- **Frontend never calls the backend directly** — all requests go to `/api/*`, which Next.js rewrites to the backend. The `fetchClient` in `lib/api/client.ts` uses this prefix.
- **Audio files go to GCS, not local disk** — `session_service.py` uploads to the `empathy-audio-uploads-*` bucket, then passes the `gs://` URI to the transcription provider. There is no local file storage in production.
- **AI features are registered in a dict** — `FEATURE_REGISTRY` in `app/services/session_service.py` maps feature name strings to `IAServiceFeature` instances. Adding a new feature requires registering it there and adding its type to `ArtifactType` in `app/models/artifacts.py`.
- **Backend port differs by environment** — dev runs on `8001`, Docker/Cloud Run uses `8080`.
- **Transcription is synchronous inside an async route** — `TranscriptionService.transcribe_file()` is a blocking call; wrapping it in `asyncio.to_thread` would be needed for concurrent requests.

## Agent & Skill System

This repo includes an "Antigravity Kit" framework in `.agent/`. Before doing domain-specific work, read:
- `.agent/rules/GEMINI.md` — global rules (always active)
- `.agent/ARCHITECTURE.md` — agent/skill index
- `.agent/agents/{relevant-agent}.md` — specialist persona + its `skills:` frontmatter
- `.agent/skills/{skill}/SKILL.md` — specific knowledge module

Rule priority: **GEMINI.md (P0) > Agent .md (P1) > SKILL.md (P2)**

Validation scripts live in `.agent/skills/*/scripts/` and `.agent/scripts/`. Run relevant scripts after changes; summarize output before auto-fixing.

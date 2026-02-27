# Frontend Next API Integration Plan

## Overview
Integrate the Empathy Backend APIs documented in `API_DOCUMENTATION.md` into the `frontend_next` application using Next.js 15 App Router and native `fetch`.

## Project Type
**WEB** (Next.js App Router)

## Success Criteria
- All standard Chat, Transcription, Sessions, and Templates endpoints have corresponding frontend service functions.
- WebSocket `/chat/ws` is supported with auto-reconnection.
- Authentication/headers are extensible.
- Error handling is standardized (specifically handling 500/502 as per docs).

## Tech Stack
- Frontend: Next.js 15, React 19, TypeScript
- Networking: Native Web `fetch` API, WebSocket API.
- Error Handling: Custom API service layer.

## File Structure
```
frontend_next/
  ├── lib/
  │   ├── api/
  │   │   ├── client.ts         (Base fetch client & WS manager)
  │   │   ├── chat.ts           (Chat & WS methods)
  │   │   ├── transcribe.ts     (Transcription & upload)
  │   │   ├── sessions.ts       (Sessions CRUD, features, artifacts)
  │   │   └── templates.ts      (Templates CRUD)
  │   └── types/
  │       └── api.ts            (Interfaces mapping to API_DOCUMENTATION)
```

## Task Breakdown

### Task 1: API Configuration & Base Client
- **Name**: Setup Base API Client
- **Agent**: `frontend-specialist`
- **Skills**: `clean-code`, `frontend-design`
- **Priority**: P1
- **Dependencies**: None
- **INPUT→OUTPUT→VERIFY**:
  - Input: Backend URL from `.env`
  - Output: `lib/api/client.ts` with error handling wrapper for 4xx/5xx responses.
  - Verify: Test a basic mock request; verify correct base URL is used.

### Task 2: Implement TypeScript Definitions
- **Name**: Create API Types
- **Agent**: `frontend-specialist`
- **Priority**: P1
- **Dependencies**: None
- **INPUT→OUTPUT→VERIFY**:
  - Input: `API_DOCUMENTATION.md` schemas.
  - Output: `lib/types/api.ts` with interfaces for Chat, Session, Template, and endpoints responses.
  - Verify: `npm run lint` && `npx tsc --noEmit` pass with the new types.

### Task 3: Chat Service Integration
- **Name**: Chat API Services
- **Agent**: `frontend-specialist`
- **Priority**: P2
- **Dependencies**: Task 1, Task 2
- **INPUT→OUTPUT→VERIFY**:
  - Input: `POST /chat/` and `ws://localhost:8000/chat/ws` spec.
  - Output: `lib/api/chat.ts` with standard POST fetch and WS connection hook/manager.
  - Verify: Connect WS via UI or test script and confirm receipt of events.

### Task 4: Transcription Service Integration
- **Name**: Transcription & Upload API Services
- **Agent**: `frontend-specialist`
- **Priority**: P2
- **Dependencies**: Task 1, Task 2
- **INPUT→OUTPUT→VERIFY**:
  - Input: `POST /transcribe/` spec.
  - Output: `lib/api/transcribe.ts` handling `multipart/form-data`.
  - Verify: Ensure proper `FormData` construction without explicit `Content-Type` headers overriding the browser.

### Task 5: Sessions Service Integration
- **Name**: Sessions API Services
- **Agent**: `frontend-specialist`
- **Priority**: P2
- **Dependencies**: Task 1, Task 2
- **INPUT→OUTPUT→VERIFY**:
  - Input: Session CRUD + Transcripts + Run Feature + Artifacts endpoints.
  - Output: `lib/api/sessions.ts` with corresponding async functions.
  - Verify: Test listing sessions (`GET /sessions/`) and mapping the response correctly.

### Task 6: Templates Service Integration
- **Name**: Templates API Services
- **Agent**: `frontend-specialist`
- **Priority**: P2
- **Dependencies**: Task 1, Task 2
- **INPUT→OUTPUT→VERIFY**:
  - Input: Templates CRUD spec.
  - Output: `lib/api/templates.ts` handling creating, reading, updating, deleting templates.
  - Verify: Create a template payload, call service, confirm successful response parsing.

## ✅ Phase X: Verification
- [x] Lint: `npm run lint` & `npx tsc --noEmit`
- [x] Security: `python .agent/skills/vulnerability-scanner/scripts/security_scan.py .`
- [x] Build: `npm run build` inside `frontend_next`

# Frontend API Integration Plan

## Goal
Integrate the backend APIs outlined in `API_DOCUMENTATION.md` into the frontend application.

## Tasks
- [x] Task 1: **Set up API Client**
  - Configure a base API client (e.g., using `fetch` or Axios) pointing to the backend URL (`http://localhost:8000`).
  - Implement error handling for 500 and 502 status codes as per documentation.
  - → Verify: Create a test request from the frontend and verify it hits the backend.
- [x] Task 2: **Implement Standard Chat API Integration**
  - Create a service method for `POST /chat/`.
  - Handle passing `messages` and optionally `prompt_version`.
  - Parse the JSON response (`response`, `model_used`, `prompt_version_used`).
  - → Verify: Send a message from the frontend chat UI and log the successful response.
- [x] Task 3: **Implement WebSocket Chat API Integration (Optional/Advanced)**
  - Create a WebSocket connection manager for `ws://localhost:8000/chat/ws`.
  - Handle sending `messages` via WS and receiving real-time text responses.
  - Implement reconnection logic on `WebSocketDisconnect`.
  - → Verify: Send a message via websocket and display the response in the UI.
- [x] Task 4: **Implement Sessions API Integration**
  - Create service methods for:
    - `POST /sessions/` (Create Session)
    - `GET /sessions/` (List Sessions)
    - `GET /sessions/{session_id}` (Get Session Details)
  - → Verify: Fetch the list of sessions on the frontend and display them. Create a new session and verify it appears in the list.
- [x] Task 5: **Implement Transcription & Session Audio Upload API Integration**
  - Create service methods for handling `multipart/form-data`:
    - `POST /transcribe/` (Generic Audio Upload)
    - `POST /sessions/{session_id}/upload-audio` (Session-specific Audio Upload)
  - Incorporate `GET /sessions/{session_id}/transcript` to fetch existing transcripts.
  - → Verify: Upload an audio file from the UI, wait for the response, and display the resulting transcript.
- [x] Task 6: **Implement AI Feature execution Integration**
  - Create service methods for:
    - `POST /sessions/{session_id}/run-feature` (handling query params: `feature`, `template_id`)
    - `GET /sessions/{session_id}/artifacts` (fetching generated analysis/summaries/docs)
  - → Verify: Trigger "summary" generation for a transcribed session and display the returned text.
- [x] Task 7: **Implement Templates API Integration**
  - Create service methods for the full CRUD cycle of Templates:
    - `GET /templates/` (List all)
    - `POST /templates/` (Create new)
    - `GET /templates/{template_id}` (Get details)
    - `PUT /templates/{template_id}` (Update existing)
    - `DELETE /templates/{template_id}` (Delete)
  - → Verify: Create a new template in the UI, verify it appears in the templates list, and try updating it.

## Done When
- [x] All API endpoints have corresponding frontend service methods.
- [x] The frontend UI can successfully communicate with the backend for chat, session management, transcription, AI feature generation, and template management.
- [x] Error states are gracefully handled in the UI.
- [x] Relevant scripts pass (e.g., `npm run eslint`, `ux_audit.py`).

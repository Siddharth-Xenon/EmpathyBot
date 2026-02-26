# PLAN: Client Session Management UI

## Overview
This plan outlines the creation of a front-end MVP (Minimum Viable Product) for a Psychologist Client Session Management UI. The focus is to build a modern, clean interface using basic HTML, vanilla JavaScript, and Tailwind CSS without requiring npm for the initial build. The UI will integrate with the existing FastAPI backend defined in `app/api/routes/sessions.py`.

## Project Type
**WEB** (Static HTML + Client-side JS)

## Success Criteria
- [ ] Users can view a list of recent therapy sessions.
- [ ] Users can create a new therapy session with a client name and notes.
- [ ] Users can view detailed information for a specific session.
- [ ] Users can upload an audio file to a session for transcription.
- [ ] Users can trigger AI features (Analysis, Summary, Documentation, Transcription) on a completed session.
- [ ] Users can view the generated AI artifacts for a session.
- [ ] The UI must look professional, clean, and use Tailwind CSS via CDN.
- [ ] The single-page application (or multi-page static site) functions correctly by making REST calls to the existing FastAPI backend.

## Tech Stack
- **HTML5:** Semantic structure.
- **Tailwind CSS (via CDN):** For rapid, utility-first styling without build steps.
- **Vanilla JavaScript:** For DOM manipulation, state management, and making `fetch` API calls.
- **Backend (Existing):** FastAPI (`localhost:8000`), MongoDB.

## File Structure
```
ui/
├── index.html        # Main listing page (All Sessions & Create Session)
├── session.html      # Session Detail page (Upload, Run Features, View Artifacts)
├── js/
│   ├── api.js        # Wrapper for fetch calls to the FastAPI backend
│   ├── index.js      # Logic for index.html
│   └── session.js    # Logic for session.html
```

## Task Breakdown

### Task 1: Setup HTML Skeleton and Tailwind CDN
- **Agent:** `frontend-specialist`
- **Skills:** `frontend-design`
- **Priority:** P1
- **Dependencies:** None
- **INPUT:** Project requirements
- **OUTPUT:** `ui/index.html` and `ui/session.html` with Tailwind CDN links and basic layout shells (Navigation bar, Main content area).
- **VERIFY:** Opening `ui/index.html` in a browser shows the basic styled skeleton without errors.

### Task 2: Implement API Fetch Module
- **Agent:** `frontend-specialist`
- **Skills:** `clean-code`
- **Priority:** P1
- **Dependencies:** None
- **INPUT:** FastAPI specs (`GET /`, `POST /`, `GET /{id}`, etc.)
- **OUTPUT:** `ui/js/api.js` containing functions to interact with all session and artifact endpoints.
- **VERIFY:** `api.js` contains correctly formatted fetch wrappers for all required routes.

### Task 3: Implement Session Listing & Creation UI
- **Agent:** `frontend-specialist`
- **Skills:** `frontend-design`
- **Priority:** P2
- **Dependencies:** Task 1, Task 2
- **INPUT:** `ui/index.html`, `ui/js/api.js`
- **OUTPUT:** Form to create a session in `index.html`. Grid/List to display all fetched sessions in `index.html` with links to `session.html?id={session_id}`. `ui/js/index.js` logic implemented.
- **VERIFY:** Creating a session via the UI sends a valid POST request; the UI updates to show the new session in the list.

### Task 4: Implement Session Detail & Audio Upload UI
- **Agent:** `frontend-specialist`
- **Skills:** `frontend-design`
- **Priority:** P2
- **Dependencies:** Task 1, Task 2
- **INPUT:** `ui/session.html`, `ui/js/api.js`
- **OUTPUT:** Code in `session.html` and `session.js` to fetch and display single session details. A form/dropzone to upload an audio file to the `/{session_id}/upload-audio` endpoint.
- **VERIFY:** Loading `session.html?id=XXX` shows correct details. Uploading a valid audio file updates the backend status appropriately.

### Task 5: Implement AI Feature Trigger & Artifact Display UI
- **Agent:** `frontend-specialist`
- **Skills:** `frontend-design`
- **Priority:** P2
- **Dependencies:** Task 4
- **INPUT:** `ui/session.html`, `ui/js/session.js`
- **OUTPUT:** Buttons to run features (Analysis, Summary, Documentation, Transcription). A section to fetch and display the generated artifacts from the backend nicely.
- **VERIFY:** Clicking a feature button sends the correct POST request. Rendered artifact text is readable and well-formatted in the UI.

## Phase X: Verification
- [ ] Socratic Gate was respected (Clarification asked if needed, skipping here as request is straightforward now).
- [ ] No purple/violet hex codes used in Tailwind classes.
- [ ] UI is responsive and accessible (basic color contrast and touch targets).
- [ ] Successfully run the FastAPI backend and interact with it completely via the new HTML UI without errors in the browser console.

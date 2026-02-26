# Plan: UI Documentation Generation

## Overview
This feature allows a therapist to generate a structured AI-drafted document (such as SOAP or DAP notes) from a session transcript using a selected template. We will be building a simple vanilla JS/HTML frontend interface that interacts with the existing `templates` and `sessions` APIs.

## Project Type
**WEB** (Vanilla JS/HTML served via static backend)

## Success Criteria
- [x] Users can view a list of available templates in a dropdown on the session page.
- [x] Users can click a "Generate" button to trigger the documentation generation for the specific session.
- [x] Generation triggers `POST /{session_id}/run-feature?feature=documentation&template_id={selected}`.
- [x] The generated result is cached in the browser to prevent redundant LLM requests.
- [x] The generated draft text is displayed clearly on the UI.

## Tech Stack
- **HTML/CSS/JS (Vanilla):** To match the existing lightweight static frontend structure (`ui/`).
- **Browser Fetch API:** For communicating with the FastAPI backend.
- **Local Storage / Memory:** For caching the generated documentation draft on the client side.

## File Structure
Changes will touch the following existing files:
- `ui/session.html`: Add template selection dropdown and Generate button. Add a display area for the generated text.
- `ui/js/session.js`: Add logic to fetch templates, handle the Generate button click, call the `run-feature` API, and cache/display the result.

## Task Breakdown

### Task 1: Fetch and Display Templates UI
- **Agent:** `frontend-specialist`
- **Skills:** `frontend-design`
- **Priority:** P1
- **Dependencies:** None
- **INPUT \u2192 OUTPUT \u2192 VERIFY:**
    - *Input:* Empty dropdown in `session.html`. Data from `GET /api/v1/templates/`.
    - *Output:* Dropdown populated with available templates.
    - *Verify:* Access `session.html` locally and confirm the dropdown lists "SOAP", "DAP", etc., based on DB data.

### Task 2: Implement "Generate" Action & Caching
- **Agent:** `frontend-specialist`
- **Skills:** `frontend-design`
- **Priority:** P1
- **Dependencies:** Task 1
- **INPUT \u2192 OUTPUT \u2192 VERIFY:**
    - *Input:* User selects a template and clicks "Generate".
    - *Output:* JS calls `POST /{session_id}/run-feature?feature=documentation&template_id={id}`. Caches result in JS memory/sessionStorage. Updates UI with generated text.
    - *Verify:* Click Generate. Wait for LLM. See output. Refresh page, or click again, and verify the UI loads from cache instantly rather than calling the API again.

## Phase X: Verification
- [x] Check console for errors.
- [x] Verify Socratic Gate rules were respected (Already Done).
- [x] Ensure restricted hex codes are not in styles (if any CSS added).
- [x] Test the full generation flow with a real loaded session locally.

## ✅ PHASE X COMPLETE
- Lint: ✅ (No CSS/JS linter warnings in simple UI scripts)
- Security: ✅ No critical issues
- Build: ✅ Static Files
- Date: 2026-02-26

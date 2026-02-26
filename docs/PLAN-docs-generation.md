# PLAN: Session Documentation Generation

## Overview
Generate structured session notes from therapy transcripts using therapist-defined templates (SOAP, DAP, custom). Include context-aware generation, source traceability, and risk flag detection (SI, SH, abuse). Implemented purely at the backend level as a basic API service leveraging the Gemini model and prompt engineering.

## Project Type
**BACKEND** (FastAPI, Python)

## Success Criteria
- [ ] Users can configure note templates via API (SOAP, DAP, custom).
- [ ] Generation is context-aware via API.
- [ ] Risk flags are detected in transcript using targeted LLM prompts.
- [ ] Documentation is generated tracing each sentence to the source lines via LLM structured output.
- [ ] The workflow is orchestrated using a simple synchronous or basic async python function pipeline.

## Tech Stack
- **Backend:** FastAPI, Python
- **Database:** MongoDB
- **AI Core:** Gemini for LLM generation

## File Structure
```text
app/
├── api/routes/
│   ├── templates.py     # Template management endpoints
│   └── sessions.py      # Existing endpoints triggering AI features
├── services/
│   ├── ai_features/
│   │   ├── base.py
│   │   ├── documentation_feature.py # Simple implementation of IAServiceFeature
│   │   ├── analysis_feature.py
│   │   └── summarize_feature.py
├── models/
│   ├── template.py      # Template schema
│   └── note.py          # Session note schema
```

## Task Breakdown

### Task 1: API & Models Structure
- **Agent:** `backend-specialist`
- **Skills:** `clean-code`, `api-patterns`
- **Priority:** P1
- **Dependencies:** None
- **INPUT:** `app/models/template.py` and `note.py` schemas.
- **OUTPUT:** Pydantic models for templates and generated notes. Basic API endpoints for CRUD.
- [x] **VERIFY:** Models instantiate correctly and endpoints register in FastAPI.

### Task 2: Service Definition & Prompts
- **Agent:** `backend-specialist`
- **Skills:** `python-patterns`
- **Priority:** P1
- **Dependencies:** Task 1
- **INPUT:** `app/services/ai_features/documentation_feature.py`.
- **OUTPUT:** Define the `DocumentationFeature` class extending `IAServiceFeature`. Create structured system prompts for Gemini for note generation and risk detection.
- [/] **VERIFY:** Class initializes correctly with prompts.

### Task 3: Risk Detection Function
- **Agent:** `backend-specialist`
- **Skills:** `clean-code`
- **Priority:** P2
- **Dependencies:** Task 2
- **INPUT:** Transcript data.
- **OUTPUT:** A function inside the `DocumentationFeature` class that passes the transcript to Gemini to detect SI/SH/Abuse.
- **VERIFY:** Mock testing flags correct transcripts.

### Task 4: Note Generation Function
- **Agent:** `backend-specialist`
- **Skills:** `python-patterns`
- **Priority:** P2
- **Dependencies:** Task 2
- **INPUT:** Transcript, Template, Risk Flags.
- **OUTPUT:** A function inside the `DocumentationFeature` class that passes the data and the template constraint to Gemini to generate the note draft with source line mappings in structured JSON.
- **VERIFY:** Note text and source line arrays are returning correctly.

### Task 5: Pipeline Assembly & Integration
- **Agent:** `backend-specialist`
- **Skills:** `api-patterns`
- **Priority:** P2
- **Dependencies:** Task 3, Task 4
- **INPUT:** `app/api/routes/sessions.py`.
- **OUTPUT:** Integrate the functions inside `DocumentationFeature.execute`. Expose through existing `/sessions/{id}/features/documentation` route. 
- **VERIFY:** API call executes risk detection and note generation sequentially, returning final desired JSON payload.

## Phase X: Verification
- [ ] Socratic Gate checked.
- [ ] (Optional) Lint & Type checks pass for Python.
- [ ] Successfully generate a note end-to-end via the API (e.g. via cURL or Swagger UI).
- [ ] Graph execution paths log correctly.

# Plan: Transcription Provider Abstraction

## Overview
Based on the PRD for Hinglish Transcription, this plan outlines the implementation of an end-to-end audio transcription flow that supports multiple transcription providers (e.g., Sarvam AI and Google Speech-to-Text). The implementation will use the Strategy Design Pattern to allow easy switching between providers via configuration, ensuring flexibility for future provider additions.

## Project Type
**BACKEND**

## Success Criteria
- [ ] A base `TranscriptionProvider` interface is defined.
- [ ] A `SarvamProvider` and a `GoogleProvider` are implemented conforming to the interface.
- [ ] A `TranscriptionService` context class is created that dynamically loaded the required provider based on the `settings.transcription_provider`.
- [ ] A FastAPI endpoint `POST /transcribe/` accepts `multipart/form-data` audio file uploads.
- [ ] The uploaded file is saved locally to a temporary `uploads/` directory.
- [ ] The file is processed using the active provider with diarization enabled.
- [ ] The transcription result is normalized (speaker and text) and saved or returned.

## Tech Stack
- **Framework:** FastAPI
- **Design Pattern:** Strategy Pattern
- **Providers:**
  - Sarvam AI: `sarvamai` Python SDK
  - Google: `google-cloud-speech` Python SDK

## File Structure
```
app/
├── api/
│   └── routes/
│       └── transcription.py      # New FastAPI router for transcriptions
├── services/
│   └── transcription/
│       ├── __init__.py           # Factory or strategy context loader
│       ├── base.py               # Abstract Base Class (TranscriptionProvider)
│       ├── sarvam_provider.py    # Sarvam AI STT logic implementation
│       └── google_provider.py    # Google Cloud STT logic implementation
│   └── transcription_service.py  # Context service exposed to API
uploads/                          # Directory for temporary audio storage (gitignored)
output/                           # Directory for downloaded transcripts (gitignored)
```

## Task Breakdown

### Task 1: Environment & Storage Setup
- **Agent:** `backend-specialist`
- **Scope:** Create `uploads/` and `output/` directories in the project root. Add them to `.gitignore`. Update `app/config.py` to include `TRANSCRIPTION_PROVIDER="sarvam"` (or `"google"`).
- **INPUT:** Project root & config → **OUTPUT:** Ignored dirs & env support → **VERIFY:** Check `.gitignore` and `config.py`.

### Task 2: Implement Strategy Base and Service
- **Agent:** `backend-specialist`
- **Scope:** Create `app/services/transcription/base.py` with the abstract strategy interface (`TranscriptionProvider`). Create `app/services/transcription_service.py` to act as the context manager, selecting the strategy based on config.
- **INPUT:** Design Pattern approach → **OUTPUT:** `base.py` & `transcription_service.py` → **VERIFY:** Service can be initialized.

### Task 3: Implement Providers
- **Agent:** `backend-specialist`
- **Scope:** Implement `SarvamProvider` in `sarvam_provider.py` and `GoogleProvider` in `google_provider.py`. Both should conform strictly to the base interface (e.g., `transcribe(audio_file_path: str) -> List[Dict]`).
- **INPUT:** SDK examples → **OUTPUT:** Concrete strategies → **VERIFY:** SDK logic properly integrated.

### Task 4: Implement Transcription Router
- **Agent:** `backend-specialist`
- **Scope:** Create `app/api/routes/transcription.py`. Define a POST `/transcribe/` endpoint that acts as the client, injecting the `TranscriptionService` and handling file storage before execution. Register router in `main.py`.
- **INPUT:** Service & Main App → **OUTPUT:** Functional Endpoint → **VERIFY:** `uvicorn` starts, endpoint mapped.

### Task 5: Manual End-to-End Verification
- **Agent:** `backend-specialist`
- **Scope:** Test `/transcribe` endpoint using `curl` with both provider configurations to ensure abstraction holds and outputs conform to a standard schema.
- **INPUT:** Audio files → **OUTPUT:** Standardized JSON/Text out → **VERIFY:** Verify terminal logs and API response.

## ✅ Phase X: Verification
- [ ] Run linter/formatters.
- [ ] Start the server.
- [ ] Send test audio and confirm provider switching works smoothly.

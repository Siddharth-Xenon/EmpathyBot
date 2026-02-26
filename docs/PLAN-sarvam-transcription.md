# Plan: Sarvam AI Transcription End-to-End Implementation

## Overview
Based on the PRD for Hinglish Transcription and Option A, this plan outlines the implementation of an end-to-end audio transcription flow using the Sarvam AI API. The goal is to provide a backend endpoint that accepts an audio file, processes it via Sarvam AI with diarization enabled (num_speakers=2 for therapist & client), and saves the resulting transcript locally.

## Project Type
**BACKEND**

## Success Criteria
- [ ] A FastAPI endpoint accepts `multipart/form-data` audio file uploads.
- [ ] The uploaded file is saved locally to a temporary `uploads/` directory.
- [ ] The file is sent to Sarvam AI STT API with `saaras:v3` model and diarization enabled.
- [ ] The system waits for the transcription job to complete.
- [ ] The successful transcript is downloaded and saved to a local `outputs/` directory.

## Tech Stack
- **Framework:** FastAPI (already in use).
- **External Integration:** `sarvamai` Python SDK.
- **Async Execution:** Asynchronous route handling, moving synchronous SDK calls to background threads if needed (or just awaiting them via `run_in_threadpool`).

## File Structure
```
app/
├── api/
│   └── routes/
│       └── transcription.py      # New FastAPI router for transcriptions
├── services/
│   └── sarvam_service.py         # Sarvam AI STT integration logic
uploads/                          # Directory for temporary audio storage (gitignored)
output/                           # Directory for downloaded transcripts (gitignored)
```

## Task Breakdown

### Task 1: Environment & Storage Setup
- **Agent:** `backend-specialist`
- **Scope:** Create `uploads/` and `output/` directories in the project root. Add them to `.gitignore`.
- **INPUT:** Project root → **OUTPUT:** Ignored directories → **VERIFY:** Check `.gitignore` contains the paths.

### Task 2: Implement Sarvam Service
- **Agent:** `backend-specialist`
- **Scope:** Create `app/services/sarvam_service.py`. Implement a class or function that wraps `SarvamAI` client, taking a local file path, creating a job with `with_diarization=True` & `num_speakers=2`, and returning the path to the downloaded transcript.
- **INPUT:** Audio file path → **OUTPUT:** `sarvam_service.py` with STT function → **VERIFY:** Function successfully interacts with the SDK and handles results.

### Task 3: Implement Transcription Router
- **Agent:** `backend-specialist`
- **Scope:** Create `app/api/routes/transcription.py`. Define a POST `/transcribe/` endpoint that accepts an `UploadFile`, saves it to `uploads/`, calls the `sarvam_service`, and returns the local path to the transcript.
- **INPUT:** Multi-part file → **OUTPUT:** FastAPI endpoint → **VERIFY:** Endpoint is reachable and valid.

### Task 4: Integrate Router & Add Tests
- **Agent:** `backend-specialist`
- **Scope:** Include the new transcription router in `app/main.py`. Verify everything runs smoothly.
- **INPUT:** New router, existing main.py → **OUTPUT:** Complete API → **VERIFY:** `uvicorn` starts without errors, Swagger UI maps the new endpoint.

## ✅ Phase X: Verification
- [ ] Run linter/formatters (e.g., `black`, `flake8` or `ruff`) on the new files.
- [ ] Start the server: `foo`
- [ ] Send a test audio file to the `/transcribe/` endpoint and verify the transcript is generated in `output/` and returned in the HTTP response.

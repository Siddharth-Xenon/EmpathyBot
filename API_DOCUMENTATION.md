# Empathy Backend API Documentation

This document describes all API endpoints exposed by the Empathy Backend to be consumed by the frontend application.

## Base URL
All requests (except WebSockets) are made to the base URL of the backend (e.g., `http://localhost:8000`).
The frontend should ideally prefix these paths according to the backend configuration.

---

## 1. Chat API (`/chat`)

### 1.1 Standard Chat (POST `/chat/`)
Send a prompt to the LLM and get a response.

- **URL:** `/chat/`
- **Method:** `POST`
- **Request Body:**
  ```json
  {
    "messages": [
      {
        "role": "user",
        "content": "string"
      }
    ],
    "prompt_version": "string (optional)"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "response": "string",
    "model_used": "string",
    "prompt_version_used": "string"
  }
  ```
- **Errors:**
  - `502`: LLM Provider Error
  - `500`: Internal Error

### 1.2 WebSocket Chat (WS `/chat/ws`)
Connect to real-time chat via WebSockets.

- **URL:** `ws://localhost:8000/chat/ws`
- **Message Format (Client -> Server):** JSON matching the standard ChatRequest (above).
- **Message Format (Server -> Client):**
  ```json
  {
    "response": "LLM text response",
    "prompt_version_used": "v1.0"
  }
  ```
  *(Or `{"error": "ValidationError..."}` if invalid JSON)*

---

## 2. Transcription API (`/transcribe`)

### 2.1 Upload and Transcribe (POST `/transcribe/`)
Directly upload an audio file for quick generic transcription (no session binding).

- **URL:** `/transcribe/`
- **Method:** `POST`
- **Content-Type:** `multipart/form-data`
- **Form Data:**
  - `file`: The audio file to upload.
- **Response (200 OK):**
  ```json
  {
    "status": "success",
    "provider_used": "sarvam",
    "transcript": [
        {"speaker": "SPEAKER_00", "text": "Hello...", "start": 0.0, "end": 2.5}
    ]
  }
  ```
- **Errors:**
  - `400`: No filename provided
  - `500`: Failed to save or transcribe file

---

## 3. Sessions API (`/sessions`)

### 3.1 Create Session (POST `/sessions/`)
Create a new therapy session record.

- **URL:** `/sessions/`
- **Method:** `POST`
- **Request Body:**
  ```json
  {
    "client_name": "string",
    "session_date": "2023-10-15T12:00:00Z (optional)",
    "notes": "string (optional)"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "status": "success",
    "session": {
      "_id": "schema_id",
      "client_name": "...",
      "status": "created",
      "session_date": "...",
      "notes": "..."
    }
  }
  ```

### 3.2 List Sessions (GET `/sessions/`)
Returns the 50 most recent therapy sessions, ordered by newest first.

- **URL:** `/sessions/`
- **Method:** `GET`
- **Response (200 OK):**
  ```json
  {
    "status": "success",
    "sessions": [
      { /* Session Object */ }
    ]
  }
  ```

### 3.3 Get Session Details (GET `/sessions/{session_id}`)
Retrieve full details of a specific therapy session.

- **URL:** `/sessions/{session_id}`
- **Method:** `GET`
- **Query Parameters:**
  - `template_id` (optional): Template ID to use for Documentation feature.
- **Response (200 OK):**
  ```json
  {
    "status": "success",
    "session": { /* Full Session Object */ }
  }
  ```

### 3.4 Get Transcript (GET `/sessions/{session_id}/transcript`)
Get the completed transcription for a session.

- **URL:** `/sessions/{session_id}/transcript`
- **Method:** `GET`
- **Response (200 OK):**
  ```json
  {
    "status": "success",
    "transcription": {
      "session_id": "...",
      "provider": "...",
      "transcript": [ ... ]
    }
  }
  ```

### 3.5 Upload Session Audio (POST `/sessions/{session_id}/upload-audio`)
Upload an audio file to auto-transcribe it and attach it to a specific session.

- **URL:** `/sessions/{session_id}/upload-audio`
- **Method:** `POST`
- **Content-Type:** `multipart/form-data`
- **Form Data:**
  - `file`: The audio file.
- **Response (200 OK):**
  ```json
  {
    "status": "success",
    "session_id": "...",
    "provider_used": "...",
    "transcript": [ ... ]
  }
  ```

### 3.6 Run AI Feature (POST `/sessions/{session_id}/run-feature`)
Run AI analysis across a session's completed transcript.

- **URL:** `/sessions/{session_id}/run-feature`
- **Method:** `POST`
- **Query Parameters:**
  - `feature`: Required. Must be one of `analysis`, `summary`, `documentation`.
  - `template_id`: Optional. Template ID if generating `documentation`.
- **Response (200 OK):**
  ```json
  {
    "status": "success",
    "artifact_id": "...",
    "...artifact_data": "..."
  }
  ```

### 3.7 Get Artifacts (GET `/sessions/{session_id}/artifacts`)
Retrieve all AI-generated artifacts for a given session.

- **URL:** `/sessions/{session_id}/artifacts`
- **Method:** `GET`
- **Query Parameters:**
  - `artifact_type`: Optional. One of `analysis`, `summary`, `documentation`.
- **Response (200 OK):**
  ```json
  {
    "status": "success",
    "artifacts": [
       { "type": "...", "content": "..." }
    ]
  }
  ```

---

## 4. Templates API (`/templates`)

### 4.1 Create Template (POST `/templates/`)
Create a new documentation note template (used for SOAP, DAP, etc.).

- **URL:** `/templates/`
- **Method:** `POST`
- **Request Body:**
  ```json
  {
    "name": "string",
    "description": "string (optional)",
    "sections": [
       { "title": "Subjective", "instructions": "string (optional)" }
    ],
    "is_default": true
  }
  ```
- **Response (200 OK):** Complete NoteTemplate Object.

### 4.2 List Templates (GET `/templates/`)
List all templates.

- **URL:** `/templates/`
- **Method:** `GET`
- **Response (200 OK):**
  ```json
  [
    { /* NoteTemplate Object */ }
  ]
  ```

### 4.3 Get Template (GET `/templates/{template_id}`)
- **URL:** `/templates/{template_id}`
- **Method:** `GET`
- **Response (200 OK):** Complete NoteTemplate Object.

### 4.4 Update Template (PUT `/templates/{template_id}`)
Update fields in an existing template. Only fields provided are updated.

- **URL:** `/templates/{template_id}`
- **Method:** `PUT`
- **Request Body:** Same shape as Create Template, but all fields optional.
- **Response (200 OK):** Updated NoteTemplate Object.

### 4.5 Delete Template (DELETE `/templates/{template_id}`)
- **URL:** `/templates/{template_id}`
- **Method:** `DELETE`
- **Response (200 OK):**
  ```json
  {
    "status": "success"
  }
  ```

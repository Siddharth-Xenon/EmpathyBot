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
    "client_id": "string (optional, valid client ID)",
    "client_name": "string (optional, but required if client_id is not provided)",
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
    "session": { 
      "id": "schema_id",
      "client_id": "client_id (optional)",
      "client_name": "...",
      /* Full Session Object */
    }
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

---

## 5. Clients API (`/clients`)

### 5.1 Create Client (POST `/clients/`)
Create a new client profile.

- **URL:** `/clients/`
- **Method:** `POST`
- **Request Body:**
  ```json
  {
    "name": "string (required)",
    "phone": "string (required)",
    "email": "string (optional)",
    "date_of_birth": "YYYY-MM-DD (optional)"
  }
  ```
- **Response (201 Created):** 
  ```json
  {
    "id": "schema_id",
    "name": "string",
    "phone": "string",
    "status": "active",
    "created_at": "...",
    "updated_at": "..."
  }
  ```
- **Errors:**
  - `422`: Validation Error (e.g. missing name or phone)

### 5.2 List Clients (GET `/clients/`)
List all active clients.

- **URL:** `/clients/`
- **Method:** `GET`
- **Response (200 OK):**
  ```json
  [
    { /* ClientResponse Object */ }
  ]
  ```

### 5.3 Search Clients (GET `/clients/search`)
Search active clients by partial match on their name.

- **URL:** `/clients/search`
- **Method:** `GET`
- **Query Parameters:**
  - `q`: Required string to search for within the client `name`.
- **Response (200 OK):**
  ```json
  [
    { /* ClientResponse Object */ }
  ]
  ```

### 5.4 Get Client (GET `/clients/{client_id}`)
- **URL:** `/clients/{client_id}`
- **Method:** `GET`
- **Response (200 OK):** Complete `ClientResponse` Object.
- **Errors:**
  - `404`: Client not found

### 5.5 Update Client (PUT `/clients/{client_id}`)
Update specific fields of an existing client.

- **URL:** `/clients/{client_id}`
- **Method:** `PUT`
- **Request Body:** Same shape as Create Client, but all fields are optional.
- **Response (200 OK):** Updated `ClientResponse` Object.

### 5.6 Delete Client (DELETE `/clients/{client_id}`)
Soft-deletes a client (updates status to 'inactive').

- **URL:** `/clients/{client_id}`
- **Method:** `DELETE`
- **Response (200 OK):** Current state of the soft-deleted client.

### 5.7 List Client Sessions (GET `/clients/{client_id}/sessions`)
Gets all sessions tied to a specific client ID.

- **URL:** `/clients/{client_id}/sessions`
- **Method:** `GET`
- **Response (200 OK):**
  ```json
  [
    { /* SessionResponse Object */ }
  ]
  ```

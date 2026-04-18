# PRD 8: Resilient In-Browser Recording & Shorthand Bypass

## Problem Statement
The central friction point preventing therapist adoption of EmpathySpace is the requirement to procure, manage, and upload an audio file for every session. 
- In-person therapists must use separate devices (like a phone or dictaphone), transfer the file to a PC, and upload it to the platform.
- Telehealth therapists must pay for third-party bots (e.g., Otter.ai) or local recording software to capture the audio, then manually upload it. 

This introduces immense friction 6–8 times a day, degrades the clinical experience, and limits the product's market to only those therapists willing to do tech admin work. 

Furthermore, some clients refuse audio recording altogether, meaning the therapist is locked out of the AI documentation feature for those clients despite still needing notes.

## Target Audience
- **Primary:** In-person and Telehealth therapists who want a simple "Click Record and Forget" workflow without third-party software subscriptions.
- **Secondary:** Therapists who treat high-privacy clients who refuse audio recording, but who still want AI-assisted documentation.

---

## User Stories

**Story 1 — The Live Record Workflow (P0)**
> As a therapist, I want to click a "Start Session" button directly inside the web browser that records audio locally from my laptop/iPad microphone, so that I don't have to manage files or use third-party apps.

**Story 2 — Disaster Recovery / Resilience (P0)**
> As a therapist, I want the browser to constantly save backup chunks of my live recording locally, so that if my Wi-Fi drops, the tab crashes, or my computer battery dies, I don't lose the 45-minute recording.

**Story 3 — High Quality Audio (P1)**
> As a therapist, I want the recorder to automatically equalize the volume between me and the client and filter out background noise, so that the AI transcription is perfectly accurate even if the laptop is far away from the client.

**Story 4 — The Shorthand Bypass (No-Audio Mode) (P0)**
> As a therapist, when a client refuses to be recorded, I want to type a few messy bullet points into a "Scratchpad" tab and hit "Generate Note", so that the AI can write my formal SOAP note using my shorthand without needing a full transcript.

**Story 5 — Combined / Appended Recording (P2)**
> As a therapist, if my Zoom drops 20 minutes in and I have to restart the recording, I want the system to handle multiple audio chunks for a single session and stitch them together into one seamless transcript.

---

## How It Works

### Option A: The Live Recorder
1. The therapist opens the `/session?id=X` workspace. Instead of just an "Upload Audio" box, there is a **"Start Session"** action area.
2. The browser requests mic permissions with strict constraints: `autoGainControl: true`, `echoCancellation: true`, `noiseSuppression: true`.
3. The recording begins. A visual wave-form or timer proves it is capturing sound.
4. **Resilience Loop:** Every 10 seconds, the raw audio chunks are synced to the Browser's `IndexedDB`.
5. The therapist clicks "End Session". The chunks are merged into a single `Blob` (typically `.webm`), uploaded to the backend `upload_audio` endpoint, and cleared from the local IndexedDB. 
6. *Crash Scenario:* If the laptop dies at minute 40, when the therapist reopens the browser, a banner says "Unsaved recording detected. Recover & Upload?".

### Option B: The Shorthand Bypass (Scratchpad)
1. On the same workspace screen, next to "Start Session", there is a tab for **Scratchpad**.
2. The therapist ignores the recording entirely. They type raw observations: *"Client late. Mood low. Discussed career change. Assigned CBT thought record."*
3. They hit "Save & Generate Document".
4. The system injects these notes natively into the `session.notes` field and immediately triggers the `DocumentationFeature` and `MemoryService` using the scratchpad text instead of a transcript.

---

## Acceptance Criteria

### Live Recording UI
- [ ] Given a session with no transcript, when the user opens the page, then they see a split view: "Record Audio", "Upload File", and "Use Scratchpad".
- [ ] Given the therapist clicks "Record Audio", when the recording starts, then a persistent "Recording Active" state (with a pulsing indicator or timer) is visible, even if they switch to the "Documentation" or "Profile" tabs.
- [ ] Given the therapist stops the recording, then the `Blob` is immediately uploaded to the `/sessions/{id}/upload-audio` endpoint.

### Audio Resilience (`IndexedDB`)
- [ ] Given a live recording is active, then audio chunks are persisted to `IndexedDB` no less than every 10 seconds.
- [ ] Given a live recording is active and the user accidentally closes the browser tab, when they navigate back to the app, then immediately present a dialog: "Recover Unsaved Recording?" which allows them to upload the salvaged file.
- [ ] Given the file uploads successfully, then the `IndexedDB` storage is wiped cleanly to save disk space.

### The Shorthand Bypass
- [ ] Given a session with no transcript, when the therapist types into the "Scratchpad" view and clicks "Generate Notes", then the system skips the transcription step entirely.
- [ ] Given the scratchpad is saved, when the Documentation Feature runs, then it uses the scratchpad text as the source material for the LLM prompt instead of a `transcript` array.

---

## Architecture & Affected Files

### Frontend

| File / Location | Description |
|-----------------|-------------|
| `frontend_next/lib/audioRecorder.ts` | **[NEW]** Utility class handling `MediaRecorder`, `getUserMedia` constraints, and `IndexedDB` chunk syncing. |
| `frontend_next/app/session/page.tsx` | Replace the static `<UploadState>` component with a tabbed `<SessionIngestionState>` component (Record, Upload, Scratchpad). |
| `frontend_next/app/components/session/LiveRecorder.tsx` | **[NEW]** UI component for the pulsing record button, timer, and visual feedback. |
| `frontend_next/app/components/session/RecoveryBanner.tsx` | **[NEW]** Global or session-level banner checking `IndexedDB` on mount for orphaned recordings. |

### Backend

| File | Change |
|------|--------|
| `app/api/routes/sessions.py` | Ensure `upload_audio` natively accepts standard `.webm` or `.mp4` formats generated by Chrome/Safari `MediaRecorder`. |
| `app/services/session_service.py` | Add a `submit_scratchpad_notes(session_id, text)` method that bypasses audio/transcription logic and instantly triggers AI feature generation. |
| `app/services/ai_features/documentation_feature.py` | Update `_format_transcript_for_prompt` to gracefully accept raw shorthand text if a diarized transcript array does not exist. |
| `app/services/transcription_service.py` | *(Optional but recommended)* Implement a quick `ffmpeg` conversion step if Sarvam/Google requires specific formats (e.g., transforming `.webm` to `.wav` before external API calls). |

---

## Out of Scope (V1)
- Live, real-time transcription streaming (the UI will only show a timer, not the words appearing in real-time).
- Native desktop apps or electron wrappers.
- Cloud recording of video (Audio only).

## Risk Summary
**Complexity: High**
The `MediaRecorder` API is straightforward, but **IndexedDB synchronization and robust crash recovery** require careful state management in React. Audio format compatibility across browsers (Safari outputs `mp4`, Chrome outputs `webm`) usually requires the backend to normalize the audio file (e.g., via `pydub` or `FFmpeg`) before sending it to a third-party transcription provider.

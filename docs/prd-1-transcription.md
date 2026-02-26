Perfect. That gives me exactly what I need. Let me now write the full PRDs for both features.

---

# PRD 1: Session Transcription

## Problem Statement
Therapists conducting in-person sessions in India lose significant time manually recalling and documenting what was said. Sessions are naturally spoken in Hinglish — a fluid mix of Hindi and English — which existing transcription tools handle poorly, producing unreliable output that requires heavy correction and ultimately erodes trust in the tool.

## Target Audience
**Primary:** Private practice therapists and counsellors in India conducting in-person sessions.
**Secondary:** Therapy clinics with multiple practitioners needing a shared transcription workflow.

## User Stories

**Story 1 — Starting a Recording (P0)**
> As a therapist, I want to start a recording from my phone or laptop with one tap, so that I don't disrupt the session setup flow or lose the opening minutes.

**Story 2 — Hinglish Transcription (P0)**
> As a therapist, I want my session transcript to preserve the original Hinglish as spoken — including mid-sentence language switches — so that the transcript reflects the actual emotional and linguistic texture of the session.

**Story 3 — Speaker Diarization (P1)**
> As a therapist, I want the transcript to label speakers as "Therapist" and "Client", so that I can quickly scan for what the client said versus what I said when reviewing or generating notes.

**Story 4 — Transcript Correction (P0)**
> As a therapist, I want to manually edit the transcript inline before it is used for documentation, so that any transcription errors don't propagate into the official session record.

**Story 5 — Consent Gate (P0)**
> As a therapist, I want to record a verbal consent prompt at the start of every session, so that the client's agreement to being recorded is captured as part of the audio record.

---

## Acceptance Criteria

**Recording**
- [ ] Given the therapist opens the app and taps "Start Session", when recording begins, then a clear visual + audio indicator confirms recording is live within 1 second
- [ ] Given a session is being recorded, when the therapist taps "Pause" or "End Session", then recording stops immediately with no audio gap or data loss
- [ ] Given the app is backgrounded on mobile during recording, when the therapist returns to the app, then recording has continued uninterrupted

**Transcription Quality**
- [ ] Given a Hinglish audio input, when transcription is complete, then language switches mid-sentence are preserved verbatim without forced normalization to one language
- [ ] Given a standard 50-minute session recording, when the transcription job completes, then output is available within 5 minutes of upload
- [ ] Given the transcript is generated, when the therapist reviews it, then Word Error Rate (WER) is below 15% for clear audio conditions

**Diarization**
- [ ] Given a two-speaker session, when diarization is applied, then speaker turns are correctly labelled with >85% accuracy
- [ ] Given diarization labels "Speaker 1" and "Speaker 2", when the therapist opens the transcript, then they can relabel speakers as "Therapist" and "Client" in one action that updates all instances

**Correction**
- [ ] Given the transcript is displayed, when the therapist taps any word or segment, then it becomes editable inline without navigating away
- [ ] Given edits are made, when the therapist saves, then the corrected transcript (not the original) is used for all downstream documentation generation
- [ ] Given an edited transcript, the original raw transcript is preserved separately and accessible if needed

**Consent**
- [ ] Given the therapist taps "Start Session", when the consent prompt screen appears, then the therapist must confirm client verbal consent was obtained before recording begins — this step cannot be skipped
- [ ] Given consent is confirmed, when the session record is stored, then a timestamp and consent flag are saved alongside the audio

---

## Out of Scope (V1)
- Automatic consent detection from audio (NLP-based)
- Video call / Zoom integration
- Real-time live transcription during session (post-session processing only)
- Translation of Hindi content into English
- Multi-client group session transcription

---
---

The single highest risk in the entire product is **transcription quality in real-world audio conditions** — a busy clinic, an AC running, soft-spoken clients. If WER climbs above ~20%, therapists will spend more time correcting the transcript than they saved on the note, and they'll stop using the product. A strong recommendation before building the documentation feature is to run a **transcription-only pilot** with 5–10 real therapists and measure correction time vs. time saved. The documentation feature should only be built once that benchmark is validated.

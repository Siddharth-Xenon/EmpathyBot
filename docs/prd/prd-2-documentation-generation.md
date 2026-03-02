
# PRD 2: Session Documentation Generation

## Problem Statement
After every session, therapists spend 30–60 minutes writing structured progress notes from memory. This documentation is legally required, clinically important, and cognitively exhausting when done back-to-back across a full day of clients. There is no tool that generates a draft note in the therapist's preferred format from what was actually said in the session.

## Target Audience
**Primary:** Same therapist persona — private practice, in-person, India-based.
**Secondary:** Supervisors who review notes written by trainee therapists.

## User Stories

**Story 1 — Template Configuration (P0)**
> As a therapist, I want to configure my preferred note format (SOAP, DAP, or custom sections), so that every generated note matches the structure I'm already familiar with and use professionally.

**Story 2 — One-Click Draft Generation (P0)**
> As a therapist, I want to generate a draft session note from the corrected transcript with one action, so that I start from a structured draft rather than a blank page.

**Story 3 — Context-Aware Generation (P1)**
> As a therapist, I want the documentation generator to reference the client's diagnosis, treatment modality, and previous session summary, so that the generated note is clinically coherent and not generic.

**Story 4 — Source Traceability (P1)**
> As a therapist, I want to see which part of the transcript each generated sentence is derived from, so that I can verify accuracy rather than blindly trust the output.

**Story 5 — Inline Editing & Finalization (P0)**
> As a therapist, I want to edit the generated draft directly and mark it as finalized, so that the signed-off note is clearly distinguished from the AI draft in my records.

**Story 6 — Risk Flag Detection (P1)**
> As a therapist, I want the system to surface a warning if the transcript contains language that may indicate risk — suicidal ideation, self-harm, abuse — so that I don't accidentally omit a clinically significant event from the note.

---

## Acceptance Criteria

**Template Configuration**
- [ ] Given the therapist visits Settings, when they select "Note Format", then they can choose from SOAP, DAP, or create a custom template with named sections and ordering
- [ ] Given a custom template is saved, when documentation is generated for any client, then the output always follows that template structure
- [ ] Given a therapist has multiple client types (e.g. adult vs. child), when they assign different templates per client, then generation respects the per-client override

**Draft Generation**
- [ ] Given a corrected transcript exists for a session, when the therapist taps "Generate Note", then a structured draft is produced within 30 seconds
- [ ] Given the draft is generated, when the therapist reviews it, then every section of their configured template is populated — no section is left blank without a reason stated (e.g. "Not discussed in session")
- [ ] Given the same transcript, when generation is run twice, then output is deterministic or near-deterministic — the therapist should not see wildly different drafts on re-generation

**Context Awareness**
- [ ] Given a client profile exists with diagnosis and treatment modality, when a note is generated, then the Assessment section references the treatment framework (e.g. "From a CBT lens...")
- [ ] Given a previous session note exists, when a new note is generated, then the Plan section references any homework or goals set in the prior session and notes whether they were addressed

**Source Traceability**
- [ ] Given the draft is displayed, when the therapist hovers or taps a generated sentence, then the corresponding transcript segment is highlighted
- [ ] Given the therapist corrects a sentence and the source no longer matches, then the traceability link is visually marked as "edited" rather than silently removed

**Editing & Finalization**
- [ ] Given the draft is open, when the therapist edits any field, then changes auto-save every 30 seconds
- [ ] Given the therapist taps "Finalize Note", when confirmation is given, then the note is locked, timestamped, and flagged as therapist-reviewed — the AI draft label is removed from the finalized version
- [ ] Given a finalized note, when the therapist attempts to edit it, then they must explicitly "Unlock" it and the unlock action is logged with a timestamp

**Risk Flagging**
- [ ] Given the transcript contains keywords or phrases associated with SI, SH, or abuse (configurable list + LLM detection), when the draft is generated, then a non-dismissable banner appears: "Possible risk content detected — review transcript segment [X] before finalizing"
- [ ] Given the risk flag appears, when the therapist finalizes the note, then they must check a box confirming they have reviewed the flagged segment — this is logged
- [ ] Given a false positive flag, when the therapist marks it as "Not clinically significant", then the system logs this feedback for model improvement without removing the original flag from audit trail

---

## Out of Scope (V1)
- Direct EHR / EMR integration (export to PDF is sufficient)
- Automated note sharing with other providers
- Billing code suggestion
- Trainee supervision workflow (note review by supervisor)
- Voice-to-note without a transcript intermediary

---

## Dependency & Risk Summary

**The pipeline is linear and fragile at one joint:**

```
Audio Recording → Transcription (Hinglish-aware) → Therapist Correction → Documentation Generation → Therapist Finalization
```

The single highest risk in the entire product is **transcription quality in real-world audio conditions** — a busy clinic, an AC running, soft-spoken clients. If WER climbs above ~20%, therapists will spend more time correcting the transcript than they saved on the note, and they'll stop using the product. A strong recommendation before building the documentation feature is to run a **transcription-only pilot** with 5–10 real therapists and measure correction time vs. time saved. The documentation feature should only be built once that benchmark is validated.


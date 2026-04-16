# PRD 5: Pre-Session Brief

## Problem Statement
Before every session, a therapist needs to recall: What happened last time? What homework was assigned? Are there open risk flags? What are the active treatment threads?

Today, the therapist must:
1. Open the previous session
2. Scan the transcript or generated SOAP note
3. Try to remember what was discussed 2-4 weeks ago
4. Check if the client has any documented risk history
5. Mentally reconstruct the treatment arc

This takes 5-10 minutes per client, multiplied by 6-8 clients per day. The problem compounds over time — after 20+ sessions with a client, the cognitive load of "where were we?" becomes significant.

The Empathy platform already **has the data** to solve this. mem0 extracts and stores clinically relevant facts from every transcript (family mentions, homework, diagnoses, risk disclosures, emotional themes). But this data is invisible — no UI, no pre-session workflow, no surface for the therapist to consume it.

## Target Audience
**Primary:** Therapist with 3+ sessions recorded for a client (enough memory data to generate a useful brief).
**Secondary:** Trainee therapist preparing for a supervised session who needs structured context.

---

## User Stories

**Story 1 — Automatic Brief on Session Open (P0)**
> As a therapist, I want to see a context card when I open a session page for a returning client, so that I'm oriented to this client's treatment arc before the session starts — without reading old notes.

**Story 2 — Key Content in the Brief (P0)**
> As a therapist, I want the brief to include: last session date, homework assigned, active treatment threads, risk history, and medication status — so that I have the clinical essentials at a glance.

**Story 3 — Brief Available Before Audio Upload (P0)**
> As a therapist, I want the brief to appear as soon as I open the session — even before I upload or transcribe any audio — so that it serves as pre-session preparation, not post-processing.

**Story 4 — Graceful Degradation (P1)**
> As a therapist, I want to see a meaningful brief even when mem0 has limited data (e.g., only 1 previous session), and no brief at all when there's no history — so that the feature doesn't surface empty or confusing content.

**Story 5 — Manual Refresh (P2)**
> As a therapist, I want to regenerate the brief after I've corrected a transcript or added notes to a previous session, so that the brief reflects the most up-to-date information.

---

## How It Works

### Data Flow

```
Therapist opens session page for Client X
        │
        ▼
Frontend calls: GET /sessions/{id}/pre-session-brief
        │
        ▼
Backend checks: Does this session have a client_id?
        │
   No ──┤──── Yes
   │         │
   ▼         ▼
 Return    Fetch client profile (diagnosis, modality, risk_flags)
 empty     Fetch recent memories from mem0 (get_all, last 50)
 brief     Fetch last session's artifacts (summary, if exists)
             │
             ▼
          Compose LLM prompt with:
          - Client profile context
          - Recent mem0 memories (sorted by recency)
          - Last session summary (if available)
             │
             ▼
          LLM generates structured brief
             │
             ▼
          Return brief JSON to frontend
          (NOT stored as artifact — ephemeral, regenerated each time)
```

### Brief Structure

The generated brief should follow this structure:

```json
{
  "client_name": "Priya",
  "last_session": {
    "date": "2026-04-02",
    "days_ago": 14,
    "summary": "Discussed workplace anxiety triggered by upcoming performance review. Assigned thought record for social situations."
  },
  "active_threads": [
    "Workplace anxiety — performance review next week",
    "Strained relationship with mother (ongoing since Feb)"
  ],
  "homework_status": {
    "assigned": "Thought record for social anxiety situations",
    "from_session_date": "2026-04-02"
  },
  "risk_history": {
    "flags": ["SI"],
    "last_mentioned": "2026-02-15",
    "context": "Passive SI mentioned once — denied current ideation, safety plan in place"
  },
  "medications": [
    {"name": "Escitalopram", "dosage": "10mg", "notes": "Started Feb 2026"}
  ],
  "treatment_context": {
    "modality": "CBT",
    "diagnosis": ["F41.1 - GAD"],
    "session_count": 12
  }
}
```

---

## Acceptance Criteria

### Brief Generation
- [ ] Given a session is linked to a client with 2+ previous sessions, when the therapist opens the session page, then a pre-session brief card is displayed above the transcript area
- [ ] Given the brief is loading, when the API call is in progress, then a skeleton/shimmer placeholder is shown (not a spinner — the rest of the page must load independently)
- [ ] Given the brief has loaded, when the therapist reads it, then it includes: last session date + days ago, a 2-3 sentence summary, active threads, homework, risk history (if any), and treatment context

### Before Transcript Exists
- [ ] Given the session has no audio uploaded yet, when the therapist opens the page, then the brief is still shown — it does not depend on the current session's transcript
- [ ] Given the brief is shown alongside the "Upload Audio" state, when the therapist sees both, then the brief provides context for the upcoming session

### Graceful Degradation
- [ ] Given a client has only 1 previous session and limited mem0 data, when the brief is generated, then it shows whatever data is available without placeholder text like "No data available"
- [ ] Given a client is new (0 previous sessions, 0 memories), when the session page loads, then the brief section is NOT shown at all — no empty card
- [ ] Given mem0 is disabled (`MEM0_ENABLED=false`), when the session page loads, then the brief is either not shown or uses only client profile data (diagnosis, modality) without memory-derived content

### Risk Flag Surfacing
- [ ] Given a client has `risk_flags: ["SI"]` on their profile OR mem0 has a memory containing SI context, when the brief is shown, then the risk section is visually elevated (amber/warning styling) and always shown, even if other sections are collapsed

---

## Design: Architecture Decision

### Why NOT use `FEATURE_REGISTRY` / `IAServiceFeature`

The existing feature pattern (`run_feature` → `IAServiceFeature.execute(transcript, metadata)`) requires a completed transcript. The pre-session brief must work **before** audio is uploaded. It is conceptually different:

| | Existing Features | Pre-Session Brief |
|---|---|---|
| **Input** | Transcript (required) | Client memories + profile (no transcript needed) |
| **Trigger** | Therapist clicks "Generate" | Auto-generated on page load |
| **Storage** | Stored as Artifact in MongoDB | Ephemeral — regenerated each time |
| **Scope** | Per-session | Cross-session (longitudinal) |

### Recommended Approach: Standalone Service + Dedicated Endpoint

1. **New service**: `PreSessionBriefService` in `app/services/pre_session_brief_service.py`
   - Takes `client_id` and `session_id` as inputs
   - Fetches client profile from `ClientRepository`
   - Fetches recent memories from `MemoryService.get_all()`
   - Fetches the last session's summary artifact (if exists) from `ArtifactRepository`
   - Composes an LLM prompt and generates a structured brief

2. **New endpoint**: `GET /sessions/{session_id}/pre-session-brief` on the sessions router
   - Returns the brief JSON directly (not stored as artifact)
   - Returns `204 No Content` if no client history exists (frontend hides the card)

3. **New prompt**: `pre_session_brief` in `app/prompts/definitions/pre_session_brief.toml`

4. **Frontend**: New `PreSessionBriefCard` component rendered at the top of the session detail page

---

## Affected Files

### Backend (New)

| File | Description |
|------|-------------|
| `app/services/pre_session_brief_service.py` | **[NEW]** Core service — fetches memories, profile, last summary; composes LLM prompt; returns structured brief |
| `app/prompts/definitions/pre_session_brief.toml` | **[NEW]** System prompt for brief generation |

### Backend (Modified)

| File | Change |
|------|--------|
| `app/api/routes/sessions.py` | Add `GET /{session_id}/pre-session-brief` endpoint |
| `app/repositories/artifact_repository.py` | Add `get_latest_by_client_and_type()` to fetch the most recent summary for a client |
| `app/repositories/session_repository.py` | Add `get_previous_session()` to find the client's last session before a given date |

### Frontend (New)

| File | Description |
|------|-------------|
| `frontend_next/app/components/session/PreSessionBriefCard.tsx` | **[NEW]** The brief card component — risk-aware styling, collapsible sections |

### Frontend (Modified)

| File | Change |
|------|--------|
| `frontend_next/lib/api/sessions.ts` | Add `getPreSessionBrief(sessionId)` API call |
| `frontend_next/lib/types/api.ts` | Add `PreSessionBrief` interface |
| `frontend_next/app/session/page.tsx` | Fetch and render `PreSessionBriefCard` on mount (above the transcript area, non-blocking) |

---

## Out of Scope (V1)

- Caching the brief (regenerate each time; brief generation should be <3s with a fast model)
- Editable brief (therapist can't annotate it — it's read-only context)
- Brief for group sessions (1:1 only)
- Brief sharing (e.g., emailing the brief to a supervisor before a case consult)
- Automatic pre-session notification (push/email before scheduled session time)

---

## Dependencies

| Dependency | Status | Blocker? |
|------------|--------|----------|
| mem0 enabled (`MEM0_ENABLED=true`) | Currently `false` by default | **Partial** — brief works without mem0 but is far less useful. Client profile fields (diagnosis, modality) provide minimum value. |
| Client model expansion (PRD-4) | Not yet implemented | **No** — brief can work without expanded client fields. It will just be thinner. |
| At least 1 previous session with transcript | Data prerequisite | **No** — graceful degradation handles zero-history case by hiding the card |

## Risk Summary

**Low risk, high perceived value.** This feature is an "aha moment" generator — the first time a therapist opens a session and sees *"Last session: 14 days ago. Homework: thought record. Open thread: workplace anxiety"*, they'll understand the product is more than a dictation tool. The implementation is a single new service + endpoint + UI card, with no changes to the existing feature pipeline.

The only technical risk is **LLM latency** — the brief must load fast enough to feel like a pre-computed card, not a generation task. Using a lightweight model (e.g., `gemini-3.1-flash`) with a concise prompt should keep generation under 2-3 seconds.

# PRD 6: Client Memory UI

## Problem Statement
The backend extracts clinically relevant facts from every therapy transcript and stores them in mem0's vector memory, scoped per client. Five API endpoints already exist to list, search, and delete these memories. Zero of them are surfaced in the UI.

This means:
1. **The therapist doesn't know memories exist.** The most differentiated feature in the product is entirely invisible.
2. **LLM-extracted memories will contain errors.** Without visibility, there's no correction path. A hallucinated memory like *"Client was prescribed Lithium"* silently persists and could contaminate future note generation and pre-session briefs.
3. **The semantic search capability — the "killer feature" — is unused.** A therapist can't ask *"when did this client first mention their mother?"* even though the infrastructure to answer it already works.

## Target Audience
**Primary:** Therapist with mem0 enabled and 2+ transcribed sessions for a client (enough data for memories to exist).
**Secondary:** Any therapist reviewing a client's longitudinal record before a supervision meeting or case review.

---

## User Stories

**Story 1 — View All Memories for a Client (P0)**
> As a therapist, I want to see a chronological list of everything the system has "remembered" about a client, so that I can verify what the AI knows and catch any errors before they propagate into generated notes.

**Story 2 — Semantic Search Across Memories (P0)**
> As a therapist, I want to type a natural language question like "when did Priya first mention panic attacks?" and get relevant memories ranked by relevance, so that I can find longitudinal patterns without manually scanning session notes.

**Story 3 — Delete a Hallucinated Memory (P0)**
> As a therapist, I want to delete a specific memory that the AI extracted incorrectly, so that false information doesn't appear in future pre-session briefs or documentation.

**Story 4 — Understand Memory Provenance (P1)**
> As a therapist, I want to see which session a memory was extracted from (with a clickable link), so that I can verify the original context if a memory seems ambiguous.

**Story 5 — Bulk Clear Memories (P2)**
> As a therapist, I want to delete all memories for a client if I need a fresh start (e.g., imported wrong audio to the wrong client), so that I have a recovery path for data errors.

---

## Existing Backend Infrastructure

All API endpoints are **already implemented and deployed**. No backend changes needed for core functionality.

| Endpoint | Method | What It Does | Status |
|----------|--------|-------------|--------|
| `/clients/{id}/memories` | GET | List all memories (paginated) | ✅ Done |
| `/clients/{id}/memories/search?q=...` | GET | Semantic vector search | ✅ Done |
| `/clients/{id}/memories/{memory_id}` | DELETE | Delete a single memory | ✅ Done |
| `/clients/{id}/memories/{memory_id}` | PUT | Correct a memory's text (sets `metadata.edited_by_therapist`) | ✅ Done |
| `/clients/{id}/memories` | DELETE | Delete all memories for client | ✅ Done |

Response shapes (already defined in `app/models/memory.py`):

```typescript
// From GET /clients/{id}/memories
interface Memory {
    id: string;           // mem0 internal ID
    memory: string;       // The extracted fact (e.g., "Client has GAD diagnosis")
    user_id: string;      // Client ID
    created_at: string;   // ISO timestamp
    updated_at: string;   // ISO timestamp
    metadata: {
        client_id: string;
        session_id: string;
        session_date: string;
    };
}

// From GET /clients/{id}/memories/search?q=...
interface MemorySearchResult {
    id: string;
    memory: string;
    score: number;        // 0.0–1.0 relevance
    metadata: { ... };
    created_at: string;
}
```

**Guard:** All memory endpoints return `503 Service Unavailable` if `MEM0_ENABLED=false`. The frontend must handle this gracefully.

---

## UI Design

### Placement: Tab on the Client Profile Page

The client profile page (`/clients/[id]/page.tsx`) currently has a left sidebar (profile card) and a right column showing only "Session History." The memories UI should be a **second tab** alongside session history.

```
┌────────────────────────────────────────────────────────┐
│  [Session History]    [Clinical Memory]                 │
├────────────────────────────────────────────────────────┤
│                                                        │
│  ┌─────────────────────────────────────────────────┐   │
│  │  🔍 Ask about this client...                    │   │
│  └─────────────────────────────────────────────────┘   │
│                                                        │
│  ┌─ Memory ──────────────────────────────────────────┐ │
│  │  "Client reports GAD diagnosis, currently on      │ │
│  │   Escitalopram 10mg"                              │ │
│  │   📎 Session: Apr 2, 2026    🗑️ Delete            │ │
│  └───────────────────────────────────────────────────┘ │
│                                                        │
│  ┌─ Memory ──────────────────────────────────────────┐ │
│  │  "Client's sister Neha mentioned — estranged      │ │
│  │   relationship, source of guilt"                  │ │
│  │   📎 Session: Mar 19, 2026   🗑️ Delete            │ │
│  └───────────────────────────────────────────────────┘ │
│                                                        │
│  ┌─ Memory ──────────────────────────────────────────┐ │
│  │  "Passive SI mentioned — denied current ideation, │ │
│  │   safety plan established"                        │ │
│  │   📎 Session: Feb 15, 2026   🗑️ Delete      ⚠️   │ │
│  └───────────────────────────────────────────────────┘ │
│                                                        │
│  Load more...                                          │
└────────────────────────────────────────────────────────┘
```

### Key UI Behaviors

**Default view (no search query):** Show all memories in reverse chronological order (most recent first). Paginated — load 20 at a time, "Load more" button.

**Search mode:** When the therapist types in the search bar and presses Enter (or after 500ms debounce), call the search endpoint. Results are ranked by relevance score. Each result shows a subtle relevance indicator (e.g., a small bar or percentage). Clear search → return to chronological listing.

**Delete flow:** Each memory card has a delete icon. On click → inline confirmation ("Remove this memory?") with Cancel/Confirm. On confirm → call DELETE endpoint → optimistic removal from list with undo toast (5 seconds).

**Risk-flagged memories:** If the memory text contains keywords related to SI/SH/abuse (simple client-side regex or check against the memory text), the card gets amber border styling — same pattern as the risk flag banner on the profile.

**mem0 disabled state:** If the initial GET returns 503, show a friendly empty state: *"Memory features are not enabled for this workspace."* — don't show a broken or error state.

**Empty state (mem0 enabled but 0 memories):** Show: *"No memories yet. Memories are automatically extracted from session transcripts as you transcribe sessions."*

---

## Acceptance Criteria

### Memory Listing
- [ ] Given a client has memories in mem0, when the therapist clicks the "Clinical Memory" tab on the client profile page, then all memories are displayed in reverse chronological order
- [ ] Given there are 50+ memories, when the page loads, then only the first 20 are shown with a "Load more" button that fetches the next page
- [ ] Given each memory card, when the therapist reads it, then they see: the memory text, the session date it was extracted from, and a link to the source session

### Semantic Search
- [ ] Given the therapist types a query like "panic attacks" in the search bar and presses Enter, when the search completes, then results are shown ranked by relevance with the most relevant first
- [ ] Given search results are displayed, when the therapist clears the search bar, then the view returns to the default chronological listing
- [ ] Given the search returns 0 results, then a message reads "No memories match your search" — not an error state

### Memory Deletion
- [ ] Given the therapist clicks the delete icon on a memory, when they confirm, then the memory is removed from the list and deleted from mem0
- [ ] Given the delete is confirmed, when the memory is removed, then an undo toast appears for 5 seconds that can restore the memory (by re-adding? or by delaying the actual DELETE call)
- [ ] Given the therapist clicks "Delete All Memories" (accessible via a secondary action / overflow menu), when they confirm via a modal, then all memories for this client are purged

### Session Provenance
- [ ] Given a memory has `metadata.session_id` and `metadata.session_date`, when displayed, then the session date is shown as a clickable link that navigates to `/session?id={session_id}`
- [ ] Given a memory has no session metadata (edge case), then no session link is shown — just the memory text and timestamp

### Graceful Degradation
- [ ] Given `MEM0_ENABLED=false` on the backend, when the memory tab loads, then a non-error empty state is shown: "Memory features are not enabled"
- [ ] Given the backend returns any 5xx error, when the tab loads, then a retry button is shown alongside the error message

---

## Affected Files

### Frontend (New)

| File | Description |
|------|-------------|
| `frontend_next/app/components/clients/ClientMemoryTab.tsx` | **[NEW]** Main component — memory listing, search bar, delete actions, pagination |
| `frontend_next/app/components/clients/MemoryCard.tsx` | **[NEW]** Individual memory card with provenance, delete, risk styling |

### Frontend (Modified)

| File | Change |
|------|--------|
| `frontend_next/lib/api/clients.ts` | Add `fetchClientMemories()`, `searchClientMemories()`, `deleteMemory()`, `deleteAllMemories()` |
| `frontend_next/lib/types/api.ts` | Add `Memory`, `MemorySearchResult` interfaces |
| `frontend_next/app/clients/[id]/page.tsx` | Add tab switcher (Session History / Clinical Memory), render `ClientMemoryTab` when memory tab is active |

### Backend

**No backend changes required.** All 5 endpoints are implemented, tested, and deployed. The models, service, and routes are complete.

---

## Out of Scope (V1)

- ~~Memory editing~~ — **pulled into scope (June 2026)**: real extracted data showed wrong-client contamination and subtly-wrong facts where delete-only is too blunt. Edits go straight to mem0 via PUT and are flagged `edited_by_therapist` in metadata so corrections are distinguishable from mem0's automatic consolidation.
- ~~Memory categorization~~ — mem0 auto-assigns categories (family, health, etc.); the UI surfaces them as filter chips for free.
- Memory export (e.g., "download all memories as PDF for case review")
- Memory creation from UI (memories are only extracted from transcripts, not manually entered — keeps the source clean)
- Undo for "Delete All" (this is a destructive action with modal confirmation; no undo)

---

## Dependencies

| Dependency | Status | Blocker? |
|------------|--------|----------|
| `MEM0_ENABLED=true` in environment | Currently `false` by default | **Yes for real data** — feature shows empty state without it, but the UI shell can be built and tested with mock data |
| At least 1 transcribed session | Data prerequisite for memories to exist | **No** — empty state handles this |
| Pre-Session Brief (PRD-5) | Not yet built | **No** — these are independent. Memories UI is purely read/search/delete. Pre-session brief generates a card from the same data but is a separate feature |

---

## Risk Summary

**Very low risk.** This is purely a frontend task wrapping already-working backend endpoints. The only subtle risk is **mem0's response shape** — the `MemoryResponse` and `MemorySearchResponse` Pydantic models are defined, but mem0's actual API may return fields in slightly different shapes. The backend service layer (`MemoryService`) already normalizes this, so the frontend should be safe if it trusts the API contract as documented.

Estimated effort: **1-2 days** for a frontend developer familiar with the codebase.

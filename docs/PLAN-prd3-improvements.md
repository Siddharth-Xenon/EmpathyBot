# PRD3 Improvements — Close the Core Workflow Loop

## Overview

The core Empathy workflow (create session → upload audio → transcribe → generate documentation) works end-to-end, but generated notes are **trapped in the browser** with no way to get them into an EHR. This plan addresses all 5 items from `docs/prd/prd3-improvements.md` in MoSCoW priority order.

**Project Type:** WEB (Next.js frontend + FastAPI backend)  
**Primary Agent:** `frontend-specialist`  
**Secondary Agent:** `backend-specialist` (for SHOULD items only)

---

## Success Criteria

| # | Criterion | Measurable |
|---|-----------|------------|
| 1 | Export button copies formatted notes to clipboard | Paste into Notepad → sections + content present |
| 2 | Print button triggers browser print with clean layout | Only doc content visible in print preview |
| 3 | Template dropdown lets therapist pick SOAP/DAP before generation | Select DAP → generate → DAP sections appear |
| 4 | Dashboard search filters sessions by client name or notes | Type partial name → only matching cards show |
| 5 | Tab filters (All/Upcoming/Completed/Archived) work | Click "Completed" → only completed sessions |
| 6 | Session date uses form input, not `new Date()` | Create session with specific date → card shows that date |
| 7 | Speaker labels switchable | Click swap → Therapist/Client labels flip |
| 8 | Transcript segments inline-editable | Click text → edit → blur → text persists |

---

## Task Breakdown

### MUST — Sprint 1 (Frontend Only)

---

#### Task 1: Export/Copy Documentation ✅ DONE
- [x] **File:** `frontend_next/app/session/page.tsx` — `DocumentationView` component (~line 697)
- [x] Wire the existing Export button (line 469) to build a Markdown string from `artifact.content.content` (sections array)
- [x] Walk `sections` → for each section: `## section_name\n` + content_blocks (text only, skip source IDs)
- [x] Copy to clipboard via `navigator.clipboard.writeText(markdown)`
- [x] Show a brief toast/feedback ("Copied to clipboard ✓") using local state + timeout

**Agent:** `frontend-specialist`  
**INPUT:** `artifact.content.content` sections array  
**OUTPUT:** Markdown string in clipboard  
**VERIFY:** Generate doc → click Export → paste into Notepad → sections appear formatted  
**Effort:** ~1 hour

---

#### Task 2: Print Documentation — SKIPPED
- [x] ~~**File:** `frontend_next/app/session/page.tsx` — Wire Print button (line 466)~~
- [x] ~~`onClick={() => window.print()}`~~
- [x] ~~**File:** `frontend_next/app/globals.css` (or add a `print.css`)~~
- [x] ~~Add `@media print` rules: hide header, sidebar, nav, tabs bar — show only `.documentation-view` content~~
- [x] ~~Add a CSS class to `DocumentationView` wrapper for print targeting~~

**Agent:** `frontend-specialist`  
**INPUT:** Existing DocumentationView DOM  
**OUTPUT:** Clean print preview with only doc content  
**VERIFY:** Click Print → print preview shows only documentation, no nav/sidebar  
**Effort:** ~30 min

---

#### Task 3: Template Selection Dropdown ✅ DONE
- [x] **File:** `frontend_next/app/session/page.tsx` — `SessionDetailInner`
- [x] Import `templatesService` from `../../lib/api`
- [x] Add state: `templates`, `selectedTemplateId`
- [x] On `load()`, also call `templatesService.listTemplates()` and store result
- [x] Render a `<select>` dropdown near the Documentation feature row (above or inline)
- [x] Pass `selectedTemplateId` to `handleFeatureClick("documentation")` → thread through to `sessionsService.runFeature(sessionId, feature, selectedTemplateId)`
- [x] Also pass `selectedTemplateId` in the `onRegenerate` callback

**Agent:** `frontend-specialist`  
**INPUT:** User selects template from dropdown  
**OUTPUT:** Documentation generated with chosen template's sections  
**VERIFY:** Create a DAP template via API → select from dropdown → generate → DAP sections appear  
**Effort:** ~2 hours

> [!NOTE]
> `sessionsService.runFeature()` already accepts optional `templateId`. `templates.ts` service is fully implemented. Backend `run_feature` route already supports `template_id` query param. This is purely frontend wiring.

---

#### Task 4: Dashboard Search + Tab Filtering ✅ DONE
- [x] **File:** `frontend_next/app/page.tsx`
- [x] Add state: `searchQuery`, `activeFilter` (default: "all")
- [x] Wire `<input>` search (line 105) to `setSearchQuery`
- [x] Wire tab buttons (lines 144-147) to `setActiveFilter`
- [x] Compute `filteredSessions` using `useMemo`:
  - Search: filter by `client_name` and `notes` (case-insensitive `includes`)
  - Tab: filter by `session.status` mapping: All→no filter, Upcoming→"created", Completed→"completed", Archived→"archived"
- [x] Replace `sessions.map(...)` with `filteredSessions.map(...)`
- [x] Update counts display

**Agent:** `frontend-specialist`  
**INPUT:** User types in search or clicks tab  
**OUTPUT:** Session cards filter in real-time  
**VERIFY:** Create 3 sessions with different names → search partial name → only matches show. Click "Completed" tab → only completed sessions show.  
**Effort:** ~1.5 hours

---

#### Task 5: Session Date Bug Fix ✅ DONE
- [x] **File:** `frontend_next/app/page.tsx` — `handleCreateSession` (line 37)
- [x] Replace line 47 `combinedDate = new Date().toISOString()` with proper date+time combination:
  ```typescript
  combinedDate = new Date(`${sessionDate}T${sessionTime}`).toISOString();
  ```
- [x] Also handle case where only date is provided (no time): default to `00:00`
- [x] Handle case where neither is provided: let `combinedDate` remain `undefined` (backend defaults to now)

**Agent:** `frontend-specialist`  
**INPUT:** Date and time form fields  
**OUTPUT:** Correct ISO date string sent to API  
**VERIFY:** Create session with date "2025-06-15" and time "14:30" → session card shows "Jun 15, 2025" and "02:30 PM"  
**Effort:** ~15 min

---

### SHOULD — Sprint 2 (Frontend + Backend)

---

#### Task 6: Speaker Label Reassignment ✅ DONE
- [x] **File:** `frontend_next/app/session/page.tsx` — `TranscriptView` component
- [x] Add a swap button in transcript header to toggle speaker mapping
- [x] Add state `speakerFlipped` (boolean) in `SessionDetailInner`, pass down
- [x] In `TranscriptView`, use flipped mapping: if `speakerFlipped`, "Speaker 0" = "Client" and "Speaker 1" = "Therapist"
- [x] **[BACKEND — Future]** Persist via `PATCH /sessions/{id}/speaker-map` if needed (not in MVP; local state swap is sufficient for now)

**Agent:** `frontend-specialist`  
**INPUT:** User clicks swap button  
**OUTPUT:** Speaker labels toggle in transcript view  
**VERIFY:** View transcript → labels show "Therapist"/"Client" → click swap → labels flip  
**Effort:** ~1 hour

> [!IMPORTANT]
> For Sprint 2, we do local state only. Backend persistence (`PATCH` endpoint + MongoDB `speaker_map` field) is a follow-up ticket.

---

#### Task 7: Transcript Inline Editing
- [ ] **Backend — New PATCH route:**
  - **File:** `app/api/routes/sessions.py` — Add `PATCH /sessions/{session_id}/transcript/segments/{segment_id}`
  - Accept `{ "text": "corrected text" }` body
  - Update the specific segment in the `transcriptions` collection
- [ ] **Backend — Service layer:**
  - **File:** `app/services/session_service.py` — Add `update_transcript_segment(session_id, segment_id, text)`
  - **File:** `app/repositories/artifact_repository.py` — Add repo method to update a single segment
- [ ] **Frontend — Inline edit:**
  - **File:** `frontend_next/app/session/page.tsx` — `TranscriptView` component
  - On click, make segment text `contentEditable` or switch to `<textarea>`
  - On blur/Enter, call `PATCH` endpoint
  - Update local state optimistically
- [ ] **Frontend — API client:**
  - **File:** `frontend_next/lib/api/sessions.ts` — Add `updateTranscriptSegment(sessionId, segmentId, text)` method

**Agent:** `backend-specialist` (route + service), `frontend-specialist` (UI)  
**INPUT:** Click segment → edit text → blur  
**OUTPUT:** Corrected text persists in MongoDB, reflected in UI  
**VERIFY:** Click segment → change text → blur → refresh page → text still shows corrected version  
**Effort:** ~3-4 hours

---

## File Change Summary

| File | Changes | Sprint |
|------|---------|--------|
| `frontend_next/app/session/page.tsx` | Export, Print, Template dropdown, Speaker swap, Transcript edit | 1 + 2 |
| `frontend_next/app/page.tsx` | Search, Tab filter, Date fix | 1 |
| `frontend_next/app/globals.css` | Print media query | 1 |
| `frontend_next/lib/api/sessions.ts` | `updateTranscriptSegment()` | 2 |
| `app/api/routes/sessions.py` | PATCH transcript segment | 2 |
| `app/services/session_service.py` | `update_transcript_segment()` | 2 |

---

## Verification Plan

### Manual Verification (all tasks are UI-driven)

Since the project has no frontend testing framework set up and all MUST items are pure frontend wiring, verification is manual via browser:

1. **Export:** Generate a doc → click Export → paste into any text editor → confirm Markdown sections appear
2. **Print:** Click Print → in browser print preview, confirm only documentation content shows (no nav, no sidebar)
3. **Template:** Create a DAP template via API (`POST /templates/`) → refresh session page → select DAP from dropdown → generate doc → verify DAP section headers
4. **Search:** Create 3 sessions with different client names → type partial name → only matching cards remain
5. **Tab Filter:** Create sessions with varying statuses → click each tab → confirm correct filtering
6. **Date Fix:** Create session with date "2025-06-15" time "14:30" → verify card shows "Jun 15, 2025" and "02:30 PM" (not today's date)
7. **Speaker Swap:** Open a transcribed session → click swap → labels flip between Therapist/Client
8. **Inline Edit (Sprint 2):** Click segment text → edit → blur → refresh → text persisted

### Build Verification

```bash
cd frontend_next && npm run build
```

> Build must pass with zero errors after all changes.

---

## Phase X: Final Verification Checklist

- [ ] All MUST tasks completed and manually verified
- [ ] `npm run build` passes
- [ ] No console errors on Dashboard or Session pages
- [ ] Print CSS tested in Chrome and Firefox
- [ ] Export produces valid Markdown
- [ ] Template dropdown populates on page load
- [ ] Date fix confirmed with edge cases (date only, no date, date+time)

# Session Detail Page — API Integration Plan

Convert the static, hardcoded `/session?id=` page into a dynamic client component that fetches and displays real data from three backend APIs.

## Current State

- **session/page.tsx** — 215 lines, **100% static** (hardcoded "Aarav Patel", "Oct 24, 2023", etc.)
- **API service methods** — Already exist in `sessions.ts`: `getSessionDetails()`, `getSessionTranscript()`, `getArtifacts()`
- **Types** — Partially defined in `api.ts` but `Artifact` type needs update, and `TranscriptionFeatureResponse` has a field mismatch

## Proposed Changes

### 1. Type Fixes

#### [MODIFY] api.ts

| Change | Reason |
|--------|--------|
| Update `Artifact` to include `id`, `session_id`, `artifact_type`, `content: Record<string, any>`, `status`, `created_at` | Backend returns full artifact objects, not just `{type, content}` |
| Fix `TranscriptionFeatureResponse` — backend wraps in `transcription` key containing `{session_id, provider, transcript[]}` | Current type has flat `session_id`, `provider`, `transcript` at top level but backend nests under `transcription` |

---

### 2. Session Detail Page Rewrite

#### [MODIFY] page.tsx

**Architecture:**
- Add `"use client"` directive
- Read `id` from URL search params via `useSearchParams()`
- Fetch all 3 APIs in parallel on mount via `useEffect`
- Add loading/error states

**Data Flow:**

```
useEffect (on mount)
  ├─ sessionsService.getSessionDetails(id)    → session header, status, notes
  ├─ sessionsService.getSessionTranscript(id) → transcript segments (may 404)
  └─ sessionsService.getArtifacts(id)         → analysis/summary/docs (may be empty)
```

**Dynamic Rendering by Section:**

| Section | Source | Behavior |
|---------|--------|----------|
| **Header** (name, date, status badge, notes) | `getSessionDetails` | Replace hardcoded values with `session.client_name`, `session.session_date`, `session.status`, `session.notes` |
| **Audio Source panel** | `session.audio_file_path` | Show uploaded file name if exists, else show upload UI |
| **Processing & Analysis panel** | `artifacts` array | Unlock buttons if transcript exists; show checkmark if artifact type already generated |
| **Transcript tab** | `transcript.transcript[]` | Render speaker-diarized segments; show empty state if 404 |
| **Clinical Notes tab** | `artifacts` filtered by `documentation` | Render documentation content; show empty state if none |
| **Insights tab** | `artifacts` filtered by `analysis` | Render analysis content; show empty state if none |

**Conditional Logic:**
- `status === 'created'` → Show upload prompt, lock all processing
- `status === 'transcribed'` → Show transcript, unlock AI features
- `status === 'completed'` → Show all content, mark features as done

---

### 3. Tab State Management

- Use `useState` for active tab (`'transcript' | 'notes' | 'insights'`)
- Enable/disable tabs based on data availability
- Transcript tab: enabled when transcript exists
- Notes/Insights tabs: enabled when corresponding artifacts exist

## Verification Plan

### Browser Verification
1. Navigate to `/session?id={valid_id}` — verify header shows real client name, date, status
2. Verify transcript tab renders speaker segments if session is transcribed
3. Verify empty/locked states for sessions without transcript
4. Verify artifacts tab shows content if artifacts exist
5. Test with invalid/missing `id` param — should show error state

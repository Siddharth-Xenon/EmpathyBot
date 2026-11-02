# 03 — Per-element evidence + confidence, with click-to-transcript

Status: ready-for-agent
Type: AFK
User stories: 9, 10, 11, 12, 29

## Parent

[Spec: Case Conceptualization](../spec.md)

## What to build

Each hypothesis carries its evidence and confidence, and the Therapist can verify it. Generation populates each `Hypothesis`'s evidence — verbatim Client quotes with session/segment refs where the source is a transcript, and note/memory refs otherwise — and a confidence value. The read view renders a confidence badge per hypothesis and shows its evidence; clicking a transcript-sourced evidence item jumps to that moment in the transcript, reusing the existing Clinical Note source-jump interaction. The Therapist can also copy the whole formulation as text.

## Acceptance criteria

- [ ] Hypotheses display a confidence badge (`tentative` / `supported` / `well_established`).
- [ ] Evidence items render with their verbatim quote and source type.
- [ ] Clicking transcript-sourced evidence navigates to the transcript at the referenced segment.
- [ ] Evidence carrying transcript refs is verifiable in the API response (tests assert source refs are present).
- [ ] The Therapist can copy the whole formulation as text.

## Blocked by

- [02 — Full Beck CCD + 5 Ps generation from layered input](02-full-beck-ccd-generation.md)

## Done by agent (frontend slices)

Completed ALL frontend UI for the Case Conceptualization feature (slices 02–08) against the LOCKED API CONTRACT. Backend (`app/`, `tests/`) untouched. Verified: `npm run lint` (no new errors — only the documented pre-existing `app/welcome/components/ui.tsx` error + `layout.tsx` font warnings remain) and `npm run build` (compiled, types valid).

### Files changed

- **`frontend_next/lib/types/api.ts`** — added `ChangeType`, `RevisionStatus`, `ProposedRevision`, and response wrappers: `GenerateConceptualizationResponse` (carries EITHER `conceptualization` OR `revisions`+`based_on_version`), `ApplyRevisionsResponse`, `ConceptualizationVersionsResponse`; added `version?` to `CaseConceptualizationResponse`. (The slice-01 mirror of `Evidence`/`Hypothesis`/`BeliefNode`/`MaintenanceCycle`/`SituationLink`/`RiskIndicator`/`RiskFormulation`/`FivePs`/`CognitiveModel`/`CaseConceptualization` already matched the locked snake_case schema.)
- **`frontend_next/lib/api/clients.ts`** — `generateConceptualization` now returns `GenerateConceptualizationResponse | null`; added `applyRevisions(clientId, revisions)` (POST `/revisions`), `patchConceptualization(clientId, conceptualization)` (PATCH), `getConceptualizationVersions(clientId)` (GET `/versions`). `getConceptualization` raw-fetch 204→null kept from slice 01.
- **`frontend_next/app/components/clients/ClientConceptualizationTab.tsx`** — rewritten as the orchestrator (load + staleness, generate/refresh handling both response shapes, apply revisions, edit mode, copy-as-text, history toggle). Non-dismissible AI-draft disclaimer kept prominent at top.
- **`frontend_next/app/components/clients/conceptualization/shared.tsx`** (new) — labels/badges, `Section`/`SubSection`, `ConfidenceBadge`, `EditedBadge`, `EvidenceList` (cross-page transcript deep-link affordance reusing the SourceTag visual language), `conceptualizationToMarkdown` (copy-as-text serializer cloning `handleExport`'s shape).
- **`frontend_next/app/components/clients/conceptualization/FormulationView.tsx`** (new) — slice 02/03 read view: all sections as structured text with per-hypothesis confidence badge, evidence, and `edited_by_therapist` markers.
- **`frontend_next/app/components/clients/conceptualization/RiskPanel.tsx`** (new) — slice 04: persistent non-blocking panel pinned top; renders indicators (type+source, session links) + `understanding`; when no indicators, renders `risk.understanding` VERBATIM and never synthesizes "no risk"/"low risk"/"safe" or any score.
- **`frontend_next/app/components/clients/conceptualization/RevisionReview.tsx`** (new) — slices 07/08: read-only proposal list with `change_type` label (New/Strengthened/Now-contradicted/Modified), rationale, evidence, target; per-proposal accept/reject; Apply (requires all decided) → `applyRevisions`.
- **`frontend_next/app/components/clients/conceptualization/VersionHistory.tsx`** (new) — slice 08: versions newest-first, each row expands to a read-only `FormulationView`; current version flagged.
- **`frontend_next/app/components/clients/conceptualization/FormulationEditor.tsx`** (new) — slice 05: edit text of every element on a cloned draft, Save → `patchConceptualization` (backend owns the diff/`edited_by_therapist`/`therapist_reviewed` flip per contract).
- **`frontend_next/app/session/page.tsx`** (modified, cross-page nav plumbing) — `TranscriptView` gained `highlightSegmentId` + `data-segment-id` per segment + scroll-into-view + highlight ring; `SessionDetailInner` reads `?segment=<id>` query param and, once the transcript loads, switches to the transcript tab and seeks to that segment. Conceptualization evidence links to `/session?id=<session_id>&segment=<segment_id>&tab=transcript`. (No `app/clients/[id]/page.tsx` change needed — the tab was already wired in slice 01.)

### Contract assumptions the backend should confirm

1. **Risk indicator `session_id`** — RiskPanel links a session-sourced indicator to `/session?id=<session_id>` for context. Harmless if `session_id` is absent (falls back to a non-link chip).
2. **`based_on_version`** on the POST/propose response — displayed as "since vN" only; treated as optional.
3. **Evidence deep-link requires both `session_id` AND `segment_id`** on a `transcript`-source `Evidence` to render the clickable cross-page affordance; transcript evidence missing `segment_id` renders as static (no jump). Confirm generation populates both for transcript-sourced evidence (issue 03 AC).
4. **PATCH submits the FULL edited concept** under `{"conceptualization": ...}` and relies on the backend to diff, set `edited_by_therapist`, and flip `status` — the UI does not pre-set those flags. Risk indicators are intentionally non-editable in the editor (only `risk.understanding` is editable) since they are deterministically overlaid.
5. **Apply-revisions** sends `{"revisions": [<revision with status accepted|rejected>...]}` with every proposal decided; rejected ones are included with `status:"rejected"` (backend filters). Confirm the backend accepts rejected entries in the array rather than expecting only accepted ones.
6. **`tab=transcript`** is included in the deep-link URL for forward-compatibility/clarity; the session page currently ignores it (defaults to transcript and the effect sets it explicitly).

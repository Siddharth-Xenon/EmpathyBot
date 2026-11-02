# 01 — Walking skeleton: generate, persist & view a formulation

Status: ready-for-agent
Type: AFK
User stories: 1, 2, 13, 25, 27, 28

## Parent

[Spec: Case Conceptualization](../spec.md)

## What to build

A Therapist opens a Client, clicks "Generate" on a new **Conceptualization** tab, and the system produces a first Case Conceptualization, persists it as a **client-scoped Artifact**, and renders it. This slice proves the full path end-to-end — route → service → LLM seam → persistence → retrieval → tab — with deliberately minimal content. Clinical completeness, evidence, risk, editing, and the living-update loop come in later slices.

The service follows the `PreSessionBriefService` pattern (client-scoped, constructed as `(db, user_id)`); it is **not** an `IAServiceFeature` in `FEATURE_REGISTRY` (per [ADR-0001](../../../docs/adr/0001-case-conceptualization-shape.md)). It persists with `artifact_type = "case_conceptualization"`, `client_id` set, no `session_id`.

Define the locked schema once now, so later slices fill it in rather than reshape it (this shape came from the design session):

```text
CaseConceptualization   # client-scoped artifact; versioned
  version, status(ai_draft|therapist_reviewed), generated_at, model_used, source_fingerprint, disclaimer
  presenting_problems:[Hypothesis]
  five_ps:{predisposing:[Hypothesis], precipitating:[Hypothesis],
           perpetuating:[MaintenanceCycle], protective:[Hypothesis]}
  cognitive_model:{core_beliefs:[BeliefNode], intermediate_beliefs:[BeliefNode],
                   coping_strategies:[Hypothesis], situations:[SituationLink]}
  risk:RiskFormulation
Hypothesis      : text, confidence(tentative|supported|well_established), evidence:[Evidence], edited_by_therapist
Evidence        : quote?, source_type(transcript|note|memory), session_id?, segment_id?
BeliefNode      : Hypothesis + id + links:[id]
MaintenanceCycle: Hypothesis + name + steps:[…]
SituationLink   : Hypothesis + situation, automatic_thought, meaning, emotion, behaviour
RiskFormulation : indicators:[RiskIndicator], understanding(text), linked_factor_ids:[id]
RiskIndicator   : type(SI|SH|abuse|substance), source(profile|session_risk_flag), session_id?
ProposedRevision: target_id|"new", change_type(add|strengthen|contradict|modify), text, rationale, evidence, status(pending|accepted|rejected)
```

## Acceptance criteria

- [ ] A Conceptualization tab appears on the Client page beside Sessions / Memory / Chat.
- [ ] "Generate" produces and persists a v1 as a client-scoped artifact (`client_id` set, no `session_id`), with `status = ai_draft` and a prominent, non-dismissible AI-draft disclaimer.
- [ ] `GET /clients/{id}/conceptualization` returns the current formulation; the tab renders its sections as text and shows a loading state during generation.
- [ ] `GET` returns `204` (and the UI shows an empty state) when the Client has no transcribed sessions.
- [ ] HTTP-seam tests (real `empathy_test` DB, fake LLM via monkeypatched `get_llm`) cover: generate → persisted → refetch; the `204` empty state; and one `@pytest.mark.real_auth` test proving one Therapist cannot read another's formulation.

## Blocked by

- None - can start immediately.

## Done by agent (slice 01)

Built test-first (red→green) following the TDD skill. Full generate → persist → view path proven end-to-end.

### Files created
- `app/models/case_conceptualization.py` — the FULL locked schema (Evidence, Hypothesis, BeliefNode, MaintenanceCycle, SituationLink, RiskIndicator, RiskFormulation, FivePs, CognitiveModel, CaseConceptualization, ProposedRevision) + `DISCLAIMER` constant. Locked now so later slices fill it.
- `app/services/case_conceptualization_service.py` — `CaseConceptualizationService(db, user_id)`; `get_or_generate(client_id, regenerate=False)`. Ownership check FIRST; returns `None` when the client is unowned or has no `status == "transcribed"` session. `_persist_new_version` CREATES (never deletes) so history is kept; `_next_version` increments. Deterministic overlay sets `version`, `status="ai_draft"`, `disclaimer`, `model_used`, `source_fingerprint`. `ARTIFACT_TYPE = "case_conceptualization"`. Uses `from app.services.llm.llm_factory import get_llm` (monkeypatchable). Added a public `client_is_owned()` so routes can return 404 (unowned) vs 204 (owned, no formulation).
- `app/prompts/definitions/case_conceptualization.toml` — minimal first-generation prompt (5 Ps + cognitive model + risk), `temperature = 0.3`, placeholders `{client_profile} {notes} {memories} {transcripts}`.
- `tests/test_case_conceptualization.py` — 6 service-seam tests (fake repos + fake LLM, no Mongo/LLM): v1 draft + disclaimer; persist→refetch (idempotent read); no-transcribed-sessions→None; no-sessions→None; unowned→None; regenerate→v2 with history kept.
- `tests/test_case_conceptualization_api.py` — 3 HTTP-seam tests (real `empathy_test` Mongo, `get_llm` monkeypatched to a `FakeLLM`): generate→persist→refetch (ai_draft + disclaimer); GET 204 when no transcribed sessions; `@pytest.mark.real_auth` isolation (therapist B gets 404 on GET and POST of A's conceptualization, A still 200).
- `frontend_next/app/components/clients/ClientConceptualizationTab.tsx` — fetch on mount, loading state, 204→empty state with Generate button, renders all sections as structured text, non-dismissible AI-draft disclaimer banner, Regenerate (force) action.

### Files changed
- `app/models/artifacts.py` — added `CASE_CONCEPTUALIZATION = "case_conceptualization"` to `ArtifactType`.
- `app/repositories/artifact_repository.py` — added `update_content(artifact_id, content)` (for slice 05 PATCH; also present in the test fake).
- `app/api/routes/clients.py` — added `GET` and `POST /clients/{client_id}/conceptualization`. Mirror the pre-session-brief handler (`Depends(get_current_user_id)`, `db = await get_database()`, lazy import, `Response(204)` on `None`, `{"status":"success","conceptualization": <dump>}` envelope). Both return a true 404 for an unowned/missing client (via `client_is_owned`), reserving 204 for owned-but-no-formulation. POST supports `?force=true`.
- `frontend_next/lib/types/api.ts` — added `CaseConceptualization` + all sub-types + `CaseConceptualizationResponse`.
- `frontend_next/lib/api/clients.ts` — added `getConceptualization` (raw fetch, 204→null) and `generateConceptualization` (POST, `?force=true`).
- `frontend_next/app/clients/[id]/page.tsx` — added `"conceptualization"` to the tab union, a `Conceptualization` TabButton (icon `schema`), and a leading render branch.

### Decisions / deviations a reviewer should know
- **404 vs 204 distinction:** added `CaseConceptualizationService.client_is_owned()` rather than overloading `get_or_generate`'s `None`. Routes 404 on unowned/missing client (required by the isolation test) and 204 only for an owned client with no transcribed sessions / no formulation. This matches AGENT-CONTEXT.md ("true 404 for missing/unowned on mutating routes; 204 for owned-but-empty on GET").
- **Transcribed-status test setup:** there is no API path to set a session to `transcribed`, so both API test helpers flip status via `SessionRepository.update_status(session_id, "transcribed")` directly (documented exception). `update_status` is keyed by `_id` only, so it works for the real_auth test's therapist-A session too.
- **`POST` get-or-generate semantics:** without `?force`, POST returns the existing current version if one exists (no duplicate v1); with `?force=true` it always creates a new version and keeps history. GET never generates a *new* version but will lazily generate v1 if none exists and transcribed sessions are present (mirrors the pre-session-brief GET behaviour).
- **`model_used`** is set from `settings.default_model` in the overlay.
- **Pre-existing lint error** in `app/welcome/components/ui.tsx` (`react-hooks/set-state-in-effect`) is unrelated to this slice (file untouched); `npm run lint` exits 0. No new lint issues in the files I touched.

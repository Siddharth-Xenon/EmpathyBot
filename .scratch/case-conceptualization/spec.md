# Spec: Case Conceptualization

Status: ready-for-agent

> Glossary: [GLOSSARY.md](../../GLOSSARY.md) · Architectural shape: [ADR-0001](../../docs/adr/0001-case-conceptualization-shape.md)

## Problem Statement

A psychologist running several therapy sessions a day holds, for each Client, a working clinical *hypothesis* — what caused this person's problems and, crucially, what keeps them stuck. Today that hypothesis lives only in the Therapist's head and scattered notes. The product already turns each session into a Clinical Note ("what happened today"), but nothing helps the Therapist build and maintain the bigger picture ("who is this Client and why are they stuck"). Reconstructing it by re-reading months of transcripts and notes is exactly the kind of slow, high-cognitive-load work the product exists to remove. Without it, formulation is inconsistent between clients, hard to revisit, and easy to let drift as therapy progresses.

## Solution

A **Case Conceptualization**: a living, per-Client CBT formulation the AI drafts from the Client's whole history, and the Therapist owns and refines over time.

From the Therapist's perspective: open a Client, hit a "Conceptualization" tab, and generate a structured CBT formulation — presenting problems, the 5 Ps, and a cognitive model (core beliefs → assumptions → automatic thoughts → reactions) plus the maintenance cycles that keep the problem alive. Every hypothesis shows the evidence it rests on (verbatim Client quotes that jump to the transcript where possible) and how confident the AI is. The whole thing is clearly stamped as an AI draft requiring clinical judgement. The Therapist edits it freely; their edits are authoritative. As new sessions happen, the Therapist can refresh it — the AI doesn't overwrite their work, it *proposes* changes (new, strengthened, or now-contradicted hypotheses) to accept or reject, and prior versions are kept as history.

## User Stories

1. As a Therapist, I want to see a "Conceptualization" tab on a Client's page, so that I have one obvious home for that Client's formulation alongside their Sessions, Memory, and Chat.
2. As a Therapist, I want to generate a Case Conceptualization for a Client on demand, so that I don't have to write the formulation from scratch.
3. As a Therapist, I want the formulation drawn from the Client's whole history (Clinical Notes, clinical Memory, and transcripts), so that it reflects the full course of therapy, not just one session.
4. As a Therapist, I want presenting problems captured in the Client's own words, so that the formulation stays grounded in what the Client actually reports.
5. As a Therapist, I want the 5 Ps (predisposing, precipitating, perpetuating, protective, presenting) laid out, so that I see the full biopsychosocial framing at a glance.
6. As a Therapist, I want the perpetuating factors expressed as Maintenance Cycles, so that I can see the loops keeping the problem alive and target them in treatment.
7. As a Therapist, I want a Cognitive Model showing core beliefs, intermediate beliefs/assumptions, coping strategies, and how they link, so that I understand the mechanism behind the Client's reactions.
8. As a Therapist, I want representative situations linked to automatic thoughts, meanings, emotions, and behaviours, so that the abstract beliefs are tied to concrete moments.
9. As a Therapist, I want each hypothesis to cite its supporting evidence, so that I can judge whether the AI's inference is sound.
10. As a Therapist, I want evidence to include verbatim Client quotes where possible, so that I can see the exact language a core belief rests on.
11. As a Therapist, I want to click a piece of evidence and jump to that moment in the transcript, so that I can verify it in context (the same way Clinical Note attribution already works).
12. As a Therapist, I want each hypothesis to carry a confidence/status (e.g. tentative / supported / well-established), so that I know which inferences to scrutinise hardest.
13. As a Therapist, I want a prominent, non-dismissible "AI-drafted hypothesis — requires clinical review" disclaimer, so that the formulation is never mistaken for clinical fact.
14. As a Therapist, I want the Client's risk picture surfaced as a persistent, prominent panel that consolidates already-known risk signals (never invented or scored), so that risk is the first clinical thing I see and I'm never given false reassurance.
15. As a Therapist, I want to edit any part of the formulation, so that the final document reflects my clinical judgement, not the model's.
16. As a Therapist, I want my edits preserved as authoritative, so that a later refresh never silently discards my work.
17. As a Therapist, I want the formulation marked as "therapist-reviewed" once I've edited it, so that I can tell at a glance whether it's still a raw AI draft.
18. As a Therapist, I want to refresh the formulation after new sessions, so that it keeps up with the Client's progress.
19. As a Therapist, I want a refresh to *propose* changes rather than rewrite the document, so that I stay in control of what enters the formulation.
20. As a Therapist, I want each proposed change labelled (new / strengthened / now-contradicted / modified) with its rationale and evidence, so that I can evaluate it quickly.
21. As a Therapist, I want to accept or reject each proposed change individually, so that I can take the good inferences and leave the rest.
22. As a Therapist, I want accepting changes to create a new version, so that the formulation evolves without losing the old one.
23. As a Therapist, I want to view the version history, so that I can see how my understanding of the Client developed over time.
24. As a Therapist, I want the system to know when the formulation is stale (a new session was added or transcribed), so that I'm prompted to refresh at the right time and not nagged when nothing changed.
25. As a Therapist, I want a clear empty state when a Client has no transcribed sessions yet, so that I understand why a formulation can't be generated.
26. As a Therapist, I want early formulations to honestly read as tentative when evidence is thin, so that I'm not over-confident after one or two sessions.
27. As a Therapist, I want generation to be reasonably quick and to show progress, so that I'm not left wondering whether it's working.
28. As a Therapist, I want my Clients' formulations private to me, so that no other Therapist can read or refresh them.
29. As a Therapist, I want to copy the formulation out as text, so that I can paste it into my own records (mirroring the Clinical Note copy behaviour).
30. As a Therapist, I want the Cognitive Model's links between beliefs preserved in the data, so that it can later be rendered as the diagram clinicians actually draw.
31. As a Therapist, I want the Case Conceptualization kept distinct from the Pre-Session Brief and the per-session Clinical Note, so that I always know which artifact I'm looking at and what it's for.
32. As a Therapist, when no risk indicators are present in the available material, I want the formulation to say exactly that — and never to state or imply the Client is "safe" or "low risk" — so that absence of detected signals is never mistaken for a risk assessment.
33. As a Therapist, I want the risk section linked to the precipitants, Maintenance Cycles, and protective factors that bear on it, so that I see *why* risk arises for this Client, not just a list of flags.

## Implementation Decisions

**Architecture — follows the client-scoped service pattern, not the session pipeline.** Per [ADR-0001](../../docs/adr/0001-case-conceptualization-shape.md), the Case Conceptualization is built as a new client-scoped service constructed as `(db, user_id)`, modelled on the existing `PreSessionBriefService`. It is **not** an `IAServiceFeature` registered in `FEATURE_REGISTRY` (that pipeline is session-scoped). It is served from the clients router and persisted as a **client-scoped Artifact** (`client_id` set, no `session_id`), with `artifact_type = "case_conceptualization"` (a free string, as the brief uses `"pre_session_brief"`).

**Layered input + deterministic overlay.** Generation synthesizes: the Client profile, the Client's Clinical Notes (documentation artifacts), mem0 Memory, and raw transcripts (recent sessions for verbatim language + attribution, and on-demand for quote-mining). Factual fields (risk flags, diagnosis, modality) are overlaid deterministically from the Client profile *after* the LLM runs, rather than trusted to the model — the same guard the Pre-Session Brief uses.

**Structured output — purpose-built Beck CCD + 5 Ps schema.** Beck's Cognitive Conceptualization Diagram is confirmed as the model (see Further Notes), so the schema spine is locked. The agreed schema shape:

```text
CaseConceptualization            # artifact content; client-scoped; versioned
  version, status(ai_draft|therapist_reviewed), generated_at, model_used, source_fingerprint, disclaimer
  presenting_problems : [Hypothesis]
  five_ps : { predisposing:[Hypothesis], precipitating:[Hypothesis],
              perpetuating:[MaintenanceCycle], protective:[Hypothesis] }
  cognitive_model : { core_beliefs:[BeliefNode], intermediate_beliefs:[BeliefNode],
                      coping_strategies:[Hypothesis], situations:[SituationLink] }
  risk : RiskFormulation      # consolidated from existing signals — never scored or predicted

Hypothesis     : text, confidence(tentative|supported|well_established), evidence:[Evidence], edited_by_therapist
Evidence       : quote?, source_type(transcript|note|memory), session_id?, segment_id?   # segment ref → click-to-verify
BeliefNode     : Hypothesis + id + links:[id]    # the relational chain belief→assumption→…
MaintenanceCycle: Hypothesis + name + steps:[…]
SituationLink  : Hypothesis + situation, automatic_thought, meaning, emotion, behaviour
ProposedRevision: target_id|"new", change_type(add|strengthen|contradict|modify), text, rationale, evidence, status(pending|accepted|rejected)
RiskFormulation : indicators:[RiskIndicator], understanding(text), linked_factor_ids:[id]   # links to precipitants / maintenance cycles / protective factors
RiskIndicator   : type(SI|SH|abuse|substance), source(profile|session_risk_flag), session_id?
```

This shape is decision-rich and encodes the relational Cognitive Model that the flat note-template system cannot represent, which is why a purpose-built schema was chosen over reusing templates.

**Living-document lifecycle — propose, don't overwrite.** The feature diverges from the Pre-Session Brief (which regenerates-and-replaces) in three deliberate ways: (1) a refresh against an existing formulation generates `ProposedRevision`s for the Therapist to accept/reject, rather than replacing the document; (2) accepted revisions produce a **new version** and prior versions are **retained** (the brief deletes-then-creates — the Conceptualization must not); (3) Therapist edits are authoritative and preserved across refreshes (`edited_by_therapist`, mirroring the mem0 correction pattern).

**Staleness detection — reuse the brief's fingerprint.** A formulation is considered stale when the Client's session log changes (a session is added or (re-)transcribed), detected with the same session-log fingerprint mechanism the Pre-Session Brief uses. Refresh is Therapist-triggered; staleness only drives the prompt to refresh.

**Risk — a consolidated risk *formulation*, surfaced prominently and safely.** Risk is presented as a `RiskFormulation`: a persistent, visually-distinct panel pinned to the top of the conceptualization, populated by **consolidating existing signals** — the Client-profile risk flags and the per-session risk flags doc-gen already produces — and linked to the precipitants, Maintenance Cycles, and protective factors that bear on it (the *why*, not just a list). It is **non-interruptive** (a persistent cue, never a blocking alert on every visit), carries **no risk score, level, or prediction**, and **never implies safety**: when no indicators are present it states that none were detected in the available material and that this is not a risk assessment — never "no risk" or "low risk". No new detection model is built (see Out of Scope). This follows risk-*formulation* practice and clinical-decision-support evidence that risk flags/scales can produce dangerous false reassurance; sources are in Further Notes.

**API contracts (clients router; all `Depends(get_current_user_id)`; ownership verified before any artifact access):**
- `GET /clients/{client_id}/conceptualization` — current (latest) version; `204 No Content` when the Client has no transcribed sessions / no formulation yet (mirrors the brief's 204).
- `POST /clients/{client_id}/conceptualization` — if none exists, generate version 1; if one exists, return a set of `ProposedRevision`s computed against the current version. Supports an explicit force/regenerate flag.
- `POST /clients/{client_id}/conceptualization/revisions` (apply) — accept/reject a set of `ProposedRevision`s; accepted ones merge into a **new version**.
- `PATCH /clients/{client_id}/conceptualization` — save Therapist edits to the current version; flips status to `therapist_reviewed`.
- `GET /clients/{client_id}/conceptualization/versions` — version history.

**Repository.** Reuses `ArtifactRepository`'s client-scoped methods (`get_by_client_and_type`, `get_latest_by_client_and_type`, `create(..., client_id, source_fingerprint)`). Adds version-aware retrieval (list/select versions) since, unlike the brief, the Conceptualization keeps history rather than deleting prior artifacts.

**Prompts.** New prompt definitions (consumed via `prompt_manager.get(...)`, as `pre_session_brief` is): one for first-generation (Beck CCD + 5 Ps), one for proposed-revisions (diff the current formulation against recent material).

**Frontend.** Adds `"conceptualization"` to the Client page's existing tab union. Read view renders the sections + Cognitive Model (as structured text in v1), per-element evidence + confidence, the non-dismissible disclaimer, and click-to-transcript on transcript-sourced evidence (reusing the Clinical Note source-jump interaction). Adds an edit mode, a revision review/merge surface, and a version-history view. New API-client methods on the clients service.

## Testing Decisions

**What makes a good test here:** assert only on externally observable behaviour — HTTP status codes, response JSON, and persisted-then-refetched state (e.g. version count after accepting revisions, status flip after an edit, evidence carrying source refs). Do not assert on internal method calls, prompt text, or the model's exact wording. The LLM is faked, so tests pin the *contract and lifecycle*, never the generated prose.

**Seams (confirmed with the developer):**
- **HTTP API seam (highest, existing).** Drive the feature through the `/clients/{client_id}/conceptualization*` routes against the real `empathy_test` Mongo database, with auth overridden to the fixed `TEST_USER`. Prior art: `tests/test_clients_api.py`, `tests/test_sessions_api.py`.
- **LLM seam.** Monkeypatch the `get_llm()` factory to return a `FakeLLM` whose `generate_structured` returns canned `CaseConceptualization` / `ProposedRevision` payloads — deterministic and offline, while the real service code (prompt assembly, deterministic overlay, persistence, versioning) still runs.
- **Service + fake-repo seam (existing).** Test the new pure logic — versioning, propose-revisions merge, staleness/fingerprint, edit-preservation — directly with in-memory fake repositories and a stubbed generator, no DB or LLM. Prior art: `tests/test_pre_session_brief.py` (`_FakeArtifactRepo`, `_FakeSessionRepo`, fingerprint/caching/invalidation tests).
- **Auth/isolation seam (existing).** Reuse the autouse `dependency_overrides[get_current_user]`; add a `@pytest.mark.real_auth` test proving one Therapist cannot read or refresh another Therapist's Case Conceptualization.

**Behaviours to cover:** `204` when the Client has no transcribed sessions; first generation yields version 1 with the disclaimer and `ai_draft` status; evidence items carry their source references; a Therapist edit flips status to `therapist_reviewed`, persists, and **survives a subsequent refresh**; refreshing after a new transcribed session returns `ProposedRevision`s (never a silent overwrite); accepting revisions creates version 2 while version 1 remains in history; rejecting drops them; **when no risk signals exist, the artifact carries the not-a-risk-assessment statement and never the words "no risk", "low risk", "safe", or any risk score**; cross-Therapist isolation.

## Out of Scope

- **Cognitive Model diagram rendering.** The schema preserves the belief links so a visual diagram can follow, but v1 ships structured text only.
- **Multi-framework / template-driven formulation** (Padesky 5-areas, Persons). ADR-0001 fixes one purpose-built CBT schema; supporting alternate models is a future effort.
- **Automatic generation.** Generation and refresh are Therapist-triggered; nothing fires on session completion.
- **A new risk-detection model.** Risk is reused from the Client profile and existing per-session detection.
- **mem0 quality improvements.** Known Memory quirks (low-relevance hits, format issues) are a separate concern; this feature consumes Memory as-is.
- **Real-time collaborative editing and formal export (PDF/DOCX).** Copy-as-text only in v1.
- **`treatment_implications`** — deferred to the next version (confirmed with the psychologist); v1 is descriptive, not prescriptive.

## Further Notes

**Resolved with the practicing psychologist:**
1. **Beck's CCD + 5 Ps** confirmed as the model — the schema spine is locked.
2. "**Client**" is the preferred term (matches the glossary).
3. **treatment_implications** deferred to the next version — v1 is descriptive (see Out of Scope).
4. The **confidence vocabulary** (tentative / supported / well-established) is wanted — kept.
5. **Risk prominence — delegated to research, now decided:** risk is surfaced as a *risk formulation*, not a flag list — a persistent, visually-distinct, non-interruptive panel pinned to the top, consolidating existing signals (Client-profile + per-session doc-gen risk flags), linked to the precipitants / Maintenance Cycles / protective factors that drive it, carrying no score or prediction and never implying safety (when no indicators are found it states "none detected in available material; this is not a risk assessment"). Grounded in risk-*formulation* practice (the *why*, factor interactions, protective factors, iterative refinement) and clinical-decision-support evidence that risk flags/scales give dangerous *false reassurance* and that non-interruptive cues are preferred over blocking alerts. Sources: [Risk Formulation: A Qualitative Study of Practitioner Experiences (2025)](https://www.tandfonline.com/doi/full/10.1080/24732850.2025.2577753), [NCISH — risk tools should not be used to predict suicide risk](https://sites.manchester.ac.uk/ncish/resources/implementing-a-personalised-approach-to-risk/risk-scales/), [Designing a Clinical Decision Support Tool for Suicide Risk Prediction (PMC)](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8446841/).

**Scale / token bounding.** Clinical Notes and Memory carry the full-history signal compactly; raw transcripts are pulled selectively (recent sessions + on-demand quote-mining) to bound LLM context as a Client's session count grows. Early formulations should read as honestly tentative when evidence is thin.

**Relationship to existing artifacts.** Distinct from the per-session **Analysis** placeholder and the per-session **Clinical Note** (documentation); complements the **Pre-Session Brief** (a disposable, forward-looking prep snapshot) — they share the client-level synthesis machinery but not their lifecycle. See [GLOSSARY.md](../../GLOSSARY.md).

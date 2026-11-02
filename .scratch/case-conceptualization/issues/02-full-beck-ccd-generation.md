# 02 — Full Beck CCD + 5 Ps generation from layered input

Status: ready-for-human
Type: HITL (clinician validates clinical soundness and signs off on the prompt)
User stories: 3, 4, 5, 6, 7, 8, 26

## Parent

[Spec: Case Conceptualization](../spec.md)

## What to build

Generation becomes clinically complete. The service assembles the **layered input** — the Client's Clinical Notes (documentation artifacts) + mem0 Memory + recent raw transcripts for verbatim language — and a Beck CCD + 5 Ps prompt produces every section populated:

- presenting problems in the Client's own words;
- all four 5-P factor groups, with perpetuating factors expressed as Maintenance Cycles;
- the cognitive model: core beliefs → intermediate beliefs/assumptions → coping strategies, plus representative situations (situation → automatic thought → meaning → emotion → behaviour).

Factual fields (risk flags, diagnosis, modality) are overlaid **deterministically from the Client profile after the LLM runs**, never trusted to the model — the same guard the Pre-Session Brief uses. Early formulations should read as honestly tentative when evidence is thin.

**HITL:** a clinician reviews sample generated formulations for clinical soundness and approves the prompt before this slice is merged.

## Acceptance criteria

- [ ] Generation draws on Clinical Notes + Memory + recent transcripts (verified with fake repos that return each source).
- [ ] A generated formulation populates all sections: presenting problems, the four 5-P groups, Maintenance Cycles, and the full cognitive model.
- [ ] Deterministic facts (diagnosis, modality, risk flags) come from the Client profile, not the model.
- [ ] Tests assert all sections round-trip from a full fake-LLM payload through persistence and `GET`.
- [ ] A clinician has reviewed example outputs and approved the prompt; the sign-off is recorded in this issue's Comments.

## Blocked by

- [01 — Walking skeleton: generate, persist & view a formulation](01-walking-skeleton-generate-view.md)

## Done by agent (backend slices 02/04/05/06/07/08)

Slice 02 — full Beck CCD + 5 Ps generation from layered input.

Files changed:
- `app/services/case_conceptualization_service.py` — added `transcription_repo` to `__init__`; new layered-input helpers `_fetch_clinical_notes` (per-session `documentation` artifacts), `_fetch_recent_transcripts` (bounded, mirrors `ClientChatService`, segment-id prefixed), `_fetch_memories` (mem0-guarded, try/except→[]); compact formatters `_format_notes`/`_format_transcript`/`_format_memories`; wired all three into `_generate`; deterministic overlay now sets `diagnosis`/`modality` from the Client profile after the LLM.
- `app/models/case_conceptualization.py` — added deterministic-fact fields `diagnosis: List[str]` and `modality: Optional[str]` to `CaseConceptualization` (additive fill of the locked schema, not a reshape).
- `app/prompts/definitions/case_conceptualization.toml` — added a full Beck CCD + 5 Ps prompt as version `2.0` (`is_latest = true`, temp 0.3); v1.0 kept with `is_latest = false`. Literal braces escaped; presenting problems in client's words, 4 five-P groups with perpetuating as MaintenanceCycles, cognitive model core→intermediate→coping + situation links, honestly-tentative guidance.
- `tests/test_case_conceptualization.py`, `tests/test_case_conceptualization_api.py` — service- and API-seam tests: generation consults notes+memory+transcripts via fake repos; a FULL fake-LLM payload (every section, MaintenanceCycle, SituationLink, BeliefNodes) round-trips through persist + GET; deterministic diagnosis/modality come from the profile even when the fake LLM returns different values.

Deviations: the locked `CaseConceptualization` had no field for diagnosis/modality, so I added two additive top-level fields rather than reshaping existing structures (the frontend reads the whole concept dict). No persisted shapes were changed otherwise.

**HITL — CLINICIAN SIGN-OFF OUTSTANDING:** prompt + sample outputs need psychologist review before merge (issue 02 criterion #5). Acceptance criterion #5 is NOT met by this agent. The v2.0 prompt TOML carries an explicit PENDING-sign-off comment.

### Verification follow-up — 14 September 2026

Service/API and browser verification is recorded in [VERIFICATION.md](../VERIFICATION.md). A live request using only fictional material reached the configured Vertex AI provider but returned `403 PERMISSION_DENIED / BILLING_DISABLED`. Provider compatibility and clinical sample review remain unverified until billing is restored and the live check is rerun.

Follow-up: the user requested a switch to their tested Gemini API key. Local configuration now disables Vertex AI and uses `gemini-2.5-flash`. The live generation check passed with fictional material, producing 10 hypotheses and 8 evidence items with complete source session IDs. The [generated sample](../verification/synthetic-live-conceptualization.json) is ready for psychologist review; clinical sign-off remains pending.

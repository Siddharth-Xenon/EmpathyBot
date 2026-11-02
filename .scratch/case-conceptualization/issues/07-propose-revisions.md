# 07 — Refresh proposes reviewable revisions

Status: ready-for-agent
Type: AFK
User stories: 18, 19, 20

## Parent

[Spec: Case Conceptualization](../spec.md)

## What to build

Refreshing an existing formulation **proposes changes rather than overwriting it**. `POST /clients/{id}/conceptualization` on a Client that already has a formulation returns a set of `ProposedRevision`s, computed by diffing the current formulation against recent material — each labelled `add` / `strengthen` / `contradict` / `modify` with a rationale and evidence, targeting a formulation element (or "new"). The UI shows the proposals as a read-only review list. Applying them is slice 08. Pairs with the staleness signal (slice 06), which tells the Therapist when a refresh is worthwhile.

## Acceptance criteria

- [ ] `POST` on an existing formulation returns `ProposedRevision`s, not a replaced document.
- [ ] Each proposal carries a `change_type`, a rationale, and evidence, and targets a formulation element (or "new").
- [ ] The UI lists the proposed changes for review without applying them.
- [ ] Tests (fake LLM): a refresh against an existing v1 yields a proposal set, and the stored formulation is unchanged by the proposal step.

## Blocked by

- [02 — Full Beck CCD + 5 Ps generation from layered input](02-full-beck-ccd-generation.md)

## Done by agent (backend slices 02/04/05/06/07/08)

Slice 07 — refresh proposes reviewable revisions.

Files changed:
- `app/services/case_conceptualization_service.py` — `propose_revisions(client_id) -> (revisions, based_on_version) | None`: loads current, assembles recent material (reuses the slice-02 layered-input fetchers), calls the LLM "diff" with `schema=ProposedRevisionSet`, marks each revision `pending`, and returns them WITHOUT persisting. Returns `None` when unowned/no-current.
- `app/models/case_conceptualization.py` — added `ProposedRevisionSet` wrapper (`{revisions: List[ProposedRevision]}`) for the single-BaseModel structured call.
- `app/prompts/definitions/case_conceptualization_revisions.toml` — new prompt; emits a list of ProposedRevision (add/strengthen/contradict/modify, rationale, evidence, target_id or "new" + target_section), instructs an empty list when nothing changed.
- `app/api/routes/clients.py` — `POST /clients/{id}/conceptualization` now: when a current version exists and `force` is absent/false → returns `{"status":"success","revisions":[...],"based_on_version":N}` (does NOT overwrite); first-time or `force=true` → generates and returns the conceptualization (with `stale:false`, `version`).
- Tests (fake LLM) — refresh against existing v1 yields a proposal set; the STORED formulation is unchanged by the propose step (byte-for-byte at the service seam; version/status/text unchanged at the API seam); `force=true` still regenerates (returns a new conceptualization, version 2).

Deviations: API-seam "unchanged" assertion checks version/status/key fields rather than byte equality, because Mongo truncates `generated_at` to millisecond precision on store (the in-memory POST response has microsecond precision). Byte-for-byte invariance is proven deterministically at the service seam.

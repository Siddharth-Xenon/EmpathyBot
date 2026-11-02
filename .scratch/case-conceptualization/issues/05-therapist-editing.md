# 05 — Therapist editing + therapist-reviewed status

Status: ready-for-agent
Type: AFK
User stories: 15, 16, 17

## Parent

[Spec: Case Conceptualization](../spec.md)

## What to build

The Therapist owns the document. They can edit any part of the current formulation; a `PATCH /clients/{id}/conceptualization` saves edits to the current version and flips `status` from `ai_draft` to `therapist_reviewed`; edited elements are flagged `edited_by_therapist`. Edits persist and round-trip. (Edits mutate the current version — creating new versions on accepted revisions is slice 08.)

## Acceptance criteria

- [ ] The Therapist can edit formulation content in the UI and save it.
- [ ] `PATCH` persists edits to the current version and flips `status` to `therapist_reviewed`.
- [ ] Edited elements are marked `edited_by_therapist`.
- [ ] Tests: an edit persists, the status flips, and the edit is returned on a subsequent `GET`.

## Blocked by

- [01 — Walking skeleton: generate, persist & view a formulation](01-walking-skeleton-generate-view.md)

## Done by agent (backend slices 02/04/05/06/07/08)

Slice 05 — therapist editing + therapist-reviewed status.

Files changed:
- `app/services/case_conceptualization_service.py` — deterministic, service-assigned element ids at generation time via `_assign_ids` (`cc-1`, `cc-2`, … over a fixed traversal order; existing ids preserved) so PATCH/revisions can target elements. New `apply_edits(client_id, edited)`: ownership check → load current → preserve version/fingerprint/model_used → `_assign_ids` for any new elements → `_flag_edited_elements` (diff by id, flag changed/new ones `edited_by_therapist=True`, comparison excludes the flag itself) → flip `status`→`therapist_reviewed` → `ArtifactRepository.update_content` in place (no new version). Returns `None` for unowned/no-current.
- `app/models/case_conceptualization.py` — added `ConceptualizationEditRequest` (PATCH body `{conceptualization}`).
- `app/api/routes/clients.py` — `PATCH /clients/{id}/conceptualization` returning `{"status":"success","conceptualization":<updated>}`; 404 for unowned/no-current.
- Tests — edit persists in place (still one version) and round-trips on GET; status flips ai_draft→therapist_reviewed; only the changed element is flagged; unowned client → None (service) / 404 (API).

Note: `ArtifactRepository.update_content` already existed (added in slice 01); verified present.

Deviations: none.

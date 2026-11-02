# 08 — Accept/reject revisions → new version + history

Status: ready-for-agent
Type: AFK
User stories: 21, 22, 23 (and edit-survives-refresh, story 16)

## Parent

[Spec: Case Conceptualization](../spec.md)

## What to build

Closes the living-document loop. The Therapist accepts or rejects each `ProposedRevision`; an apply endpoint (`POST /clients/{id}/conceptualization/revisions`) merges accepted ones into a **new version** — prior versions are **retained, not deleted** (this is the deliberate divergence from the Pre-Session Brief's delete-then-create, per [ADR-0001](../../../docs/adr/0001-case-conceptualization-shape.md)) — and any Therapist edits are preserved through the merge. `GET /clients/{id}/conceptualization/versions` returns the history and the UI can view it. Pairs with Therapist editing (slice 05) for the edit-preservation guarantee.

## Acceptance criteria

- [ ] The Therapist can accept or reject each proposal individually.
- [ ] Applying accepted proposals creates a new version; the prior version remains retrievable (not delete-then-create).
- [ ] Therapist edits made before a refresh survive a refresh + accept cycle (edit-survives-refresh test).
- [ ] `GET …/versions` lists versions newest-first; the UI shows history.
- [ ] Rejected proposals do not enter the new version.

## Blocked by

- [07 — Refresh proposes reviewable revisions](07-propose-revisions.md)

## Done by agent (backend slices 02/04/05/06/07/08)

Slice 08 — accept/reject revisions → new version + history.

Files changed:
- `app/services/case_conceptualization_service.py` — `apply_revisions(client_id, revisions)`: starts from a deep copy of the current concept (so therapist edits + `edited_by_therapist` flags survive), applies each ACCEPTED revision by `target_id`/`target_section` (`modify` replaces text; `strengthen` bumps confidence one level + optional text; `contradict` weakens to tentative + records contradicting text; `add` appends a new element of the right class to the section), drops rejected ones, bumps version via `_next_version`, `_assign_ids` for new elements, persists as version N+1 WITHOUT deleting prior versions. `get_versions(client_id)` returns all versions newest-first (`None` when unowned). Section routing via `_SECTION_PATHS` / `_SECTION_ELEMENT_CLASS`.
- `app/models/case_conceptualization.py` — added `ApplyRevisionsRequest` (POST body `{revisions}`).
- `app/api/routes/clients.py` — `POST /clients/{id}/conceptualization/revisions` → `{"status":"success","conceptualization":<new>,"version":N+1}`; `GET /clients/{id}/conceptualization/versions` → `{"status":"success","versions":[...]}` newest-first; both 404 unowned.
- Tests — accepted → version N+1 created AND prior version still retrievable via /versions (newest-first); rejected not present in new version; `add` appends an addressable (id'd) element; therapist edit made before a refresh survives a refresh+accept cycle (edit-survives-refresh, edit + flag preserved while a different element gets the accepted revision); cross-therapist isolation 404 on the new routes (`@pytest.mark.real_auth`).

Deviations: `contradict` is implemented deterministically as "weaken to tentative + record contradicting wording" (the contract only specifies "apply contradict against the current concept by target_id"); status is left unchanged across a merge (a therapist_reviewed doc stays reviewed).

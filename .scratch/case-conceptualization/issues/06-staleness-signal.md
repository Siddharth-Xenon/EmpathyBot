# 06 — Staleness signal ("needs refresh")

Status: ready-for-agent
Type: AFK
User stories: 24

## Parent

[Spec: Case Conceptualization](../spec.md)

## What to build

The Therapist is prompted to refresh at the right time and not nagged otherwise. Reusing the Pre-Session Brief's session-log fingerprint mechanism, the service records the fingerprint a formulation was generated from and compares it to the Client's current session log; `GET` reports whether the formulation is stale; the tab shows a non-blocking "N new sessions since this formulation" indicator when stale.

## Acceptance criteria

- [ ] The formulation stores the session-log fingerprint it was generated from.
- [ ] `GET` reports staleness — stale when a session is added or (re-)transcribed, not stale otherwise.
- [ ] The tab surfaces a non-blocking "needs refresh" indicator when stale.
- [ ] Tests (fake repos): unchanged session log → not stale; added or newly-transcribed session → stale.

## Blocked by

- [01 — Walking skeleton: generate, persist & view a formulation](01-walking-skeleton-generate-view.md)

## Done by agent (backend slices 02/04/05/06/07/08)

Slice 06 — staleness signal.

Files changed:
- `app/services/case_conceptualization_service.py` — `get_current_with_staleness(client_id) -> (concept, stale, version)`: compares the stored artifact `source_fingerprint` to the current `_compute_session_fingerprint`. Legacy/no-fingerprint → treated as stale. Returns `(None, False, None)` for unowned/none.
- `app/api/routes/clients.py` — `GET /clients/{id}/conceptualization` envelope now includes `"stale": bool` and `"version": int` (auto-generates v1 on first view, then reports staleness).
- Tests (fake repos) — unchanged session log → not stale; added session → stale; re-transcribed session (status + updated_at change) → stale; legacy no-fingerprint → stale; unowned → None. API: GET reports `stale=False` after generation, `stale=True` after adding+transcribing a second session.

Deviations: none. Reuses the Pre-Session Brief fingerprint mechanism verbatim (already present in the service from slice 01).

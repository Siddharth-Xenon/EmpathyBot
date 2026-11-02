# 04 — Risk formulation panel (consolidate, never imply safety)

Status: ready-for-agent
Type: AFK
User stories: 14, 32, 33

## Parent

[Spec: Case Conceptualization](../spec.md)

## What to build

Risk is surfaced as a **risk formulation**, not a flag list. The service consolidates already-known signals — the Client-profile risk flags + the per-session risk flags doc-gen already produces — into the `RiskFormulation`, linked to the precipitants / Maintenance Cycles / protective factors that bear on it (the *why*, not just a list). The UI shows a persistent, visually-distinct, **non-interruptive** panel pinned to the top of the conceptualization (no modal on every visit).

No risk score, level, or prediction is produced or shown. The panel **never implies safety**: when no indicators are present it states that none were detected in the available material and that this is not a risk assessment — never "no risk", "low risk", or "safe". No new detection model is built. (Decision and sources: PRD *Further Notes*.)

## Acceptance criteria

- [ ] The `RiskFormulation` consolidates profile + per-session doc-gen risk flags (deterministic, not LLM-invented).
- [ ] A persistent risk panel renders at the top of the formulation and is non-blocking.
- [ ] When indicators exist, they surface with their source and link to relevant formulation factors.
- [ ] When no indicators exist, the artifact and panel contain the not-a-risk-assessment statement and **never** the strings "no risk", "low risk", "safe", or any score/level — asserted by tests.

## Blocked by

- [01 — Walking skeleton: generate, persist & view a formulation](01-walking-skeleton-generate-view.md)

## Done by agent (backend slices 02/04/05/06/07/08)

Slice 04 — risk consolidation (backend; the panel rendering is the frontend agent's).

Files changed:
- `app/services/case_conceptualization_service.py` — `_consolidate_risk` runs AFTER the LLM and OVERWRITES `concept.risk` (risk is never trusted to the model). It unions profile `risk_flags` (`source="profile"`) with per-session doc-gen `content["risk_flags"].risk_type` (`source="session_risk_flag"`, with `session_id` + `detail=explanation`). Labels normalized to the `RiskIndicatorType` literals via `_RISK_LABEL_MAP` (SI/SH/abuse/substance; handles `abuse_history`, `substance_use`, `Abuse`). `_map_flagged_lines` maps positional `flagged_line_ids` → `transcript[i]["id"]` segment_ids. `linked_factor_ids` links risk to precipitant/maintenance/protective element ids where determinable. `NO_RISK_STATEMENT` is used when there are no indicators.
- `app/models/case_conceptualization.py` — added `segment_id: Optional[str]` to `RiskIndicator` (additive) so a per-session risk indicator can click back to its transcript segment.
- Tests — consolidation unions both sources deterministically (fake repos); with no indicators, `risk.understanding` carries the not-a-risk-assessment statement and the forbidden substrings ("no risk","low risk","safe") AND any digit are asserted ABSENT; the model's own risk value is asserted discarded.

Deviations: `NO_RISK_STATEMENT` deliberately avoids the phrase "No risk" (it would contain the forbidden "no risk" substring); it reads "Risk indicators were not identified in the available material. This is not a risk assessment; use your own clinical judgement." Added `segment_id` to `RiskIndicator` (additive fill).

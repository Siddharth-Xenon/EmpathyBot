"""Case Conceptualization data model (locked schema).

A living, per-Client CBT formulation the AI drafts from the Client's whole
history; the Therapist owns and refines it over time. It is a **client-scoped
Artifact** (artifact_type = "case_conceptualization"), NOT a session-scoped
``IAServiceFeature``. See docs/adr/0001-case-conceptualization-shape.md.

This schema is locked in slice 01: later slices FILL it (evidence, risk, the
revision loop, versioning) rather than reshape it. Every addressable formulation
element carries an ``id`` so it can be targeted by PATCH edits (slice 05) and
``ProposedRevision.target_id`` (slices 07-08). IDs are assigned deterministically
by the service after generation — never trusted to the LLM.
"""

from __future__ import annotations

from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field

# Confidence the formulation attaches to a hypothesis. Drives UI hedging and
# the "strengthen" revision type later.
Confidence = Literal["tentative", "supported", "well_established"]
# Where a piece of evidence came from.
SourceType = Literal["transcript", "note", "memory"]
# Lifecycle of the whole formulation: AI draft until a therapist reviews it.
ConceptStatus = Literal["ai_draft", "therapist_reviewed"]
# How a proposed revision changes an existing element (slices 07-08).
ChangeType = Literal["add", "strengthen", "contradict", "modify"]
RevisionStatus = Literal["pending", "accepted", "rejected"]
# Risk indicator categories. No score/level is ever assigned by the AI.
RiskIndicatorType = Literal["SI", "SH", "abuse", "substance"]
# Risk indicators come either from the client profile or a per-session flag.
RiskSource = Literal["profile", "session_risk_flag"]


class Evidence(BaseModel):
    """A single supporting reference for a hypothesis.

    ``segment_id`` points at a transcript segment so the UI can offer
    click-to-verify back to the verbatim source.
    """

    quote: Optional[str] = None
    source_type: SourceType
    session_id: Optional[str] = None
    segment_id: Optional[str] = None


class Hypothesis(BaseModel):
    """The base unit of a formulation: a clinical inference with provenance.

    ``id`` is assigned by the service after generation so the element is
    addressable by later edits/revisions.
    """

    id: Optional[str] = None
    text: str
    confidence: Confidence = "tentative"
    evidence: List[Evidence] = Field(default_factory=list)
    edited_by_therapist: bool = False


class BeliefNode(Hypothesis):
    """A belief in the cognitive model, linkable to related beliefs by id."""

    links: List[str] = Field(default_factory=list)


class MaintenanceCycle(Hypothesis):
    """A perpetuating cycle (vicious flower) with named steps."""

    name: str = ""
    steps: List[str] = Field(default_factory=list)


class SituationLink(Hypothesis):
    """A situation → thought → meaning → emotion → behaviour chain."""

    situation: str = ""
    automatic_thought: str = ""
    meaning: str = ""
    emotion: str = ""
    behaviour: str = ""


class RiskIndicator(BaseModel):
    """One risk signal. Carries an explanation but never a score or level."""

    type: RiskIndicatorType
    source: RiskSource
    session_id: Optional[str] = None
    detail: Optional[str] = None
    # Transcript segment that evidenced this indicator (mapped from a per-session
    # doc-gen flagged line), so the panel can click back to the verbatim source.
    segment_id: Optional[str] = None


class RiskFormulation(BaseModel):
    """Consolidated risk understanding.

    When there are no indicators, ``understanding`` carries a
    not-a-risk-assessment statement rather than an empty silence.
    """

    indicators: List[RiskIndicator] = Field(default_factory=list)
    understanding: str = ""
    linked_factor_ids: List[str] = Field(default_factory=list)


class FivePs(BaseModel):
    """The 5 Ps formulation frame."""

    predisposing: List[Hypothesis] = Field(default_factory=list)
    precipitating: List[Hypothesis] = Field(default_factory=list)
    perpetuating: List[MaintenanceCycle] = Field(default_factory=list)
    protective: List[Hypothesis] = Field(default_factory=list)


class CognitiveModel(BaseModel):
    """The CBT cognitive model: beliefs, coping, and situation links."""

    core_beliefs: List[BeliefNode] = Field(default_factory=list)
    intermediate_beliefs: List[BeliefNode] = Field(default_factory=list)
    coping_strategies: List[Hypothesis] = Field(default_factory=list)
    situations: List[SituationLink] = Field(default_factory=list)


DISCLAIMER = (
    "AI-drafted hypothesis — requires clinical review. This is not a clinical "
    "assessment or diagnosis; verify every inference against your own clinical judgement."
)


class CaseConceptualization(BaseModel):
    """The full, versioned, client-scoped formulation artifact content."""

    version: int = 1
    status: ConceptStatus = "ai_draft"
    generated_at: datetime = Field(default_factory=datetime.utcnow)
    model_used: Optional[str] = None
    source_fingerprint: Optional[str] = None
    disclaimer: str = DISCLAIMER
    # Deterministic facts overlaid from the Client profile after the LLM runs —
    # never trusted to the model (mirrors the Pre-Session Brief guard).
    diagnosis: List[str] = Field(default_factory=list)
    modality: Optional[str] = None
    presenting_problems: List[Hypothesis] = Field(default_factory=list)
    five_ps: FivePs = Field(default_factory=FivePs)
    cognitive_model: CognitiveModel = Field(default_factory=CognitiveModel)
    risk: RiskFormulation = Field(default_factory=RiskFormulation)


class ProposedRevision(BaseModel):
    """A suggested change to an existing formulation element (slices 07-08).

    ``target_id`` is an element id, or the literal "new" for an addition;
    ``target_section`` then names which list a "new" element joins.
    """

    target_id: str
    target_section: Optional[str] = None
    change_type: ChangeType
    text: str
    rationale: str = ""
    evidence: List[Evidence] = Field(default_factory=list)
    status: RevisionStatus = "pending"


class ProposedRevisionSet(BaseModel):
    """Wrapper so the LLM can return a single BaseModel of revisions (slice 07)."""

    revisions: List[ProposedRevision] = Field(default_factory=list)


# ── Request bodies for the editing / revision routes ───────────


class ConceptualizationEditRequest(BaseModel):
    """PATCH body: the full therapist-edited formulation (slice 05)."""

    conceptualization: CaseConceptualization


class ApplyRevisionsRequest(BaseModel):
    """POST body: the reviewed revisions to accept/reject (slice 08)."""

    revisions: List[ProposedRevision] = Field(default_factory=list)

"""Service-seam tests for CaseConceptualizationService.

These run with NO MongoDB and NO LLM: the repositories are in-memory fakes and
the LLM is stubbed. They verify the get-or-generate behaviour, the deterministic
overlay (status / disclaimer / version), persistence-then-refetch, and the
empty case (no transcribed sessions -> None).

The service is built via ``object.__new__`` to bypass ``__init__`` (which would
construct real repos + an LLM client). Every attribute the methods reach for is
set explicitly — including ``service.user_id`` and a ``_FakeClientRepo`` (the
ownership check runs on the live path).
"""

from datetime import datetime
from typing import List, Optional, Type

import pytest
from pydantic import BaseModel

from app.models.case_conceptualization import (
    DISCLAIMER,
    BeliefNode,
    CaseConceptualization,
    CognitiveModel,
    FivePs,
    Hypothesis,
    MaintenanceCycle,
    RiskFormulation,
    RiskIndicator,
    SituationLink,
)
from app.services.case_conceptualization_service import (
    ARTIFACT_TYPE,
    CaseConceptualizationService,
)


@pytest.fixture(autouse=True)
def disable_external_memories(monkeypatch):
    """Keep service tests independent of the developer's memory-service settings."""
    monkeypatch.setattr("app.config.settings.mem0_enabled", False)


class _FakeArtifactRepo:
    """In-memory stand-in for ArtifactRepository (conceptualization artifacts)."""

    def __init__(self):
        self._docs: list[dict] = []
        self._seq = 0

    async def get_by_client_and_type(self, client_id: str, artifact_type: str):
        matches = [
            d
            for d in self._docs
            if d.get("client_id") == client_id
            and d.get("artifact_type") == artifact_type
        ]
        # Newest first, mirroring the real repo's sort.
        return sorted(matches, key=lambda d: d["_seq"], reverse=True)

    async def get_by_session_and_type(self, session_id: str, artifact_type: str):
        matches = [
            d
            for d in self._docs
            if d.get("session_id") == session_id
            and d.get("artifact_type") == artifact_type
        ]
        return sorted(matches, key=lambda d: d["_seq"], reverse=True)

    async def create(
        self,
        artifact_type: str,
        content: dict,
        session_id: Optional[str] = None,
        client_id: Optional[str] = None,
        user_id: Optional[str] = None,
        status: str = "completed",
        source_fingerprint: Optional[str] = None,
    ) -> str:
        self._seq += 1
        doc = {
            "_id": f"art{self._seq}",
            "_seq": self._seq,
            "artifact_type": artifact_type,
            "content": content,
            "session_id": session_id,
            "client_id": client_id,
            "user_id": user_id,
            "status": status,
            "source_fingerprint": source_fingerprint,
        }
        self._docs.append(doc)
        return doc["_id"]

    async def delete(self, artifact_id: str) -> bool:
        before = len(self._docs)
        self._docs = [d for d in self._docs if d["_id"] != artifact_id]
        return len(self._docs) < before

    async def update_content(self, artifact_id: str, content: dict) -> bool:
        for d in self._docs:
            if d["_id"] == artifact_id:
                d["content"] = content
                return True
        return False

    # ── test seeding helpers (not part of the real repo) ──
    def add_documentation(self, session_id: str, content: dict) -> str:
        """Seed a per-session documentation artifact (doc-gen output)."""
        self._seq += 1
        doc = {
            "_id": f"art{self._seq}",
            "_seq": self._seq,
            "artifact_type": "documentation",
            "content": content,
            "session_id": session_id,
            "client_id": None,
            "user_id": "u1",
            "status": "completed",
            "source_fingerprint": None,
        }
        self._docs.append(doc)
        return doc["_id"]


class _FakeSessionRepo:
    """Stand-in for SessionRepository — returns a caller-controlled list."""

    def __init__(self, sessions: list[dict]):
        self.sessions = sessions

    async def list_by_client(
        self, client_id: str, user_id: str, limit: int = 50, include_archived: bool = False
    ):
        return list(self.sessions)


_UNSET = object()


class _FakeClientRepo:
    """Stand-in for ClientRepository — get_or_generate does an ownership check.

    Passing ``client=None`` explicitly models an unowned/missing client.
    """

    def __init__(self, client=_UNSET):
        self._client = (
            {"_id": "c1", "name": "Owned"} if client is _UNSET else client
        )

    async def get_by_id(self, client_id: str, user_id: str):
        return self._client


class _FakeTranscriptionRepo:
    """Stand-in for TranscriptionRepository — returns caller-seeded transcripts.

    Keyed by session_id like the real repo's ``get_by_session``.
    """

    def __init__(self, by_session: Optional[dict] = None):
        self._by_session = by_session or {}

    async def get_by_session(self, session_id: str):
        return self._by_session.get(session_id)


class _FakeLLM:
    """Returns canned structured payloads; real assembly/overlay/persist run.

    Schema-aware: ``by_schema`` maps a schema class to the payload returned when
    that schema is requested, so one fake LLM can serve both the
    ``CaseConceptualization`` generation call and the ``ProposedRevisionSet``
    diff call. Falls back to the single ``structured`` value otherwise.
    """

    def __init__(self, structured=None, by_schema: Optional[dict] = None):
        self._structured = structured
        self._by_schema = by_schema or {}

    async def chat(self, messages, system_prompt):  # pragma: no cover - unused
        return ""

    async def generate_structured(
        self,
        prompt: str,
        schema: Type[BaseModel],
        system_prompt: Optional[str] = None,
        temperature: float = 0.2,
    ) -> BaseModel:
        if schema in self._by_schema:
            payload = self._by_schema[schema]
            if isinstance(payload, schema):
                return payload
            return schema.model_validate(payload)
        if isinstance(self._structured, schema):
            return self._structured
        return schema.model_validate(self._structured)


def _session(sid: str, status: str, updated: datetime) -> dict:
    return {"_id": sid, "status": status, "updated_at": updated, "session_date": updated}


def _make_service(
    sessions: list[dict],
    *,
    client=_UNSET,
    llm_output: CaseConceptualization | None = None,
    revisions_output=None,
    transcriptions: Optional[dict] = None,
    artifact_repo: Optional["_FakeArtifactRepo"] = None,
) -> CaseConceptualizationService:
    """Build a service with fake repos and a fake LLM (no db, no Gemini)."""
    from app.models.case_conceptualization import ProposedRevisionSet

    service = object.__new__(CaseConceptualizationService)
    service.user_id = "u1"
    service.session_repo = _FakeSessionRepo(sessions)
    service.artifact_repo = artifact_repo or _FakeArtifactRepo()
    service.client_repo = _FakeClientRepo(client)
    service.transcription_repo = _FakeTranscriptionRepo(transcriptions)
    by_schema = {}
    if revisions_output is not None:
        by_schema[ProposedRevisionSet] = revisions_output
    service.llm = _FakeLLM(
        structured=(
            llm_output
            if llm_output is not None
            else CaseConceptualization(
                presenting_problems=[Hypothesis(text="Generalised worry")]
            )
        ),
        by_schema=by_schema,
    )
    return service


@pytest.mark.asyncio
async def test_generate_creates_v1_draft_with_disclaimer():
    """A client with a transcribed session gets a v1 ai_draft formulation."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions)

    concept = await service.get_or_generate("c1")

    assert concept is not None
    assert concept.version == 1
    assert concept.status == "ai_draft"
    assert concept.disclaimer == DISCLAIMER


@pytest.mark.asyncio
async def test_generated_formulation_is_persisted_and_refetched():
    """After generating, the formulation is stored and served on the next read."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(
        sessions,
        llm_output=CaseConceptualization(
            presenting_problems=[Hypothesis(text="Panic episodes")]
        ),
    )

    generated = await service.get_or_generate("c1")
    assert generated is not None

    # Persisted as a client-scoped artifact of the right type.
    stored = await service.artifact_repo.get_by_client_and_type("c1", ARTIFACT_TYPE)
    assert len(stored) == 1
    assert stored[0]["client_id"] == "c1"
    assert stored[0]["session_id"] is None  # client-scoped, not session-scoped
    assert stored[0]["user_id"] == "u1"

    # A second read (no regenerate) serves the persisted copy — no new version.
    refetched = await service.get_or_generate("c1")
    assert refetched is not None
    assert refetched.presenting_problems[0].text == "Panic episodes"
    assert refetched.status == "ai_draft"
    again = await service.artifact_repo.get_by_client_and_type("c1", ARTIFACT_TYPE)
    assert len(again) == 1  # still one version


@pytest.mark.asyncio
async def test_no_transcribed_sessions_returns_none():
    """A client whose sessions are not transcribed yet has nothing to formulate."""
    sessions = [
        _session("s1", "created", datetime(2026, 1, 1)),
        _session("s2", "audio_uploaded", datetime(2026, 1, 2)),
    ]
    service = _make_service(sessions)

    concept = await service.get_or_generate("c1")

    assert concept is None
    stored = await service.artifact_repo.get_by_client_and_type("c1", ARTIFACT_TYPE)
    assert stored == []  # nothing persisted


@pytest.mark.asyncio
async def test_no_sessions_at_all_returns_none():
    """A client with zero sessions also yields None (and persists nothing)."""
    service = _make_service([])
    assert await service.get_or_generate("c1") is None


@pytest.mark.asyncio
async def test_unowned_client_returns_none():
    """If the client is not owned by this therapist, the service returns None."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions, client=None)  # ownership check fails

    assert await service.get_or_generate("c1") is None


@pytest.mark.asyncio
async def test_regenerate_creates_new_version_and_keeps_history():
    """force/regenerate creates v2 without deleting v1 (history matters later)."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions)

    v1 = await service.get_or_generate("c1")
    assert v1.version == 1

    v2 = await service.get_or_generate("c1", regenerate=True)
    assert v2.version == 2

    # Both versions are retained, newest first.
    history = await service.artifact_repo.get_by_client_and_type("c1", ARTIFACT_TYPE)
    assert len(history) == 2
    assert history[0]["content"]["version"] == 2
    assert history[1]["content"]["version"] == 1

    # A plain read now serves the newest (v2).
    current = await service.get_or_generate("c1")
    assert current.version == 2


# ── Slice 02: layered-input assembly + deterministic facts overlay ──────────


@pytest.mark.asyncio
async def test_fetch_clinical_notes_reads_per_session_documentation():
    """_fetch_clinical_notes pulls documentation artifacts per transcribed session."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    artifact_repo = _FakeArtifactRepo()
    artifact_repo.add_documentation(
        "s1",
        {
            "content": [
                {
                    "section_name": "Subjective",
                    "content_blocks": [
                        {"text": "Client reports persistent low mood.",
                         "source_line_ids": {}, "has_unverified_claims": False}
                    ],
                }
            ],
            "document_format": "SOAP",
        },
    )
    service = _make_service(sessions, artifact_repo=artifact_repo)

    notes = await service._fetch_clinical_notes(sessions)

    formatted = service._format_notes(notes)
    assert "persistent low mood" in formatted


@pytest.mark.asyncio
async def test_fetch_recent_transcripts_returns_segments():
    """_fetch_recent_transcripts pulls completed transcripts with segment ids."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    transcriptions = {
        "s1": {
            "status": "completed",
            "transcript": [
                {"id": "seg-1", "speaker": "CLIENT", "text": "I keep avoiding people."}
            ],
        }
    }
    service = _make_service(sessions, transcriptions=transcriptions)

    formatted = await service._fetch_recent_transcripts(sessions)

    assert "avoiding people" in formatted
    # Evidence links need both the source session and the transcript segment.
    assert "s1" in formatted
    assert "seg-1" in formatted


@pytest.mark.asyncio
async def test_fetch_memories_guarded_and_safe():
    """_fetch_memories returns [] when mem0 is disabled (no crash)."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions)
    # mem0 is disabled in test config; helper must return [] without raising.
    memories = await service._fetch_memories("c1")
    assert memories == []


@pytest.mark.asyncio
async def test_full_payload_roundtrips_through_persist_and_get():
    """A full Beck CCD + 5 Ps fake-LLM payload survives persist + refetch."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    full = CaseConceptualization(
        presenting_problems=[Hypothesis(text="Avoidance of social situations")],
        five_ps=FivePs(
            predisposing=[Hypothesis(text="Early critical environment")],
            precipitating=[Hypothesis(text="Job loss six months ago")],
            perpetuating=[
                MaintenanceCycle(
                    text="Avoidance loop",
                    name="Social avoidance cycle",
                    steps=["Anticipate judgement", "Avoid", "Relief", "Belief confirmed"],
                )
            ],
            protective=[Hypothesis(text="Supportive sibling")],
        ),
        cognitive_model=CognitiveModel(
            core_beliefs=[BeliefNode(text="I am unlikeable")],
            intermediate_beliefs=[BeliefNode(text="If I speak up, I'll be rejected")],
            coping_strategies=[Hypothesis(text="Stays quiet in groups")],
            situations=[
                SituationLink(
                    text="Team meeting",
                    situation="Asked to present",
                    automatic_thought="They'll think I'm stupid",
                    meaning="I'm incompetent",
                    emotion="Anxiety",
                    behaviour="Declines to present",
                )
            ],
        ),
    )
    service = _make_service(sessions, llm_output=full)

    generated = await service.get_or_generate("c1")
    assert generated is not None

    # Refetch from persistence and confirm every section round-trips.
    refetched = await service.get_or_generate("c1")
    assert refetched.presenting_problems[0].text == "Avoidance of social situations"
    assert refetched.five_ps.predisposing[0].text == "Early critical environment"
    assert refetched.five_ps.precipitating[0].text == "Job loss six months ago"
    assert refetched.five_ps.perpetuating[0].name == "Social avoidance cycle"
    assert len(refetched.five_ps.perpetuating[0].steps) == 4
    assert refetched.five_ps.protective[0].text == "Supportive sibling"
    assert refetched.cognitive_model.core_beliefs[0].text == "I am unlikeable"
    assert refetched.cognitive_model.situations[0].automatic_thought == (
        "They'll think I'm stupid"
    )


@pytest.mark.asyncio
async def test_deterministic_diagnosis_and_modality_come_from_profile():
    """Profile diagnosis/modality overwrite whatever the model returned."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    # Client profile carries the authoritative facts.
    client = {
        "_id": "c1",
        "name": "Owned",
        "diagnosis": ["F41.1 Generalized anxiety disorder"],
        "treatment_modality": "CBT",
    }
    service = _make_service(sessions, client=client)

    concept = await service.get_or_generate("c1")

    assert concept.diagnosis == ["F41.1 Generalized anxiety disorder"]
    assert concept.modality == "CBT"


# ── Slice 04: deterministic risk consolidation (never imply safety) ─────────


@pytest.mark.asyncio
async def test_risk_unions_profile_and_session_flags():
    """Risk consolidation unions profile risk_flags + per-session doc-gen flags."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    client = {
        "_id": "c1",
        "name": "Owned",
        "risk_flags": ["SI", "abuse_history"],
    }
    artifact_repo = _FakeArtifactRepo()
    artifact_repo.add_documentation(
        "s1",
        {
            "content": [],
            "document_format": "SOAP",
            "risk_flags": {
                "risk_detected": True,
                "risk_type": ["SH"],
                "explanation": "Client described cutting last week.",
                "flagged_line_ids": [0],
            },
        },
    )
    transcriptions = {
        "s1": {
            "status": "completed",
            "transcript": [
                {"id": "seg-9", "speaker": "CLIENT", "text": "I cut last week."}
            ],
        }
    }
    service = _make_service(
        sessions,
        client=client,
        artifact_repo=artifact_repo,
        transcriptions=transcriptions,
    )

    concept = await service.get_or_generate("c1")

    types_sources = {(i.type, i.source) for i in concept.risk.indicators}
    # Profile flags, normalized to the literals.
    assert ("SI", "profile") in types_sources
    assert ("abuse", "profile") in types_sources
    # Per-session doc-gen flag.
    assert ("SH", "session_risk_flag") in types_sources
    # The session flag carries its session id + explanation detail.
    sh = next(
        i for i in concept.risk.indicators
        if i.type == "SH" and i.source == "session_risk_flag"
    )
    assert sh.session_id == "s1"
    assert "cutting" in sh.detail
    # flagged_line_ids 0 maps positionally to transcript[0]["id"].
    assert sh.segment_id == "seg-9"


@pytest.mark.asyncio
async def test_risk_overwrites_model_value():
    """The model's risk is discarded; only consolidated indicators survive."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    client = {"_id": "c1", "name": "Owned", "risk_flags": ["substance_use"]}
    # The fake LLM tries to inject its own (untrusted) risk indicator.
    llm_output = CaseConceptualization(
        presenting_problems=[Hypothesis(text="X")],
        risk=RiskFormulation(
            indicators=[RiskIndicator(type="SI", source="profile")],
            understanding="model invented this",
        ),
    )
    service = _make_service(sessions, client=client, llm_output=llm_output)

    concept = await service.get_or_generate("c1")

    types_sources = {(i.type, i.source) for i in concept.risk.indicators}
    assert types_sources == {("substance", "profile")}  # only the profile flag
    assert concept.risk.understanding != "model invented this"


@pytest.mark.asyncio
async def test_no_risk_indicators_carries_not_an_assessment_statement():
    """With no indicators, understanding must never imply safety or a score."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    client = {"_id": "c1", "name": "Owned", "risk_flags": []}
    service = _make_service(sessions, client=client)

    concept = await service.get_or_generate("c1")

    assert concept.risk.indicators == []
    text = concept.risk.understanding.lower()
    assert "not a risk assessment" in text or "not a clinical risk assessment" in text
    # Never imply safety.
    for forbidden in ("no risk", "low risk", "safe"):
        assert forbidden not in text
    # Never produce a numeric score/level.
    assert not any(ch.isdigit() for ch in concept.risk.understanding)


# ── Slice 05: deterministic element ids + therapist editing ─────────────────


@pytest.mark.asyncio
async def test_elements_get_stable_unique_ids_at_generation():
    """Every addressable element is assigned a unique id by the service."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    full = CaseConceptualization(
        presenting_problems=[Hypothesis(text="A"), Hypothesis(text="B")],
        five_ps=FivePs(
            predisposing=[Hypothesis(text="P1")],
            precipitating=[Hypothesis(text="P2")],
            perpetuating=[MaintenanceCycle(text="cycle", name="C", steps=["x"])],
            protective=[Hypothesis(text="P4")],
        ),
        cognitive_model=CognitiveModel(
            core_beliefs=[BeliefNode(text="cb")],
            intermediate_beliefs=[BeliefNode(text="ib")],
            coping_strategies=[Hypothesis(text="cs")],
            situations=[SituationLink(text="s", situation="x")],
        ),
    )
    service = _make_service(sessions, llm_output=full)

    concept = await service.get_or_generate("c1")

    ids = []
    ids += [h.id for h in concept.presenting_problems]
    ids += [h.id for h in concept.five_ps.predisposing]
    ids += [h.id for h in concept.five_ps.precipitating]
    ids += [h.id for h in concept.five_ps.perpetuating]
    ids += [h.id for h in concept.five_ps.protective]
    ids += [h.id for h in concept.cognitive_model.core_beliefs]
    ids += [h.id for h in concept.cognitive_model.intermediate_beliefs]
    ids += [h.id for h in concept.cognitive_model.coping_strategies]
    ids += [h.id for h in concept.cognitive_model.situations]

    assert all(i for i in ids)  # none are None/empty
    assert len(ids) == len(set(ids))  # all unique


@pytest.mark.asyncio
async def test_apply_edits_flips_status_and_flags_edited_element():
    """PATCH-style edit persists, flips status, flags only the changed element."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(
        sessions,
        llm_output=CaseConceptualization(
            presenting_problems=[Hypothesis(text="original text")],
        ),
    )

    original = await service.get_or_generate("c1")
    assert original.status == "ai_draft"
    target_id = original.presenting_problems[0].id

    # Therapist edits the text of that element.
    edited = original.model_copy(deep=True)
    edited.presenting_problems[0].text = "therapist rewrote this"

    saved = await service.apply_edits("c1", edited)

    assert saved is not None
    assert saved.status == "therapist_reviewed"
    assert saved.presenting_problems[0].edited_by_therapist is True

    # Persisted in place — still one version — and the edit round-trips on GET.
    history = await service.artifact_repo.get_by_client_and_type("c1", ARTIFACT_TYPE)
    assert len(history) == 1
    refetched = await service.get_or_generate("c1")
    assert refetched.presenting_problems[0].text == "therapist rewrote this"
    assert refetched.status == "therapist_reviewed"
    assert refetched.presenting_problems[0].id == target_id


@pytest.mark.asyncio
async def test_apply_edits_returns_none_for_unowned_client():
    """Editing an unowned client returns None (route -> 404)."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions, client=None)
    edited = CaseConceptualization(presenting_problems=[Hypothesis(text="x")])
    assert await service.apply_edits("c1", edited) is None


# ── Slice 06: staleness signal ──────────────────────────────────────────────


@pytest.mark.asyncio
async def test_not_stale_when_session_log_unchanged():
    """A formulation built from the current session log is not stale."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions)

    await service.get_or_generate("c1")
    concept, stale, version = await service.get_current_with_staleness("c1")

    assert concept is not None
    assert version == 1
    assert stale is False


@pytest.mark.asyncio
async def test_stale_when_session_added():
    """Adding a session after generation makes the formulation stale."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions)
    await service.get_or_generate("c1")

    # A new session appears in the client's log.
    service.session_repo.sessions.append(
        _session("s2", "transcribed", datetime(2026, 2, 1))
    )

    _, stale, _ = await service.get_current_with_staleness("c1")
    assert stale is True


@pytest.mark.asyncio
async def test_stale_when_session_retranscribed():
    """A session changing status (re-transcribed) makes the formulation stale."""
    sessions = [
        _session("s1", "transcribed", datetime(2026, 1, 1)),
        _session("s2", "created", datetime(2026, 1, 2)),
    ]
    service = _make_service(sessions)
    await service.get_or_generate("c1")

    # s2 becomes transcribed (status + updated_at change) -> fingerprint changes.
    service.session_repo.sessions[1] = _session(
        "s2", "transcribed", datetime(2026, 3, 1)
    )

    _, stale, _ = await service.get_current_with_staleness("c1")
    assert stale is True


@pytest.mark.asyncio
async def test_legacy_no_fingerprint_treated_as_stale():
    """A stored formulation with no fingerprint is treated as stale."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    artifact_repo = _FakeArtifactRepo()
    # Seed a formulation artifact with NO source_fingerprint (legacy).
    await artifact_repo.create(
        artifact_type=ARTIFACT_TYPE,
        content=CaseConceptualization(version=1).model_dump(),
        client_id="c1",
        user_id="u1",
        source_fingerprint=None,
    )
    service = _make_service(sessions, artifact_repo=artifact_repo)

    concept, stale, version = await service.get_current_with_staleness("c1")
    assert concept is not None
    assert stale is True


@pytest.mark.asyncio
async def test_staleness_none_for_unowned_client():
    """An unowned client yields (None, False, None)."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions, client=None)
    concept, stale, version = await service.get_current_with_staleness("c1")
    assert concept is None
    assert version is None


# ── Slice 07: refresh proposes reviewable revisions ─────────────────────────


@pytest.mark.asyncio
async def test_propose_revisions_returns_set_without_overwriting():
    """propose_revisions yields a proposal set and leaves the stored doc intact."""
    from app.models.case_conceptualization import (
        ProposedRevision,
        ProposedRevisionSet,
    )

    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    proposed = ProposedRevisionSet(
        revisions=[
            ProposedRevision(
                target_id="cc-1",
                change_type="strengthen",
                text="Now well supported by repeated avoidance.",
                rationale="Three sessions of consistent evidence.",
            ),
            ProposedRevision(
                target_id="new",
                target_section="five_ps.precipitating",
                change_type="add",
                text="Recent bereavement",
            ),
        ]
    )
    service = _make_service(sessions, revisions_output=proposed)

    v1 = await service.get_or_generate("c1")
    stored_before = (
        await service.artifact_repo.get_by_client_and_type("c1", ARTIFACT_TYPE)
    )[0]["content"]

    revisions, based_on = await service.propose_revisions("c1")

    assert based_on == v1.version
    assert len(revisions) == 2
    assert revisions[0].change_type == "strengthen"
    assert revisions[1].target_id == "new"

    # The stored formulation is byte-for-byte unchanged by proposing.
    stored_after = (
        await service.artifact_repo.get_by_client_and_type("c1", ARTIFACT_TYPE)
    )[0]["content"]
    assert stored_after == stored_before
    history = await service.artifact_repo.get_by_client_and_type("c1", ARTIFACT_TYPE)
    assert len(history) == 1  # no new version created


@pytest.mark.asyncio
async def test_propose_revisions_none_when_no_current():
    """Proposing with no existing formulation returns None (nothing to diff)."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions)
    # No generation yet.
    result = await service.propose_revisions("c1")
    assert result is None


# ── Slice 08: accept/reject revisions -> new version + history ───────────────


def _make_service_with_v1(llm_concept: CaseConceptualization):
    """Build a service and generate v1 from the given fake-LLM payload."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    return _make_service(sessions, llm_output=llm_concept)


@pytest.mark.asyncio
async def test_apply_accepted_revisions_creates_new_version_keeps_history():
    """Accepted revisions merge into v2; v1 is retained and retrievable."""
    from app.models.case_conceptualization import ProposedRevision

    service = _make_service_with_v1(
        CaseConceptualization(
            presenting_problems=[Hypothesis(text="Original problem")],
        )
    )
    v1 = await service.get_or_generate("c1")
    target_id = v1.presenting_problems[0].id

    accepted = ProposedRevision(
        target_id=target_id,
        change_type="modify",
        text="Refined problem statement",
        status="accepted",
    )
    rejected = ProposedRevision(
        target_id="new",
        target_section="five_ps.precipitating",
        change_type="add",
        text="This should be dropped",
        status="rejected",
    )

    new = await service.apply_revisions("c1", [accepted, rejected])

    assert new is not None
    assert new.version == 2
    assert new.presenting_problems[0].text == "Refined problem statement"
    # Rejected revision is NOT applied.
    assert all(
        "dropped" not in h.text for h in new.five_ps.precipitating
    )

    # History retained: both versions retrievable, newest-first.
    versions = await service.get_versions("c1")
    assert [v.version for v in versions] == [2, 1]
    assert versions[1].presenting_problems[0].text == "Original problem"


@pytest.mark.asyncio
async def test_apply_add_revision_appends_to_section():
    """An accepted 'add' revision appends a new element to its target section."""
    from app.models.case_conceptualization import ProposedRevision

    service = _make_service_with_v1(
        CaseConceptualization(presenting_problems=[Hypothesis(text="P")])
    )
    await service.get_or_generate("c1")

    add = ProposedRevision(
        target_id="new",
        target_section="five_ps.protective",
        change_type="add",
        text="Strong therapeutic alliance",
        status="accepted",
    )
    new = await service.apply_revisions("c1", [add])

    assert any(
        h.text == "Strong therapeutic alliance" for h in new.five_ps.protective
    )
    # Newly added element is addressable (has an id).
    added = next(
        h for h in new.five_ps.protective if h.text == "Strong therapeutic alliance"
    )
    assert added.id


@pytest.mark.asyncio
async def test_therapist_edit_survives_refresh_accept_cycle():
    """An edit made before refresh survives a refresh + accept cycle."""
    from app.models.case_conceptualization import ProposedRevision

    service = _make_service_with_v1(
        CaseConceptualization(
            presenting_problems=[
                Hypothesis(text="AI text A"),
                Hypothesis(text="AI text B"),
            ],
        )
    )
    v1 = await service.get_or_generate("c1")
    edited_id = v1.presenting_problems[0].id
    other_id = v1.presenting_problems[1].id

    # Therapist edits the first problem.
    edited = v1.model_copy(deep=True)
    edited.presenting_problems[0].text = "Therapist edit survives"
    await service.apply_edits("c1", edited)

    # Refresh proposes a revision to the OTHER element; therapist accepts it.
    accepted = ProposedRevision(
        target_id=other_id,
        change_type="modify",
        text="Revised B",
        status="accepted",
    )
    new = await service.apply_revisions("c1", [accepted])

    # The therapist's edit on the first element is preserved through the merge.
    edited_elem = next(
        h for h in new.presenting_problems if h.id == edited_id
    )
    assert edited_elem.text == "Therapist edit survives"
    assert edited_elem.edited_by_therapist is True
    # The accepted revision applied to the other element.
    revised_elem = next(h for h in new.presenting_problems if h.id == other_id)
    assert revised_elem.text == "Revised B"


@pytest.mark.asyncio
async def test_apply_revisions_unowned_returns_none():
    """Applying revisions for an unowned client returns None (route -> 404)."""
    service = _make_service([_session("s1", "transcribed", datetime(2026, 1, 1))], client=None)
    assert await service.apply_revisions("c1", []) is None


@pytest.mark.asyncio
async def test_get_versions_unowned_returns_none():
    """Versions for an unowned client returns None (route -> 404)."""
    service = _make_service([_session("s1", "transcribed", datetime(2026, 1, 1))], client=None)
    assert await service.get_versions("c1") is None

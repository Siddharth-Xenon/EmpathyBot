"""Case Conceptualization Service.

Generates and persists a living, per-Client CBT formulation as a client-scoped
artifact (``artifact_type = "case_conceptualization"``). Modeled on
``PreSessionBriefService`` (client-scoped, constructed as ``(db, user_id)``),
but it KEEPS version history rather than deleting prior artifacts: each
generation creates a new artifact, and the newest is the "current" formulation.

Slice 01 (this file) proves the full path: ownership check -> empty-case guard
(no transcribed sessions -> None) -> LLM generation via the prompt manager ->
deterministic overlay (version / status / disclaimer / model / fingerprint) ->
persistence -> retrieval. Clinical depth, evidence, risk consolidation, editing,
and the revision loop arrive in later slices and FILL the locked schema.
"""

import hashlib
import json
import logging
from typing import Any, Dict, List, Optional, Tuple

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.config import settings
from app.models.case_conceptualization import (
    DISCLAIMER,
    CaseConceptualization,
    ProposedRevision,
    ProposedRevisionSet,
    RiskFormulation,
    RiskIndicator,
)
from app.prompts import prompt_manager
from app.repositories.artifact_repository import (
    ArtifactRepository,
    TranscriptionRepository,
)
from app.repositories.client_repository import ClientRepository
from app.repositories.session_repository import SessionRepository
from app.services.llm.llm_factory import get_llm

logger = logging.getLogger(__name__)

ARTIFACT_TYPE = "case_conceptualization"
DOCUMENTATION_ARTIFACT_TYPE = "documentation"

# Shown when no risk indicators are found. It deliberately NEVER implies safety
# (no "no risk" / "low risk" / "safe") and carries NO score, level, or digit —
# the panel must never reassure the therapist that the client is safe.
NO_RISK_STATEMENT = (
    "Risk indicators were not identified in the available material. "
    "This is not a risk assessment; use your own clinical judgement."
)

# Maps every raw risk label (profile flags and per-session doc-gen risk_type) to
# the canonical RiskIndicatorType literal. Profile flags use SI/SH/abuse_history/
# substance_use; doc-gen risk_type uses SI/SH/Abuse.
_RISK_LABEL_MAP = {
    "si": "SI",
    "sh": "SH",
    "abuse": "abuse",
    "abuse_history": "abuse",
    "substance": "substance",
    "substance_use": "substance",
}

# A session feeds the formulation only once it has a transcript.
TRANSCRIBED_STATUS = "transcribed"

# How many recent transcribed sessions to pull verbatim transcripts from, and how
# much of each to keep, so the prompt stays bounded (mirrors ClientChatService).
MAX_TRANSCRIPT_SESSIONS = 3
MAX_CHARS_PER_TRANSCRIPT = 6000
# How many recent sessions' clinical notes to fold in.
MAX_NOTE_SESSIONS = 10


class CaseConceptualizationService:
    """Orchestrates data collection, LLM generation, and versioned persistence
    of per-Client case conceptualizations."""

    def __init__(self, db: AsyncIOMotorDatabase, user_id: str):
        self.user_id = user_id
        self.client_repo = ClientRepository(db)
        self.session_repo = SessionRepository(db)
        self.artifact_repo = ArtifactRepository(db)
        self.transcription_repo = TranscriptionRepository(db)
        self.llm = get_llm()

    async def client_is_owned(self, client_id: str) -> bool:
        """True if this client exists and belongs to the current therapist.

        Lets routes distinguish a missing/unowned client (-> 404) from an owned
        client that simply has no formulation yet (-> 204), without overloading
        the ``None`` return of ``get_or_generate``.
        """
        client = await self.client_repo.get_by_id(client_id, self.user_id)
        return client is not None

    async def get_or_generate(
        self, client_id: str, regenerate: bool = False
    ) -> Optional[CaseConceptualization]:
        """Return the current formulation, generating a first version if needed.

        Args:
            client_id: The client to formulate.
            regenerate: If True, always generate a fresh version (slice 01 wires
                this to ``?force=true``).

        Returns:
            The current ``CaseConceptualization``, or ``None`` when the client is
            not owned by this therapist or has no transcribed sessions yet.
        """
        # Ownership FIRST, always — the artifact repo does not scope by user_id,
        # so cross-therapist isolation is enforced here.
        client = await self.client_repo.get_by_id(client_id, self.user_id)
        if not client:
            return None

        if not regenerate:
            current = await self._get_current(client_id)
            if current is not None:
                return current

        return await self._generate_and_persist(client_id)

    async def _generate_and_persist(
        self, client_id: str
    ) -> Optional[CaseConceptualization]:
        """Generate a fresh formulation and persist it as a new version."""
        concept = await self._generate(client_id)
        if concept is None:
            return None

        fingerprint = await self._compute_session_fingerprint(client_id)
        concept.source_fingerprint = fingerprint
        await self._persist_new_version(client_id, concept, fingerprint)
        return concept

    # ── Refresh: propose revisions (slice 07) ──────────────────

    async def propose_revisions(
        self, client_id: str
    ) -> Optional[Tuple[List[ProposedRevision], int]]:
        """Propose reviewable revisions to the current formulation.

        Diffs the stored current formulation against recent clinical material via
        an LLM "diff" call and returns ``(revisions, based_on_version)`` WITHOUT
        overwriting the stored formulation. Returns ``None`` when the client is
        unowned or has no current formulation to diff against.
        """
        client = await self.client_repo.get_by_id(client_id, self.user_id)
        if not client:
            return None

        current = await self._get_current(client_id)
        if current is None:
            return None

        client_sessions = await self.session_repo.list_by_client(
            client_id, self.user_id
        )
        notes = await self._fetch_clinical_notes(client_sessions)
        memories = await self._fetch_memories(client_id)
        transcripts = await self._fetch_recent_transcripts(client_sessions)

        rendered = prompt_manager.get(
            "case_conceptualization_revisions",
            current_formulation=json.dumps(current.model_dump(), default=str),
            notes=self._format_notes(notes),
            memories=self._format_memories(memories),
            transcripts=transcripts,
        )

        proposed: ProposedRevisionSet = await self.llm.generate_structured(
            prompt="Propose revisions to the case conceptualization now.",
            schema=ProposedRevisionSet,
            system_prompt=rendered.text,
            temperature=(
                rendered.temperature if rendered.temperature is not None else 0.3
            ),
        )

        # Proposals are always pending until the therapist reviews them.
        revisions = list(proposed.revisions)
        for revision in revisions:
            revision.status = "pending"
        return revisions, current.version

    # ── Apply revisions + version history (slice 08) ───────────

    # Maps a ``target_section`` string to the concept attribute path it addresses.
    _SECTION_PATHS: Dict[str, Tuple[str, ...]] = {
        "presenting_problems": ("presenting_problems",),
        "five_ps.predisposing": ("five_ps", "predisposing"),
        "five_ps.precipitating": ("five_ps", "precipitating"),
        "five_ps.perpetuating": ("five_ps", "perpetuating"),
        "five_ps.protective": ("five_ps", "protective"),
        "cognitive_model.core_beliefs": ("cognitive_model", "core_beliefs"),
        "cognitive_model.intermediate_beliefs": (
            "cognitive_model",
            "intermediate_beliefs",
        ),
        "cognitive_model.coping_strategies": (
            "cognitive_model",
            "coping_strategies",
        ),
        "cognitive_model.situations": ("cognitive_model", "situations"),
    }

    # The element class to instantiate when ADDing to a given section.
    _SECTION_ELEMENT_CLASS = {
        "five_ps.perpetuating": "MaintenanceCycle",
        "cognitive_model.core_beliefs": "BeliefNode",
        "cognitive_model.intermediate_beliefs": "BeliefNode",
        "cognitive_model.situations": "SituationLink",
    }

    async def apply_revisions(
        self, client_id: str, revisions: List[ProposedRevision]
    ) -> Optional[CaseConceptualization]:
        """Merge accepted revisions into a NEW version; keep prior versions.

        Starts from a deep copy of the current formulation (so therapist edits
        and their ``edited_by_therapist`` flags are preserved), applies each
        accepted revision by ``target_id`` / ``target_section``, drops rejected
        ones, persists as version N+1 WITHOUT deleting the prior version, and
        returns the new formulation. Returns ``None`` when the client is unowned
        or has no current formulation.
        """
        client = await self.client_repo.get_by_id(client_id, self.user_id)
        if not client:
            return None

        current = await self._get_current(client_id)
        if current is None:
            return None

        new_concept = current.model_copy(deep=True)

        for revision in revisions:
            if revision.status != "accepted":
                continue
            self._apply_one_revision(new_concept, revision)

        # New version metadata. Keep status as-is (a therapist-reviewed doc stays
        # reviewed); only the version + fingerprint advance.
        new_concept.version = await self._next_version(client_id)
        # Ensure any newly added elements are addressable.
        self._assign_ids(new_concept)

        fingerprint = await self._compute_session_fingerprint(client_id)
        new_concept.source_fingerprint = fingerprint
        await self._persist_new_version(client_id, new_concept, fingerprint)
        return new_concept

    def _apply_one_revision(
        self, concept: CaseConceptualization, revision: ProposedRevision
    ) -> None:
        """Apply a single accepted revision to ``concept`` in place."""
        if revision.target_id == "new" or revision.change_type == "add":
            self._apply_add(concept, revision)
            return

        element = self._find_element(concept, revision.target_id)
        if element is None:
            # Target no longer exists — treat as an addition if a section is given,
            # otherwise skip silently (the element it targeted is gone).
            if revision.target_section:
                self._apply_add(concept, revision)
            return

        if revision.change_type == "modify":
            element.text = revision.text
        elif revision.change_type == "strengthen":
            element.confidence = self._stronger(element.confidence)
            if revision.text:
                element.text = revision.text
        elif revision.change_type == "contradict":
            # The new material is inconsistent with this element: weaken it and
            # record the contradicting wording so the therapist sees the tension.
            element.confidence = "tentative"
            if revision.text:
                element.text = revision.text
        if revision.evidence:
            element.evidence = list(revision.evidence)

    def _apply_add(
        self, concept: CaseConceptualization, revision: ProposedRevision
    ) -> None:
        """Append a new element built from the revision to its target section."""
        section = revision.target_section
        path = self._SECTION_PATHS.get(section or "")
        if path is None:
            return  # unknown section -> nothing to add to
        target_list = self._resolve_list(concept, path)
        element = self._build_section_element(section, revision)
        target_list.append(element)

    def _build_section_element(
        self, section: Optional[str], revision: ProposedRevision
    ):
        """Instantiate the right element class for a section's ADD revision."""
        from app.models.case_conceptualization import (
            BeliefNode,
            Hypothesis,
            MaintenanceCycle,
            SituationLink,
        )

        classes = {
            "MaintenanceCycle": MaintenanceCycle,
            "BeliefNode": BeliefNode,
            "SituationLink": SituationLink,
        }
        cls_name = self._SECTION_ELEMENT_CLASS.get(section or "")
        cls = classes.get(cls_name, Hypothesis)
        return cls(text=revision.text, evidence=list(revision.evidence))

    @staticmethod
    def _resolve_list(concept: CaseConceptualization, path: Tuple[str, ...]):
        """Resolve a section path (e.g. ('five_ps','precipitating')) to its list."""
        obj: Any = concept
        for part in path:
            obj = getattr(obj, part)
        return obj

    def _find_element(self, concept: CaseConceptualization, target_id: str):
        """Locate an addressable element by id across all sections."""
        for element in self._addressable_elements(concept):
            if getattr(element, "id", None) == target_id:
                return element
        return None

    @staticmethod
    def _stronger(confidence: str) -> str:
        """Bump a confidence one level toward well_established."""
        order = ["tentative", "supported", "well_established"]
        try:
            idx = order.index(confidence)
        except ValueError:
            return confidence
        return order[min(idx + 1, len(order) - 1)]

    async def get_versions(
        self, client_id: str
    ) -> Optional[List[CaseConceptualization]]:
        """Return all stored versions newest-first, or ``None`` if unowned."""
        client = await self.client_repo.get_by_id(client_id, self.user_id)
        if not client:
            return None
        artifacts = await self.artifact_repo.get_by_client_and_type(
            client_id, ARTIFACT_TYPE
        )
        versions: List[CaseConceptualization] = []
        for artifact in artifacts:
            try:
                versions.append(
                    CaseConceptualization.model_validate(
                        artifact.get("content", {})
                    )
                )
            except Exception:
                logger.warning(
                    "Skipping malformed conceptualization version for client %s",
                    client_id,
                )
        return versions

    # ── Staleness (slice 06) ───────────────────────────────────

    async def get_current_with_staleness(
        self, client_id: str
    ) -> Tuple[Optional[CaseConceptualization], bool, Optional[int]]:
        """Return ``(current, stale, version)`` for the client's formulation.

        ``stale`` is True when the session log has changed since the formulation
        was generated — i.e. the stored ``source_fingerprint`` differs from the
        current one — or when the stored formulation predates fingerprinting
        (no fingerprint -> treat as stale). Returns ``(None, False, None)`` when
        the client is unowned or has no formulation yet.
        """
        client = await self.client_repo.get_by_id(client_id, self.user_id)
        if not client:
            return None, False, None

        artifacts = await self.artifact_repo.get_by_client_and_type(
            client_id, ARTIFACT_TYPE
        )
        if not artifacts:
            return None, False, None

        artifact = artifacts[0]
        try:
            concept = CaseConceptualization.model_validate(
                artifact.get("content", {})
            )
        except Exception:
            logger.warning(
                "Current conceptualization for client %s is malformed", client_id
            )
            return None, False, None

        stored_fingerprint = artifact.get("source_fingerprint")
        if not stored_fingerprint:
            # Legacy formulation with no fingerprint -> can't prove freshness.
            return concept, True, concept.version

        current_fingerprint = await self._compute_session_fingerprint(client_id)
        stale = stored_fingerprint != current_fingerprint
        return concept, stale, concept.version

    # ── Therapist editing (slice 05) ───────────────────────────

    async def apply_edits(
        self, client_id: str, edited: CaseConceptualization
    ) -> Optional[CaseConceptualization]:
        """Save therapist edits to the CURRENT version in place (no new version).

        Diffs the edited formulation against the stored current one, marks any
        changed addressable element ``edited_by_therapist=True`` (matched by id),
        flips ``status`` to ``therapist_reviewed``, and persists by overwriting
        the current artifact's content.

        Returns the saved formulation, or ``None`` when the client is unowned or
        has no current formulation to edit (route -> 404).
        """
        client = await self.client_repo.get_by_id(client_id, self.user_id)
        if not client:
            return None

        artifacts = await self.artifact_repo.get_by_client_and_type(
            client_id, ARTIFACT_TYPE
        )
        if not artifacts:
            return None
        current_artifact = artifacts[0]
        try:
            current = CaseConceptualization.model_validate(
                current_artifact.get("content", {})
            )
        except Exception:
            logger.warning(
                "Current conceptualization for client %s is malformed", client_id
            )
            return None

        # Preserve identity/version metadata that the therapist must not rewrite.
        edited.version = current.version
        edited.source_fingerprint = current.source_fingerprint
        edited.model_used = current.model_used
        # Ensure every element is addressable (assign ids to any new ones).
        self._assign_ids(edited)

        self._flag_edited_elements(current, edited)
        edited.status = "therapist_reviewed"

        await self.artifact_repo.update_content(
            current_artifact["_id"], edited.model_dump()
        )
        return edited

    def _flag_edited_elements(
        self, current: CaseConceptualization, edited: CaseConceptualization
    ) -> None:
        """Mark ``edited_by_therapist=True`` on every changed addressable element.

        Matches elements by id; an element whose meaningful content differs from
        the current version (or which is new) is flagged. Already-flagged
        elements stay flagged.
        """
        current_by_id = {
            e.id: e for e in self._addressable_elements(current) if e.id
        }
        for element in self._addressable_elements(edited):
            prior = current_by_id.get(element.id)
            if prior is None:
                element.edited_by_therapist = True
                continue
            if self._element_changed(prior, element):
                element.edited_by_therapist = True

    @staticmethod
    def _element_changed(prior: Any, current: Any) -> bool:
        """True if two same-id elements differ in clinically meaningful content.

        Compares the element's serialized form excluding the ``edited_by_therapist``
        flag itself (so re-saving an unchanged element does not toggle it).
        """
        a = prior.model_dump(exclude={"edited_by_therapist"})
        b = current.model_dump(exclude={"edited_by_therapist"})
        return a != b

    # ── Core generation ────────────────────────────────────────

    async def _generate(self, client_id: str) -> Optional[CaseConceptualization]:
        """Generate a fresh formulation via LLM. Returns None when not applicable."""
        client = await self.client_repo.get_by_id(client_id, self.user_id)
        if not client:
            return None

        client_sessions = await self.session_repo.list_by_client(client_id, self.user_id)
        transcribed = [
            s for s in client_sessions if s.get("status") == TRANSCRIBED_STATUS
        ]
        if not transcribed:
            # No transcribed sessions -> nothing to formulate from yet.
            return None

        client_profile = self._build_client_profile(client)

        # Layered input — the whole clinical history, formatted compactly.
        notes = await self._fetch_clinical_notes(client_sessions)
        memories = await self._fetch_memories(client_id)
        transcripts = await self._fetch_recent_transcripts(client_sessions)

        rendered = prompt_manager.get(
            "case_conceptualization",
            client_profile=json.dumps(client_profile, default=str),
            notes=self._format_notes(notes),
            memories=self._format_memories(memories),
            transcripts=transcripts,
        )

        concept: CaseConceptualization = await self.llm.generate_structured(
            prompt="Generate the case conceptualization now.",
            schema=CaseConceptualization,
            system_prompt=rendered.text,
            temperature=rendered.temperature if rendered.temperature is not None else 0.2,
        )

        # Deterministic overlay — never trusted to the model.
        concept.version = await self._next_version(client_id)
        concept.status = "ai_draft"
        concept.disclaimer = DISCLAIMER
        concept.model_used = getattr(settings, "default_model", None)
        # Factual fields come from the Client profile, not the model (mirrors the
        # Pre-Session Brief guard).
        concept.diagnosis = client.get("diagnosis", []) or []
        concept.modality = client.get("treatment_modality")

        # Assign stable, service-controlled ids to every addressable element so
        # PATCH edits (slice 05) and revisions (slices 07-08) can target them.
        # Done BEFORE risk consolidation so risk can link to factor ids.
        self._assign_ids(concept)

        # Risk is consolidated deterministically and OVERWRITES whatever the model
        # produced — risk is never trusted to the LLM (slice 04).
        concept.risk = await self._consolidate_risk(client, notes, concept)

        return concept

    # ── Element identity (slice 05) ────────────────────────────

    @staticmethod
    def _addressable_elements(concept: CaseConceptualization) -> List[Any]:
        """Every Hypothesis-derived element, in a stable traversal order.

        The order is fixed so id assignment is deterministic across runs.
        """
        return [
            *concept.presenting_problems,
            *concept.five_ps.predisposing,
            *concept.five_ps.precipitating,
            *concept.five_ps.perpetuating,
            *concept.five_ps.protective,
            *concept.cognitive_model.core_beliefs,
            *concept.cognitive_model.intermediate_beliefs,
            *concept.cognitive_model.coping_strategies,
            *concept.cognitive_model.situations,
        ]

    def _assign_ids(self, concept: CaseConceptualization) -> None:
        """Assign a stable, unique id to any addressable element lacking one.

        Ids are positional (``cc-1``, ``cc-2``, …) over the fixed traversal
        order, so generation is deterministic; existing ids are preserved so the
        merge in slice 08 keeps targeting the same elements.
        """
        used = {
            e.id for e in self._addressable_elements(concept) if getattr(e, "id", None)
        }
        counter = 0
        for element in self._addressable_elements(concept):
            if getattr(element, "id", None):
                continue
            counter += 1
            new_id = f"cc-{counter}"
            while new_id in used:
                counter += 1
                new_id = f"cc-{counter}"
            element.id = new_id
            used.add(new_id)

    async def _next_version(self, client_id: str) -> int:
        """Next version integer = (newest stored version) + 1, starting at 1."""
        artifacts = await self.artifact_repo.get_by_client_and_type(
            client_id, ARTIFACT_TYPE
        )
        if not artifacts:
            return 1
        newest_content = artifacts[0].get("content", {}) or {}
        return int(newest_content.get("version", 0)) + 1

    # ── Persistence & versioning (KEEPS history) ───────────────

    async def _get_current(
        self, client_id: str
    ) -> Optional[CaseConceptualization]:
        """Return the newest stored formulation for this client, or None."""
        artifacts = await self.artifact_repo.get_by_client_and_type(
            client_id, ARTIFACT_TYPE
        )
        if not artifacts:
            return None
        content = artifacts[0].get("content", {})
        try:
            return CaseConceptualization.model_validate(content)
        except Exception:
            logger.warning(
                "Stored conceptualization for client %s is malformed", client_id
            )
            return None

    async def _persist_new_version(
        self, client_id: str, concept: CaseConceptualization, fingerprint: str
    ) -> None:
        """Create a new artifact version. Does NOT delete prior versions —
        version history matters for the revision/diff loop in later slices."""
        await self.artifact_repo.create(
            client_id=client_id,
            artifact_type=ARTIFACT_TYPE,
            content=concept.model_dump(),
            user_id=self.user_id,
            source_fingerprint=fingerprint,
        )

    # ── Staleness / fingerprint (reuses the brief's mechanism) ──

    async def _compute_session_fingerprint(self, client_id: str) -> str:
        """Stable hash of the client's session log.

        Changes whenever a session is added or its transcription state changes
        (status flip + ``updated_at`` bump), so the current formulation can be
        detected as stale in slice 06.
        """
        sessions = await self.session_repo.list_by_client(client_id, self.user_id)
        parts = sorted(
            f"{s.get('_id')}:{s.get('status')}:{s.get('updated_at')}"
            for s in sessions
        )
        raw = "|".join(parts)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    # ── Private helpers ────────────────────────────────────────

    def _build_client_profile(self, client: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "name": client.get("name"),
            "pronouns": client.get("pronouns"),
            "diagnosis": client.get("diagnosis", []),
            "treatment_modality": client.get("treatment_modality"),
            "medications": client.get("medications", []),
            "risk_flags": client.get("risk_flags", []),
            "gender": client.get("gender"),
        }

    # ── Layered-input fetchers (slice 02) ──────────────────────

    async def _fetch_clinical_notes(
        self, client_sessions: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """Collect the doc-gen ``documentation`` artifacts across a client's
        recent sessions. Each item is ``{session_id, session_date, content}``
        where ``content`` is the stored documentation payload.
        """
        notes: List[Dict[str, Any]] = []
        for session in client_sessions[:MAX_NOTE_SESSIONS]:
            sid = session.get("_id")
            if not sid:
                continue
            docs = await self.artifact_repo.get_by_session_and_type(
                sid, DOCUMENTATION_ARTIFACT_TYPE
            )
            if not docs:
                continue
            # Newest documentation for the session (repo sorts created_at desc).
            notes.append(
                {
                    "session_id": sid,
                    "session_date": str(session.get("session_date", ""))[:10],
                    "content": docs[0].get("content", {}) or {},
                }
            )
        return notes

    async def _fetch_recent_transcripts(
        self, client_sessions: List[Dict[str, Any]]
    ) -> str:
        """Format verbatim transcripts for the client's most recent transcribed
        sessions, bounded in count and length. Mirrors
        ``ClientChatService._fetch_recent_transcripts`` (sans source attribution).
        """
        blocks: List[str] = []
        included = 0
        for session in client_sessions:
            if included >= MAX_TRANSCRIPT_SESSIONS:
                break
            sid = session.get("_id")
            if not sid:
                continue
            transcription = await self.transcription_repo.get_by_session(sid)
            if not transcription or transcription.get("status") != "completed":
                continue

            text = self._format_transcript(transcription.get("transcript", []))
            if not text:
                continue
            if len(text) > MAX_CHARS_PER_TRANSCRIPT:
                text = text[:MAX_CHARS_PER_TRANSCRIPT] + "\n[... transcript truncated]"

            session_date = str(session.get("session_date", ""))[:10]
            blocks.append(
                f"--- Session {sid} on {session_date or 'unknown date'} ---\n{text}"
            )
            included += 1

        if not blocks:
            return "No session transcripts available for this client."
        return "\n\n".join(blocks)

    async def _fetch_memories(self, client_id: str) -> List[Dict[str, Any]]:
        """Longitudinal mem0 memories for the client. Guarded by the feature flag
        and never allowed to fail generation."""
        if not settings.mem0_enabled:
            return []
        try:
            from app.services.memory_service import MemoryService

            memory_service = MemoryService()
            return await memory_service.get_all(client_id, page=1, page_size=50)
        except Exception as e:
            logger.warning(
                "Failed to fetch memories for client %s: %s", client_id, e
            )
            return []

    # ── Risk consolidation (slice 04) ──────────────────────────

    async def _consolidate_risk(
        self,
        client: Dict[str, Any],
        notes: List[Dict[str, Any]],
        concept: CaseConceptualization,
    ) -> RiskFormulation:
        """Build the RiskFormulation deterministically from already-known signals.

        Unions two sources — never the LLM:
          1. Client-profile ``risk_flags`` (source="profile").
          2. Per-session doc-gen ``content["risk_flags"].risk_type``
             (source="session_risk_flag", with session_id + detail=explanation,
             and segment_id resolved from positional ``flagged_line_ids``).

        Labels are normalized to the RiskIndicatorType literals. When no
        indicators are found, ``understanding`` carries a not-a-risk-assessment
        statement that never implies safety and never carries a score/level.
        """
        indicators: List[RiskIndicator] = []
        seen: set[tuple] = set()

        # 1. Profile flags.
        for raw in client.get("risk_flags", []) or []:
            norm = _RISK_LABEL_MAP.get(str(raw).strip().lower())
            if norm and (norm, "profile", None) not in seen:
                seen.add((norm, "profile", None))
                indicators.append(RiskIndicator(type=norm, source="profile"))

        # 2. Per-session doc-gen risk flags.
        for note in notes:
            sid = note.get("session_id")
            risk = note.get("content", {}).get("risk_flags") or {}
            if not risk.get("risk_detected"):
                continue
            explanation = risk.get("explanation") or None
            segment_ids = await self._map_flagged_lines(
                sid, risk.get("flagged_line_ids", []) or []
            )
            primary_segment = segment_ids[0] if segment_ids else None
            for raw in risk.get("risk_type", []) or []:
                norm = _RISK_LABEL_MAP.get(str(raw).strip().lower())
                if not norm:
                    continue
                key = (norm, "session_risk_flag", sid)
                if key in seen:
                    continue
                seen.add(key)
                indicators.append(
                    RiskIndicator(
                        type=norm,
                        source="session_risk_flag",
                        session_id=sid,
                        detail=explanation,
                        segment_id=primary_segment,
                    )
                )

        if not indicators:
            return RiskFormulation(indicators=[], understanding=NO_RISK_STATEMENT)

        return RiskFormulation(
            indicators=indicators,
            understanding=self._risk_understanding(indicators, concept),
            linked_factor_ids=self._link_risk_factor_ids(concept),
        )

    async def _map_flagged_lines(
        self, session_id: Optional[str], flagged_line_ids: List[int]
    ) -> List[str]:
        """Map positional ``flagged_line_ids`` ints to transcript segment ids.

        ``flagged_line_ids`` are indices into the session's transcript list; the
        segment_id is ``transcript[i]["id"]`` when in range.
        """
        if not session_id or not flagged_line_ids:
            return []
        transcription = await self.transcription_repo.get_by_session(session_id)
        if not transcription:
            return []
        transcript = transcription.get("transcript", []) or []
        seg_ids: List[str] = []
        for i in flagged_line_ids:
            if isinstance(i, int) and 0 <= i < len(transcript):
                seg_id = transcript[i].get("id")
                if seg_id:
                    seg_ids.append(str(seg_id))
        return seg_ids

    @staticmethod
    def _risk_understanding(
        indicators: List[RiskIndicator], concept: CaseConceptualization
    ) -> str:
        """A short clinical-context line for the detected indicators.

        Names the indicator types and their context without any score/level.
        """
        labels = sorted({i.type for i in indicators})
        return (
            "Risk indicators identified in the available material: "
            + ", ".join(labels)
            + ". This is not a risk assessment; review the linked sources and "
            "apply your own clinical judgement."
        )

    @staticmethod
    def _link_risk_factor_ids(concept: CaseConceptualization) -> List[str]:
        """Link risk to the formulation factors that bear on it.

        Heuristic + deterministic: precipitants, maintenance cycles, and
        protective factors are the elements clinically relevant to risk; link
        their ids where present so the panel can show the *why*, not just a list.
        """
        ids: List[str] = []
        for factor in concept.five_ps.precipitating:
            if factor.id:
                ids.append(factor.id)
        for cycle in concept.five_ps.perpetuating:
            if cycle.id:
                ids.append(cycle.id)
        for factor in concept.five_ps.protective:
            if factor.id:
                ids.append(factor.id)
        return ids

    # ── Compact formatting for the prompt ──────────────────────

    @staticmethod
    def _format_transcript(transcript: List[Dict[str, Any]]) -> str:
        """Render transcript segments as ``[segment_id] SPEAKER: text`` lines so
        the model can cite a ``segment_id`` back into evidence."""
        lines = []
        for seg in transcript:
            seg_id = seg.get("id", "")
            speaker = seg.get("speaker", "UNKNOWN")
            text = seg.get("text", "")
            lines.append(f"[{seg_id}] {speaker}: {text}")
        return "\n".join(lines)

    def _format_notes(self, notes: List[Dict[str, Any]]) -> str:
        """Flatten doc-gen documentation artifacts into prompt-ready text."""
        if not notes:
            return "No clinical notes available yet."
        blocks: List[str] = []
        for note in notes:
            date = note.get("session_date") or "unknown date"
            fmt = note.get("content", {}).get("document_format", "Note")
            header = f"--- {fmt} note from session on {date} ---"
            section_lines: List[str] = []
            for section in note.get("content", {}).get("content", []) or []:
                section_name = section.get("section_name", "")
                texts = [
                    b.get("text", "")
                    for b in section.get("content_blocks", []) or []
                    if b.get("text")
                ]
                if texts:
                    section_lines.append(f"{section_name}: " + " ".join(texts))
            if section_lines:
                blocks.append(header + "\n" + "\n".join(section_lines))
        if not blocks:
            return "No clinical notes available yet."
        return "\n\n".join(blocks)

    def _format_memories(self, memories: List[Dict[str, Any]]) -> str:
        """Render mem0 memories as a numbered, dated list (mirrors the brief)."""
        if not memories:
            return "No memories available for this client."
        lines = []
        for i, mem in enumerate(memories, 1):
            text = mem.get("memory", mem.get("text", str(mem)))
            meta = mem.get("metadata", {}) or {}
            session_date = meta.get("session_date", "")
            date_str = f" (from session {session_date})" if session_date else ""
            lines.append(f"{i}. {text}{date_str}")
        return "\n".join(lines)

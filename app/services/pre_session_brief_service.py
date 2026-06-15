"""
Pre-Session Brief Service (PRD-5).

Generates a structured clinical brief for a returning client before a
therapy session begins. Pulls data from three sources:

1. Client profile (diagnosis, modality, risk_flags, medications)
2. mem0 memories (longitudinal facts extracted from past transcripts)
3. Last session's summary artifact (if one exists)

The brief is persisted as an artifact (artifact_type = "pre_session_brief")
and re-fetched on subsequent requests, so it is NOT re-generated on every page
visit. The cache is keyed to a fingerprint of the client's session log: the
brief is reused as long as the session log is unchanged, and automatically
regenerated the next time it is requested after a session is added or
(re-)transcribed. A manual `regenerate=True` always forces a fresh brief.
"""

import hashlib
import json
import logging
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.config import settings
from app.models.pre_session_brief import PreSessionBrief
from app.prompts import prompt_manager
from app.repositories.artifact_repository import ArtifactRepository
from app.repositories.client_repository import ClientRepository
from app.repositories.session_repository import SessionRepository
from app.services.llm.llm_factory import get_llm

logger = logging.getLogger(__name__)

ARTIFACT_TYPE = "pre_session_brief"


class PreSessionBriefService:
    """Orchestrates data collection and LLM generation for pre-session briefs."""

    def __init__(self, db: AsyncIOMotorDatabase, user_id: str):
        self.user_id = user_id
        self.client_repo = ClientRepository(db)
        self.session_repo = SessionRepository(db)
        self.artifact_repo = ArtifactRepository(db)
        self.llm = get_llm()

    async def get_or_generate(
        self, client_id: str, regenerate: bool = False
    ) -> Optional[PreSessionBrief]:
        """Return a cached brief or generate a new one.

        Args:
            client_id: The client to generate a brief for.
            regenerate: If True, ignore the cache and regenerate.

        Returns:
            PreSessionBrief or None if no client history exists.
        """
        # 0. Verify the client belongs to this therapist BEFORE touching the
        # cache — otherwise a cached brief could be returned for a client owned
        # by a different therapist.
        client = await self.client_repo.get_by_id(client_id, self.user_id)
        if not client:
            return None

        # Fingerprint of the current session log. A cached brief is only valid
        # while this is unchanged — i.e. until a new session is added or an
        # existing one is (re-)transcribed.
        fingerprint = await self._compute_session_fingerprint(client_id)

        # 1. Serve the cached brief, but only if it matches the current session
        #    log (unless an explicit regeneration was requested).
        if not regenerate:
            cached = await self._get_cached(client_id)
            if cached is not None:
                brief, cached_fingerprint = cached
                if cached_fingerprint == fingerprint:
                    return brief
                # Session log changed since the brief was generated — fall
                # through and regenerate so it reflects the new/transcribed
                # session.

        # 2. Generate a fresh brief
        brief = await self._generate(client_id)
        if brief is None:
            return None

        # 3. Persist the brief, tagged with the session-log fingerprint it was
        #    generated from, so the next request can tell whether it is stale.
        await self._persist(client_id, brief, fingerprint)

        return brief

    async def _compute_session_fingerprint(self, client_id: str) -> str:
        """Build a stable hash of the client's session log.

        The hash changes whenever a session is added or its transcription state
        changes — a completed transcription flips the session status to
        "transcribed" and bumps ``updated_at`` — so a cached brief is
        invalidated exactly when the data it was built from changes. Archived
        sessions are excluded (they don't feed the brief).
        """
        sessions = await self.session_repo.list_by_client(client_id, self.user_id)
        parts = sorted(
            f"{s.get('_id')}:{s.get('status')}:{s.get('updated_at')}"
            for s in sessions
        )
        raw = "|".join(parts)
        return hashlib.sha256(raw.encode("utf-8")).hexdigest()

    # ── Core generation ────────────────────────────────────────

    async def _generate(self, client_id: str) -> Optional[PreSessionBrief]:
        """Generate a fresh brief via LLM. Returns None when not applicable."""
        client = await self.client_repo.get_by_id(client_id, self.user_id)
        if not client:
            return None

        client_sessions = await self.session_repo.list_by_client(client_id, self.user_id)
        if len(client_sessions) < 1:
            return None

        client_profile = self._build_client_profile(client)
        memories = await self._fetch_memories(client_id)
        last_summary = await self._fetch_last_summary(client_id, client_sessions)
        previous_session = client_sessions[0] if client_sessions else None

        rendered = prompt_manager.get(
            "pre_session_brief",
            client_profile=json.dumps(client_profile, default=str),
            memories=self._format_memories(memories),
            last_session_summary=last_summary or "No previous summary available.",
        )

        brief: PreSessionBrief = await self.llm.generate_structured(
            prompt="Generate the pre-session brief now.",
            schema=PreSessionBrief,
            system_prompt=rendered.text,
            temperature=rendered.temperature,
        )

        # Overlay deterministic fields
        brief.client_name = client.get("name", "Unknown")
        if previous_session:
            if brief.last_session is None:
                from app.models.pre_session_brief import LastSessionInfo
                brief.last_session = LastSessionInfo()
            brief.last_session.date = str(previous_session.get("session_date", ""))[:10]
            days_ago = (datetime.utcnow() - previous_session.get("created_at", datetime.utcnow())).days
            brief.last_session.days_ago = days_ago

        if brief.treatment_context is None:
            from app.models.pre_session_brief import TreatmentContext
            brief.treatment_context = TreatmentContext()
        brief.treatment_context.modality = client.get("treatment_modality")
        brief.treatment_context.diagnosis = client.get("diagnosis", [])
        brief.treatment_context.session_count = len(client_sessions)

        profile_flags = client.get("risk_flags", [])
        if profile_flags:
            if brief.risk_history is None:
                from app.models.pre_session_brief import RiskHistory
                brief.risk_history = RiskHistory()
            existing = set(brief.risk_history.flags)
            for flag in profile_flags:
                existing.add(flag)
            brief.risk_history.flags = sorted(existing)

        return brief

    # ── Persistence ────────────────────────────────────────────

    async def _get_cached(
        self, client_id: str
    ) -> Optional[Tuple[PreSessionBrief, Optional[str]]]:
        """Return the stored brief and its source fingerprint, or None.

        The fingerprint is ``None`` for briefs persisted before fingerprinting
        existed; the caller treats that as a mismatch and regenerates once.
        """
        artifacts = await self.artifact_repo.get_by_client_and_type(
            client_id, ARTIFACT_TYPE
        )
        if not artifacts:
            return None
        artifact = artifacts[0]
        content = artifact.get("content", {})
        try:
            brief = PreSessionBrief.model_validate(content)
        except Exception:
            logger.warning("Cached brief for client %s is malformed, will regenerate", client_id)
            return None
        return brief, artifact.get("source_fingerprint")

    async def _persist(
        self, client_id: str, brief: PreSessionBrief, fingerprint: str
    ) -> None:
        """Store (or replace) the brief as an artifact, tagged with its
        source-data fingerprint."""
        # Delete any existing brief artifacts for this client
        existing = await self.artifact_repo.get_by_client_and_type(
            client_id, ARTIFACT_TYPE
        )
        for old in existing:
            await self.artifact_repo.delete(old["_id"])

        await self.artifact_repo.create(
            client_id=client_id,
            artifact_type=ARTIFACT_TYPE,
            content=brief.model_dump(),
            user_id=self.user_id,
            source_fingerprint=fingerprint,
        )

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

    async def _fetch_memories(self, client_id: str) -> List[Dict[str, Any]]:
        if not settings.mem0_enabled:
            return []
        try:
            from app.services.memory_service import MemoryService
            memory_service = MemoryService()
            return await memory_service.get_all(client_id, page=1, page_size=50)
        except Exception as e:
            logger.warning("Failed to fetch memories for client %s: %s", client_id, e)
            return []

    async def _fetch_last_summary(
        self, client_id: str, client_sessions: List[Dict[str, Any]]
    ) -> Optional[str]:
        session_ids = [s["_id"] for s in client_sessions]
        artifact = await self.artifact_repo.get_latest_by_client_and_type(
            session_ids, "summary"
        )
        if artifact and artifact.get("content"):
            content = artifact["content"]
            if isinstance(content, dict):
                return content.get("summary_text") or json.dumps(content, default=str)
            return str(content)
        return None

    def _format_memories(self, memories: List[Dict[str, Any]]) -> str:
        if not memories:
            return "No memories available for this client."
        lines = []
        for i, mem in enumerate(memories, 1):
            text = mem.get("memory", mem.get("text", str(mem)))
            meta = mem.get("metadata", {})
            session_date = meta.get("session_date", "")
            date_str = f" (from session {session_date})" if session_date else ""
            lines.append(f"{i}. {text}{date_str}")
        return "\n".join(lines)

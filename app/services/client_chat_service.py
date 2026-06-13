"""
Client Chat Service — RAG chat agent scoped to a single client.

Lets a psychologist ask free-form questions about a client ("How has his
sleep been?", "What homework did I assign last time?"). Answers are grounded
in three retrieved sources:

1. Client profile (diagnosis, modality, medications, risk_flags)
2. mem0 memories — semantic search using the psychologist's question
3. Recent session transcripts (most recent N sessions, truncated per session)

This is a standalone service (NOT an IAServiceFeature) because it is scoped
to a client across sessions, is conversational (multi-turn), and does not
persist artifacts.
"""

import json
import logging
from typing import Any, Dict, List, Optional, Tuple

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.config import settings
from app.models.client_chat import (
    ChatSourceSession,
    ClientChatResponse,
    ClientChatSources,
)
from app.prompts import prompt_manager
from app.repositories.artifact_repository import TranscriptionRepository
from app.repositories.client_repository import ClientRepository
from app.repositories.session_repository import SessionRepository
from app.schemas.chat import Message
from app.services.llm.llm_factory import get_llm

logger = logging.getLogger(__name__)

# Retrieval limits — Gemini Flash has a large context window, but transcripts
# can run long; cap how much raw transcript we inject per request.
MAX_MEMORIES = 10
MAX_TRANSCRIPT_SESSIONS = 3
MAX_CHARS_PER_TRANSCRIPT = 12_000


class ClientChatService:
    """Orchestrates retrieval and LLM generation for client Q&A chat."""

    def __init__(self, db: AsyncIOMotorDatabase, user_id: str):
        self.user_id = user_id
        self.client_repo = ClientRepository(db)
        self.session_repo = SessionRepository(db)
        self.transcription_repo = TranscriptionRepository(db)
        self.llm = get_llm()

    async def chat(
        self, client_id: str, messages: List[Message]
    ) -> ClientChatResponse:
        """Answer a psychologist's question about a client.

        Args:
            client_id: The client being discussed.
            messages: Full conversation history, oldest first. The last user
                message is used as the retrieval query.

        Returns:
            ClientChatResponse with the grounded answer and source provenance.

        Raises:
            ValueError: If the client does not exist or messages are invalid.
        """
        client = await self.client_repo.get_by_id(client_id, self.user_id)
        if not client:
            raise ValueError(f"Client with ID {client_id} not found")

        query = self._latest_user_message(messages)
        if not query:
            raise ValueError("The last message must be from the user")

        # ── Retrieval ──────────────────────────────────────────
        memories = await self._search_memories(client_id, query)
        transcripts_text, transcript_sessions = await self._fetch_recent_transcripts(
            client_id
        )

        # ── Generation ─────────────────────────────────────────
        rendered = prompt_manager.get(
            "client_chat",
            client_profile=json.dumps(
                self._build_client_profile(client), default=str
            ),
            memories=self._format_memories(memories),
            transcripts=transcripts_text,
        )

        answer = await self.llm.chat(messages=messages, system_prompt=rendered.text)

        return ClientChatResponse(
            answer=answer,
            sources=ClientChatSources(
                memories_used=len(memories),
                transcript_sessions=transcript_sessions,
            ),
        )

    # ── Retrieval helpers ──────────────────────────────────────

    async def _search_memories(
        self, client_id: str, query: str
    ) -> List[Dict[str, Any]]:
        """Semantic search of mem0 memories. Never fails the chat — returns []."""
        if not settings.mem0_enabled:
            return []
        try:
            from app.services.memory_service import MemoryService

            memory_service = MemoryService()
            return await memory_service.search(
                client_id=client_id, query=query, limit=MAX_MEMORIES
            )
        except Exception as e:
            logger.warning(
                "Memory search failed for client %s, continuing without memories: %s",
                client_id,
                e,
            )
            return []

    async def _fetch_recent_transcripts(
        self, client_id: str
    ) -> Tuple[str, List[ChatSourceSession]]:
        """Fetch transcripts for the client's most recent sessions.

        Returns the formatted transcript context block and the list of
        sessions actually included (for source attribution).
        """
        sessions = await self.session_repo.list_by_client(client_id, self.user_id)

        blocks: List[str] = []
        included: List[ChatSourceSession] = []
        for session in sessions:
            if len(included) >= MAX_TRANSCRIPT_SESSIONS:
                break
            transcription = await self.transcription_repo.get_by_session(
                session["_id"]
            )
            if not transcription or transcription.get("status") != "completed":
                continue

            text = self._format_transcript(transcription.get("transcript", []))
            if not text:
                continue
            if len(text) > MAX_CHARS_PER_TRANSCRIPT:
                text = text[:MAX_CHARS_PER_TRANSCRIPT] + "\n[... transcript truncated]"

            session_date = str(session.get("session_date", ""))[:10]
            blocks.append(f"--- Session on {session_date or 'unknown date'} ---\n{text}")
            included.append(
                ChatSourceSession(
                    session_id=session["_id"], session_date=session_date or None
                )
            )

        if not blocks:
            return "No session transcripts available for this client.", []
        return "\n\n".join(blocks), included

    # ── Formatting helpers ─────────────────────────────────────

    @staticmethod
    def _latest_user_message(messages: List[Message]) -> Optional[str]:
        if messages and messages[-1].role == "user":
            return messages[-1].content
        return None

    @staticmethod
    def _build_client_profile(client: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "name": client.get("name"),
            "pronouns": client.get("pronouns"),
            "gender": client.get("gender"),
            "diagnosis": client.get("diagnosis", []),
            "treatment_modality": client.get("treatment_modality"),
            "medications": client.get("medications", []),
            "risk_flags": client.get("risk_flags", []),
            "intake_notes": client.get("intake_notes"),
        }

    @staticmethod
    def _format_memories(memories: List[Dict[str, Any]]) -> str:
        if not memories:
            return "No memories available for this client."
        lines = []
        for i, mem in enumerate(memories, 1):
            text = mem.get("memory", mem.get("text", str(mem)))
            meta = mem.get("metadata") or {}
            session_date = meta.get("session_date", "")
            date_str = f" (from session {session_date})" if session_date else ""
            lines.append(f"{i}. {text}{date_str}")
        return "\n".join(lines)

    @staticmethod
    def _format_transcript(transcript: List[Dict[str, Any]]) -> str:
        lines = []
        for segment in transcript:
            speaker = segment.get("speaker", "Unknown")
            text = segment.get("text", "")
            if text:
                lines.append(f"{speaker}: {text}")
        return "\n".join(lines)

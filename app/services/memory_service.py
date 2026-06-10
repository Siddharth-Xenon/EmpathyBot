"""
Memory Service — wraps mem0 AsyncMemoryClient for longitudinal client memory.

Stores clinically relevant facts extracted from therapy transcripts in mem0's
vector memory, scoped per client (user_id = client_id). This enables
cross-session knowledge retrieval for psychologists.

This is a standalone service (NOT an IAServiceFeature) because:
- Data lives in mem0, not MongoDB artifacts collection
- Scoped to clients (cross-session), not individual sessions
- Runs automatically after transcription, not via run-feature endpoint
"""

import logging
from typing import Any, Dict, List, Optional

from mem0 import AsyncMemoryClient

from app.config import settings
from app.models.transcription import TranscriptSegment

logger = logging.getLogger(__name__)

# Custom instructions for therapy-specific memory extraction
THERAPY_MEMORY_INSTRUCTIONS = """
Extract clinically relevant facts from therapy session transcripts:
- Client biographical facts (family members, occupation, living situation, relationships)
- Diagnoses, symptoms, and severity changes
- Medications (name, dosage, changes, side effects)
- Treatment goals, progress, and homework assignments
- Risk factors (suicidal ideation, self-harm, abuse disclosures)
- Key emotional themes and triggers

Do NOT extract:
- Session logistics (scheduling, payment, insurance)
- Greetings, small talk, filler conversation
- Therapist's own reflections or countertransference notes
"""

# Singleton instance — lazily initialized
_memory_client: Optional[AsyncMemoryClient] = None


def _get_client() -> AsyncMemoryClient:
    """Lazily initialize the mem0 AsyncMemoryClient singleton."""
    global _memory_client
    if _memory_client is None:
        if not settings.mem0_api_key:
            raise RuntimeError(
                "MEM0_API_KEY is not set. Cannot initialize MemoryService."
            )
        _memory_client = AsyncMemoryClient(api_key=settings.mem0_api_key)
    return _memory_client


class MemoryService:
    """
    Wraps mem0 AsyncMemoryClient to manage per-client therapy memories.

    All memories are scoped by user_id = client_id in mem0.
    Graph memory is disabled (deferred to a future phase).
    """

    def __init__(self) -> None:
        self.client = _get_client()

    async def add_from_transcript(
        self,
        client_id: str,
        transcript: List["TranscriptSegment"],
        session_id: str,
        session_date: str,
    ) -> Dict[str, Any]:
        """
        Extract and store memories from a therapy transcript.

        Formats transcript segments into messages for mem0's add() call,
        with therapy-specific custom instructions and session metadata.

        Args:
            client_id: The client this transcript belongs to (becomes user_id in mem0).
            transcript: List of TranscriptSegment models.
            session_id: ID of the session this transcript came from (stored as metadata).
            session_date: Date of the session (stored as metadata).

        Returns:
            The raw response from mem0's add() call.
        """
        # Format transcript segments as messages for mem0
        messages = [
            {
                "role": "user",
                "content": f"{segment.speaker}: {segment.text}",
            }
            for segment in transcript
            if segment.text
        ]

        if not messages:
            logger.info(
                "No transcript content to extract memories from for client %s",
                client_id,
            )
            return {"results": []}

        result = await self.client.add(
            messages=messages,
            user_id=client_id,
            metadata={"client_id": client_id, "session_id": session_id, "session_date": session_date},
            includes=THERAPY_MEMORY_INSTRUCTIONS,
            enable_graph=False,
        )

        logger.info(
            "Extracted memories for client %s from session %s",
            client_id,
            session_id,
        )
        return result

    async def search(
        self,
        client_id: str,
        query: str,
        limit: int = 10,
    ) -> List[Dict[str, Any]]:
        """
        Semantic search across a client's memories.

        Args:
            client_id: The client whose memories to search.
            query: Natural language search query.
            limit: Maximum number of results to return.

        Returns:
            List of matching memory dicts with relevance scores.
        """
        results = await self.client.search(
            query=query,
            filters={"AND": [{"user_id": client_id}]},
            limit=limit,
        )
        return results.get("results", results) if isinstance(results, dict) else results

    async def get_all(
        self,
        client_id: str,
        page: int = 1,
        page_size: int = 50,
    ) -> List[Dict[str, Any]]:
        """
        List all memories for a client with pagination.

        Args:
            client_id: The client whose memories to list.
            page: Page number (1-indexed).
            page_size: Number of memories per page.

        Returns:
            List of memory dicts for the client.
        """
        results = await self.client.get_all(
            filters={"AND": [{"user_id": client_id}]},
            page=page,
            page_size=page_size,
        )
        return results.get("results", results) if isinstance(results, dict) else results

    async def update_memory(self, memory_id: str, text: str) -> Dict[str, Any]:
        """
        Overwrite a memory's text with a therapist-provided correction.

        The memory keeps its ID and session provenance metadata, and is
        flagged with edited_by_therapist so the UI can distinguish human
        corrections from mem0's own automatic consolidation (which also
        bumps updated_at).

        Args:
            memory_id: The mem0-assigned memory ID.
            text: The corrected memory text.

        Returns:
            The updated memory from mem0.
        """
        existing = await self.client.get(memory_id=memory_id)
        metadata = dict(existing.get("metadata") or {})
        metadata["edited_by_therapist"] = True

        result = await self.client.update(
            memory_id=memory_id, text=text, metadata=metadata
        )
        logger.info("Updated memory %s", memory_id)
        return result

    async def delete_memory(self, memory_id: str) -> Dict[str, Any]:
        """
        Delete a single memory by its mem0 ID.

        Args:
            memory_id: The mem0-assigned memory ID.

        Returns:
            Confirmation from mem0.
        """
        result = await self.client.delete(memory_id=memory_id)
        logger.info("Deleted memory %s", memory_id)
        return result

    async def delete_all_for_client(self, client_id: str) -> Dict[str, Any]:
        """
        Delete all memories for a client. Used during client deletion cascade.

        Args:
            client_id: The client whose memories should be purged.

        Returns:
            Confirmation from mem0.
        """
        result = await self.client.delete_all(user_id=client_id)
        logger.info("Deleted all memories for client %s", client_id)
        return result

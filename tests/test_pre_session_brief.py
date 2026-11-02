"""Unit tests for PreSessionBriefService caching / invalidation (bug fix).

The brief must be persisted (not regenerated on every page visit) AND must be
regenerated the next time it is requested after a new session is added or an
existing session is (re-)transcribed.

These tests mock the repositories and the LLM-backed ``_generate`` so they run
with no MongoDB, no Gemini, and no mem0 network calls — they verify only the
cache-keying / invalidation logic that this fix introduces.
"""

from datetime import datetime
from unittest.mock import AsyncMock

import pytest

from app.models.pre_session_brief import PreSessionBrief
from app.services.pre_session_brief_service import (
    ARTIFACT_TYPE,
    PreSessionBriefService,
)


class _FakeArtifactRepo:
    """In-memory stand-in for ArtifactRepository (brief artifacts only)."""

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

    async def create(
        self,
        artifact_type: str,
        content: dict,
        session_id: str | None = None,
        client_id: str | None = None,
        user_id: str | None = None,
        status: str = "completed",
        source_fingerprint: str | None = None,
    ) -> str:
        self._seq += 1
        doc = {
            "_id": f"art{self._seq}",
            "_seq": self._seq,
            "artifact_type": artifact_type,
            "content": content,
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


class _FakeSessionRepo:
    """Stand-in for SessionRepository — returns a caller-controlled list."""

    def __init__(self, sessions: list[dict]):
        self.sessions = sessions

    async def list_by_client(
        self, client_id: str, limit: int = 50, include_archived: bool = False
    ):
        return list(self.sessions)


class _FakeClientRepo:
    """Stand-in for ClientRepository — get_or_generate does an ownership check."""

    def __init__(self, client: dict | None = None):
        # Default: client exists and is owned by the test user.
        self._client = client if client is not None else {"_id": "c1", "name": "Owned"}

    async def get_by_id(self, client_id: str, user_id: str):
        return self._client


def _make_service(sessions: list[dict]) -> PreSessionBriefService:
    """Build a service with fake repos and a stubbed (LLM-free) generator."""
    service = object.__new__(PreSessionBriefService)  # bypass __init__ (no db/LLM)
    service.user_id = "u1"  # __init__ normally sets this; _compute_session_fingerprint reads it
    service.session_repo = _FakeSessionRepo(sessions)
    service.artifact_repo = _FakeArtifactRepo()
    service.client_repo = _FakeClientRepo()  # ownership check in get_or_generate
    service.llm = None
    # Each generated brief is distinct so we can prove which one is served.
    service._generate = AsyncMock(
        side_effect=lambda _cid: PreSessionBrief(
            client_name=f"Gen{service._generate.call_count}"
        )
    )
    return service


def _session(sid: str, status: str, updated: datetime) -> dict:
    return {"_id": sid, "status": status, "updated_at": updated}


@pytest.mark.asyncio
async def test_brief_is_cached_when_session_log_unchanged():
    """Visiting the page repeatedly must NOT regenerate the brief."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions)

    first = await service.get_or_generate("c1")
    assert first is not None
    assert service._generate.call_count == 1

    # Two more visits, session log unchanged → served from cache.
    second = await service.get_or_generate("c1")
    third = await service.get_or_generate("c1")
    assert service._generate.call_count == 1
    assert second.client_name == first.client_name == third.client_name


@pytest.mark.asyncio
async def test_adding_a_new_transcribed_session_regenerates_brief():
    """Adding + transcribing a new session must update the brief."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions)

    await service.get_or_generate("c1")
    assert service._generate.call_count == 1

    # New session is added and transcribed.
    sessions.append(_session("s2", "transcribed", datetime(2026, 2, 1)))
    refreshed = await service.get_or_generate("c1")
    assert service._generate.call_count == 2  # regenerated
    assert refreshed.client_name == "Gen2"  # the newer brief is served

    # And it caches again at the new state.
    await service.get_or_generate("c1")
    assert service._generate.call_count == 2


@pytest.mark.asyncio
async def test_transcribing_existing_session_invalidates_brief():
    """A session moving from audio_uploaded -> transcribed must invalidate."""
    sessions = [_session("s1", "audio_uploaded", datetime(2026, 1, 1))]
    service = _make_service(sessions)

    await service.get_or_generate("c1")
    assert service._generate.call_count == 1

    # Transcription completes: status flips and updated_at is bumped.
    sessions[0] = _session("s1", "transcribed", datetime(2026, 1, 1, 0, 5))
    await service.get_or_generate("c1")
    assert service._generate.call_count == 2


@pytest.mark.asyncio
async def test_explicit_regenerate_always_generates():
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions)

    await service.get_or_generate("c1")
    assert service._generate.call_count == 1

    await service.get_or_generate("c1", regenerate=True)
    assert service._generate.call_count == 2


@pytest.mark.asyncio
async def test_fingerprint_is_order_independent():
    a = _session("s1", "transcribed", datetime(2026, 1, 1))
    b = _session("s2", "transcribed", datetime(2026, 2, 1))
    fp1 = await _make_service([a, b])._compute_session_fingerprint("c1")
    fp2 = await _make_service([b, a])._compute_session_fingerprint("c1")
    assert fp1 == fp2


@pytest.mark.asyncio
async def test_legacy_cache_without_fingerprint_regenerates_once():
    """Briefs stored before fingerprinting (no source_fingerprint) regenerate once."""
    sessions = [_session("s1", "transcribed", datetime(2026, 1, 1))]
    service = _make_service(sessions)

    # Seed a legacy artifact: persisted brief with no fingerprint tag.
    await service.artifact_repo.create(
        client_id="c1",
        artifact_type=ARTIFACT_TYPE,
        content=PreSessionBrief(client_name="Legacy").model_dump(),
    )

    # First request can't trust the un-fingerprinted cache → regenerates.
    await service.get_or_generate("c1")
    assert service._generate.call_count == 1

    # Now it's stored with a fingerprint → subsequent visits are cached.
    await service.get_or_generate("c1")
    assert service._generate.call_count == 1

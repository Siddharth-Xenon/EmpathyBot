"""HTTP-seam tests for the Case Conceptualization endpoints.

These run against the real ``empathy_test`` Mongo (pinned by conftest) with auth
auto-overridden to ``TEST_USER``. Only the LLM is faked: ``get_llm`` is
monkeypatched in the service module to return a ``FakeLLM`` that emits a canned
``CaseConceptualization``, so the real route -> service -> overlay -> persistence
-> retrieval path runs end to end.

Sessions have no API path to "transcribed", so the test setup flips a session's
status via ``SessionRepository.update_status`` directly (a documented exception
to the create-via-API rule — see AGENT-CONTEXT.md).
"""

from typing import List, Optional, Type

import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from pydantic import BaseModel

from app.database import get_database
from app.main import app
from app.models.case_conceptualization import (
    BeliefNode,
    CaseConceptualization,
    CognitiveModel,
    FivePs,
    Hypothesis,
    MaintenanceCycle,
    SituationLink,
)
from app.repositories.session_repository import SessionRepository
from app.schemas.chat import Message
from app.services.llm.base_llm import BaseLLM


@pytest.fixture(autouse=True)
def disable_external_memories(monkeypatch):
    """Exercise the real database without contacting the external memory service."""
    monkeypatch.setattr("app.config.settings.mem0_enabled", False)


@pytest_asyncio.fixture
async def async_client():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


class FakeLLM(BaseLLM):
    """Returns canned structured payloads; real assembly/overlay/persist run.

    Schema-aware: ``by_schema`` maps a schema class to its payload so one fake
    can serve both the generation and revision-proposal calls.
    """

    def __init__(self, structured=None, by_schema: Optional[dict] = None):
        self._structured = structured
        self._by_schema = by_schema or {}

    async def chat(self, messages: List[Message], system_prompt: str) -> str:  # pragma: no cover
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


def _canned_concept() -> CaseConceptualization:
    return CaseConceptualization(
        presenting_problems=[Hypothesis(text="Recurrent anxiety in social settings")]
    )


def _patch_llm(monkeypatch, structured=None, revisions=None):
    structured = structured if structured is not None else _canned_concept()
    by_schema = {}
    if revisions is not None:
        from app.models.case_conceptualization import ProposedRevisionSet

        by_schema[ProposedRevisionSet] = revisions
    monkeypatch.setattr(
        "app.services.case_conceptualization_service.get_llm",
        lambda *a, **k: FakeLLM(structured, by_schema),
    )


async def _make_transcribed_client(async_client: AsyncClient) -> tuple[str, str]:
    """Create a client + session via API, then mark the session transcribed.

    Returns (client_id, session_id).
    """
    client_resp = await async_client.post(
        "/clients/", json={"name": "Conceptualization Tester", "phone": "555-3131"}
    )
    assert client_resp.status_code == 201, client_resp.text
    client_id = client_resp.json()["id"]

    session_resp = await async_client.post(
        "/sessions/", json={"client_id": client_id, "notes": "Intake"}
    )
    assert session_resp.status_code == 200, session_resp.text
    session_id = session_resp.json()["session"]["_id"]

    # No API path sets transcription status — flip it directly (documented).
    db = await get_database()
    ok = await SessionRepository(db).update_status(session_id, "transcribed")
    assert ok
    return client_id, session_id


@pytest.mark.asyncio
async def test_generate_persists_and_refetch_returns_draft(async_client, monkeypatch):
    """POST generates+persists a v1; GET refetches it with disclaimer + ai_draft."""
    _patch_llm(monkeypatch)
    client_id, _ = await _make_transcribed_client(async_client)

    # Generate (v1).
    post = await async_client.post(f"/clients/{client_id}/conceptualization")
    assert post.status_code == 200, post.text
    body = post.json()
    assert body["status"] == "success"
    concept = body["conceptualization"]
    assert concept["version"] == 1
    assert concept["status"] == "ai_draft"
    assert "AI-drafted hypothesis" in concept["disclaimer"]
    assert concept["presenting_problems"][0]["text"] == (
        "Recurrent anxiety in social settings"
    )

    # Refetch via GET — same persisted formulation.
    get = await async_client.get(f"/clients/{client_id}/conceptualization")
    assert get.status_code == 200, get.text
    refetched = get.json()["conceptualization"]
    assert refetched["version"] == 1
    assert refetched["status"] == "ai_draft"
    assert refetched["presenting_problems"][0]["text"] == (
        "Recurrent anxiety in social settings"
    )


@pytest.mark.asyncio
async def test_get_returns_204_when_no_transcribed_sessions(async_client, monkeypatch):
    """A client with no transcribed sessions yields 204 on GET (empty state)."""
    _patch_llm(monkeypatch)

    client_resp = await async_client.post(
        "/clients/", json={"name": "No Transcript Yet", "phone": "555-0000"}
    )
    assert client_resp.status_code == 201
    client_id = client_resp.json()["id"]
    # A session exists but is NOT transcribed.
    session_resp = await async_client.post(
        "/sessions/", json={"client_id": client_id, "notes": "Created only"}
    )
    assert session_resp.status_code == 200

    get = await async_client.get(f"/clients/{client_id}/conceptualization")
    assert get.status_code == 204
    assert get.content in (b"", b"null")


@pytest.mark.asyncio
@pytest.mark.real_auth
async def test_conceptualization_isolated_between_therapists(async_client, monkeypatch):
    """Therapist B cannot read or generate Therapist A's conceptualization."""
    import uuid

    _patch_llm(monkeypatch)

    def _email() -> str:
        return f"therapist-{uuid.uuid4().hex[:12]}@example.com"

    a = (
        await async_client.post(
            "/auth/register",
            json={"name": "A", "email": _email(), "password": "password123"},
        )
    ).json()
    a_headers = {"Authorization": f"Bearer {a['access_token']}"}
    b = (
        await async_client.post(
            "/auth/register",
            json={"name": "B", "email": _email(), "password": "password123"},
        )
    ).json()
    b_headers = {"Authorization": f"Bearer {b['access_token']}"}

    # A creates a client + transcribed session and generates a formulation.
    a_client = await async_client.post(
        "/clients/", json={"name": "A's Patient", "phone": "555-2222"},
        headers=a_headers,
    )
    assert a_client.status_code == 201
    a_client_id = a_client.json()["id"]

    a_session = await async_client.post(
        "/sessions/", json={"client_id": a_client_id, "notes": "A intake"},
        headers=a_headers,
    )
    assert a_session.status_code == 200
    a_session_id = a_session.json()["session"]["_id"]

    # Flip A's session to transcribed directly (no API path); scope by A's user_id.
    a_user_id = a["user"]["id"]
    db = await get_database()
    assert await SessionRepository(db).update_status(a_session_id, "transcribed")

    a_gen = await async_client.post(
        f"/clients/{a_client_id}/conceptualization", headers=a_headers
    )
    assert a_gen.status_code == 200, a_gen.text

    # B cannot read A's formulation -> 404 (not 204, not 200).
    b_get = await async_client.get(
        f"/clients/{a_client_id}/conceptualization", headers=b_headers
    )
    assert b_get.status_code == 404

    # B cannot generate against A's client -> 404.
    b_post = await async_client.post(
        f"/clients/{a_client_id}/conceptualization", headers=b_headers
    )
    assert b_post.status_code == 404

    # A still gets a 200 with their formulation.
    a_get = await async_client.get(
        f"/clients/{a_client_id}/conceptualization", headers=a_headers
    )
    assert a_get.status_code == 200
    assert a_get.json()["conceptualization"]["version"] >= 1


def _full_concept() -> CaseConceptualization:
    """A fully-populated Beck CCD + 5 Ps payload for round-trip testing."""
    return CaseConceptualization(
        presenting_problems=[Hypothesis(text="Avoidance of social situations")],
        five_ps=FivePs(
            predisposing=[Hypothesis(text="Early critical environment")],
            precipitating=[Hypothesis(text="Job loss six months ago")],
            perpetuating=[
                MaintenanceCycle(
                    text="Avoidance loop",
                    name="Social avoidance cycle",
                    steps=["Anticipate judgement", "Avoid", "Relief"],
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


@pytest.mark.asyncio
async def test_full_payload_roundtrips_through_post_and_get(async_client, monkeypatch):
    """Every CCD section survives generation, persistence, and GET."""
    _patch_llm(monkeypatch, _full_concept())
    client_id, _ = await _make_transcribed_client(async_client)

    post = await async_client.post(f"/clients/{client_id}/conceptualization")
    assert post.status_code == 200, post.text

    get = await async_client.get(f"/clients/{client_id}/conceptualization")
    assert get.status_code == 200, get.text
    concept = get.json()["conceptualization"]

    assert concept["presenting_problems"][0]["text"] == "Avoidance of social situations"
    assert concept["five_ps"]["predisposing"][0]["text"] == "Early critical environment"
    assert concept["five_ps"]["perpetuating"][0]["name"] == "Social avoidance cycle"
    assert concept["five_ps"]["protective"][0]["text"] == "Supportive sibling"
    assert concept["cognitive_model"]["core_beliefs"][0]["text"] == "I am unlikeable"
    assert concept["cognitive_model"]["situations"][0]["automatic_thought"] == (
        "They'll think I'm stupid"
    )


@pytest.mark.asyncio
async def test_patch_saves_edit_flips_status_and_roundtrips(async_client, monkeypatch):
    """PATCH persists a therapist edit; GET returns it as therapist_reviewed."""
    _patch_llm(monkeypatch)
    client_id, _ = await _make_transcribed_client(async_client)

    post = await async_client.post(f"/clients/{client_id}/conceptualization")
    assert post.status_code == 200, post.text
    concept = post.json()["conceptualization"]
    assert concept["status"] == "ai_draft"

    # Therapist rewrites the first presenting problem.
    concept["presenting_problems"][0]["text"] = "Therapist-corrected problem"
    patch = await async_client.patch(
        f"/clients/{client_id}/conceptualization",
        json={"conceptualization": concept},
    )
    assert patch.status_code == 200, patch.text
    saved = patch.json()["conceptualization"]
    assert saved["status"] == "therapist_reviewed"
    assert saved["presenting_problems"][0]["edited_by_therapist"] is True

    # GET returns the edited, reviewed formulation.
    get = await async_client.get(f"/clients/{client_id}/conceptualization")
    assert get.status_code == 200
    refetched = get.json()["conceptualization"]
    assert refetched["status"] == "therapist_reviewed"
    assert refetched["presenting_problems"][0]["text"] == "Therapist-corrected problem"


@pytest.mark.asyncio
async def test_patch_unowned_client_returns_404(async_client, monkeypatch):
    """PATCH against a non-existent/unowned client is a 404."""
    _patch_llm(monkeypatch)
    body = {"conceptualization": CaseConceptualization(
        presenting_problems=[Hypothesis(text="x")]
    ).model_dump(mode="json")}
    patch = await async_client.patch(
        "/clients/64b7f9c2e4b0a1a2b3c4d5e6/conceptualization", json=body
    )
    assert patch.status_code == 404


@pytest.mark.asyncio
async def test_get_reports_not_stale_then_stale(async_client, monkeypatch):
    """GET reports stale=False right after generation, True after a new session."""
    _patch_llm(monkeypatch)
    client_id, _ = await _make_transcribed_client(async_client)

    await async_client.post(f"/clients/{client_id}/conceptualization")
    get = await async_client.get(f"/clients/{client_id}/conceptualization")
    assert get.status_code == 200, get.text
    body = get.json()
    assert body["stale"] is False
    assert body["version"] == 1

    # Add + transcribe a second session -> session log changes -> stale.
    s2 = await async_client.post(
        "/sessions/", json={"client_id": client_id, "notes": "Second"}
    )
    s2_id = s2.json()["session"]["_id"]
    db = await get_database()
    await SessionRepository(db).update_status(s2_id, "transcribed")

    get2 = await async_client.get(f"/clients/{client_id}/conceptualization")
    assert get2.status_code == 200
    assert get2.json()["stale"] is True


@pytest.mark.asyncio
async def test_refresh_proposes_revisions_without_overwriting(async_client, monkeypatch):
    """POST on an existing formulation returns revisions and leaves it intact."""
    from app.models.case_conceptualization import (
        ProposedRevision,
        ProposedRevisionSet,
    )

    proposed = ProposedRevisionSet(
        revisions=[
            ProposedRevision(
                target_id="cc-1",
                change_type="modify",
                text="Refined: anxiety primarily in evaluative settings.",
                rationale="New session clarified the trigger.",
            )
        ]
    )
    _patch_llm(monkeypatch, revisions=proposed)
    client_id, _ = await _make_transcribed_client(async_client)

    # First POST generates v1.
    first = await async_client.post(f"/clients/{client_id}/conceptualization")
    assert first.status_code == 200, first.text
    assert "conceptualization" in first.json()
    stored_v1 = first.json()["conceptualization"]

    # Second POST (no force) PROPOSES revisions, does not overwrite.
    refresh = await async_client.post(f"/clients/{client_id}/conceptualization")
    assert refresh.status_code == 200, refresh.text
    body = refresh.json()
    assert "revisions" in body
    assert "conceptualization" not in body
    assert body["based_on_version"] == 1
    assert body["revisions"][0]["change_type"] == "modify"

    # GET still returns the unchanged v1 (still ai_draft, same problem text, no
    # new version). Byte-for-byte invariance is proven at the service seam; here
    # we confirm the proposal step did not mutate the stored formulation.
    get = await async_client.get(f"/clients/{client_id}/conceptualization")
    current = get.json()["conceptualization"]
    assert current["version"] == 1
    assert current["status"] == "ai_draft"
    assert current["presenting_problems"][0]["text"] == (
        stored_v1["presenting_problems"][0]["text"]
    )


@pytest.mark.asyncio
async def test_force_regenerates_new_version(async_client, monkeypatch):
    """POST ?force=true regenerates a new version even when one exists."""
    _patch_llm(monkeypatch)
    client_id, _ = await _make_transcribed_client(async_client)

    await async_client.post(f"/clients/{client_id}/conceptualization")
    forced = await async_client.post(
        f"/clients/{client_id}/conceptualization?force=true"
    )
    assert forced.status_code == 200, forced.text
    body = forced.json()
    assert "conceptualization" in body
    assert body["conceptualization"]["version"] == 2


@pytest.mark.asyncio
async def test_apply_revisions_creates_v2_and_versions_lists_history(
    async_client, monkeypatch
):
    """Accepted revisions create v2; /versions lists both newest-first."""
    _patch_llm(monkeypatch)
    client_id, _ = await _make_transcribed_client(async_client)

    gen = await async_client.post(f"/clients/{client_id}/conceptualization")
    v1 = gen.json()["conceptualization"]
    target_id = v1["presenting_problems"][0]["id"]
    assert target_id  # ids assigned at generation

    accepted = {
        "target_id": target_id,
        "change_type": "modify",
        "text": "Merged refinement",
        "status": "accepted",
    }
    rejected = {
        "target_id": "new",
        "target_section": "five_ps.precipitating",
        "change_type": "add",
        "text": "Should be dropped",
        "status": "rejected",
    }
    apply = await async_client.post(
        f"/clients/{client_id}/conceptualization/revisions",
        json={"revisions": [accepted, rejected]},
    )
    assert apply.status_code == 200, apply.text
    body = apply.json()
    assert body["version"] == 2
    assert body["conceptualization"]["presenting_problems"][0]["text"] == (
        "Merged refinement"
    )
    # Rejected revision did not enter the new version.
    assert all(
        "dropped" not in h["text"]
        for h in body["conceptualization"]["five_ps"]["precipitating"]
    )

    # /versions lists both, newest-first; v1 retained.
    versions = await async_client.get(
        f"/clients/{client_id}/conceptualization/versions"
    )
    assert versions.status_code == 200
    vlist = versions.json()["versions"]
    assert [v["version"] for v in vlist] == [2, 1]
    assert vlist[1]["presenting_problems"][0]["text"] == (
        "Recurrent anxiety in social settings"
    )


@pytest.mark.asyncio
@pytest.mark.real_auth
async def test_revisions_and_versions_isolated_between_therapists(
    async_client, monkeypatch
):
    """Therapist B gets 404 on A's revisions/versions routes."""
    import uuid

    _patch_llm(monkeypatch)

    def _email() -> str:
        return f"therapist-{uuid.uuid4().hex[:12]}@example.com"

    a = (
        await async_client.post(
            "/auth/register",
            json={"name": "A", "email": _email(), "password": "password123"},
        )
    ).json()
    a_headers = {"Authorization": f"Bearer {a['access_token']}"}
    b = (
        await async_client.post(
            "/auth/register",
            json={"name": "B", "email": _email(), "password": "password123"},
        )
    ).json()
    b_headers = {"Authorization": f"Bearer {b['access_token']}"}

    a_client = await async_client.post(
        "/clients/", json={"name": "A's Patient", "phone": "555-7777"},
        headers=a_headers,
    )
    a_client_id = a_client.json()["id"]
    a_session = await async_client.post(
        "/sessions/", json={"client_id": a_client_id, "notes": "intake"},
        headers=a_headers,
    )
    a_session_id = a_session.json()["session"]["_id"]
    db = await get_database()
    await SessionRepository(db).update_status(a_session_id, "transcribed")
    a_gen = await async_client.post(
        f"/clients/{a_client_id}/conceptualization", headers=a_headers
    )
    assert a_gen.status_code == 200

    # B cannot list A's versions.
    b_versions = await async_client.get(
        f"/clients/{a_client_id}/conceptualization/versions", headers=b_headers
    )
    assert b_versions.status_code == 404

    # B cannot apply revisions to A's formulation.
    b_apply = await async_client.post(
        f"/clients/{a_client_id}/conceptualization/revisions",
        json={"revisions": []},
        headers=b_headers,
    )
    assert b_apply.status_code == 404

    # A can list versions.
    a_versions = await async_client.get(
        f"/clients/{a_client_id}/conceptualization/versions", headers=a_headers
    )
    assert a_versions.status_code == 200
    assert len(a_versions.json()["versions"]) >= 1

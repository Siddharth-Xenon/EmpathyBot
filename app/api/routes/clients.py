import logging
from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.config import settings
from app.database import get_database
from app.models.case_conceptualization import (
    ApplyRevisionsRequest,
    ConceptualizationEditRequest,
)
from app.models.client import ClientCreate, ClientResponse, ClientUpdate
from app.models.client_chat import ClientChatRequest, ClientChatResponse
from app.models.memory import (
    MemoryResponse,
    MemorySearchResponse,
    MemoryUpdateRequest,
)
from app.services.client_service import ClientService
from app.api.dependencies import get_client_service, get_current_user_id

logger = logging.getLogger(__name__)

router = APIRouter()


@router.post(
    "/",
    status_code=status.HTTP_201_CREATED,
    response_model=ClientResponse,
    summary="Create a new client",
    description="Creates a new therapy client profile with contact and identifying information."
)
async def create_client(
    data: ClientCreate,
    service: ClientService = Depends(get_client_service)
):
    """
    Create a new client record.

    **Required fields:**
    - `name`: Full name of the client
    - `phone`: Primary contact number

    **Optional fields:**
    - `email`: Contact email address
    - `date_of_birth`: Client's birth date (YYYY-MM-DD)
    """
    try:
        return await service.create_client(data)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create client: {str(e)}"
        )


@router.get(
    "/",
    response_model=List[ClientResponse],
    summary="List all clients",
    description="Returns a paginated list of all active clients, sorted by recently updated."
)
async def list_clients(
    limit: int = Query(50, ge=1, le=100, description="Maximum number of records to return"),
    skip: int = Query(0, ge=0, description="Number of records to skip"),
    service: ClientService = Depends(get_client_service)
):
    """List available active clients."""
    return await service.list_clients(limit=limit, skip=skip)


@router.get(
    "/search",
    response_model=List[ClientResponse],
    summary="Search clients by name",
    description="Perform a case-insensitive search for active clients by their full or partial name."
)
async def search_clients(
    q: str = Query(..., min_length=2, description="Search query string"),
    limit: int = Query(20, ge=1, le=50),
    service: ClientService = Depends(get_client_service)
):
    """Search for clients matching the provided string query."""
    return await service.search_clients(query=q, limit=limit)


@router.get(
    "/{client_id}",
    response_model=ClientResponse,
    summary="Get client details",
    description="Retrieve full details for a specific client by their ID."
)
async def get_client(
    client_id: str,
    service: ClientService = Depends(get_client_service)
):
    """Get a single client by ID."""
    client = await service.get_client(client_id)
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID {client_id} not found"
        )
    return client


@router.put(
    "/{client_id}",
    response_model=ClientResponse,
    summary="Update a client",
    description="Update specific fields of an existing client. Only provided fields are changed."
)
async def update_client(
    client_id: str,
    data: ClientUpdate,
    service: ClientService = Depends(get_client_service)
):
    """Update a client record."""
    # Check if client exists first
    existing = await service.get_client(client_id)
    if not existing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID {client_id} not found"
        )

    updated = await service.update_client(client_id, data)
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update client"
        )
    return updated


@router.delete(
    "/{client_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete a client",
    description="Soft delete a client by setting their status to inactive."
)
async def delete_client(
    client_id: str,
    service: ClientService = Depends(get_client_service)
):
    """Delete (deactivate) a client."""
    success = await service.delete_client(client_id)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID {client_id} not found or could not be deleted"
        )
    return {"status": "success", "message": "Client deleted successfully"}


@router.get(
    "/{client_id}/sessions",
    summary="Get client sessions",
    description="List all therapy sessions associated with this client."
)
async def get_client_sessions(
    client_id: str,
    include_archived: bool = False,
    service: ClientService = Depends(get_client_service)
):
    """Get all past and upcoming sessions for a specific client.

    Archived (soft-deleted) sessions are excluded unless `include_archived=true`.
    """
    try:
        return await service.get_client_sessions(client_id, include_archived=include_archived)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e)
        )


@router.get(
    "/{client_id}/pre-session-brief",
    summary="Get or generate a pre-session brief for a returning client",
    description=(
        "Returns a cached pre-session brief if one exists, otherwise generates "
        "a new one via LLM and stores it. Pass ?regenerate=true to force a fresh "
        "generation. Returns 204 No Content if the client has no prior session history."
    ),
    response_description="The structured pre-session brief JSON.",
    responses={
        204: {"description": "No client history available — brief not applicable."},
        404: {"description": "Client not found."},
    },
)
async def get_pre_session_brief(
    client_id: str,
    regenerate: bool = Query(default=False, description="Force regeneration of the brief"),
    user_id: str = Depends(get_current_user_id),
):
    from fastapi.responses import Response
    from app.services.pre_session_brief_service import PreSessionBriefService

    db = await get_database()
    brief_service = PreSessionBriefService(db, user_id)
    brief = await brief_service.get_or_generate(client_id, regenerate=regenerate)

    if brief is None:
        return Response(status_code=204)

    return {"status": "success", "brief": brief.model_dump()}


@router.get(
    "/{client_id}/conceptualization",
    summary="Get the current case conceptualization for a client",
    description=(
        "Returns the current (newest) case conceptualization for this client. "
        "Returns 204 No Content when the client has no transcribed sessions yet "
        "or no formulation has been generated."
    ),
    response_description="The structured case conceptualization JSON.",
    responses={
        204: {"description": "No formulation yet (no transcribed sessions / not generated)."},
    },
)
async def get_conceptualization(
    client_id: str,
    user_id: str = Depends(get_current_user_id),
):
    from fastapi.responses import Response
    from app.services.case_conceptualization_service import (
        CaseConceptualizationService,
    )

    db = await get_database()
    service = CaseConceptualizationService(db, user_id)
    if not await service.client_is_owned(client_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID {client_id} not found",
        )
    # Auto-generate a first version on initial view, then report staleness.
    concept = await service.get_or_generate(client_id, regenerate=False)

    if concept is None:
        return Response(status_code=204)

    _, stale, version = await service.get_current_with_staleness(client_id)
    return {
        "status": "success",
        "conceptualization": concept.model_dump(),
        "stale": stale,
        "version": version if version is not None else concept.version,
    }


@router.post(
    "/{client_id}/conceptualization",
    summary="Generate (or regenerate) a client's case conceptualization",
    description=(
        "Generates a first case conceptualization if none exists, persisting it "
        "as a client-scoped artifact. Pass ?force=true to generate a new version "
        "even if one already exists (history is kept). Returns 204 when the client "
        "has no transcribed sessions to formulate from."
    ),
    response_description="The newly generated case conceptualization JSON.",
    responses={
        204: {"description": "No transcribed sessions — nothing to formulate."},
    },
)
async def generate_conceptualization(
    client_id: str,
    force: bool = Query(default=False, description="Force a new version even if one exists"),
    user_id: str = Depends(get_current_user_id),
):
    from fastapi.responses import Response
    from app.services.case_conceptualization_service import (
        CaseConceptualizationService,
    )

    db = await get_database()
    service = CaseConceptualizationService(db, user_id)
    if not await service.client_is_owned(client_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID {client_id} not found",
        )

    # When a current version already exists and the caller did NOT force a
    # regeneration, refreshing PROPOSES reviewable revisions rather than
    # overwriting the stored formulation (slice 07). Applying them is a separate
    # endpoint (slice 08).
    if not force:
        proposal = await service.propose_revisions(client_id)
        if proposal is not None:
            revisions, based_on_version = proposal
            return {
                "status": "success",
                "revisions": [r.model_dump() for r in revisions],
                "based_on_version": based_on_version,
            }

    # No current version yet, or force=true -> generate a fresh version.
    concept = await service.get_or_generate(client_id, regenerate=force)

    if concept is None:
        return Response(status_code=204)

    return {
        "status": "success",
        "conceptualization": concept.model_dump(),
        "stale": False,
        "version": concept.version,
    }


@router.patch(
    "/{client_id}/conceptualization",
    summary="Save therapist edits to the current case conceptualization",
    description=(
        "Persists the therapist's edits to the current (newest) formulation in "
        "place — no new version is created. Changed elements are flagged "
        "edited_by_therapist and the formulation status flips to "
        "therapist_reviewed. Returns 404 if the client is unowned or has no "
        "current formulation to edit."
    ),
    response_description="The updated case conceptualization JSON.",
)
async def edit_conceptualization(
    client_id: str,
    body: ConceptualizationEditRequest,
    user_id: str = Depends(get_current_user_id),
):
    from app.services.case_conceptualization_service import (
        CaseConceptualizationService,
    )

    db = await get_database()
    service = CaseConceptualizationService(db, user_id)
    saved = await service.apply_edits(client_id, body.conceptualization)

    if saved is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No editable conceptualization for client {client_id}",
        )

    return {"status": "success", "conceptualization": saved.model_dump()}


@router.post(
    "/{client_id}/conceptualization/revisions",
    summary="Apply accepted/rejected revisions to a case conceptualization",
    description=(
        "Merges accepted revisions into a NEW version of the formulation, "
        "retaining prior versions (history is kept, not delete-then-create). "
        "Rejected revisions are dropped. Therapist edits are preserved through "
        "the merge. Returns 404 if the client is unowned or has no current "
        "formulation."
    ),
    response_description="The newly merged case conceptualization version.",
)
async def apply_conceptualization_revisions(
    client_id: str,
    body: ApplyRevisionsRequest,
    user_id: str = Depends(get_current_user_id),
):
    from app.services.case_conceptualization_service import (
        CaseConceptualizationService,
    )

    db = await get_database()
    service = CaseConceptualizationService(db, user_id)
    new_concept = await service.apply_revisions(client_id, body.revisions)

    if new_concept is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No conceptualization to revise for client {client_id}",
        )

    return {
        "status": "success",
        "conceptualization": new_concept.model_dump(),
        "version": new_concept.version,
    }


@router.get(
    "/{client_id}/conceptualization/versions",
    summary="List all versions of a client's case conceptualization",
    description=(
        "Returns the full version history newest-first. Returns 404 if the "
        "client is unowned or missing."
    ),
    response_description="The list of case conceptualization versions.",
)
async def list_conceptualization_versions(
    client_id: str,
    user_id: str = Depends(get_current_user_id),
):
    from app.services.case_conceptualization_service import (
        CaseConceptualizationService,
    )

    db = await get_database()
    service = CaseConceptualizationService(db, user_id)
    versions = await service.get_versions(client_id)

    if versions is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID {client_id} not found",
        )

    return {
        "status": "success",
        "versions": [v.model_dump() for v in versions],
    }


@router.post(
    "/{client_id}/chat",
    response_model=ClientChatResponse,
    summary="Ask the AI about this client",
    description=(
        "RAG chat agent scoped to one client. Answers the psychologist's "
        "questions grounded in the client profile, mem0 memories (semantic "
        "search on the question), and recent session transcripts."
    ),
)
async def chat_about_client(
    client_id: str,
    data: ClientChatRequest,
    user_id: str = Depends(get_current_user_id),
):
    """Answer a question about this client, grounded in their record."""
    from app.services.client_chat_service import ClientChatService

    db = await get_database()
    chat_service = ClientChatService(db, user_id)
    try:
        return await chat_service.chat(client_id=client_id, messages=data.messages)
    except ValueError as e:
        detail = str(e)
        raise HTTPException(
            status_code=(
                status.HTTP_404_NOT_FOUND
                if "not found" in detail
                else status.HTTP_400_BAD_REQUEST
            ),
            detail=detail,
        )
    except Exception as e:
        logger.error("Client chat failed for client %s: %s", client_id, e)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Chat generation failed: {str(e)}",
        )


# ---------------------------------------------------------------------------
# Memory endpoints — backed by mem0 vector memory
# Memories are scoped per client (cross-session), not individual sessions.
# ---------------------------------------------------------------------------


def _require_mem0_enabled() -> None:
    """Guard: raise 503 if mem0 integration is disabled."""
    if not settings.mem0_enabled:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Memory feature is not enabled. Set MEM0_ENABLED=true in .env",
        )


@router.get(
    "/{client_id}/memories",
    response_model=List[MemoryResponse],
    summary="List client memories",
    description="Returns all extracted memories for a client, paginated.",
)
async def list_client_memories(
    client_id: str,
    page: int = Query(1, ge=1, description="Page number (1-indexed)"),
    page_size: int = Query(50, ge=1, le=100, description="Memories per page"),
    service: ClientService = Depends(get_client_service),
):
    """List all memories stored in mem0 for this client."""
    _require_mem0_enabled()

    # Validate client exists
    client = await service.get_client(client_id)
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID {client_id} not found",
        )

    try:
        from app.services.memory_service import MemoryService

        memory_service = MemoryService()
        memories = await memory_service.get_all(
            client_id=client_id, page=page, page_size=page_size
        )
        return memories
    except Exception as e:
        logger.error("Failed to list memories for client %s: %s", client_id, e)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to retrieve memories from mem0: {str(e)}",
        )


@router.get(
    "/{client_id}/memories/search",
    response_model=List[MemorySearchResponse],
    summary="Search client memories",
    description="Semantic search across a client's extracted memories.",
)
async def search_client_memories(
    client_id: str,
    q: str = Query(..., min_length=2, description="Natural language search query"),
    limit: int = Query(10, ge=1, le=50, description="Max results"),
    service: ClientService = Depends(get_client_service),
):
    """Search memories for this client using semantic vector search."""
    _require_mem0_enabled()

    client = await service.get_client(client_id)
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID {client_id} not found",
        )

    try:
        from app.services.memory_service import MemoryService

        memory_service = MemoryService()
        results = await memory_service.search(
            client_id=client_id, query=q, limit=limit
        )
        return results
    except Exception as e:
        logger.error("Memory search failed for client %s: %s", client_id, e)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Memory search failed: {str(e)}",
        )


@router.put(
    "/{client_id}/memories/{memory_id}",
    status_code=status.HTTP_200_OK,
    summary="Correct a memory's text",
    description=(
        "Overwrite the text of a single memory with a therapist-provided "
        "correction. The memory keeps its ID and session provenance."
    ),
)
async def update_client_memory(
    client_id: str,
    memory_id: str,
    data: MemoryUpdateRequest,
    service: ClientService = Depends(get_client_service),
):
    """Correct one memory's text for this client."""
    _require_mem0_enabled()

    client = await service.get_client(client_id)
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID {client_id} not found",
        )

    try:
        from app.services.memory_service import MemoryService

        memory_service = MemoryService()
        await memory_service.update_memory(memory_id=memory_id, text=data.text)
        return {"status": "success", "message": f"Memory {memory_id} updated"}
    except Exception as e:
        logger.error("Failed to update memory %s: %s", memory_id, e)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to update memory: {str(e)}",
        )


@router.delete(
    "/{client_id}/memories/{memory_id}",
    status_code=status.HTTP_200_OK,
    summary="Delete a specific memory",
    description="Remove a single memory entry by its mem0 ID.",
)
async def delete_client_memory(
    client_id: str,
    memory_id: str,
    service: ClientService = Depends(get_client_service),
):
    """Delete one memory for this client."""
    _require_mem0_enabled()

    client = await service.get_client(client_id)
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID {client_id} not found",
        )

    try:
        from app.services.memory_service import MemoryService

        memory_service = MemoryService()
        await memory_service.delete_memory(memory_id=memory_id)
        return {"status": "success", "message": f"Memory {memory_id} deleted"}
    except Exception as e:
        logger.error("Failed to delete memory %s: %s", memory_id, e)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to delete memory: {str(e)}",
        )


@router.delete(
    "/{client_id}/memories",
    status_code=status.HTTP_200_OK,
    summary="Delete all client memories",
    description="Remove all memories for a client from mem0.",
)
async def delete_all_client_memories(
    client_id: str,
    service: ClientService = Depends(get_client_service),
):
    """Delete every memory for this client. Used for data cleanup."""
    _require_mem0_enabled()

    client = await service.get_client(client_id)
    if not client:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Client with ID {client_id} not found",
        )

    try:
        from app.services.memory_service import MemoryService

        memory_service = MemoryService()
        await memory_service.delete_all_for_client(client_id=client_id)
        return {
            "status": "success",
            "message": f"All memories deleted for client {client_id}",
        }
    except Exception as e:
        logger.error("Failed to delete all memories for client %s: %s", client_id, e)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Failed to delete memories: {str(e)}",
        )

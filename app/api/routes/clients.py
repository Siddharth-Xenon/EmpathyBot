from typing import List

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.database import get_database
from app.models.client import ClientCreate, ClientResponse, ClientUpdate
from app.models.session import SessionResponse
from app.services.client_service import ClientService

router = APIRouter()


async def get_client_service() -> ClientService:
    """Dependency provider for the ClientService."""
    db = await get_database()
    return ClientService(db)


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
    response_model=List[SessionResponse],  # Will require updating the session model imports later
    summary="Get client sessions",
    description="List all therapy sessions associated with this client."
)
async def get_client_sessions(
    client_id: str,
    service: ClientService = Depends(get_client_service)
):
    """Get all past and upcoming sessions for a specific client."""
    try:
        return await service.get_client_sessions(client_id)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(e)
        )

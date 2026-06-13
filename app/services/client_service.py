import logging
from typing import Any, Dict, List, Optional

from motor.motor_asyncio import AsyncIOMotorDatabase

from app.config import settings
from app.models.client import ClientCreate, ClientUpdate
from app.repositories.client_repository import ClientRepository
from app.repositories.session_repository import SessionRepository

logger = logging.getLogger(__name__)


class ClientService:
    """Service layer encapsulating business logic for client management.

    Scoped to a single therapist (``user_id``); all reads and writes go through
    that scope so clients are isolated per therapist.
    """

    def __init__(self, db: AsyncIOMotorDatabase, user_id: str):
        self.user_id = user_id
        self.client_repo = ClientRepository(db)
        self.session_repo = SessionRepository(db)

    async def create_client(self, data: ClientCreate) -> Dict[str, Any]:
        """Create a new client and return the fully constructed record."""
        client_id = await self.client_repo.create(data, self.user_id)
        client = await self.client_repo.get_by_id(client_id, self.user_id)
        if not client:
            raise ValueError(f"Failed to retrieve newly created client: {client_id}")
        return client

    async def get_client(self, client_id: str) -> Optional[Dict[str, Any]]:
        """Retrieve a client by ID, scoped to this therapist."""
        return await self.client_repo.get_by_id(client_id, self.user_id)

    async def list_clients(self, limit: int = 50, skip: int = 0) -> List[Dict[str, Any]]:
        """List this therapist's active clients."""
        return await self.client_repo.list_all(self.user_id, limit=limit, skip=skip)

    async def search_clients(self, query: str, limit: int = 20) -> List[Dict[str, Any]]:
        """Search this therapist's clients by name."""
        return await self.client_repo.search_by_name(self.user_id, query, limit=limit)

    async def update_client(self, client_id: str, data: ClientUpdate) -> Optional[Dict[str, Any]]:
        """Update client fields and return the updated record."""
        # Only include fields that were explicitly set (exclude_unset handles partial updates)
        update_data = data.model_dump(exclude_unset=True)

        if not update_data:
            return await self.get_client(client_id)

        success = await self.client_repo.update(client_id, self.user_id, update_data)
        if not success:
            return None

        return await self.get_client(client_id)

    async def delete_client(self, client_id: str) -> bool:
        """Soft delete a client and cascade-delete their mem0 memories."""
        client = await self.get_client(client_id)
        if not client:
            return False

        deleted = await self.client_repo.delete(client_id, self.user_id)

        # Cascade: purge mem0 memories (fire-and-forget, must not fail the delete)
        if deleted and settings.mem0_enabled:
            try:
                from app.services.memory_service import MemoryService

                memory_service = MemoryService()
                await memory_service.delete_all_for_client(client_id)
            except Exception as e:
                logger.warning(
                    "Failed to delete mem0 memories for client %s: %s",
                    client_id,
                    e,
                )

        return deleted

    async def get_client_sessions(
        self, client_id: str, include_archived: bool = False
    ) -> List[Dict[str, Any]]:
        """Get all sessions associated with a specific client owned by this therapist."""
        client = await self.get_client(client_id)
        if not client:
            raise ValueError(f"Client {client_id} not found")

        return await self.session_repo.list_by_client(
            client_id, self.user_id, include_archived=include_archived
        )

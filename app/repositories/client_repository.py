from datetime import datetime
from typing import List, Optional

from bson import ObjectId
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.models.client import ClientCreate


class ClientRepository:
    """Repository handling all database operations for the clients collection."""
    COLLECTION = "clients"

    def __init__(self, db: AsyncIOMotorDatabase):
        self.collection = db[self.COLLECTION]

    async def create(self, data: ClientCreate) -> str:
        """Create a new client document in the database."""
        client_dict = data.model_dump()
        
        # Convert date to datetime for MongoDB storage if present
        if client_dict.get("date_of_birth"):
            dob = client_dict.pop("date_of_birth")
            client_dict["date_of_birth"] = datetime.combine(dob, datetime.min.time())
            
        doc = {
            **client_dict,
            "status": "active",
            "created_at": datetime.utcnow(),
            "updated_at": datetime.utcnow(),
        }
        
        result = await self.collection.insert_one(doc)
        return str(result.inserted_id)

    async def get_by_id(self, client_id: str) -> Optional[dict]:
        """Retrieve a specific client by their ID."""
        try:
            doc = await self.collection.find_one({"_id": ObjectId(client_id)})
            if doc:
                doc["_id"] = str(doc["_id"])
            return doc
        except Exception:
            return None

    async def list_all(self, limit: int = 50, skip: int = 0) -> List[dict]:
        """List active clients, ordered by most recently updated."""
        cursor = self.collection.find({"status": "active"}).sort("updated_at", -1).skip(skip).limit(limit)
        results = []
        async for doc in cursor:
            doc["_id"] = str(doc["_id"])
            results.append(doc)
        return results

    async def search_by_name(self, query: str, limit: int = 20) -> List[dict]:
        """Case-insensitive search for active clients by name."""
        # Create a case-insensitive regex pattern
        pattern = {"$regex": query, "$options": "i"}
        cursor = self.collection.find(
            {"status": "active", "name": pattern}
        ).sort("name", 1).limit(limit)
        
        results = []
        async for doc in cursor:
            doc["_id"] = str(doc["_id"])
            results.append(doc)
        return results

    async def update(self, client_id: str, update_data: dict) -> bool:
        """Update specific fields of a client document."""
        if not update_data:
            return False
            
        # Handle date_of_birth transformation if present in update
        if "date_of_birth" in update_data and update_data["date_of_birth"]:
            dob = update_data["date_of_birth"]
            update_data["date_of_birth"] = datetime.combine(dob, datetime.min.time())
            
        update_data["updated_at"] = datetime.utcnow()
        
        try:
            result = await self.collection.update_one(
                {"_id": ObjectId(client_id)},
                {"$set": update_data}
            )
            return result.matched_count > 0
        except Exception:
            return False

    async def delete(self, client_id: str) -> bool:
        """Soft delete a client by setting status to inactive."""
        return await self.update(client_id, {"status": "inactive"})

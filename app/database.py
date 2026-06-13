from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from app.config import settings

_client: AsyncIOMotorClient | None = None
_db: AsyncIOMotorDatabase | None = None


async def get_database() -> AsyncIOMotorDatabase:
    global _client, _db
    if _db is None:
        _client = AsyncIOMotorClient(settings.mongo_db_conn_str)
        _db = _client[settings.mongo_db_name]
    return _db


async def close_database():
    global _client, _db
    if _client:
        _client.close()
        _client = None
        _db = None


async def ensure_indexes(db: AsyncIOMotorDatabase) -> None:
    """Create indexes required for auth and per-therapist data isolation.

    Idempotent — MongoDB ignores index creation if the index already exists.
    The unique index on users.email enforces one account per email; the
    user_id indexes keep per-therapist queries fast as data grows.
    """
    await db["users"].create_index("email", unique=True)
    await db["clients"].create_index("user_id")
    await db["sessions"].create_index("user_id")
    await db["sessions"].create_index([("user_id", 1), ("client_id", 1)])
    await db["transcriptions"].create_index("session_id")
    await db["artifacts"].create_index("session_id")
    await db["artifacts"].create_index("client_id")
    await db["templates"].create_index("user_id")

import pytest_asyncio

from app.database import close_database


@pytest_asyncio.fixture(autouse=True)
async def reset_database_singleton():
    """Reset the Motor client between tests.

    pytest-asyncio creates a fresh event loop per test, but app.database
    caches a single AsyncIOMotorClient bound to whichever loop first created
    it. Reusing it on a later loop raises "Event loop is closed". Closing the
    singleton after each test forces the next test to create a client bound
    to its own loop.
    """
    yield
    await close_database()

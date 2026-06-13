import os

import pytest
import pytest_asyncio

from app.api.dependencies import get_current_user
from app.config import settings
from app.database import close_database
from app.main import app
from app.models.user import UserInDB

# Safety guard: the integration tests create real documents in whatever DB
# MONGO_DB_CONN_STR points at. Always pin them to a dedicated test database so
# pytest can never touch production `empathy` or the `empathy_staging` clone —
# even when MONGO_DB_NAME is set in the environment or .env (e.g. to run the app
# against staging). Override only via the explicit TEST_MONGO_DB_NAME.
settings.mongo_db_name = os.environ.get("TEST_MONGO_DB_NAME", "empathy_test")

# A fixed therapist identity used by the auth override below. All data created
# and read by the standard integration tests is scoped to this user_id.
TEST_USER = UserInDB(
    id="000000000000000000000001",
    email="test-therapist@example.com",
    name="Test Therapist",
    hashed_password="not-a-real-hash",
)


def pytest_configure(config):
    config.addinivalue_line(
        "markers",
        "real_auth: run the test against the real auth dependency (no override)",
    )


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


@pytest.fixture(autouse=True)
def override_auth(request):
    """Authenticate every request as TEST_USER, so the existing CRUD tests
    (which don't send a token) keep working now that routes require auth.

    Tests that need to exercise real login/registration/isolation opt out with
    the ``@pytest.mark.real_auth`` marker.
    """
    if request.node.get_closest_marker("real_auth"):
        yield
        return

    app.dependency_overrides[get_current_user] = lambda: TEST_USER
    yield
    app.dependency_overrides.pop(get_current_user, None)

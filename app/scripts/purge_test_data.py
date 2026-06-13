"""Remove integration-test pollution from a database.

The integration tests connect to the configured MongoDB (MONGO_DB_CONN_STR) and
create real documents: test users with emails like `therapist-<hex>@example.com`
and clients/sessions owned by them (or by the test override id
`000000000000000000000001`). Running pytest against a shared/production DB
therefore leaves junk behind.

This script removes exactly that junk and nothing else — genuine production
records are ownerless (no `user_id`) and are never touched.

Defaults to a DRY RUN. Pass --apply to actually delete. Operates on the database
named by MONGO_DB_NAME (default `empathy`).

Usage:
    MONGO_DB_NAME=empathy_staging python -m app.scripts.purge_test_data           # preview
    MONGO_DB_NAME=empathy_staging python -m app.scripts.purge_test_data --apply   # delete
"""

import argparse
import asyncio
import sys

from app.database import close_database, get_database

# Emails the test suite generates (tests/test_auth.py:_unique_email).
TEST_EMAIL_REGEX = r"^therapist-[0-9a-f]+@example\.com$"
# Fixed id used by the conftest auth override (tests/conftest.py:TEST_USER).
TEST_OVERRIDE_USER_ID = "000000000000000000000001"
OWNED_COLLECTIONS = ["clients", "sessions", "transcriptions", "artifacts", "templates"]


async def purge(apply: bool) -> int:
    db = await get_database()
    print(f"Target DB: {db.name}   mode: {'APPLY (deleting)' if apply else 'DRY RUN'}\n")

    # Identify test users by email pattern.
    test_user_ids = []
    test_emails = []
    async for u in db["users"].find({"email": {"$regex": TEST_EMAIL_REGEX}}):
        test_user_ids.append(str(u["_id"]))
        test_emails.append(u.get("email"))

    owner_ids = test_user_ids + [TEST_OVERRIDE_USER_ID]
    print(f"Test user accounts found: {len(test_user_ids)}")
    for e in test_emails:
        print(f"  - {e}")
    print(f"(also purging records owned by override id {TEST_OVERRIDE_USER_ID})\n")

    total = 0
    for name in OWNED_COLLECTIONS:
        flt = {"user_id": {"$in": owner_ids}}
        n = await db[name].count_documents(flt)
        if apply and n:
            res = await db[name].delete_many(flt)
            print(f"  {name:<16} deleted {res.deleted_count}")
        else:
            print(f"  {name:<16} would delete {n}")
        total += n

    # Remove the test user documents themselves.
    user_flt = {"email": {"$regex": TEST_EMAIL_REGEX}}
    n_users = await db["users"].count_documents(user_flt)
    if apply and n_users:
        res = await db["users"].delete_many(user_flt)
        print(f"  {'users':<16} deleted {res.deleted_count}")
    else:
        print(f"  {'users':<16} would delete {n_users}")
    total += n_users

    verb = "Deleted" if apply else "Would delete"
    print(f"\n{verb} {total} document(s). Ownerless (real) records are left untouched.")
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Purge integration-test pollution from the MONGO_DB_NAME database."
    )
    parser.add_argument(
        "--apply", action="store_true", help="Actually delete (default: dry run)."
    )
    args = parser.parse_args()

    async def _run() -> int:
        try:
            return await purge(args.apply)
        finally:
            await close_database()

    sys.exit(asyncio.run(_run()))


if __name__ == "__main__":
    main()

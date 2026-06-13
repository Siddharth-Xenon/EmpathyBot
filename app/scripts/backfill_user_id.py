"""Backfill `user_id` onto pre-existing records so they belong to a therapist.

Before multi-tenancy, documents had no owner. After adding authentication,
every record must be owned by a therapist (`user_id`) or it becomes invisible
(all queries are now owner-scoped). This script assigns every ownerless
document in the data collections to a single existing therapist account.

Usage
-----
1. Register the therapist account first (via the app or POST /auth/register).
2. Run, from the repo root with the venv active:

       python -m app.scripts.backfill_user_id therapist@example.com

Idempotent: only documents missing a `user_id` are touched, so re-running is
safe. Pass --dry-run to preview counts without writing.
"""

import argparse
import asyncio
import sys

from app.database import close_database, get_database
from app.repositories.user_repository import UserRepository

# Collections that gained a `user_id` ownership field.
OWNED_COLLECTIONS = [
    "clients",
    "sessions",
    "transcriptions",
    "artifacts",
    "templates",
]


async def backfill(email: str, dry_run: bool) -> int:
    db = await get_database()

    user = await UserRepository(db).get_by_email(email)
    if not user:
        print(
            f"ERROR: No therapist account found for '{email}'. "
            "Register the account first, then re-run.",
            file=sys.stderr,
        )
        return 1

    user_id = user["_id"]
    print(f"Assigning ownerless records to user_id={user_id} ({email})\n")

    # "ownerless" = field missing OR explicitly null (legacy docs).
    missing_or_null = {"$or": [{"user_id": {"$exists": False}}, {"user_id": None}]}

    total = 0
    for name in OWNED_COLLECTIONS:
        collection = db[name]
        count = await collection.count_documents(missing_or_null)
        if dry_run:
            print(f"  {name:<16} {count:>6} would be updated")
        else:
            result = await collection.update_many(
                missing_or_null, {"$set": {"user_id": user_id}}
            )
            print(f"  {name:<16} {result.modified_count:>6} updated")
        total += count

    print(f"\n{'(dry run) ' if dry_run else ''}Done. {total} ownerless document(s) "
          f"{'would be' if dry_run else ''} assigned.")
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Assign ownerless records to a therapist account."
    )
    parser.add_argument("email", help="Email of the therapist account to own the records")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Show how many records would be updated without writing.",
    )
    args = parser.parse_args()

    async def _run() -> int:
        try:
            return await backfill(args.email, args.dry_run)
        finally:
            await close_database()

    sys.exit(asyncio.run(_run()))


if __name__ == "__main__":
    main()

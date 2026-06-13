"""Create a therapist account from the command line.

Useful for seeding the first account, or for creating accounts when public
registration is disabled (REGISTRATION_ENABLED=false). Targets the database
named by MONGO_DB_NAME (default `empathy`).

Usage (repo root, venv active):
    python -m app.scripts.create_user --email you@example.com --name "Dr. You" --password "secret123"
"""

import argparse
import asyncio
import sys

from pydantic import ValidationError

from app.database import close_database, get_database
from app.models.user import UserRegister
from app.services.auth_service import AuthService


async def create_user(email: str, name: str, password: str) -> int:
    try:
        data = UserRegister(email=email, name=name, password=password)
    except ValidationError as e:
        print(f"Invalid input: {e}", file=sys.stderr)
        return 1

    db = await get_database()
    service = AuthService(db)
    try:
        user = await service.register(data)
    except ValueError as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 1

    print(f"Created account '{user['email']}' (id={user['_id']}) in DB '{db.name}'.")
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(description="Create a therapist account.")
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True)
    parser.add_argument("--password", required=True, help="Minimum 8 characters.")
    args = parser.parse_args()

    async def _run() -> int:
        try:
            return await create_user(args.email, args.name, args.password)
        finally:
            await close_database()

    sys.exit(asyncio.run(_run()))


if __name__ == "__main__":
    main()

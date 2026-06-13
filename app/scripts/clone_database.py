"""Clone all collections from one MongoDB database to another on the same cluster.

Used to create an isolated copy of production data (e.g. `empathy` ->
`empathy_staging`) so schema-changing migrations and the new multi-tenant
backend can be tested without touching production. Documents are copied with
their original `_id`s, so every cross-reference stays valid:
session.client_id -> clients._id, transcription.session_id -> sessions._id,
artifact.session_id/client_id, and mem0 memories keyed by client_id (mem0 lives
in an external vector store and is shared — preserved client_ids keep it valid).

Indexes are NOT copied; the backend recreates them on startup
(`ensure_indexes`) against whichever DB it is pointed at via MONGO_DB_NAME.

Usage (repo root, venv active):
    python -m app.scripts.clone_database --target empathy_staging
    python -m app.scripts.clone_database --source empathy --target empathy_staging --drop
"""

import argparse
import asyncio
import sys

from app.database import close_database, get_database

BATCH_SIZE = 500


async def clone(source: str, target: str, drop: bool) -> int:
    if source == target:
        print("ERROR: source and target must be different databases.", file=sys.stderr)
        return 1

    # get_database() gives us a connected client on the cluster; we then address
    # the source and target databases by name explicitly.
    db = await get_database()
    client = db.client
    src = client[source]
    dst = client[target]

    collections = await src.list_collection_names()
    if not collections:
        print(f"Source database '{source}' has no collections. Nothing to clone.")
        return 0

    print(f"Cloning '{source}' -> '{target}'  ({len(collections)} collections)\n")
    grand_total = 0
    for name in sorted(collections):
        src_col = src[name]
        dst_col = dst[name]

        existing = await dst_col.estimated_document_count()
        if existing and not drop:
            print(
                f"ERROR: target '{target}.{name}' already contains {existing} document(s). "
                "Re-run with --drop to overwrite the target.",
                file=sys.stderr,
            )
            return 1
        if drop and existing:
            await dst_col.drop()

        copied = 0
        batch = []
        async for doc in src_col.find({}):
            batch.append(doc)
            if len(batch) >= BATCH_SIZE:
                await dst_col.insert_many(batch, ordered=False)
                copied += len(batch)
                batch = []
        if batch:
            await dst_col.insert_many(batch, ordered=False)
            copied += len(batch)

        print(f"  {name:<16} {copied:>6} copied")
        grand_total += copied

    print(f"\nDone. {grand_total} document(s) cloned into '{target}'.")
    print("Indexes are created automatically when the backend starts against the target DB.")
    return 0


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Clone a MongoDB database to another name on the same cluster."
    )
    parser.add_argument("--source", default="empathy", help="Source DB name (default: empathy)")
    parser.add_argument("--target", required=True, help="Target DB name (e.g. empathy_staging)")
    parser.add_argument(
        "--drop",
        action="store_true",
        help="Drop target collections before copying (makes the clone idempotent).",
    )
    args = parser.parse_args()

    async def _run() -> int:
        try:
            return await clone(args.source, args.target, args.drop)
        finally:
            await close_database()

    sys.exit(asyncio.run(_run()))


if __name__ == "__main__":
    main()

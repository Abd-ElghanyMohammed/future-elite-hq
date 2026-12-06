"""Apply plain-SQL migrations from ./migrations in filename order."""

from __future__ import annotations

import logging
import sys
from pathlib import Path

import psycopg2

from .config import BASE_DIR, get_settings

log = logging.getLogger("migrate")

MIGRATIONS_DIR = BASE_DIR / "migrations"


def apply_migrations(dsn: str, migrations_dir: Path | None = None) -> list[str]:
    directory = migrations_dir or MIGRATIONS_DIR
    files = sorted(directory.glob("*.sql"))
    applied: list[str] = []

    with psycopg2.connect(dsn) as conn:
        conn.autocommit = False
        with conn.cursor() as cur:
            cur.execute("""
                CREATE TABLE IF NOT EXISTS schema_migrations (
                    filename   text PRIMARY KEY,
                    applied_at timestamptz NOT NULL DEFAULT now()
                )
                """)
            cur.execute("SELECT filename FROM schema_migrations")
            done = {row[0] for row in cur.fetchall()}

        for path in files:
            if path.name in done:
                continue
            sql = path.read_text(encoding="utf-8")
            with conn.cursor() as cur:
                cur.execute(sql)
                cur.execute("INSERT INTO schema_migrations (filename) VALUES (%s)", (path.name,))
            conn.commit()
            applied.append(path.name)
            log.info("applied migration %s", path.name)

    return applied


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    settings = get_settings()
    applied = apply_migrations(settings.database_url)
    if applied:
        print(f"applied {len(applied)} migration(s): {', '.join(applied)}")
    else:
        print("database already up to date")
    return 0


if __name__ == "__main__":
    sys.exit(main())

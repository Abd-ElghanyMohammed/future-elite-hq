from __future__ import annotations

import uuid

from psycopg2.extras import RealDictCursor

_COLUMNS = "id, channel, started_by, month_key, started_at, ended_at, ended_by"


def current_month_key(cur: RealDictCursor, timezone: str) -> str:
    cur.execute("SELECT to_char(now() AT TIME ZONE %s, 'YYYY-MM') AS k", (timezone,))
    return cur.fetchone()["k"]


def lock_month(cur: RealDictCursor, month_key: str) -> None:
    """Serialise starts within a month so two requests cannot both take the last slot."""
    cur.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"meeting_sessions:{month_key}",))


def count_month(cur: RealDictCursor, month_key: str) -> int:
    cur.execute("SELECT count(*) AS n FROM meeting_sessions WHERE month_key = %s", (month_key,))
    return int(cur.fetchone()["n"])


def create(cur: RealDictCursor, *, channel: str, started_by: uuid.UUID, month_key: str) -> dict:
    cur.execute(
        f"INSERT INTO meeting_sessions (channel, started_by, month_key) "
        f"VALUES (%s, %s, %s) RETURNING {_COLUMNS}",
        (channel, started_by, month_key),
    )
    return cur.fetchone()


def get(cur: RealDictCursor, session_id: uuid.UUID, *, for_update: bool = False) -> dict | None:
    cur.execute(
        f"SELECT {_COLUMNS} FROM meeting_sessions WHERE id = %s"
        + (" FOR UPDATE" if for_update else ""),
        (session_id,),
    )
    return cur.fetchone()


def mark_ended(cur: RealDictCursor, session_id: uuid.UUID, ended_by: uuid.UUID) -> dict:
    cur.execute(
        f"UPDATE meeting_sessions SET ended_at = now(), ended_by = %s WHERE id = %s "
        f"RETURNING {_COLUMNS}",
        (ended_by, session_id),
    )
    return cur.fetchone()

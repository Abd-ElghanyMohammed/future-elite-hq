from __future__ import annotations

import datetime as dt

from psycopg2.extras import RealDictCursor

from ..models import ActivityEntry, MemberSummary

ACTIVITY_SELECT = """
SELECT m.id, m.display_name, m.username, m.role, m.department, m.last_seen_at,
       EXTRACT(EPOCH FROM (now() - m.last_seen_at)) / 86400.0 AS days_inactive
FROM members m
WHERE m.deleted_at IS NULL
"""


def _to_entry(row: dict, online_window_seconds: int) -> ActivityEntry:
    last_seen_at = row["last_seen_at"]
    is_online = bool(
        last_seen_at is not None
        and (dt.datetime.now(dt.timezone.utc) - last_seen_at).total_seconds()
        <= online_window_seconds
    )
    return ActivityEntry(
        member=MemberSummary(
            id=row["id"],
            display_name=row["display_name"],
            username=row["username"],
            avatar={},
        ),
        role=row["role"],
        department=row["department"],
        last_seen_at=last_seen_at,
        is_online=is_online,
        days_inactive=float(row["days_inactive"]) if row["days_inactive"] is not None else None,
    )


def list_activity(
    cur: RealDictCursor,
    *,
    inactive_days: int | None,
    online_window_seconds: int,
    limit: int,
) -> list[ActivityEntry]:
    cur.execute(
        ACTIVITY_SELECT
        + " AND (%(inactive_days)s::int IS NULL"
        + "      OR m.last_seen_at IS NULL"
        + "      OR m.last_seen_at < now() - make_interval(days => %(inactive_days)s::int))"
        + " ORDER BY m.last_seen_at ASC NULLS FIRST, m.display_name"
        + " LIMIT %(limit)s",
        {"inactive_days": inactive_days, "limit": limit},
    )
    return [_to_entry(row, online_window_seconds) for row in cur.fetchall()]

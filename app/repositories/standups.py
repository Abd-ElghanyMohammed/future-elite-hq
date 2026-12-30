from __future__ import annotations

import datetime as dt
import uuid

from psycopg2.extras import RealDictCursor

from ..models import MemberSummary, Standup

STANDUP_SELECT = """
SELECT s.id, s.member_id, s.day, s.working, s.blocking, s.finished, s.created_at, s.updated_at,
       m.display_name AS member_display_name,
       m.username AS member_username,
       m.avatar AS member_avatar
FROM standups s
JOIN members m ON m.id = s.member_id AND m.deleted_at IS NULL
"""


def _to_standup(row: dict) -> Standup:
    return Standup(
        id=row["id"],
        member=MemberSummary(
            id=row["member_id"],
            display_name=row["member_display_name"],
            username=row["member_username"],
            avatar=row["member_avatar"] or {},
        ),
        member_id=row["member_id"],
        day=row["day"],
        working=row["working"],
        blocking=row["blocking"],
        finished=row["finished"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


def upsert(
    cur: RealDictCursor,
    *,
    member_id: uuid.UUID,
    day: dt.date,
    working: str,
    blocking: str,
    finished: str,
) -> uuid.UUID:
    """Today's row for this member: replaced if it already exists."""
    cur.execute(
        """
        INSERT INTO standups (member_id, day, working, blocking, finished)
        VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (member_id, day) DO UPDATE
            SET working = EXCLUDED.working,
                blocking = EXCLUDED.blocking,
                finished = EXCLUDED.finished,
                updated_at = now()
        RETURNING id
        """,
        (member_id, day, working, blocking, finished),
    )
    return cur.fetchone()["id"]


def get(cur: RealDictCursor, standup_id: uuid.UUID) -> Standup | None:
    cur.execute(STANDUP_SELECT + " WHERE s.id = %s", (standup_id,))
    row = cur.fetchone()
    return _to_standup(row) if row else None


def list_for_member(
    cur: RealDictCursor, member_id: uuid.UUID, *, limit: int
) -> list[Standup]:
    """One member's own rows, newest first. The only filter is the id passed in."""
    cur.execute(
        STANDUP_SELECT + " WHERE s.member_id = %s ORDER BY s.day DESC, s.created_at DESC LIMIT %s",
        (member_id, limit),
    )
    return [_to_standup(row) for row in cur.fetchall()]


def list_since_day(cur: RealDictCursor, *, since_day: dt.date, limit: int) -> list[Standup]:
    """Every member's rows from since_day on, newest first. Leader-only callers."""
    cur.execute(
        STANDUP_SELECT
        + " WHERE s.day >= %s ORDER BY s.day DESC, s.created_at DESC, m.display_name LIMIT %s",
        (since_day, limit),
    )
    return [_to_standup(row) for row in cur.fetchall()]


def count_new(cur: RealDictCursor, *, since: dt.datetime | None) -> int:
    """How many standups have arrived or changed since the leader last looked.

    None means the leader has never opened the inbox, so every row is new.
    A row is one per member per day, so re-posting the same day updates it in
    place: the row that changed after the leader looked is what is new, which is
    why the later of created_at and updated_at is the timestamp that counts.

    Rows from a deleted member are not counted: the inbox list joins members on
    deleted_at IS NULL and never shows them, so counting them here would leave a
    badge the leader can only clear by marking a list they cannot see as read.
    """
    cur.execute(
        "SELECT count(*) AS n FROM standups s "
        "JOIN members m ON m.id = s.member_id AND m.deleted_at IS NULL "
        "WHERE (%s::timestamptz IS NULL"
        " OR GREATEST(s.created_at, s.updated_at) > %s::timestamptz)",
        (since, since),
    )
    return int(cur.fetchone()["n"])


def leader_ids(cur: RealDictCursor) -> list[uuid.UUID]:
    """Who gets the notification: the team leader's accounts, chosen on the server."""
    cur.execute("SELECT id FROM members WHERE is_admin AND deleted_at IS NULL ORDER BY id")
    return [row["id"] for row in cur.fetchall()]


def seen_at(cur: RealDictCursor, member_id: uuid.UUID) -> dt.datetime | None:
    cur.execute("SELECT standups_seen_at FROM members WHERE id = %s", (member_id,))
    row = cur.fetchone()
    return row["standups_seen_at"] if row else None


def mark_seen(cur: RealDictCursor, member_id: uuid.UUID) -> dt.datetime:
    cur.execute(
        "UPDATE members SET standups_seen_at = now() WHERE id = %s RETURNING standups_seen_at",
        (member_id,),
    )
    row = cur.fetchone()
    return row["standups_seen_at"]

from __future__ import annotations

import uuid

from psycopg2.extras import RealDictCursor

from ..models import Meeting, MeetingKind, MeetingStatus, MemberSummary

MEETING_SELECT = """
SELECT mt.id, mt.kind, mt.with_member_id, mt.created_by, mt.task_id, mt.scheduled_at,
       mt.status, mt.notes, mt.created_at,
       wm.display_name AS with_member_display_name,
       wm.username AS with_member_username,
       wm.avatar AS with_member_avatar,
       t.title AS task_title
FROM meetings mt
LEFT JOIN members wm ON wm.id = mt.with_member_id
LEFT JOIN tasks t ON t.id = mt.task_id
"""


def _to_meeting(row: dict) -> Meeting:
    with_member = None
    if row["with_member_id"]:
        with_member = MemberSummary(
            id=row["with_member_id"],
            display_name=row["with_member_display_name"],
            username=row["with_member_username"],
            avatar=row["with_member_avatar"] or {},
        )
    return Meeting(
        id=row["id"],
        kind=MeetingKind(row["kind"]),
        with_member=with_member,
        created_by=row["created_by"],
        task_id=row["task_id"],
        task_title=row["task_title"],
        scheduled_at=row["scheduled_at"],
        status=MeetingStatus(row["status"]),
        notes=row["notes"],
        created_at=row["created_at"],
    )


def list_meetings(
    cur: RealDictCursor, *, member_id: uuid.UUID | None = None, limit: int = 200
) -> list[Meeting]:
    cur.execute(
        MEETING_SELECT
        + " WHERE (%(member_id)s::uuid IS NULL"
        + "        OR mt.with_member_id = %(member_id)s::uuid"
        + "        OR mt.created_by = %(member_id)s::uuid)"
        + " ORDER BY mt.scheduled_at DESC LIMIT %(limit)s",
        {"member_id": member_id, "limit": limit},
    )
    return [_to_meeting(row) for row in cur.fetchall()]


def get_meeting(cur: RealDictCursor, meeting_id: uuid.UUID) -> Meeting | None:
    cur.execute(MEETING_SELECT + " WHERE mt.id = %s", (meeting_id,))
    row = cur.fetchone()
    return _to_meeting(row) if row else None


def create(
    cur: RealDictCursor,
    *,
    kind: MeetingKind,
    with_member_id: uuid.UUID | None,
    created_by: uuid.UUID,
    task_id: uuid.UUID | None,
    scheduled_at,
    notes: str | None,
    status: MeetingStatus = MeetingStatus.SCHEDULED,
) -> uuid.UUID:
    cur.execute(
        """
        INSERT INTO meetings
            (kind, with_member_id, created_by, task_id, scheduled_at, status, notes)
        VALUES (%s, %s, %s, %s, %s, %s, %s)
        RETURNING id
        """,
        (kind.value, with_member_id, created_by, task_id, scheduled_at, status.value, notes),
    )
    return cur.fetchone()["id"]


def exists_for_task(cur: RealDictCursor, task_id: uuid.UUID) -> bool:
    # A cancelled meeting does not count: once the leader cancels it, a later
    # miss may book a fresh one instead of being blocked by the old row.
    cur.execute(
        "SELECT 1 FROM meetings WHERE task_id = %s AND kind = 'one_to_one'"
        " AND status <> 'cancelled' LIMIT 1",
        (task_id,),
    )
    return cur.fetchone() is not None


def update(cur: RealDictCursor, meeting_id: uuid.UUID, *, scheduled_at=None, status=None) -> None:
    if scheduled_at is not None:
        cur.execute(
            "UPDATE meetings SET scheduled_at = %s WHERE id = %s", (scheduled_at, meeting_id)
        )
    if status is not None:
        cur.execute("UPDATE meetings SET status = %s WHERE id = %s", (status.value, meeting_id))

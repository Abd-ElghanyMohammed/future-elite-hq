from __future__ import annotations

import uuid

from psycopg2.extras import RealDictCursor

from ..models import MessageKind, Room, RoomKind

ROOM_SELECT = """
SELECT r.id, r.name, r.kind,
       lm.created_at AS last_message_at,
       lm.body AS last_message_body,
       lm.kind AS last_message_kind,
       COALESCE(rr.last_read_seq, 0) AS last_read_seq,
       (
           SELECT count(*) FROM messages m
           WHERE m.room_id = r.id
             AND m.seq > COALESCE(rr.last_read_seq, 0)
             AND m.deleted_at IS NULL
             AND m.author_id <> %(member_id)s
             AND EXISTS (
                 SELECT 1 FROM members a
                 WHERE a.id = m.author_id AND a.deleted_at IS NULL
             )
       ) AS unread_count
FROM rooms r
LEFT JOIN room_reads rr ON rr.room_id = r.id AND rr.member_id = %(member_id)s
LEFT JOIN LATERAL (
    SELECT created_at, body, kind
    FROM messages
    WHERE room_id = r.id AND deleted_at IS NULL
      AND EXISTS (
          SELECT 1 FROM members a
          WHERE a.id = messages.author_id AND a.deleted_at IS NULL
      )
    ORDER BY seq DESC
    LIMIT 1
) lm ON true
"""


def _preview(kind: str | None, body: str | None) -> str | None:
    if kind == MessageKind.VOICE.value:
        return "Voice note"
    if body is None:
        return None
    return body[:140]


def _to_room(row: dict) -> Room:
    return Room(
        id=row["id"],
        name=row["name"],
        kind=RoomKind(row["kind"]),
        last_message_at=row["last_message_at"],
        last_message_preview=_preview(row["last_message_kind"], row["last_message_body"]),
        last_message_kind=(
            MessageKind(row["last_message_kind"]) if row["last_message_kind"] else None
        ),
        last_read_seq=int(row["last_read_seq"] or 0),
        unread_count=int(row["unread_count"] or 0),
    )


def list_rooms(cur: RealDictCursor, member_id: uuid.UUID) -> list[Room]:
    cur.execute(
        ROOM_SELECT + """
        WHERE r.kind IN ('chat', 'upload')
           OR EXISTS (
               SELECT 1 FROM room_members rm
               WHERE rm.room_id = r.id AND rm.member_id = %(member_id)s
           )
        ORDER BY r.kind, r.name
        """,
        {"member_id": member_id},
    )
    return [_to_room(row) for row in cur.fetchall()]


def get_room(cur: RealDictCursor, room_id: uuid.UUID, member_id: uuid.UUID) -> Room | None:
    cur.execute(
        ROOM_SELECT + " WHERE r.id = %(room_id)s",
        {"room_id": room_id, "member_id": member_id},
    )
    row = cur.fetchone()
    return _to_room(row) if row else None


def can_access(cur: RealDictCursor, room_id: uuid.UUID, member_id: uuid.UUID) -> bool:
    cur.execute(
        """
        SELECT 1 FROM rooms r
        WHERE r.id = %s
          AND (r.kind IN ('chat', 'upload')
               OR EXISTS (SELECT 1 FROM room_members rm
                          WHERE rm.room_id = r.id AND rm.member_id = %s))
        """,
        (room_id, member_id),
    )
    return cur.fetchone() is not None


def create(cur: RealDictCursor, *, name: str, kind: RoomKind) -> uuid.UUID:
    cur.execute("INSERT INTO rooms (name, kind) VALUES (%s, %s) RETURNING id", (name, kind.value))
    return cur.fetchone()["id"]


def add_member(cur: RealDictCursor, room_id: uuid.UUID, member_id: uuid.UUID) -> None:
    cur.execute(
        "INSERT INTO room_members (room_id, member_id) VALUES (%s, %s) ON CONFLICT DO NOTHING",
        (room_id, member_id),
    )


def mark_read(cur: RealDictCursor, room_id: uuid.UUID, member_id: uuid.UUID, seq: int) -> int:
    cur.execute(
        """
        INSERT INTO room_reads (room_id, member_id, last_read_seq, updated_at)
        VALUES (%s, %s, %s, now())
        ON CONFLICT (room_id, member_id)
        DO UPDATE SET last_read_seq = GREATEST(room_reads.last_read_seq, EXCLUDED.last_read_seq),
                      updated_at = now()
        RETURNING last_read_seq
        """,
        (room_id, member_id, seq),
    )
    return int(cur.fetchone()["last_read_seq"])


def last_read_seq(cur: RealDictCursor, room_id: uuid.UUID, member_id: uuid.UUID) -> int:
    cur.execute(
        "SELECT last_read_seq FROM room_reads WHERE room_id = %s AND member_id = %s",
        (room_id, member_id),
    )
    row = cur.fetchone()
    return int(row["last_read_seq"]) if row else 0


def find_by_name(cur: RealDictCursor, name: str) -> uuid.UUID | None:
    cur.execute("SELECT id FROM rooms WHERE name = %s LIMIT 1", (name,))
    row = cur.fetchone()
    return row["id"] if row else None

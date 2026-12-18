from __future__ import annotations

import uuid

from psycopg2.extras import RealDictCursor

from ..models import MemberSummary, Message, MessageKind

MESSAGE_SELECT = """
SELECT m.id, m.room_id, m.seq, m.author_id, m.body, m.kind, m.file_path, m.file_size,
       m.mime_type, m.duration_ms, m.created_at, m.edited_at, m.deleted_at,
       a.display_name AS author_display_name,
       a.username AS author_username,
       a.avatar AS author_avatar
FROM messages m
JOIN members a ON a.id = m.author_id AND a.deleted_at IS NULL
"""


def _to_message(row: dict) -> Message:
    return Message(
        id=row["id"],
        room_id=row["room_id"],
        seq=int(row["seq"]),
        author=MemberSummary(
            id=row["author_id"],
            display_name=row["author_display_name"],
            username=row["author_username"],
            avatar=row["author_avatar"] or {},
        ),
        body=row["body"],
        kind=MessageKind(row["kind"]),
        file_path=row["file_path"],
        file_size=row["file_size"],
        mime_type=row["mime_type"],
        duration_ms=row["duration_ms"],
        created_at=row["created_at"],
        edited_at=row["edited_at"],
        deleted_at=row["deleted_at"],
    )


def list_messages(
    cur: RealDictCursor,
    room_id: uuid.UUID,
    *,
    limit: int,
    before: int | None = None,
    after_seq: int | None = None,
) -> list[Message]:
    """Newest-first page; callers reverse it for display."""
    cur.execute(
        MESSAGE_SELECT
        + " WHERE m.room_id = %s AND m.deleted_at IS NULL"
        + " AND (%s::bigint IS NULL OR m.seq < %s::bigint)"
        + " AND (%s::bigint IS NULL OR m.seq > %s::bigint)"
        + " ORDER BY m.seq DESC LIMIT %s",
        (room_id, before, before, after_seq, after_seq, limit),
    )
    return [_to_message(row) for row in cur.fetchall()]


def get_message(cur: RealDictCursor, message_id: uuid.UUID) -> Message | None:
    cur.execute(MESSAGE_SELECT + " WHERE m.id = %s", (message_id,))
    row = cur.fetchone()
    return _to_message(row) if row else None


def find_by_file_path(cur: RealDictCursor, file_path: str) -> Message | None:
    """The message that carries this stored file, if any (voice notes)."""
    cur.execute(MESSAGE_SELECT + " WHERE m.file_path = %s LIMIT 1", (file_path,))
    row = cur.fetchone()
    return _to_message(row) if row else None


def find_by_client_id(
    cur: RealDictCursor, room_id: uuid.UUID, author_id: uuid.UUID, client_message_id: uuid.UUID
) -> Message | None:
    cur.execute(
        MESSAGE_SELECT + " WHERE m.room_id = %s AND m.author_id = %s AND m.client_message_id = %s",
        (room_id, author_id, client_message_id),
    )
    row = cur.fetchone()
    return _to_message(row) if row else None


def create(
    cur: RealDictCursor,
    *,
    room_id: uuid.UUID,
    author_id: uuid.UUID,
    body: str | None,
    kind: MessageKind,
    file_path: str | None = None,
    file_size: int | None = None,
    mime_type: str | None = None,
    duration_ms: int | None = None,
    client_message_id: uuid.UUID | None = None,
) -> uuid.UUID:
    cur.execute(
        """
        INSERT INTO messages
            (room_id, author_id, body, kind, file_path, file_size, mime_type, duration_ms,
             client_message_id)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        RETURNING id
        """,
        (
            room_id,
            author_id,
            body,
            kind.value,
            file_path,
            file_size,
            mime_type,
            duration_ms,
            client_message_id,
        ),
    )
    return cur.fetchone()["id"]


def soft_delete(cur: RealDictCursor, message_id: uuid.UUID) -> bool:
    cur.execute(
        "UPDATE messages SET deleted_at = now() WHERE id = %s AND deleted_at IS NULL", (message_id,)
    )
    return cur.rowcount == 1


def max_seq(cur: RealDictCursor, room_id: uuid.UUID) -> int:
    cur.execute("SELECT COALESCE(max(seq), 0) AS seq FROM messages WHERE room_id = %s", (room_id,))
    return int(cur.fetchone()["seq"])

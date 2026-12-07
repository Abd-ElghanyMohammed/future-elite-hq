"""Live positions in a room: one row per member, overwritten as they move."""

from __future__ import annotations

import datetime as dt
import uuid

from psycopg2.extras import RealDictCursor

from ..models import MemberSummary, RoomPosition

POSITION_SELECT = """
SELECT p.room_id, p.x, p.z, p.heading, p.updated_at,
       m.id AS member_id, m.display_name, m.username, m.avatar
FROM room_positions p
JOIN members m ON m.id = p.member_id
"""


def _to_position(row: dict) -> RoomPosition:
    return RoomPosition(
        room_id=row["room_id"],
        member=MemberSummary(
            id=row["member_id"],
            display_name=row["display_name"],
            username=row["username"],
            avatar=row["avatar"] or {},
        ),
        x=float(row["x"]),
        z=float(row["z"]),
        heading=float(row["heading"]),
        updated_at=row["updated_at"],
    )


def upsert(
    cur: RealDictCursor,
    *,
    room_id: uuid.UUID,
    member_id: uuid.UUID,
    x: float,
    z: float,
    heading: float,
) -> RoomPosition:
    cur.execute(
        """
        WITH up AS (
            INSERT INTO room_positions (room_id, member_id, x, z, heading, updated_at)
            VALUES (%s, %s, %s, %s, %s, now())
            ON CONFLICT (room_id, member_id)
            DO UPDATE SET x = EXCLUDED.x,
                          z = EXCLUDED.z,
                          heading = EXCLUDED.heading,
                          updated_at = now()
            RETURNING room_id, member_id, x, z, heading, updated_at
        )
        SELECT up.room_id, up.x, up.z, up.heading, up.updated_at,
               m.id AS member_id, m.display_name, m.username, m.avatar
        FROM up
        JOIN members m ON m.id = up.member_id
        """,
        (room_id, member_id, x, z, heading),
    )
    return _to_position(cur.fetchone())


def list_fresh(cur: RealDictCursor, room_id: uuid.UUID, cutoff: dt.datetime) -> list[RoomPosition]:
    """Everyone who reported after `cutoff`. One index scan on the primary key."""
    cur.execute(
        POSITION_SELECT + """
        WHERE p.room_id = %s AND p.updated_at > %s
        ORDER BY m.display_name, m.id
        """,
        (room_id, cutoff),
    )
    return [_to_position(row) for row in cur.fetchall()]


def delete(cur: RealDictCursor, room_id: uuid.UUID, member_id: uuid.UUID) -> None:
    cur.execute(
        "DELETE FROM room_positions WHERE room_id = %s AND member_id = %s",
        (room_id, member_id),
    )

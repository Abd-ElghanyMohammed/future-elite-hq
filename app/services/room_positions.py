"""Live positions: where each member is standing in a room.

Each browser draws the office itself, so the only shared state is where people
are: a member reports a position a couple of times a second while they move, and
every client polls the room's latest positions. One row per member per room,
overwritten in place, so the table stays the size of the room and a poll is one
index lookup joined to the member rows.

A member who stops reporting is dropped from reads once their last report is
older than POSITION_TTL_SECONDS, so a closed tab leaves no ghost in the room.
The other half of that rule belongs to the client: a member standing still has
to keep a slow heartbeat going, or they age out exactly like a disconnected one.
"""

from __future__ import annotations

import datetime as dt
import uuid

from .. import db
from ..config import get_settings
from ..errors import NotFoundError
from ..models import Member, RoomPosition
from ..repositories import room_positions as positions_repo
from ..repositories import rooms as rooms_repo
from ..schemas import PositionIn


def _check_room(cur, room_id: uuid.UUID, member_id: uuid.UUID) -> None:
    if not rooms_repo.can_access(cur, room_id, member_id):
        raise NotFoundError("Room not found")


def report(member: Member, room_id: uuid.UUID, payload: PositionIn) -> RoomPosition:
    with db.session() as cur:
        _check_room(cur, room_id, member.id)
        return positions_repo.upsert(
            cur,
            room_id=room_id,
            member_id=member.id,
            x=payload.x,
            z=payload.z,
            heading=payload.heading,
        )


def overview(member: Member, room_id: uuid.UUID) -> dict:
    stale_after = get_settings().position_ttl_seconds
    cutoff = dt.datetime.now(dt.timezone.utc) - dt.timedelta(seconds=stale_after)
    with db.session() as cur:
        _check_room(cur, room_id, member.id)
        positions = positions_repo.list_fresh(cur, room_id, cutoff)
    return {
        "room_id": room_id,
        "stale_after_seconds": stale_after,
        "positions": positions,
    }


def clear(member: Member, room_id: uuid.UUID) -> None:
    with db.session() as cur:
        _check_room(cur, room_id, member.id)
        positions_repo.delete(cur, room_id, member.id)

"""Live positions: where each member is standing in a room.

The office is drawn by each browser, so the only shared state is where people
are: a member reports a position every couple of seconds and every client polls
the room's latest positions. Both sides go through app/positions.py, which keeps
the map in process memory, so a poll costs a dictionary read and never a
database query.

A member who stops reporting drops out of reads once their last report is older
than POSITION_TTL_SECONDS, so a closed tab leaves no ghost. The other half of
that rule belongs to the client: a member standing still has to keep a slow
heartbeat going, or they age out exactly like someone who disconnected.

Room access still comes from the database, but the answer is cached per member
and room for ACCESS_TTL_SECONDS. Membership changes on a human timescale while a
poll arrives twice a second.
"""

from __future__ import annotations

import threading
import time
import uuid

from .. import db
from ..config import get_settings
from ..errors import NotFoundError
from ..models import Member, RoomPosition
from ..positions import board
from ..presence import presence
from ..repositories import rooms as rooms_repo
from ..schemas import PositionIn

ACCESS_TTL_SECONDS = 60.0
_MAX_ACCESS_ENTRIES = 4096

_lock = threading.Lock()
_allowed: dict[tuple[uuid.UUID, uuid.UUID], float] = {}

# The access check is the only database call on the position hot path, and it
# runs once per member and room. Sixteen people arriving together used to open
# sixteen sessions at once and empty the ten-connection pool, which answered
# 500s for the first second of a group arriving. Four at a time, the rest queue
# for a few milliseconds instead.
_DB_GATE = threading.BoundedSemaphore(4)


def _may_enter(member_id: uuid.UUID, room_id: uuid.UUID) -> bool:
    """Room access, cached. Only a yes is cached: a no is re-checked every time."""
    key = (member_id, room_id)
    now = time.monotonic()
    with _lock:
        seen = _allowed.get(key)
        if seen is not None and now - seen < ACCESS_TTL_SECONDS:
            return True

    with _DB_GATE:
        with db.session() as cur:
            allowed = rooms_repo.can_access(cur, room_id, member_id)
    if not allowed:
        return False

    with _lock:
        if len(_allowed) >= _MAX_ACCESS_ENTRIES:
            cutoff = now - ACCESS_TTL_SECONDS
            for stale in [item for item, at in _allowed.items() if at < cutoff]:
                _allowed.pop(stale, None)
        _allowed[key] = now
    return True


def _checked(member: Member, room_id: uuid.UUID) -> None:
    if not _may_enter(member.id, room_id):
        raise NotFoundError("Room not found")


def report(member: Member, room_id: uuid.UUID, payload: PositionIn) -> RoomPosition:
    _checked(member, room_id)
    return board.report(member, room_id, x=payload.x, z=payload.z, heading=payload.heading)


def overview(member: Member, room_id: uuid.UUID) -> dict:
    _checked(member, room_id)
    stale_after = get_settings().position_ttl_seconds
    return {
        "room_id": room_id,
        "stale_after_seconds": stale_after,
        "positions": board.snapshot(room_id, stale_after, keep=presence.present(room_id)),
    }


def clear(member: Member, room_id: uuid.UUID) -> None:
    _checked(member, room_id)
    board.clear(room_id, member.id)

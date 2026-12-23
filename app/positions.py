"""Live positions inside a room, held in process memory.

Positions are the only room state that changes several times a second per member,
and they are worthless a few seconds later. A database round trip behind every
report and every poll put a remote query in front of each frame of movement: on
the free-tier container that exhausted the connection pool and turned polls into
500s. So this state never touches Postgres - the same single-process trade
app/realtime.py already makes for websockets. One uvicorn worker keeps the
authoritative map (see the Dockerfile and the deploy notes in the README), and a
restart loses at most two seconds of movement because every client reports again
on its next tick.

One entry per member per room. Entries older than the reader's TTL are dropped
while reading, so a closed tab leaves no ghost and the map cannot grow past the
room's membership.
"""

from __future__ import annotations

import datetime as dt
import threading
import time
import uuid
from collections.abc import Callable

from .models import Member, RoomPosition

# A runaway room list cannot grow the map without bound; the oldest room goes first.
MAX_ROOMS = 500


class PositionBoard:
    def __init__(self, clock: Callable[[], float] | None = None) -> None:
        self._lock = threading.Lock()
        self._clock = clock or time.monotonic
        self._rooms: dict[uuid.UUID, dict[uuid.UUID, tuple[RoomPosition, float]]] = {}

    def report(
        self, member: Member, room_id: uuid.UUID, *, x: float, z: float, heading: float
    ) -> RoomPosition:
        position = RoomPosition(
            room_id=room_id,
            member=member.summary,
            x=x,
            z=z,
            heading=heading,
            updated_at=dt.datetime.now(dt.timezone.utc),
        )
        with self._lock:
            self._rooms.setdefault(room_id, {})[member.id] = (position, self._clock())
            if len(self._rooms) > MAX_ROOMS:  # pragma: no cover - defensive
                self._drop_oldest_room()
        return position

    def snapshot(
        self,
        room_id: uuid.UUID,
        ttl_seconds: int,
        keep: frozenset[uuid.UUID] = frozenset(),
    ) -> list[RoomPosition]:
        """Everyone who reported within the TTL, ordered so every client draws the same way.

        `keep` names members who are present through an open socket. Their entry is
        never dropped for age: a member who stops moving is still in the room, and
        their last position is what everyone should keep drawing.
        """
        cutoff = self._clock() - ttl_seconds
        with self._lock:
            room = self._rooms.get(room_id)
            if not room:
                return []
            for member_id in [
                key for key, (_, seen) in room.items() if seen < cutoff and key not in keep
            ]:
                room.pop(member_id, None)
            if not room:
                self._rooms.pop(room_id, None)
                return []
            positions = [position for position, _ in room.values()]
        positions.sort(key=lambda item: (item.member.display_name, str(item.member.id)))
        return positions

    def latest(self, room_id: uuid.UUID, member_id: uuid.UUID) -> RoomPosition | None:
        """The last position a member reported, however old. Presence, not freshness."""
        with self._lock:
            entry = (self._rooms.get(room_id) or {}).get(member_id)
        return entry[0] if entry else None

    def clear(self, room_id: uuid.UUID, member_id: uuid.UUID) -> None:
        with self._lock:
            room = self._rooms.get(room_id)
            if not room:
                return
            room.pop(member_id, None)
            if not room:
                self._rooms.pop(room_id, None)

    def _drop_oldest_room(self) -> None:
        oldest = min(
            self._rooms, key=lambda room_id: max(seen for _, seen in self._rooms[room_id].values())
        )
        self._rooms.pop(oldest, None)


board = PositionBoard()

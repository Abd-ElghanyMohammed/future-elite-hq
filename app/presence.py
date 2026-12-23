"""Who is in a room right now, carried by the room websocket.

Presence is the open socket, not the freshness of a position. A member whose tab
stops moving - because they are reading, or because the browser has throttled a
hidden tab's timers - keeps their last position and stays in the room. Only
closing the socket removes them, and that removal is broadcast at once so nobody
waits out a TTL to see them go.

The socket carries three things the poll path cannot: a snapshot on connect, one
coalesced delta per 100 ms while people move, and an immediate "gone" when a
socket closes. POST/GET /api/rooms/{id}/position[s] stay exactly as they are, for
a client whose socket will not open; there, staleness still decides who is shown.
"""

from __future__ import annotations

import asyncio
import logging
import math
import time
import uuid
from dataclasses import dataclass
from typing import Any

from starlette.websockets import WebSocket

from .config import get_settings
from .models import Member, RoomPosition
from .positions import board

log = logging.getLogger(__name__)

# A socket may not push faster than this; frames inside the window are dropped.
MIN_POS_INTERVAL_SECONDS = 0.1
# Changed members are collected for this long, then sent as one delta.
COALESCE_SECONDS = 0.1


def _number(value: Any) -> float | None:
    """A finite float from a JSON body, or None. Booleans are not numbers here."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    number = float(value)
    return number if math.isfinite(number) else None


def _payload(position: RoomPosition) -> dict[str, Any]:
    """One member as the client draws them. The board's z is the client's y."""
    return {
        "member_id": str(position.member.id),
        "name": position.member.display_name,
        "x": position.x,
        "y": position.z,
        "heading": position.heading,
        "ts": position.updated_at.isoformat(),
    }


@dataclass
class _Peer:
    websocket: WebSocket
    member: Member
    last_pos_at: float = 0.0


class PresenceHub:
    def __init__(self) -> None:
        self._rooms: dict[uuid.UUID, dict[int, _Peer]] = {}
        self._dirty: dict[uuid.UUID, set[uuid.UUID]] = {}
        self._flushing: dict[uuid.UUID, asyncio.Task[None]] = {}

    def present(self, room_id: uuid.UUID) -> frozenset[uuid.UUID]:
        """Member ids with an open socket in this room."""
        return frozenset(peer.member.id for peer in self._rooms.get(room_id, {}).values())

    async def join(self, room_id: uuid.UUID, websocket: WebSocket, member: Member) -> None:
        peers = self._rooms.setdefault(room_id, {})
        peers[id(websocket)] = _Peer(websocket=websocket, member=member)
        members = []
        for peer in peers.values():
            position = board.latest(room_id, peer.member.id)
            if position is not None:
                members.append(_payload(position))
        await websocket.send_json(
            {
                "type": "snapshot",
                "stale_after_seconds": get_settings().position_ttl_seconds,
                "members": members,
            }
        )

    async def move(
        self, room_id: uuid.UUID, websocket: WebSocket, member: Member, payload: dict[str, Any]
    ) -> None:
        """Take one position frame, at most one per MIN_POS_INTERVAL_SECONDS per socket."""
        peer = self._rooms.get(room_id, {}).get(id(websocket))
        if peer is None:
            return
        x = _number(payload.get("x"))
        y = _number(payload.get("y"))
        if x is None or y is None:
            return
        heading = _number(payload.get("heading"))
        now = time.monotonic()
        if now - peer.last_pos_at < MIN_POS_INTERVAL_SECONDS:
            return
        peer.last_pos_at = now
        board.report(member, room_id, x=x, z=y, heading=0.0 if heading is None else heading)
        self._dirty.setdefault(room_id, set()).add(member.id)
        if room_id not in self._flushing:
            self._flushing[room_id] = asyncio.create_task(self._flush(room_id))

    async def leave(self, room_id: uuid.UUID, websocket: WebSocket) -> None:
        """A closed socket removes its member at once, unless another socket holds them."""
        peers = self._rooms.get(room_id)
        if not peers:
            return
        peer = peers.pop(id(websocket), None)
        if not peers:
            self._rooms.pop(room_id, None)
        if peer is None:
            return
        if any(other.member.id == peer.member.id for other in peers.values()):
            return
        board.clear(room_id, peer.member.id)
        await self._broadcast(room_id, {"type": "gone", "member_ids": [str(peer.member.id)]})

    async def _flush(self, room_id: uuid.UUID) -> None:
        try:
            await asyncio.sleep(COALESCE_SECONDS)
            changed = self._dirty.pop(room_id, set())
        finally:
            self._flushing.pop(room_id, None)
        if not changed:
            return
        members = []
        for member_id in changed:
            position = board.latest(room_id, member_id)
            if position is not None:
                members.append(_payload(position))
        if members:
            await self._broadcast(room_id, {"type": "delta", "members": members})

    async def _broadcast(self, room_id: uuid.UUID, payload: dict[str, Any]) -> None:
        for peer in list(self._rooms.get(room_id, {}).values()):
            try:
                await peer.websocket.send_json(payload)
            except Exception:
                self._rooms.get(room_id, {}).pop(id(peer.websocket), None)


presence = PresenceHub()

"""In-process fan-out for room websockets.

Single process only: if you run several uvicorn workers, swap this for
Postgres LISTEN/NOTIFY or Redis pub/sub (see README).
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
from typing import Any

from starlette.websockets import WebSocket

log = logging.getLogger(__name__)


class RoomHub:
    def __init__(self) -> None:
        self._rooms: dict[str, set[WebSocket]] = {}
        self._loop: asyncio.AbstractEventLoop | None = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def join(self, room_id: str, websocket: WebSocket) -> None:
        self._rooms.setdefault(room_id, set()).add(websocket)

    async def leave(self, room_id: str, websocket: WebSocket) -> None:
        peers = self._rooms.get(room_id)
        if not peers:
            return
        peers.discard(websocket)
        if not peers:
            self._rooms.pop(room_id, None)

    async def send_to(self, channel: str, payload: dict[str, Any]) -> None:
        """Send one payload to every socket on a channel: a room or a member."""
        await self._send_all(channel, payload)

    def connection_count(self, room_id: str) -> int:
        return len(self._rooms.get(room_id, ()))

    async def _send_all(self, room_id: str, payload: dict[str, Any]) -> None:
        peers = list(self._rooms.get(room_id, ()))
        for websocket in peers:
            try:
                await websocket.send_json(payload)
            except Exception:
                await self.leave(room_id, websocket)

    def publish(self, room_id: str, payload: dict[str, Any]) -> None:
        """Callable from sync (threadpool) request handlers."""
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        with contextlib.suppress(RuntimeError):  # loop shutting down
            asyncio.run_coroutine_threadsafe(self._send_all(room_id, payload), loop)


hub = RoomHub()


def member_channel(member_id: object) -> str:
    """Channel key for one member's own connections.

    A room socket joins both its room and its member channel, so the server can
    push something to one person without putting it on a room feed. Standup
    notifications use this: the leader's sockets get the entry, a member's
    sockets never see another member's lines.
    """
    return f"member:{member_id}"

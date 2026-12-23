"""Table tennis matches carried over the room socket.

In memory, single process, exactly like the hub: a match lives as long as the
process does. The server never simulates the ball - it pairs two players and
passes the ball state and the result between them, so a phone that drops out
cannot leave the other one waiting on a server-side game.
"""

from __future__ import annotations

import time
import uuid
from dataclasses import dataclass, field

# a match nobody finished is forgotten after two hours
MATCH_TTL_SECONDS = 2 * 60 * 60


@dataclass
class Match:
    id: str
    room_id: str
    players: list[int]
    mode: str
    created_at: float = field(default_factory=time.time)
    finished: bool = False


_matches: dict[str, Match] = {}


def _sweep() -> None:
    now = time.time()
    for key, match in list(_matches.items()):
        if now - match.created_at > MATCH_TTL_SECONDS:
            _matches.pop(key, None)


def create(room_id: str, players: list[int], mode: str = "1v1") -> Match:
    _sweep()
    match = Match(
        id=uuid.uuid4().hex[:12],
        room_id=room_id,
        players=list(players),
        mode=mode,
    )
    _matches[match.id] = match
    return match


def get(match_id: str) -> Match | None:
    _sweep()
    return _matches.get(match_id)


def finish(match_id: str) -> Match | None:
    match = _matches.pop(match_id, None)
    if match is not None:
        match.finished = True
    return match

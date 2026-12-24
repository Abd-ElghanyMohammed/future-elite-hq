"""What one table tennis socket frame is allowed to carry.

A match between two members sends two kinds of frame, both as tt_ball: the side
that owns the physics sends the ball with the score it is keeping, and the other
side sends its paddle so the owner can play against where that player really is
instead of guessing. This module decides what survives: the narrowing lives here,
away from the socket and away from the database, so it can be checked on its own.

Nothing in here touches a connection, a session or a socket.
"""

from __future__ import annotations

BALL_HUD_MAX = 40
PADDLE_LIMIT = 10.0


def _vec3(value) -> list[float] | None:
    if not isinstance(value, (list, tuple)) or len(value) != 3:
        return None
    try:
        return [float(v) for v in value]
    except (TypeError, ValueError):
        return None


def ball_fields(payload) -> dict | None:
    """The fields of a tt_ball frame that may be forwarded, or None.

    A frame with nothing valid in it returns None and is not sent on: an empty
    round trip to the other player's screen is not worth the write.
    """
    if not isinstance(payload, dict):
        return None
    out: dict = {}

    position = _vec3(payload.get("p"))
    velocity = _vec3(payload.get("v"))
    if position is not None and velocity is not None:
        out["p"] = position
        out["v"] = velocity

    # the far side's paddle: a small number, and nothing else is accepted
    px = payload.get("px")
    if isinstance(px, (int, float)) and not isinstance(px, bool) and -PADDLE_LIMIT <= float(px) <= PADDLE_LIMIT:
        out["px"] = float(px)

    # the authority's score line, forwarded as-is so both screens print one line
    hud = payload.get("hud")
    if isinstance(hud, str) and len(hud) <= BALL_HUD_MAX:
        out["hud"] = hud

    # and the games, so the far side's HUD agrees with the authority's
    games = payload.get("games")
    if (
        isinstance(games, (list, tuple))
        and len(games) == 2
        and all(isinstance(g, int) and not isinstance(g, bool) and 0 <= g <= 9 for g in games)
    ):
        out["games"] = [int(games[0]), int(games[1])]

    return out or None

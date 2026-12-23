"""The session cookie.

The token used to live only in localStorage, which any script on the page can
read and which survives a closed tab. It now travels as an httpOnly cookie, so
the page cannot read it and the browser drops it when the session ends. The
bearer header is still accepted: the WebSocket handshake and any tool that talks
to the API directly use it.
"""

from __future__ import annotations

from fastapi import Response

COOKIE_NAME = "fe_session"
COOKIE_PATH = "/"


MARKER_NAME = "fe_has_session"


def set_session_cookie(response: Response, token: str, ttl_minutes: int, secure: bool = True) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        max_age=max(60, int(ttl_minutes) * 60),
        httponly=True,
        secure=secure,
        samesite="lax",
        path=COOKIE_PATH,
    )
    # a plain, readable hint that this browser holds a session. It carries no
    # secret and grants nothing; the page uses it only to decide whether to
    # paint its last known room while the first request is in flight.
    response.set_cookie(
        key=MARKER_NAME,
        value="1",
        max_age=max(60, int(ttl_minutes) * 60),
        httponly=False,
        secure=secure,
        samesite="lax",
        path=COOKIE_PATH,
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=COOKIE_NAME, path=COOKIE_PATH)
    response.delete_cookie(key=MARKER_NAME, path=COOKIE_PATH)

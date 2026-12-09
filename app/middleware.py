"""Cross-cutting HTTP behaviour: security headers and the anonymous request budget.

Added to the app before CORSMiddleware, so CORS wraps it and a 429 produced here
still reaches a browser on an allowed origin with the headers it needs to read it.
"""

from __future__ import annotations

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from . import ratelimit
from .config import _normalise_origin

# Everything a browser can be told without knowing what the app draws. A content
# security policy is deliberately absent: the 3D front end inlines its script and
# needs WebGL, so a policy strict enough to be worth having would break it, and a
# loose one would be decoration.
SECURITY_HEADERS: tuple[tuple[str, str], ...] = (
    ("X-Content-Type-Options", "nosniff"),
    ("X-Frame-Options", "DENY"),
    ("Referrer-Policy", "no-referrer"),
    ("Cross-Origin-Opener-Policy", "same-origin"),
    ("Permissions-Policy", "camera=(), microphone=(self), geolocation=()"),
)


class SecurityMiddleware:
    """Security headers on every response, plus a budget for anonymous requests."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        if scope.get("path", "").startswith("/api") and not headers.get("authorization"):
            client = scope.get("client")
            ip = ratelimit.client_ip(client[0] if client else None, headers.get("x-forwarded-for"))
            allowed, retry = ratelimit.anonymous_allowed(ip)
            if not allowed:
                response = JSONResponse(
                    {
                        "detail": f"Too many requests. Try again in {retry} seconds.",
                        "code": "too_many_requests",
                        "retry_after_seconds": retry,
                    },
                    status_code=429,
                    headers={"Retry-After": str(retry)},
                )
                await response(scope, receive, send)
                return

        https = (
            headers.get("x-forwarded-proto", "").lower() == "https"
            or scope.get("scheme") == "https"
        )

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                out = MutableHeaders(scope=message)
                for name, value in SECURITY_HEADERS:
                    out.setdefault(name, value)
                if https:
                    out.setdefault(
                        "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
                    )
            await send(message)

        await self.app(scope, receive, send_with_headers)


class NormaliseOriginMiddleware:
    """Lowercase the scheme and host of an incoming Origin header.

    Scheme and host are case-insensitive, but CORSMiddleware compares the header
    to the configured origins as an exact string. Normalising here means both
    sides are compared in the same form, so a configured origin matches however
    the client happened to spell it.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] in {"http", "websocket"}:
            scope = _with_normalised_origin(scope)
        await self.app(scope, receive, send)


def _with_normalised_origin(scope: Scope) -> Scope:
    """Return the scope with a lowercased Origin header, or the scope unchanged."""
    raw_headers = scope.get("headers") or []
    for index, (name, value) in enumerate(raw_headers):
        if name.lower() != b"origin":
            continue
        current = value.decode("latin-1")
        normalised = _normalise_origin(current)
        if normalised == current:
            return scope
        headers = list(raw_headers)
        headers[index] = (name, normalised.encode("latin-1"))
        updated = dict(scope)
        updated["headers"] = headers
        return updated
    return scope

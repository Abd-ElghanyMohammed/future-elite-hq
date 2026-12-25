"""Cross-cutting HTTP behaviour: security headers and the anonymous request budget.

Added to the app before CORSMiddleware, so CORS wraps it and a 429 produced here
still reaches a browser on an allowed origin with the headers it needs to read it.
"""

from __future__ import annotations

import time

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse, RedirectResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from . import db, ratelimit
from .config import _normalise_origin

# The 3D front end ships as one inline module script and sets inline styles, so
# script-src and style-src have to allow inline. Everything else is closed: no
# external script may be loaded, no plugin content, no base tag rewrite, and the
# page may not be framed. The only cross-origin host the app uses is Agora, for
# voice meetings; the API, the websocket and the config file are all its own
# origin, so the retired hosts that used to be listed here are gone.
# blob: is in connect-src because three's GLB loader reads a texture embedded in
# a model by fetching a blob: URL it builds itself; with that fetch refused, every
# map in every model comes back null and a screen shows the raw white factors it
# was modelled with. img-src already allowed blob:, so this only widens what the
# page may fetch from itself.
CONTENT_SECURITY_POLICY = (
    "default-src 'self'; "
    "script-src 'self' 'unsafe-inline'; "
    "style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data: blob: https://raw.githubusercontent.com; "
    "media-src 'self' data: blob:; "
    "font-src 'self' data:; "
    "connect-src 'self' blob: https://futureelitehq.alwaysdata.net wss://futureelitehq.alwaysdata.net "
    "https://raw.githubusercontent.com "
    "https://*.agora.io wss://*.agora.io https://*.agoraio.cn wss://*.agoraio.cn; "
    "worker-src 'self' blob:; "
    "frame-ancestors 'none'; "
    "base-uri 'none'; "
    "form-action 'self'; "
    "object-src 'none'"
)

SECURITY_HEADERS: tuple[tuple[str, str], ...] = (
    ("X-Content-Type-Options", "nosniff"),
    ("X-Frame-Options", "DENY"),
    ("Referrer-Policy", "no-referrer"),
    ("Cross-Origin-Opener-Policy", "same-origin"),
    ("Permissions-Policy", "camera=(), microphone=(self), geolocation=()"),
    ("Content-Security-Policy", CONTENT_SECURITY_POLICY),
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

        # Tell the background work whether anyone is here: an idle app lets its
        # database connections go, so the compute can sleep.
        db.mark_activity()

        https = (
            headers.get("x-forwarded-proto", "").lower() == "https"
            or scope.get("scheme") == "https"
        )
        started = time.perf_counter()

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                out = MutableHeaders(scope=message)
                # Server-side handler time, so a slow client can be told apart
                # from a slow server without reading the logs.
                out.setdefault(
                    "X-Process-Time", f"{(time.perf_counter() - started) * 1000:.1f}"
                )
                for name, value in SECURITY_HEADERS:
                    out.setdefault(name, value)
                if https:
                    out.setdefault(
                        "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
                    )
            await send(message)

        await self.app(scope, receive, send_with_headers)


class CachePolicyMiddleware:
    """Cache-Control for the app the API serves at /app/, and nothing else.

    The bundle is one index.html whose name never changes, and the files beside
    it (audio/, models/) are not content-hashed either: a new build overwrites
    them in place. With no Cache-Control at all a browser falls back to heuristic
    freshness from Last-Modified, so it can reuse an old build for minutes
    without asking the server - which is how two people opening the same URL
    ended up looking at different versions of the office. Nothing under /app/ is
    reused without a revalidation now, and the two files that name the build are
    not stored at all.
    """

    PREFIX = "/app/"
    # Revalidate on every load: an unchanged file costs a 304, not a download.
    SHELL = "no-cache, must-revalidate, max-age=0"
    # The build splits its JavaScript and CSS into files whose names carry a
    # content hash, so a change of content is a change of name. Those can be
    # kept forever: a new build asks for a name the browser has never seen, and
    # the old one is never served again. Everything without a hash in its name
    # - the models, the audio, the shell itself - still revalidates.
    HASHED_PREFIX = "/app/assets/"
    IMMUTABLE = "public, max-age=31536000, immutable"
    # Whoever reads these is asking which build is live. The answer may not come
    # from a cache.
    BUILD_INFO = "no-store, no-cache, must-revalidate, max-age=0"
    BUILD_INFO_PATHS = frozenset({"/app/version.json", "/app/config.json"})

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        path = scope.get("path", "")
        if scope["type"] != "http" or not (path == "/app" or path.startswith(self.PREFIX)):
            await self.app(scope, receive, send)
            return

        if path in self.BUILD_INFO_PATHS:
            value = self.BUILD_INFO
        elif path.startswith(self.HASHED_PREFIX):
            value = self.IMMUTABLE
        else:
            value = self.SHELL

        async def send_with_cache(message: Message) -> None:
            if message["type"] == "http.response.start":
                out = MutableHeaders(scope=message)
                # StaticFiles sends no cache header of its own, and this one is
                # the whole point of the middleware, so it is set outright.
                out["Cache-Control"] = value
            await send(message)

        await self.app(scope, receive, send_with_cache)


class ForwardedSchemeMiddleware:
    """Take the scheme from the proxy's X-Forwarded-Proto.

    Behind the platform proxy the ASGI scope always reports http, because TLS ends
    at the edge. Anything the framework builds from that scope then comes out as
    http: Starlette's trailing-slash redirect is the one that bites, because it
    sends the client to a plain-http URL that this app immediately redirects back
    to https - two extra hops and one request in the clear.

    A request the proxy reports as https is treated as https here, once, before
    anything else looks at the scope.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] in ("http", "websocket") and scope.get("scheme") != "https":
            forwarded = Headers(scope=scope).get("x-forwarded-proto", "")
            if forwarded.split(",")[0].strip().lower() == "https":
                scope = dict(scope)
                scope["scheme"] = "https"
        await self.app(scope, receive, send)


class HTTPSRedirectMiddleware:
    """Permanent redirect from plain http to https.

    The app sits behind a proxy that reports the original scheme in
    X-Forwarded-Proto. A request is treated as secure only when that header, or the
    connection scheme, says https. Requests that are not secure and are not aimed
    at a local address get a 301 to the same URL over https, so a local
    development server is never redirected into a loop.
    """

    LOCAL_HOSTS = ("localhost", "127.0.0.1", "0.0.0.0", "::1", "[::1]")

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http":
            headers = Headers(scope=scope)
            forwarded = headers.get("x-forwarded-proto", "").lower()
            secure = forwarded == "https" or scope.get("scheme") == "https"
            host = headers.get("x-forwarded-host") or headers.get("host") or ""
            bare_host = host.rsplit(":", 1)[0] if host.count(":") == 1 else host
            if not secure and host and not bare_host.startswith(self.LOCAL_HOSTS):
                path = scope.get("root_path", "") + scope.get("path", "/")
                query = scope.get("query_string", b"").decode("latin-1")
                url = f"https://{host}{path}"
                if query:
                    url = f"{url}?{query}"
                response = RedirectResponse(url, status_code=301)
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)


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

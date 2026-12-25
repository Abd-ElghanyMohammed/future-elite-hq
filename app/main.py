"""Application factory and startup wiring."""

from __future__ import annotations

import asyncio
import contextlib
import logging
import math
import uuid
from pathlib import Path

from fastapi import FastAPI, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.gzip import GZipMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import __version__, bootstrap, db, logsafe
from .api import (
    activity,
    auth,
    board,
    desktop,
    duel_ws,
    files,
    greeter,
    health,
    live_meetings,
    meetings,
    members,
    meta,
    posts,
    rooms,
    standups,
    tasks,
    tt,
    ws,
)
from .config import get_settings
from .errors import AppError
from .middleware import (
    CachePolicyMiddleware,
    ForwardedSchemeMiddleware,
    HTTPSRedirectMiddleware,
    NormaliseOriginMiddleware,
    SecurityMiddleware,
)
from .realtime import hub
from .services.sweep import sweep_quietly

log = logging.getLogger(__name__)

STATIC_DIR = Path(__file__).resolve().parent / "static"
FRONTEND_DIR = STATIC_DIR / "frontend"

# No build of this app registers a service worker, but /app/sw.js used to fall
# through to the app shell like any unknown path. A browser that kept a worker
# from an earlier build would go on answering navigations from that build's
# cached shell, and no response header can reach inside it. This is the file such
# a worker updates itself with: it drops every cache the origin has, unregisters
# and reloads the tabs it controls, so the next load comes from the network.
RETIRE_WORKER = """\
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
    await self.registration.unregister();
    const windows = await self.clients.matchAll({ type: 'window' });
    for (const client of windows) {
      try {
        client.navigate(client.url);
      } catch (error) {
        // the tab went away first
      }
    }
  })());
});
"""


def _json_float(value: float) -> float | str:
    """Validation errors echo the input they rejected. NaN and infinity are not JSON,
    so a body carrying one would turn a 422 into a 500 while building the response."""
    return value if math.isfinite(value) else repr(value)


class SPAStaticFiles(StaticFiles):
    """Static files that fall back to index.html so client-side routes work."""

    async def get_response(self, path: str, scope):
        try:
            return await super().get_response(path, scope)
        except StarletteHTTPException as exc:
            if exc.status_code == 404:
                return await super().get_response("index.html", scope)
            raise


# The sweep is a database query, and a database query every minute is what keeps
# the Neon compute awake - and billed - all night. While members are using the app
# it runs at its normal cadence; after a few quiet minutes it backs off, so the
# compute can reach the five idle minutes Neon needs before it scales to zero.
IDLE_AFTER_SECONDS = 180
IDLE_INTERVAL_SECONDS = 900


async def _sweep_forever(interval_seconds: int) -> None:
    while True:
        idle_for = db.seconds_since_activity()
        delay = interval_seconds if idle_for < IDLE_AFTER_SECONDS else max(
            interval_seconds, IDLE_INTERVAL_SECONDS
        )
        await asyncio.sleep(delay)
        await asyncio.to_thread(sweep_quietly)


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s %(message)s")

    if settings.secret_key_is_ephemeral:
        log.warning("SECRET_KEY is not set: using a temporary key, tokens die on restart")

    try:
        db.init_pool(settings.database_url)
        settings.upload_dir.mkdir(parents=True, exist_ok=True)
        bootstrap.run(settings)
    except Exception as exc:
        raise RuntimeError(
            "Database is not ready. Check DATABASE_URL and run `python -m app.migrate`."
        ) from exc

    hub.bind_loop(asyncio.get_running_loop())
    background = [asyncio.create_task(_sweep_forever(settings.sweep_interval_seconds))]

    try:
        yield
    finally:
        for task in background:
            task.cancel()
        for task in background:
            with contextlib.suppress(asyncio.CancelledError):
                await task
        db.close_pool()


def create_app() -> FastAPI:
    settings = get_settings()
    # A session token in a request line is a session token in the log file.
    logsafe.install()
    app = FastAPI(
        title="Future Elite HQ API",
        version=__version__,
        description="Team API for the Future Elite HQ office app.",
        lifespan=lifespan,
        # The API description is a map of every route and field. It is handy while
        # building the front end and unnecessary on a public host, so ENABLE_DOCS=0
        # closes /docs, /redoc and /openapi.json without touching anything else.
        docs_url="/docs" if settings.enable_docs else None,
        redoc_url="/redoc" if settings.enable_docs else None,
        openapi_url="/openapi.json" if settings.enable_docs else None,
    )

    # The app the API serves at /app/ has to be revalidated, not reused from a
    # browser cache: see CachePolicyMiddleware.
    app.add_middleware(CachePolicyMiddleware)

    # The shell, the JavaScript and the CSS are text and compress by about
    # seventy per cent. The host was sending all of it raw - a four megabyte
    # page and a 1.4 MB script, uncompressed - which over a mobile link is most
    # of the wait before anything appears. Images and the GLB models are already
    # compressed, and the minimum size keeps tiny responses from being wrapped
    # for nothing.
    app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=6)

    # Added before CORS so CORS wraps it: a 429 raised here still carries the
    # headers a browser on an allowed origin needs in order to read it.
    app.add_middleware(SecurityMiddleware)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Added last so it runs first: the Origin header is lowercased before CORS
    # compares it, which is what makes the comparison case-insensitive.
    app.add_middleware(NormaliseOriginMiddleware)

    # Outermost of all: a plain-http request is answered with a permanent redirect
    # to https before anything else touches it.
    app.add_middleware(HTTPSRedirectMiddleware)

    # Added after it, so it is even further out: the proxy's X-Forwarded-Proto
    # becomes the scope scheme before the redirect check or the router see it.
    app.add_middleware(ForwardedSchemeMiddleware)

    @app.exception_handler(AppError)
    async def handle_app_error(request: Request, exc: AppError) -> JSONResponse:
        content = {"detail": exc.message, "code": exc.code}
        headers = {}
        retry_after = getattr(exc, "retry_after", None)
        if retry_after:
            content["retry_after_seconds"] = int(retry_after)
            headers["Retry-After"] = str(int(retry_after))
        return JSONResponse(status_code=exc.status_code, content=content, headers=headers)

    @app.exception_handler(Exception)
    async def handle_unexpected(request: Request, exc: Exception) -> JSONResponse:
        """Never hand a stack trace, a query or a driver message to the client."""
        request_id = uuid.uuid4().hex[:12]
        log.exception("unhandled error %s on %s %s", request_id, request.method, request.url.path)
        return JSONResponse(
            status_code=500,
            content={
                "detail": "Internal server error",
                "code": "internal_error",
                "request_id": request_id,
            },
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(
        request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={
                "detail": "Request validation failed",
                "code": "validation_error",
                "errors": jsonable_encoder(exc.errors(), custom_encoder={float: _json_float}),
            },
        )

    modules = (
        health,
        meta,
        auth,
        members,
        posts,
        board,
        tasks,
        meetings,
        live_meetings,
        rooms,
        standups,
        activity,
        desktop,
        files,
        tt,
        greeter,
        duel_ws,
        ws,
    )
    for module in modules:
        app.include_router(module.router)
        admin_router = getattr(module, "admin_router", None)
        if admin_router is not None:
            app.include_router(admin_router)

    # The web UI ships with the API: one host, one origin, no CORS, no build step.
    # A built single-page front end dropped at app/static/frontend/ takes over /app/
    # and serves its index.html for unknown paths so client-side routes work.
    # Until that folder exists, the scaffold in app/static/ is served unchanged.
    # Defined before the mount so /app/sw.js is this script and not the shell.
    @app.get("/app/sw.js", include_in_schema=False)
    def retire_service_worker() -> Response:
        return Response(RETIRE_WORKER, media_type="application/javascript")

    if (FRONTEND_DIR / "index.html").is_file():
        app.mount("/app", SPAStaticFiles(directory=FRONTEND_DIR, html=True), name="ui")
    else:
        app.mount("/app", StaticFiles(directory=STATIC_DIR, html=True), name="ui")

    @app.get("/", include_in_schema=False)
    def root() -> RedirectResponse:
        return RedirectResponse(url="/app/")

    return app


app = create_app()

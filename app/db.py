"""Connection pool and transaction boundary.

Repositories take a cursor and never open connections; services open a session
here and pass its cursor down. That keeps transactions explicit and SQL in one layer.
"""

from __future__ import annotations

import contextlib
import logging
import os
import time
from collections.abc import Iterator

import threading

import psycopg2
import psycopg2.extras
import psycopg2.pool

log = logging.getLogger(__name__)

# Let psycopg2 adapt uuid.UUID parameters and return uuid columns as UUIDs.
psycopg2.extras.register_uuid()

_pool: psycopg2.pool.ThreadedConnectionPool | None = None
_dsn: str | None = None
_minconn = 0
_maxconn = 10

# Neon bills compute by the hour and only scales to zero after five minutes with
# no connection open at all. A pool that keeps even one idle connection alive
# therefore keeps the database awake around the clock: this project spent a
# month's compute allowance in three weeks doing exactly that. So the pool holds
# nothing when nobody is using the app - it is built on the first session and
# closed again after IDLE_CLOSE_SECONDS of silence, well inside Neon's window.
IDLE_CLOSE_SECONDS = float(os.environ.get("DB_IDLE_CLOSE_SECONDS", "120"))
_last_session = time.monotonic()
_last_activity = time.monotonic()
_reaper: threading.Thread | None = None


def mark_activity() -> None:
    """Called on every request, so the background work can tell busy from idle."""
    global _last_activity
    _last_activity = time.monotonic()


def seconds_since_activity() -> float:
    return time.monotonic() - _last_activity


def _close_idle_pool() -> None:
    """Close every pooled connection once the app has been quiet long enough."""
    global _pool
    while True:
        time.sleep(10.0)
        pool = _pool
        if pool is None:
            continue
        if time.monotonic() - _last_session < IDLE_CLOSE_SECONDS:
            continue
        try:
            pool.closeall()
        except Exception:  # a connection already gone is not a problem
            log.exception("closing idle database connections failed")
        _pool = None
        log.info("closed idle database connections after %.0fs", IDLE_CLOSE_SECONDS)


def _start_reaper() -> None:
    global _reaper
    if _reaper is not None and _reaper.is_alive():
        return
    _reaper = threading.Thread(target=_close_idle_pool, name="db-idle-reaper", daemon=True)
    _reaper.start()


def init_pool(dsn: str, minconn: int = 0, maxconn: int = 10) -> None:
    global _pool, _dsn, _minconn, _maxconn
    _minconn = minconn
    _maxconn = maxconn
    if _pool is not None and _dsn == dsn:
        return
    if _pool is not None:
        _pool.closeall()
        _pool = None
    _dsn = dsn
    _start_reaper()


def _open_pool() -> psycopg2.pool.ThreadedConnectionPool:
    """Build the pool on first use, so an idle app holds no connection at all."""
    global _pool
    if _pool is None:
        if _dsn is None:
            raise RuntimeError("database pool is not initialised")
        _pool = psycopg2.pool.ThreadedConnectionPool(_minconn, _maxconn, dsn=_dsn)
    return _pool


def close_pool() -> None:
    global _pool, _dsn
    if _pool is not None:
        _pool.closeall()
    _pool = None
    _dsn = None


# A burst of requests used to call the pool more times than it has connections
# and psycopg2 answered "connection pool exhausted", which the client saw as a
# 500. Waiting for a connection for a few milliseconds is always better than
# failing the request, so callers queue here first.
_session_gate = threading.BoundedSemaphore(6)


@contextlib.contextmanager
def session() -> Iterator[psycopg2.extras.RealDictCursor]:
    """A cursor in one transaction: commits on success, rolls back on error."""
    global _last_session
    _session_gate.acquire()
    conn = None
    cur = None
    attempt = 0
    try:
        while True:
            pool = _open_pool()
            try:
                conn = pool.getconn()
                # Neon suspends an idle compute and drops what is connected to it,
                # so a connection handed out of the pool can be dead before the
                # query runs. pool_pre_ping, in psycopg2 terms: look before using.
                if getattr(conn, "closed", 0):
                    pool.putconn(conn, close=True)
                    conn = pool.getconn()
                cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
                yield cur
                conn.commit()
                break
            except (psycopg2.OperationalError, psycopg2.InterfaceError):
                if conn is not None:
                    try:
                        pool.putconn(conn, close=True)
                    except Exception:
                        pass
                    conn = None
                if cur is not None:
                    try:
                        cur.close()
                    except Exception:
                        pass
                    cur = None
                attempt += 1
                if attempt > 1:
                    raise
                log.warning("database connection was dead; opening a fresh one and retrying once")
            except Exception:
                if conn is not None:
                    conn.rollback()
                raise
            finally:
                _last_session = time.monotonic()
    finally:
        if cur is not None:
            try:
                cur.close()
            except Exception:
                pass
        if conn is not None:
            try:
                _open_pool().putconn(conn)
            except Exception:
                pass
        _session_gate.release()


def ping() -> bool:
    try:
        with session() as cur:
            cur.execute("SELECT 1")
            cur.fetchone()
        return True
    except Exception:
        log.exception("database ping failed")
        return False

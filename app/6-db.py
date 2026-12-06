"""Connection pool and transaction boundary.

Repositories take a cursor and never open connections; services open a session
here and pass its cursor down. That keeps transactions explicit and SQL in one layer.
"""

from __future__ import annotations

import contextlib
import logging
from collections.abc import Iterator

import psycopg2
import psycopg2.extras
import psycopg2.pool

log = logging.getLogger(__name__)

# Let psycopg2 adapt uuid.UUID parameters and return uuid columns as UUIDs.
psycopg2.extras.register_uuid()

_pool: psycopg2.pool.ThreadedConnectionPool | None = None
_dsn: str | None = None


def init_pool(dsn: str, minconn: int = 1, maxconn: int = 10) -> None:
    global _pool, _dsn
    if _pool is not None and _dsn == dsn:
        return
    if _pool is not None:
        _pool.closeall()
    _pool = psycopg2.pool.ThreadedConnectionPool(minconn, maxconn, dsn=dsn)
    _dsn = dsn


def close_pool() -> None:
    global _pool, _dsn
    if _pool is not None:
        _pool.closeall()
    _pool = None
    _dsn = None


@contextlib.contextmanager
def session() -> Iterator[psycopg2.extras.RealDictCursor]:
    """A cursor in one transaction: commits on success, rolls back on error."""
    if _pool is None:
        raise RuntimeError("database pool is not initialised")
    conn = _pool.getconn()
    cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
    try:
        yield cur
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        cur.close()
        _pool.putconn(conn)


def ping() -> bool:
    try:
        with session() as cur:
            cur.execute("SELECT 1")
            cur.fetchone()
        return True
    except Exception:
        log.exception("database ping failed")
        return False

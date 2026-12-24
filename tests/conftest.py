"""Test harness.

Runs against a real Postgres database named after DATABASE_URL with a `_test`
suffix (override with TEST_DATABASE_URL). The database is created if missing and
migrated once per session; every test starts from empty tables and one ready admin.
"""

from __future__ import annotations

import os
import urllib.parse

import psycopg2
import pytest

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

ADMIN_USERNAME = "leader"
ADMIN_PASSWORD = "leader-initial-password"
ADMIN_NEW_PASSWORD = "leader-new-password-1"

os.environ["SECRET_KEY"] = "test-secret-key-do-not-use-in-production"
os.environ["ADMIN_USERNAME"] = ADMIN_USERNAME
os.environ["ADMIN_PASSWORD"] = ADMIN_PASSWORD
os.environ["ADMIN_DISPLAY_NAME"] = "Team Leader"
os.environ["SWEEP_INTERVAL_SECONDS"] = "3600"
os.environ["INACTIVITY_NUDGE_ENABLED"] = "false"
os.environ["TOKEN_TTL_MINUTES"] = "60"
os.environ["UPLOAD_DIR"] = os.path.join(BASE_DIR, "uploads-test")


def _with_dbname(url: str, dbname: str) -> str:
    parts = urllib.parse.urlsplit(url)
    return urllib.parse.urlunsplit(parts._replace(path="/" + dbname))


def _base_url() -> str:
    return os.environ.get("DATABASE_URL", "postgresql://postgres@127.0.0.1:5432/future_elite_hq")


TEST_DBNAME = os.environ.get("TEST_DATABASE_NAME", "future_elite_hq_test")
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL") or _with_dbname(_base_url(), TEST_DBNAME)
os.environ["DATABASE_URL"] = TEST_DATABASE_URL

TRUNCATE = (
    "TRUNCATE tt_results, meeting_sessions, room_positions, room_reads, messages, room_members, "
    "rooms, meetings, submissions, tasks, board_seen, reactions, posts, standups, members "
    "RESTART IDENTITY CASCADE"
)


@pytest.fixture(scope="session", autouse=True)
def database() -> None:
    admin_url = _with_dbname(TEST_DATABASE_URL, "postgres")
    conn = psycopg2.connect(admin_url)
    conn.autocommit = True
    try:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (TEST_DBNAME,))
            if cur.fetchone() is None:
                cur.execute(f'CREATE DATABASE "{TEST_DBNAME}"')
    finally:
        conn.close()

    from app.migrate import apply_migrations

    apply_migrations(TEST_DATABASE_URL)


@pytest.fixture()
def client(database):
    from fastapi.testclient import TestClient

    from app import db, security
    from app.main import create_app
    from app.repositories import members as members_repo

    truncate_conn = psycopg2.connect(TEST_DATABASE_URL)
    truncate_conn.autocommit = True
    try:
        with truncate_conn.cursor() as cur:
            cur.execute(TRUNCATE)
    finally:
        truncate_conn.close()

    # Rate-limit counters live in the process, so they outlive a table truncate.
    from app import ratelimit

    ratelimit.reset_all()

    db.init_pool(TEST_DATABASE_URL)
    with db.session() as cur:
        admin = members_repo.create(
            cur,
            display_name="Team Leader",
            username=ADMIN_USERNAME,
            password_hash=security.hash_password(ADMIN_PASSWORD),
            must_change_password=False,
            email="leader@example.com",
            role="Team Lead",
            avatar={},
            desk_slot=1,
            is_admin=True,
        )
        members_repo.set_profile(
            cur,
            admin.id,
            display_name=None,
            student_code="ADMIN-0001",
            phone="+201000000001",
            section="A",
        )

    app = create_app()
    # base_url points at a local host on purpose: the app redirects plain-http
    # requests aimed at a non-local host to https (app/middleware.py,
    # HTTPSRedirectMiddleware), and TestClient's default host is "testserver".
    with TestClient(app, base_url="http://127.0.0.1:8000") as test_client:
        yield test_client
    db.close_pool()

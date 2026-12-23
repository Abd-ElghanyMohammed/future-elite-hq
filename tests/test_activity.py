from __future__ import annotations

import datetime as dt

from app import db
from app.repositories import members as members_repo

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import auth, login, new_active_member


def _backdate(member_id: str, days: int) -> None:
    when = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=days)
    with db.session() as cur:
        members_repo.touch_last_seen(cur, member_id, when=when)


def test_login_records_last_seen(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    me = client.get("/api/me", headers=admin).json()
    assert me["last_seen_at"] is not None


def test_admin_activity_list_shows_who_is_online(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    quiet, _ = new_active_member(client, admin)
    _backdate(quiet["id"], days=9)

    body = client.get("/api/admin/activity", headers=admin).json()
    entries = {entry["member"]["id"]: entry for entry in body["members"]}
    assert entries[quiet["id"]]["is_online"] is False
    assert entries[quiet["id"]]["days_inactive"] >= 8

    admin_id = client.get("/api/me", headers=admin).json()["id"]
    assert entries[admin_id]["is_online"] is True
    assert body["online_count"] >= 1
    assert body["inactive_count"] >= 1


def test_admin_activity_filter_by_inactive_days(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    quiet, _ = new_active_member(client, admin)
    fresh, _ = new_active_member(client, admin)
    _backdate(quiet["id"], days=20)

    body = client.get("/api/admin/activity?inactive_days=10", headers=admin).json()
    ids = {entry["member"]["id"] for entry in body["members"]}
    assert quiet["id"] in ids
    assert fresh["id"] not in ids


def test_welcome_back_notice_after_a_long_absence(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    member, token = new_active_member(client, admin)

    _backdate(member["id"], days=10)

    # login reports the gap it just closed
    response = client.post(
        "/api/auth/login",
        json={"username": member["username"], "password": "member-password-123"},
    )
    notice = response.json()["away_notice"]
    assert notice is not None
    assert notice["threshold_days"] == 7
    assert 9.9 <= notice["days_away"] <= 10.1

    # a returning session sees it on the dashboard too
    _backdate(member["id"], days=12)
    summary = client.get("/api/board/summary", headers=auth(token)).json()
    assert summary["away_notice"]["days_away"] >= 11


def test_no_notice_for_a_recent_member(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    _, token = new_active_member(client, admin)
    summary = client.get("/api/board/summary", headers=auth(token)).json()
    assert summary["away_notice"] is None


def test_member_roster_carries_presence(client):
    from .helpers import activate, admin_token, auth, create_member

    admin_headers = auth(admin_token(client))
    created = create_member(client, admin_headers)
    idle = create_member(client, admin_headers)
    token = activate(client, created["member"]["username"], created["password"])
    rows = client.get("/api/members", headers=auth(token)).json()["members"]
    assert rows and all("last_seen_at" in r and "is_online" in r for r in rows)
    me = next(r for r in rows if r["username"] == created["member"]["username"])
    assert me["is_online"] is True and me["last_seen_at"]
    never = next(r for r in rows if r["username"] == idle["member"]["username"])
    assert never["last_seen_at"] is None and never["is_online"] is False

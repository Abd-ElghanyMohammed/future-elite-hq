"""Security behaviour: sign-in limits, lockout, token revocation, room and file access.

These are the rules the app promises, so they are pinned here: the login screen
reads the two rate-limit codes, and a member's boundary is the room they are in.
"""

from __future__ import annotations

import uuid

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import DEFAULT_MEMBER_PASSWORD, auth, create_member, login, new_active_member


def _login(client, username: str, password: str):
    return client.post("/api/auth/login", json={"username": username, "password": password})


# --------------------------------------------------------------------- sign-in


def test_the_first_three_wrong_passwords_are_plain_401(client):
    for _ in range(3):
        response = _login(client, ADMIN_USERNAME, "wrong-password-1")
        assert response.status_code == 401
        assert response.json() == {
            "detail": "Invalid username or password",
            "code": "unauthorized",
        }


def test_fourth_wrong_password_starts_a_cooldown(client):
    for _ in range(3):
        assert _login(client, ADMIN_USERNAME, "wrong-password-1").status_code == 401

    fourth = _login(client, ADMIN_USERNAME, "wrong-password-1")
    assert fourth.status_code == 429
    body = fourth.json()
    assert body["code"] == "too_many_attempts"
    assert body["retry_after_seconds"] > 0
    assert "Too many failed sign-in attempts" in body["detail"]
    assert fourth.headers["Retry-After"] == str(body["retry_after_seconds"])


def test_the_cooldown_ladder_is_60_then_120_then_the_lockout_window(client):
    """The 4th failure waits a minute, the 5th two, and the 6th the full window."""
    for _ in range(3):
        assert _login(client, ADMIN_USERNAME, "wrong-password-1").status_code == 401

    waits = []
    for _ in range(4):
        response = _login(client, ADMIN_USERNAME, "wrong-password-1")
        assert response.status_code == 429
        assert response.json()["code"] == "too_many_attempts"
        waits.append(response.json()["retry_after_seconds"])

    # Seconds are rounded up from the remaining wait, so allow a second of slack.
    assert 59 < waits[0] <= 61
    assert 119 < waits[1] <= 121
    assert 899 < waits[2] <= 901
    assert 899 < waits[3] <= 901


def test_the_right_password_is_refused_during_the_cooldown(client):
    for _ in range(4):
        _login(client, ADMIN_USERNAME, "wrong-password-1")

    blocked = _login(client, ADMIN_USERNAME, ADMIN_PASSWORD)
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "too_many_attempts"


def test_a_successful_sign_in_clears_the_counters(client):
    for _ in range(3):
        assert _login(client, ADMIN_USERNAME, "wrong-password-1").status_code == 401
    assert _login(client, ADMIN_USERNAME, ADMIN_PASSWORD).status_code == 200

    # The three failures are forgotten, so three more are still just 401s.
    for _ in range(3):
        assert _login(client, ADMIN_USERNAME, "wrong-password-1").status_code == 401


def test_ten_failures_lock_the_account(client):
    for _ in range(9):
        _login(client, ADMIN_USERNAME, "wrong-password-1")

    locked = _login(client, ADMIN_USERNAME, "wrong-password-1")
    assert locked.status_code == 423
    body = locked.json()
    assert body["code"] == "account_locked"
    assert body["retry_after_seconds"] > 0
    assert locked.headers["Retry-After"] == str(body["retry_after_seconds"])

    # Locked means locked: the right password is refused too.
    assert _login(client, ADMIN_USERNAME, ADMIN_PASSWORD).status_code == 423


def test_an_admin_reset_clears_a_lockout(client):
    from app import ratelimit

    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    created = create_member(client, admin)
    username = created["member"]["username"]

    for _ in range(10):
        _login(client, username, "wrong-password-1")
    assert _login(client, username, created["password"]).status_code == 423

    ratelimit.login_guard().forget(username)  # what reset-password does
    assert _login(client, username, created["password"]).status_code == 200


# --------------------------------------------------------------- token revocation


def test_changing_the_password_revokes_the_token_that_changed_it(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    created = create_member(client, admin)
    token = login(client, created["member"]["username"], created["password"])

    changed = client.patch(
        "/api/me/password",
        json={"current_password": created["password"], "new_password": DEFAULT_MEMBER_PASSWORD},
        headers=auth(token),
    )
    assert changed.status_code == 204

    assert client.get("/api/me", headers=auth(token)).status_code == 401
    fresh = login(client, created["member"]["username"], DEFAULT_MEMBER_PASSWORD)
    assert client.get("/api/me", headers=auth(fresh)).status_code == 200


def test_an_admin_password_reset_kills_the_members_sessions(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    member, token = new_active_member(client, admin)

    reset = client.post(f"/api/admin/members/{member['id']}/reset-password", headers=admin)
    assert reset.status_code == 200

    assert client.get("/api/me", headers=auth(token)).status_code == 401
    assert client.get("/api/posts", headers=auth(token)).status_code == 401


def test_a_token_for_a_removed_member_stops_working(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    member, token = new_active_member(client, admin)
    assert client.get("/api/posts", headers=auth(token)).status_code == 200

    assert client.delete(f"/api/admin/members/{member['id']}", headers=admin).status_code == 204
    assert client.get("/api/posts", headers=auth(token)).status_code == 401


# ------------------------------------------------------------------ room access


def _meeting_room(member_ids: list[uuid.UUID]) -> uuid.UUID:
    from app import db
    from app.repositories import rooms as rooms_repo

    with db.session() as cur:
        room_id = rooms_repo.create(
            cur,
            name=f"Private {uuid.uuid4().hex[:6]}",
            kind=__import__("app.models", fromlist=["RoomKind"]).RoomKind.MEETING,
        )
        for member_id in member_ids:
            rooms_repo.add_member(cur, room_id, member_id)
    return room_id


def test_a_private_room_is_closed_to_members_who_are_not_in_it(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    insider, insider_token = new_active_member(client, admin)
    outsider, outsider_token = new_active_member(client, admin)

    room_id = _meeting_room([uuid.UUID(insider["id"])])

    posted = client.post(
        f"/api/rooms/{room_id}/messages",
        json={"body": "only for us"},
        headers=auth(insider_token),
    )
    assert posted.status_code == 201

    # The outsider cannot read it, write to it, or learn that it exists.
    assert (
        client.get(f"/api/rooms/{room_id}/messages", headers=auth(outsider_token)).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/rooms/{room_id}/messages",
            json={"body": "hello?"},
            headers=auth(outsider_token),
        ).status_code
        == 404
    )
    assert (
        client.get(f"/api/rooms/{room_id}/positions", headers=auth(outsider_token)).status_code
        == 404
    )
    listed = client.get("/api/rooms", headers=auth(outsider_token)).json()["rooms"]
    assert str(room_id) not in {room["id"] for room in listed}

    # The insider still sees the room they are in.
    assert (
        client.get(f"/api/rooms/{room_id}/messages", headers=auth(insider_token)).status_code == 200
    )


def test_a_voice_note_cannot_be_downloaded_from_outside_its_room(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    insider, insider_token = new_active_member(client, admin)
    outsider, outsider_token = new_active_member(client, admin)
    room_id = _meeting_room([uuid.UUID(insider["id"])])

    sent = client.post(
        f"/api/rooms/{room_id}/messages/voice",
        files={"file": ("note.webm", b"\x1aE\xdf\xa3" + b"\x00" * 64, "audio/webm")},
        headers=auth(insider_token),
    )
    assert sent.status_code == 201, sent.text
    file_url = sent.json()["file_url"]
    assert file_url

    assert client.get(file_url, headers=auth(outsider_token)).status_code == 403
    assert client.get(file_url, headers=auth(insider_token)).status_code == 200


def test_an_unrecorded_file_key_is_a_404(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    token = new_active_member(client, admin)[1]
    assert client.get("/api/files/voice/deadbeef.webm", headers=auth(token)).status_code == 404
    assert client.get("/api/files/submissions/deadbeef.pdf", headers=auth(token)).status_code == 404


# ------------------------------------------------------------ headers and budget


def test_every_response_carries_the_security_headers(client):
    response = client.get("/api/meta")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "no-referrer"
    assert "camera=()" in response.headers["permissions-policy"]


def test_anonymous_requests_have_a_budget(client):
    from app.config import get_settings

    limit = get_settings().unauth_requests_per_minute
    for _ in range(limit):
        assert client.get("/api/meta").status_code == 200

    blocked = client.get("/api/meta")
    assert blocked.status_code == 429
    assert blocked.json()["code"] == "too_many_requests"
    assert blocked.headers["Retry-After"]


def test_changing_the_case_of_a_username_does_not_reset_the_cooldown(client):
    """The guard keys on the username, so a case variant must not buy new tries."""
    for _ in range(3):
        assert _login(client, ADMIN_USERNAME.upper(), "wrong-password-1").status_code == 401

    fourth = _login(client, ADMIN_USERNAME, "wrong-password-1")
    assert fourth.status_code == 429
    assert fourth.json()["code"] == "too_many_attempts"


def test_a_token_in_a_request_line_is_redacted_before_it_is_logged():
    import logging

    from app import logsafe

    record = logging.LogRecord(
        "uvicorn.error",
        logging.INFO,
        __file__,
        1,
        '127.0.0.1:1 - "WebSocket /ws/rooms/r1?token=%s" [accepted]',
        ("abc.def.ghi",),
        None,
    )
    assert logsafe.RedactTokens().filter(record) is True
    logged = record.getMessage()
    assert "abc.def.ghi" not in logged
    assert 'token=[redacted]" [accepted]' in logged


def test_the_api_description_is_not_served_by_default(client):
    assert client.get("/openapi.json").status_code == 404
    assert client.get("/docs").status_code == 404

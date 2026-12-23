from __future__ import annotations

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import DEFAULT_MEMBER_PASSWORD, activate, auth, create_member, login


def test_health_needs_no_token(client):
    response = client.get("/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["database"] == "ok"


def test_login_returns_token_and_flags(client):
    response = client.post(
        "/api/auth/login", json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD}
    )
    assert response.status_code == 200
    body = response.json()
    assert body["token"]
    assert body["member"]["username"] == ADMIN_USERNAME
    assert body["member"]["is_admin"] is True
    assert body["must_change_password"] is False
    assert body["profile_completed"] is True
    assert "password_hash" not in body["member"]
    assert "password" not in body["member"]


def test_login_is_case_insensitive_on_username(client):
    response = client.post(
        "/api/auth/login", json={"username": ADMIN_USERNAME.upper(), "password": ADMIN_PASSWORD}
    )
    assert response.status_code == 200


def test_login_rejects_wrong_password(client):
    response = client.post(
        "/api/auth/login", json={"username": ADMIN_USERNAME, "password": "wrong-password"}
    )
    assert response.status_code == 401
    assert response.json()["code"] == "unauthorized"


def test_login_rejects_unknown_user(client):
    response = client.post(
        "/api/auth/login", json={"username": "nobody-here", "password": "whatever-123"}
    )
    assert response.status_code == 401


def test_protected_route_needs_a_token(client):
    assert client.get("/api/me").status_code == 401
    assert client.get("/api/me", headers=auth("not-a-token")).status_code == 401


def test_me_returns_private_profile_fields(client):
    token = login(client, ADMIN_USERNAME, ADMIN_PASSWORD)
    body = client.get("/api/me", headers=auth(token)).json()
    assert body["student_code"] == "ADMIN-0001"
    assert body["phone"] == "+201000000001"
    assert body["profile_completed"] is True
    assert "password_hash" not in body


def test_first_login_gates_until_password_and_profile_are_done(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    created = create_member(client, admin)
    token = login(client, created["member"]["username"], created["password"])
    headers = auth(token)

    blocked = client.get("/api/posts", headers=headers)
    assert blocked.status_code == 403
    assert blocked.json()["code"] == "password_change_required"

    changed = client.patch(
        "/api/me/password",
        json={"current_password": created["password"], "new_password": DEFAULT_MEMBER_PASSWORD},
        headers=headers,
    )
    assert changed.status_code == 204

    # The token that changed the password is revoked with it; sign in again.
    assert client.get("/api/posts", headers=headers).status_code == 401
    headers = auth(login(client, created["member"]["username"], DEFAULT_MEMBER_PASSWORD))

    still_blocked = client.get("/api/posts", headers=headers)
    assert still_blocked.status_code == 403
    assert still_blocked.json()["code"] == "profile_incomplete"

    completed = client.patch(
        "/api/me/profile",
        json={
            "student_code": "SC-2026-0001",
            "phone": "0101 234 5678",
            "section": "Section 3",
        },
        headers=headers,
    )
    assert completed.status_code == 200
    assert completed.json()["profile_completed"] is True
    assert completed.json()["phone"] == "01012345678"
    assert completed.json()["department"] == "Cybersecurity"

    assert client.get("/api/posts", headers=headers).status_code == 200


def test_password_change_requires_the_current_password(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    created = create_member(client, admin)
    activate(client, created["member"]["username"], created["password"])

    fresh = login(client, created["member"]["username"], DEFAULT_MEMBER_PASSWORD)
    wrong = client.patch(
        "/api/me/password",
        json={"current_password": "not-the-password", "new_password": "another-password-1"},
        headers=auth(fresh),
    )
    assert wrong.status_code == 403

    old_login = client.post(
        "/api/auth/login",
        json={"username": created["member"]["username"], "password": created["password"]},
    )
    assert old_login.status_code == 401


def test_member_can_change_own_username_from_the_profile_form(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    created = create_member(client, admin)
    old_username = created["member"]["username"]
    token = activate(client, old_username, created["password"])
    headers = auth(token)

    new_username = f"renamed{old_username[-6:]}"
    renamed = client.patch(
        "/api/me/profile",
        json={
            "student_code": "SC-2026-9001",
            "phone": "+201012345678",
            "section": "B",
            "username": new_username,
        },
        headers=headers,
    )
    assert renamed.status_code == 200, renamed.text
    assert renamed.json()["username"] == new_username

    # The token they already hold keeps working; saving a new username does not sign them out.
    assert client.get("/api/posts", headers=headers).status_code == 200
    assert client.get("/api/me", headers=headers).json()["username"] == new_username

    # The old username stops signing in and the new one starts.
    old_login = client.post(
        "/api/auth/login", json={"username": old_username, "password": DEFAULT_MEMBER_PASSWORD}
    )
    assert old_login.status_code == 401
    new_login = client.post(
        "/api/auth/login", json={"username": new_username, "password": DEFAULT_MEMBER_PASSWORD}
    )
    assert new_login.status_code == 200

    # A username somebody else already has is a clean 409, not a 500.
    taken = client.patch(
        "/api/me/profile",
        json={
            "student_code": "SC-2026-9001",
            "phone": "+201012345678",
            "section": "B",
            "username": ADMIN_USERNAME,
        },
        headers=headers,
    )
    assert taken.status_code == 409, taken.text
    assert taken.json()["code"] == "conflict"
    assert "already taken" in taken.json()["detail"]

    # The format rules from the admin create path apply here too.
    bad = client.patch(
        "/api/me/profile",
        json={
            "student_code": "SC-2026-9001",
            "phone": "+201012345678",
            "section": "B",
            "username": "Not A Username!",
        },
        headers=headers,
    )
    assert bad.status_code == 422, bad.text

    # Uppercase is normalised, not rejected.
    shouted = client.patch(
        "/api/me/profile",
        json={
            "student_code": "SC-2026-9001",
            "phone": "+201012345678",
            "section": "B",
            "username": new_username.upper(),
        },
        headers=headers,
    )
    assert shouted.status_code == 200, shouted.text
    assert shouted.json()["username"] == new_username


def test_logout_revokes_every_token_issued_before_it(client):
    token = login(client, ADMIN_USERNAME, ADMIN_PASSWORD)
    headers = auth(token)
    assert client.get("/api/me", headers=headers).status_code == 200

    assert client.post("/api/auth/logout", headers=headers).status_code == 204

    # The token is dead, not merely forgotten by one browser.
    assert client.get("/api/me", headers=headers).status_code == 401
    assert client.get("/api/rooms", headers=headers).status_code == 401

    # Signing in again mints a token that works.
    fresh = login(client, ADMIN_USERNAME, ADMIN_PASSWORD)
    assert client.get("/api/me", headers=auth(fresh)).status_code == 200


def test_logout_needs_a_token(client):
    assert client.post("/api/auth/logout").status_code == 401

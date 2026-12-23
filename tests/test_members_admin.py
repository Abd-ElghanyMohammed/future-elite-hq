from __future__ import annotations

import re

from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME
from .helpers import activate, auth, create_member, login

PASSWORD_PATTERN = re.compile(r"^[a-z]+-[a-z]+-[a-z]+\d{2}$")


def test_admin_creates_member_and_password_is_returned_once(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    created = create_member(client, admin)

    assert PASSWORD_PATTERN.match(created["password"]), created["password"]
    member = created["member"]
    assert member["must_change_password"] is True
    assert member["profile_completed"] is False
    assert member["desk_slot"] >= 2  # 1 belongs to the seeded admin

    # the password works exactly once, and is never readable again
    token = login(client, member["username"], created["password"])
    assert token
    detail = client.get(f"/api/admin/members/{member['id']}", headers=admin).json()
    assert "password" not in detail
    listing = client.get("/api/members", headers=admin).json()
    for entry in listing["members"]:
        assert "password" not in entry
        assert "password_hash" not in entry


def test_generated_passwords_are_unique(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    passwords = {create_member(client, admin)["password"] for _ in range(5)}
    assert len(passwords) == 5


def test_roster_hides_private_fields_but_admin_shape_has_them(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    created = create_member(client, admin)
    activate(client, created["member"]["username"], created["password"])

    member_token = login(client, created["member"]["username"], "member-password-123")
    roster = client.get("/api/members", headers=auth(member_token)).json()["members"]
    assert roster
    for entry in roster:
        assert "email" not in entry
        assert "student_code" not in entry
        assert "phone" not in entry
        assert "must_change_password" not in entry

    admin_list = client.get("/api/admin/members", headers=admin).json()["members"]
    entry = next(item for item in admin_list if item["id"] == created["member"]["id"])
    assert entry["student_code"].startswith("SC-")
    assert entry["phone"]
    assert entry["email"] == created["member"]["email"]


def test_admin_updates_member_fields(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    created = create_member(client, admin)
    member_id = created["member"]["id"]

    updated = client.patch(
        f"/api/admin/members/{member_id}",
        json={
            "username": "renamed.member",
            "desk_slot": 42,
            "section": "C",
        },
        headers=admin,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["username"] == "renamed.member"
    assert updated.json()["desk_slot"] == 42

    conflict = client.patch(f"/api/admin/members/{member_id}", json={"desk_slot": 1}, headers=admin)
    assert conflict.status_code == 409


def test_department_is_fixed_and_not_editable(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))

    # Department is not part of the create contract, so sending one is rejected.
    rejected_create = client.post(
        "/api/admin/members",
        json={"display_name": "Wrong Dept", "username": "wrong.dept", "department": "Design"},
        headers=admin,
    )
    assert rejected_create.status_code == 422

    created = create_member(client, admin)
    assert created["member"]["department"] == "Cybersecurity"

    # The admin editor cannot change it either.
    rejected_update = client.patch(
        f"/api/admin/members/{created['member']['id']}",
        json={"department": "Software Engineering"},
        headers=admin,
    )
    assert rejected_update.status_code == 422

    detail = client.get(f"/api/admin/members/{created['member']['id']}", headers=admin)
    assert detail.json()["department"] == "Cybersecurity"

    # The profile form cannot set it, and the member still reads it back.
    token = login(client, created["member"]["username"], created["password"])
    headers = auth(token)
    client.patch(
        "/api/me/password",
        json={"current_password": created["password"], "new_password": "member-password-123"},
        headers=headers,
    )
    # A password change revokes the token that made it, so sign in again.
    headers = auth(login(client, created["member"]["username"], "member-password-123"))
    rejected_profile = client.patch(
        "/api/me/profile",
        json={
            "student_code": "SC-DEPT-0001",
            "phone": "+201012345678",
            "department": "Design",
            "section": "B",
        },
        headers=headers,
    )
    assert rejected_profile.status_code == 422

    completed = client.patch(
        "/api/me/profile",
        json={"student_code": "SC-DEPT-0001", "phone": "+201012345678", "section": "B"},
        headers=headers,
    )
    assert completed.status_code == 200, completed.text
    assert completed.json()["department"] == "Cybersecurity"

    # It is read-only everywhere it is shown, including the roster.
    roster = client.get("/api/members", headers=headers).json()["members"]
    assert all(entry["department"] == "Cybersecurity" for entry in roster)


def test_duplicate_username_is_rejected(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    created = create_member(client, admin)
    response = client.post(
        "/api/admin/members",
        json={"display_name": "Copy", "username": created["member"]["username"]},
        headers=admin,
    )
    assert response.status_code == 409


def test_reset_password_returns_new_password_once(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    created = create_member(client, admin)
    member_id = created["member"]["id"]

    reset = client.post(f"/api/admin/members/{member_id}/reset-password", headers=admin)
    assert reset.status_code == 200
    new_password = reset.json()["password"]
    assert PASSWORD_PATTERN.match(new_password)
    assert reset.json()["member"]["must_change_password"] is True

    assert (
        client.post(
            "/api/auth/login",
            json={"username": created["member"]["username"], "password": created["password"]},
        ).status_code
        == 401
    )
    assert login(client, created["member"]["username"], new_password)


def test_delete_is_soft_and_blocks_login(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    created = create_member(client, admin)
    member_id = created["member"]["id"]

    assert client.delete(f"/api/admin/members/{member_id}", headers=admin).status_code == 204

    roster = client.get("/api/admin/members", headers=admin).json()["members"]
    assert all(entry["id"] != member_id for entry in roster)
    assert (
        client.post(
            "/api/auth/login",
            json={"username": created["member"]["username"], "password": created["password"]},
        ).status_code
        == 401
    )
    assert client.get(f"/api/admin/members/{member_id}", headers=admin).status_code == 404


def test_admin_cannot_delete_self(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    me = client.get("/api/me", headers=admin).json()
    response = client.delete(f"/api/admin/members/{me['id']}", headers=admin)
    assert response.status_code == 403


def test_members_cannot_use_admin_endpoints(client):
    admin = auth(login(client, ADMIN_USERNAME, ADMIN_PASSWORD))
    created = create_member(client, admin)
    token = activate(client, created["member"]["username"], created["password"])
    headers = auth(token)

    assert client.get("/api/admin/members", headers=headers).status_code == 403
    assert (
        client.post(
            "/api/admin/members", json={"display_name": "X", "username": "xxxx"}, headers=headers
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/admin/tasks",
            json={"title": "X", "assignee_id": created["member"]["id"]},
            headers=headers,
        ).status_code
        == 403
    )
    assert client.get("/api/admin/activity", headers=headers).status_code == 403


def _admin_headers(client, username, password):
    return auth(login(client, username, password))


def test_a_sole_admin_cannot_demote_themselves(client):

    headers = _admin_headers(client, ADMIN_USERNAME, ADMIN_PASSWORD)
    me = client.get("/api/me", headers=headers).json()
    refused = client.patch(
        f"/api/admin/members/{me['id']}", json={"is_admin": False}, headers=headers
    )
    assert refused.status_code == 409
    assert refused.json()["code"] == "conflict"
    assert "only admin" in refused.json()["detail"]
    # No state change.
    assert client.get("/api/me", headers=headers).json()["is_admin"] is True


def test_the_last_admin_cannot_be_removed_or_demoted(client):
    headers = _admin_headers(client, ADMIN_USERNAME, ADMIN_PASSWORD)
    me = client.get("/api/me", headers=headers).json()

    # A second admin exists, so the leader may promote and then demote them.
    other = create_member(client, headers, is_admin=True)["member"]
    promoted = client.get(f"/api/admin/members/{other['id']}", headers=headers).json()
    assert promoted["is_admin"] is True

    demoted = client.patch(
        f"/api/admin/members/{other['id']}", json={"is_admin": False}, headers=headers
    )
    assert demoted.status_code == 200 and demoted.json()["is_admin"] is False

    # Now the leader is the only admin: removing them is refused.
    removed = client.delete(f"/api/admin/members/{me['id']}", headers=headers)
    assert removed.status_code == 403
    assert removed.json()["code"] == "forbidden"

    # And so is a self-demotion, because nobody would be left.
    refused = client.patch(
        f"/api/admin/members/{me['id']}", json={"is_admin": False}, headers=headers
    )
    assert refused.status_code == 409
    assert client.get("/api/me", headers=headers).json()["is_admin"] is True


def test_demoting_yourself_is_allowed_when_another_admin_remains(client):
    headers = _admin_headers(client, ADMIN_USERNAME, ADMIN_PASSWORD)
    me = client.get("/api/me", headers=headers).json()
    create_member(client, headers, is_admin=True)

    demoted = client.patch(
        f"/api/admin/members/{me['id']}", json={"is_admin": False}, headers=headers
    )
    assert demoted.status_code == 200
    assert demoted.json()["is_admin"] is False

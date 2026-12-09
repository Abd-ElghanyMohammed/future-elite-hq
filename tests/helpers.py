from __future__ import annotations

import uuid

DEFAULT_MEMBER_PASSWORD = "member-password-123"


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def login(client, username: str, password: str) -> str:
    response = client.post("/api/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200, response.text
    return response.json()["token"]


def admin_token(client) -> str:
    from .conftest import ADMIN_PASSWORD, ADMIN_USERNAME

    return login(client, ADMIN_USERNAME, ADMIN_PASSWORD)


def create_member(client, admin_headers: dict, **overrides) -> dict:
    suffix = uuid.uuid4().hex[:6]
    payload = {
        "display_name": f"Member {suffix}",
        "username": f"member{suffix}",
        "email": f"member{suffix}@example.com",
        "role": "Member",
        "section": "A",
    }
    payload.update(overrides)
    response = client.post("/api/admin/members", json=payload, headers=admin_headers)
    assert response.status_code == 201, response.text
    return response.json()


def activate(
    client, username: str, password: str, new_password: str = DEFAULT_MEMBER_PASSWORD
) -> str:
    """Change the temporary password and complete the profile; returns a usable token.

    Changing the password revokes every token minted before it, so the client
    signs in again with the new password - which is what a browser does too.
    """
    token = login(client, username, password)

    changed = client.patch(
        "/api/me/password",
        json={"current_password": password, "new_password": new_password},
        headers=auth(token),
    )
    assert changed.status_code == 204, changed.text

    token = login(client, username, new_password)
    headers = auth(token)

    profile = client.patch(
        "/api/me/profile",
        json={
            "student_code": f"SC-{uuid.uuid4().hex[:10]}",
            "phone": "+201012345678",
            "section": "B",
        },
        headers=headers,
    )
    assert profile.status_code == 200, profile.text
    return token


def new_active_member(client, admin_headers: dict, **overrides) -> tuple[dict, str]:
    """Create a member through the API and leave them ready to use the app."""
    created = create_member(client, admin_headers, **overrides)
    token = activate(client, created["member"]["username"], created["password"])
    return created["member"], token

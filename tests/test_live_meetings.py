"""Voice meetings: Agora token, shared monthly cap, start/end/usage."""

from __future__ import annotations

import base64
import dataclasses
import hmac
import struct
import zlib
from hashlib import sha256

import pytest

from app import agora
from app.config import get_settings
from app.services import meeting_sessions

from .helpers import admin_token, auth

APP_ID = "a" * 32
CERT = "b" * 32


@pytest.fixture()
def agora_on(monkeypatch):
    settings = dataclasses.replace(
        get_settings(), agora_app_id=APP_ID, agora_app_certificate=CERT, meeting_monthly_cap=3
    )
    monkeypatch.setattr(meeting_sessions, "get_settings", lambda: settings)
    return settings


def _headers(client):
    return auth(admin_token(client))


def test_token_layout_and_signature():
    token = agora.build_rtc_token(
        APP_ID, CERT, "room1", 42, 7200, issued_at=1_700_000_000, salt=123
    )
    assert token.startswith("007")
    raw = zlib.decompress(base64.b64decode(token[3:]))
    sig_len = struct.unpack_from("<H", raw)[0]
    signature, info = raw[2 : 2 + sig_len], raw[2 + sig_len :]
    key = hmac.new(struct.pack("<I", 1_700_000_000), CERT.encode(), sha256).digest()
    key = hmac.new(struct.pack("<I", 123), key, sha256).digest()
    assert signature == hmac.new(key, info, sha256).digest()
    assert APP_ID.encode() in info and b"room1" in info and b"42" in info
    assert CERT.encode() not in raw


def test_start_returns_token_and_counts(client, agora_on):
    headers = _headers(client)
    r = client.post("/api/meetings/start", headers=headers)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["app_id"] == APP_ID
    assert body["token"].startswith("007")
    assert isinstance(body["uid"], int) and body["uid"] > 0
    assert body["joined"] is False
    assert body["usage"]["used"] == 1 and body["usage"]["cap"] == 3
    assert CERT not in r.text

    usage = client.get("/api/meetings/usage", headers=headers).json()
    assert usage["used"] == 1 and usage["remaining"] == 2


def test_cap_refuses_the_next_meeting(client, agora_on):
    headers = _headers(client)
    for _ in range(3):
        assert client.post("/api/meetings/start", headers=headers).status_code == 200
    r = client.post("/api/meetings/start", headers=headers)
    assert r.status_code == 409
    assert r.json()["code"] == "meeting_cap_reached"
    assert client.get("/api/meetings/usage", headers=headers).json()["used"] == 3


def test_join_does_not_use_a_slot_and_end_is_recorded(client, agora_on):
    headers = _headers(client)
    first = client.post("/api/meetings/start", headers=headers).json()
    joined = client.post(
        "/api/meetings/start", json={"meeting_id": first["meeting_id"]}, headers=headers
    ).json()
    assert joined["joined"] is True
    assert joined["channel"] == first["channel"]
    assert joined["usage"]["used"] == 1
    refreshed = client.post(
        "/api/meetings/start",
        json={"meeting_id": first["meeting_id"], "uid": joined["uid"]},
        headers=headers,
    ).json()
    assert refreshed["uid"] == joined["uid"] == first["uid"] and refreshed["usage"]["used"] == 1

    ended = client.post(
        "/api/meetings/end", json={"meeting_id": first["meeting_id"]}, headers=headers
    )
    assert ended.status_code == 200, ended.text
    assert ended.json()["ended_at"]
    again = client.post(
        "/api/meetings/end", json={"meeting_id": first["meeting_id"]}, headers=headers
    )
    assert again.json()["ended_at"] == ended.json()["ended_at"]
    late = client.post(
        "/api/meetings/start", json={"meeting_id": first["meeting_id"]}, headers=headers
    )
    assert late.status_code == 409 and late.json()["code"] == "meeting_ended"


def test_requires_auth_and_config(client):
    assert client.post("/api/meetings/start").status_code == 401
    assert client.get("/api/meetings/usage").status_code == 401
    headers = _headers(client)
    r = client.post("/api/meetings/start", headers=headers)
    if not (get_settings().agora_app_id and get_settings().agora_app_certificate):
        assert r.status_code == 503 and r.json()["code"] == "agora_not_configured"
        assert client.get("/api/meetings/usage", headers=headers).json()["used"] == 0


def test_member_uid_rule():
    import uuid

    assert meeting_sessions.member_uid(uuid.UUID("00000000-aaaa-bbbb-cccc-dddddddddddd")) == 1
    assert (
        meeting_sessions.member_uid(uuid.UUID("12345678-aaaa-bbbb-cccc-dddddddddddd")) == 0x12345678
    )
    assert (
        meeting_sessions.member_uid(uuid.UUID("fffffffe-aaaa-bbbb-cccc-dddddddddddd")) == 0x7FFFFFFE
    )
    assert meeting_sessions.member_uid(uuid.UUID("80000001-aaaa-bbbb-cccc-dddddddddddd")) == 1

"""Agora RTC AccessToken2 ("007") builder.

Pure standard library, no SDK. The byte layout follows Agora's published reference
implementation (AgoraIO/Tools, DynamicKey/AgoraDynamicKey/python3). Only the RTC
service with the publisher role is supported.

The App Certificate is a signing secret: it is only ever used to sign, and it is
never logged or returned.
"""

from __future__ import annotations

import base64
import hmac
import secrets
import struct
import time
import zlib
from hashlib import sha256

_RTC_SERVICE = 1
_JOIN_CHANNEL = 1
_PUBLISH_AUDIO = 2
_PUBLISH_VIDEO = 3
_PUBLISH_DATA = 4


def _u16(value: int) -> bytes:
    return struct.pack("<H", value)


def _u32(value: int) -> bytes:
    return struct.pack("<I", value)


def _string(value: bytes) -> bytes:
    return _u16(len(value)) + value


def build_rtc_token(
    app_id: str,
    app_certificate: str,
    channel: str,
    uid: int,
    lifetime_seconds: int,
    *,
    issued_at: int | None = None,
    salt: int | None = None,
) -> str:
    """Return a publisher token for `uid` in `channel`, valid for `lifetime_seconds`.

    `issued_at` and `salt` exist so tests can compare against the reference output.
    """
    issue_ts = int(time.time()) if issued_at is None else issued_at
    salt = secrets.randbelow(99999999) + 1 if salt is None else salt

    privileges = b"".join(
        _u16(key) + _u32(lifetime_seconds)
        for key in (_JOIN_CHANNEL, _PUBLISH_AUDIO, _PUBLISH_VIDEO, _PUBLISH_DATA)
    )
    service = (
        _u16(_RTC_SERVICE)
        + _u16(4)
        + privileges
        + _string(channel.encode("utf-8"))
        + _string(b"" if uid == 0 else str(uid).encode("utf-8"))
    )
    signing_info = (
        _string(app_id.encode("utf-8"))
        + _u32(issue_ts)
        + _u32(lifetime_seconds)
        + _u32(salt)
        + _u16(1)
        + service
    )
    key = hmac.new(_u32(issue_ts), app_certificate.encode("utf-8"), sha256).digest()
    key = hmac.new(_u32(salt), key, sha256).digest()
    signature = hmac.new(key, signing_info, sha256).digest()
    packed = zlib.compress(_string(signature) + signing_info)
    return "007" + base64.b64encode(packed).decode("ascii")

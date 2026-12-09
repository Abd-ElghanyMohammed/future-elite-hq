from __future__ import annotations

import threading
import time
import uuid
from typing import Annotated

import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .. import db, security
from ..config import get_settings
from ..errors import (
    AuthError,
    ForbiddenError,
    PasswordChangeRequiredError,
    ProfileIncompleteError,
)
from ..models import Member
from ..repositories import members as members_repo
from ..services import activity as activity_service

bearer_scheme = HTTPBearer(auto_error=False, description="Token from POST /api/auth/login")


def member_from_token(token: str) -> Member:
    settings = get_settings()
    try:
        member_id_text, token_version = security.decode_token(token, settings.secret_key)
        member_id = uuid.UUID(member_id_text)
    except jwt.ExpiredSignatureError as exc:
        raise AuthError("Token expired") from exc
    except (jwt.PyJWTError, ValueError) as exc:
        raise AuthError("Invalid token") from exc

    with db.session() as cur:
        member = members_repo.find_by_id(cur, member_id)
    if member is None:
        raise AuthError("Member not found")
    if member.token_version != token_version:
        # The password changed after this token was minted: it is revoked.
        raise AuthError("Invalid token")
    return member


def get_current_member(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> Member:
    if credentials is None or not credentials.credentials:
        raise AuthError("Not authenticated")
    member = member_from_token(credentials.credentials)
    activity_service.touch(member)
    return member


def _check_ready(member: Member) -> Member:
    """First-login gates.

    A member who still has to change their password, or has not filled in the
    profile form, can only reach /api/me* until they do.
    """
    if member.must_change_password:
        raise PasswordChangeRequiredError("Change your password first: PATCH /api/me/password")
    if not member.profile_completed:
        raise ProfileIncompleteError("Complete your profile first: PATCH /api/me/profile")
    return member


def require_ready(member: Annotated[Member, Depends(get_current_member)]) -> Member:
    return _check_ready(member)


def ready_member_from_token(token: str) -> Member:
    """Token to member with the first-login gates applied.

    The websocket handshake uses this instead of the plain dependency: a member
    who still has to change their password or fill in the profile form must not
    be able to read a room through the socket.
    """
    return _check_ready(member_from_token(token))


MEMBER_CACHE_SECONDS = 30.0
_MAX_CACHED_TOKENS = 4096

_member_cache: dict[str, tuple[float, Member]] = {}
_member_cache_lock = threading.Lock()


def get_hot_member(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> Member:
    """Token to member for the routes a client hits several times a second.

    Same token and the same readiness gates as get_current_member, but the member
    row is kept for MEMBER_CACHE_SECONDS so a poll does not cost a database round
    trip. Only the live-position routes use this; everywhere else keeps the
    per-request lookup, so a removed member is refused on their next ordinary call
    even if a cached position poll still works for a few seconds.
    """
    if credentials is None or not credentials.credentials:
        raise AuthError("Not authenticated")
    token = credentials.credentials
    now = time.monotonic()
    with _member_cache_lock:
        hit = _member_cache.get(token)
    if hit is not None and now - hit[0] < MEMBER_CACHE_SECONDS:
        member = hit[1]
    else:
        member = member_from_token(token)
        with _member_cache_lock:
            if len(_member_cache) >= _MAX_CACHED_TOKENS:
                cutoff = now - MEMBER_CACHE_SECONDS
                for stale in [key for key, (at, _) in _member_cache.items() if at < cutoff]:
                    _member_cache.pop(stale, None)
            _member_cache[token] = (now, member)
    activity_service.touch(member)
    return member


def require_hot_member(member: Annotated[Member, Depends(get_hot_member)]) -> Member:
    return _check_ready(member)


def require_admin(member: Annotated[Member, Depends(require_ready)]) -> Member:
    if not member.is_admin:
        raise ForbiddenError("Admin only")
    return member


CurrentMember = Annotated[Member, Depends(get_current_member)]
ReadyMember = Annotated[Member, Depends(require_ready)]
AdminMember = Annotated[Member, Depends(require_admin)]
HotMember = Annotated[Member, Depends(require_hot_member)]

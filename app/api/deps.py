from __future__ import annotations

import threading
import time
import uuid
from typing import Annotated

import jwt
import datetime as dt

from fastapi import Depends, Request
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
from ..session import COOKIE_NAME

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


def _enforce_idle(member: Member, token: str) -> Member:
    """End a session that has been idle past the hard limit, and revoke it.

    The client signs itself out after 10 idle minutes as a courtesy; this is the
    part a stolen token cannot ignore. The member's last activity is the same
    column presence uses, so there is one truth about when they were last here.
    Revoking bumps token_version, which kills every token minted before it: an
    idle session cannot be resumed, not even by the browser that held it.
    """
    settings = get_settings()
    if member.last_seen_at is None:
        return member
    # A token minted after the last recorded activity belongs to a sign-in that
    # happened since: the session is new, whatever the gap before it. Without
    # this, a member returning from a long absence would be signed out by the
    # very first request made with the token they just received.
    issued_at = security.token_issued_at(token, settings.secret_key)
    if issued_at is not None and issued_at >= member.last_seen_at:
        return member
    idle_seconds = (dt.datetime.now(dt.timezone.utc) - member.last_seen_at).total_seconds()
    if idle_seconds <= settings.session_idle_hard_minutes * 60:
        return member
    with db.session() as cur:
        members_repo.bump_token_version(cur, member.id)
    raise AuthError("Session ended after a long idle; sign in again")


def get_current_member(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> Member:
    token = ""
    if credentials is not None and credentials.credentials:
        token = credentials.credentials
    else:
        token = request.cookies.get(COOKIE_NAME, "")
    if not token:
        raise AuthError("Not authenticated")
    member = member_from_token(token)
    member = _enforce_idle(member, token)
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

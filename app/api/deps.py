from __future__ import annotations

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
        member_id = uuid.UUID(security.decode_token(token, settings.secret_key))
    except jwt.ExpiredSignatureError as exc:
        raise AuthError("Token expired") from exc
    except (jwt.PyJWTError, ValueError) as exc:
        raise AuthError("Invalid token") from exc

    with db.session() as cur:
        member = members_repo.find_by_id(cur, member_id)
    if member is None:
        raise AuthError("Member not found")
    return member


def get_current_member(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> Member:
    if credentials is None or not credentials.credentials:
        raise AuthError("Not authenticated")
    member = member_from_token(credentials.credentials)
    activity_service.touch(member)
    return member


def require_ready(member: Annotated[Member, Depends(get_current_member)]) -> Member:
    """First-login gates.

    A member who still has to change their password, or has not filled in the
    profile form, can only reach /api/me* until they do.
    """
    if member.must_change_password:
        raise PasswordChangeRequiredError("Change your password first: PATCH /api/me/password")
    if not member.profile_completed:
        raise ProfileIncompleteError("Complete your profile first: PATCH /api/me/profile")
    return member


def require_admin(member: Annotated[Member, Depends(require_ready)]) -> Member:
    if not member.is_admin:
        raise ForbiddenError("Admin only")
    return member


CurrentMember = Annotated[Member, Depends(get_current_member)]
ReadyMember = Annotated[Member, Depends(require_ready)]
AdminMember = Annotated[Member, Depends(require_admin)]

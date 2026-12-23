from __future__ import annotations

import secrets

from .. import db, security
from ..config import get_settings
from ..errors import AuthError
from ..models import LoginResult
from ..repositories import members as members_repo
from . import activity as activity_service

# Verified against when the username is unknown, so a failed login costs the same
# time whether or not the account exists.
_DUMMY_HASH = security.hash_password(secrets.token_urlsafe(24))


def login(username: str, password: str) -> LoginResult:
    with db.session() as cur:
        credentials = members_repo.find_credentials(cur, username)

    if credentials is None:
        security.verify_password(_DUMMY_HASH, password)
        raise AuthError("Invalid username or password")
    if not security.verify_password(credentials.password_hash, password):
        raise AuthError("Invalid username or password")

    # Read the gap before this login counts as activity.
    notice = activity_service.away_notice(credentials.member)
    activity_service.touch(credentials.member, force=True)

    settings = get_settings()
    token = security.create_token(
        str(credentials.member.id),
        settings.secret_key,
        settings.token_ttl_minutes,
        credentials.member.token_version,
    )
    return LoginResult(token=token, member=credentials.member, away_notice=notice)

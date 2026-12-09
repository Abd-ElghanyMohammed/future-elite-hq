from __future__ import annotations

from fastapi import APIRouter, Request

from .. import ratelimit
from ..errors import AuthError
from ..models import self_view_of
from ..schemas import AwayNoticeOut, LoginIn, LoginOut, MeOut
from ..services import auth as auth_service

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post(
    "/login",
    response_model=LoginOut,
    summary="Exchange username and password for a bearer token",
    responses={
        423: {"description": "The account is locked after too many failed sign-ins"},
        429: {"description": "Too many failed sign-ins; wait and try again"},
    },
)
def login(payload: LoginIn, request: Request) -> LoginOut:
    """Sign in, with the failure policy in app/ratelimit.py.

    A wrong password answers 401 for the first two tries. The third failure in
    15 minutes starts a cooldown (429 too_many_attempts), and ten failures lock
    the account (423 account_locked). Both say how long to wait; a correct
    sign-in clears every counter.
    """
    ip = ratelimit.client_ip(
        request.client.host if request.client else None,
        request.headers.get("x-forwarded-for"),
    )
    guard = ratelimit.login_guard()
    guard.check(payload.username, ip)
    try:
        result = auth_service.login(payload.username, payload.password)
    except AuthError:
        # Records the failure, and raises 429/423 when this one starts a wait.
        guard.failure(payload.username, ip)
        raise
    guard.success(payload.username, ip)
    return LoginOut(
        token=result.token,
        member=MeOut.model_validate(self_view_of(result.member)),
        must_change_password=result.member.must_change_password,
        profile_completed=result.member.profile_completed,
        away_notice=(
            AwayNoticeOut.model_validate(result.away_notice) if result.away_notice else None
        ),
    )

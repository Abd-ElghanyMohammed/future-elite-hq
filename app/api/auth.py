from __future__ import annotations

from fastapi import APIRouter, Request, Response, status

from ..session import clear_session_cookie, set_session_cookie

from .. import db, ratelimit
from ..errors import AuthError
from ..models import self_view_of
from ..schemas import AwayNoticeOut, LoginIn, LoginOut, MeOut
from ..repositories import members as members_repo
from ..config import get_settings
from ..services import auth as auth_service
from .deps import CurrentMember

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
def login(payload: LoginIn, request: Request, response: Response) -> LoginOut:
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
    # The guard keys its counters on this string, so normalise it: changing the
    # case of a username must not hand a client a fresh set of attempts. The
    # account lookup itself stays case-sensitive, exactly as it was.
    guard_key = payload.username.strip().lower()
    guard.check(guard_key, ip)
    try:
        result = auth_service.login(payload.username, payload.password)
    except AuthError:
        # Records the failure, and raises 429/423 when this one starts a wait.
        guard.failure(guard_key, ip)
        raise
    guard.success(guard_key, ip)
    # the session travels as an httpOnly cookie from here on; the token is still
    # returned for the WebSocket handshake and for tools that cannot hold cookies
    # Secure over TLS, and only over TLS: a plain-http deployment (a local run,
    # a health check from inside the network) would otherwise never see the
    # cookie come back, and every request would look signed out.
    forwarded = request.headers.get("x-forwarded-proto", "")
    secure = request.url.scheme == "https" or forwarded.split(",")[0].strip() == "https"
    set_session_cookie(response, result.token, get_settings().token_ttl_minutes, secure=secure)
    return LoginOut(
        token=result.token,
        member=MeOut.model_validate(self_view_of(result.member)),
        must_change_password=result.member.must_change_password,
        profile_completed=result.member.profile_completed,
        away_notice=(
            AwayNoticeOut.model_validate(result.away_notice) if result.away_notice else None
        ),
    )


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Sign out: revoke every token issued for this member",
    responses={204: {"description": "The token is dead; sign in again for a new one"}},
)
def logout(member: CurrentMember) -> Response:
    """Revoke, not just forget.

    The browser clearing its copy of the token is not a sign-out: a copy taken
    from local storage, a log or another device would keep working until it
    expired. Bumping the member's token version makes every token minted before
    this call fail the version check, on this device and everywhere else. It is
    the same mechanism a password change uses.

    Deliberately not gated by require_ready: a member who still has to change
    their password or fill in the profile form must be able to sign out too.
    """
    with db.session() as cur:
        members_repo.bump_token_version(cur, member.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="End this session: clear the cookie and revoke the token",
)
def logout(request: Request, response: Response, member: CurrentMember) -> None:
    """Sign out.

    The cookie goes, and the token that was presented is revoked by bumping the
    member's token_version, so a copy of it taken before this call stops working
    too. A member signing out on one device therefore signs out everywhere,
    which is what the idle rule already does after fifteen minutes.
    """
    with db.session() as cur:
        members_repo.bump_token_version(cur, member.id)
    clear_session_cookie(response)

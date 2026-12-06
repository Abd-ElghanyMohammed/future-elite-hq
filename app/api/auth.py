from __future__ import annotations

from fastapi import APIRouter

from ..models import self_view_of
from ..schemas import AwayNoticeOut, LoginIn, LoginOut, MeOut
from ..services import auth as auth_service

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post(
    "/login",
    response_model=LoginOut,
    summary="Exchange username and password for a bearer token",
)
def login(payload: LoginIn) -> LoginOut:
    result = auth_service.login(payload.username, payload.password)
    return LoginOut(
        token=result.token,
        member=MeOut.model_validate(self_view_of(result.member)),
        must_change_password=result.member.must_change_password,
        profile_completed=result.member.profile_completed,
        away_notice=(
            AwayNoticeOut.model_validate(result.away_notice) if result.away_notice else None
        ),
    )

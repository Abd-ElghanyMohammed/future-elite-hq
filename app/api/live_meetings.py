from __future__ import annotations

from fastapi import APIRouter

from ..schemas import (
    MeetingEndIn,
    MeetingEndOut,
    MeetingStartIn,
    MeetingStartOut,
    MeetingUsageOut,
)
from ..services import meeting_sessions as service
from .deps import ReadyMember

router = APIRouter(prefix="/api/meetings", tags=["live meetings"])


@router.post(
    "/start",
    response_model=MeetingStartOut,
    summary="Start a voice meeting (or join an open one) and get an Agora RTC token",
)
def start_meeting(member: ReadyMember, payload: MeetingStartIn | None = None) -> MeetingStartOut:
    return MeetingStartOut.model_validate(
        service.start(
            member,
            payload.meeting_id if payload else None,
            payload.uid if payload else None,
        )
    )


@router.post("/end", response_model=MeetingEndOut, summary="End a voice meeting")
def end_meeting(payload: MeetingEndIn, member: ReadyMember) -> MeetingEndOut:
    return MeetingEndOut.model_validate(service.end(member, payload.meeting_id))


@router.get(
    "/usage", response_model=MeetingUsageOut, summary="This month's meetings used and the cap"
)
def meeting_usage(member: ReadyMember) -> MeetingUsageOut:
    return MeetingUsageOut.model_validate(service.usage())

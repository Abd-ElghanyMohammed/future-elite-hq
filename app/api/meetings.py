from __future__ import annotations

import uuid

from fastapi import APIRouter, status

from ..schemas import MeetingCreateIn, MeetingListOut, MeetingOut, MeetingUpdateIn
from ..services import meetings as meetings_service
from .deps import AdminMember, ReadyMember

router = APIRouter(prefix="/api", tags=["meetings"])
admin_router = APIRouter(prefix="/api/admin/meetings", tags=["admin"])


@router.get(
    "/meetings",
    response_model=MeetingListOut,
    summary="Members see meetings they are part of; admins see all",
)
def list_meetings(member: ReadyMember) -> MeetingListOut:
    meetings = meetings_service.list_meetings(member)
    return MeetingListOut(meetings=[MeetingOut.model_validate(m) for m in meetings])


@admin_router.post(
    "", response_model=MeetingOut, status_code=status.HTTP_201_CREATED, summary="Schedule a meeting"
)
def create_meeting(payload: MeetingCreateIn, actor: AdminMember) -> MeetingOut:
    return MeetingOut.model_validate(meetings_service.create_meeting(actor, payload))


@admin_router.patch(
    "/{meeting_id}",
    response_model=MeetingOut,
    summary="Move a meeting to a new time, or cancel it",
)
def update_meeting(meeting_id: uuid.UUID, payload: MeetingUpdateIn, actor: AdminMember) -> MeetingOut:
    return MeetingOut.model_validate(meetings_service.update_meeting(actor, meeting_id, payload))

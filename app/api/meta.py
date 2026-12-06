from __future__ import annotations

from fastapi import APIRouter

from .. import storage
from ..config import get_settings
from ..constants import DEPARTMENTS, MAX_POST_LENGTH
from ..models import EMOJIS, MeetingKind, MessageKind, RoomKind, TaskStatus
from ..schemas import MetaOut

router = APIRouter(prefix="/api", tags=["meta"])


@router.get(
    "/meta",
    response_model=MetaOut,
    summary="Static configuration the front end needs (public)",
)
def meta() -> MetaOut:
    settings = get_settings()
    return MetaOut(
        emojis=list(EMOJIS),
        max_post_length=MAX_POST_LENGTH,
        max_submission_mb=settings.max_submission_bytes // (1024 * 1024),
        max_voice_mb=settings.max_voice_bytes // (1024 * 1024),
        submission_types=sorted(storage.SUBMISSION_TYPES),
        voice_types=sorted(storage.VOICE_TYPES),
        task_statuses=[status.value for status in TaskStatus],
        meeting_kinds=[kind.value for kind in MeetingKind],
        room_kinds=[kind.value for kind in RoomKind],
        message_kinds=[kind.value for kind in MessageKind],
        departments=list(DEPARTMENTS),
    )

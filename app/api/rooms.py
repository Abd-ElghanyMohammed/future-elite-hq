from __future__ import annotations

import uuid

from fastapi import APIRouter, File, Form, Query, UploadFile, status

from .. import ratelimit
from ..config import get_settings
from ..schemas import (
    MessageCreateIn,
    MessageListOut,
    MessageOut,
    PositionIn,
    PositionOut,
    ReadIn,
    ReadOut,
    RoomCreateIn,
    RoomListOut,
    RoomOut,
    RoomPositionsOut,
)
from ..services import chat as chat_service
from ..services import room_positions as positions_service
from .deps import AdminMember, HotMember, ReadyMember

router = APIRouter(prefix="/api/rooms", tags=["chat"])
admin_router = APIRouter(prefix="/api/admin/rooms", tags=["admin"])


@router.get("", response_model=RoomListOut, summary="Rooms you can see, with unread counts")
def list_rooms(member: ReadyMember) -> RoomListOut:
    rooms = chat_service.list_rooms(member)
    return RoomListOut(rooms=[RoomOut.model_validate(room) for room in rooms])


@router.get(
    "/{room_id}/messages",
    response_model=MessageListOut,
    summary="Message history, newest page first in the response's ascending order",
)
def list_messages(
    room_id: uuid.UUID,
    member: ReadyMember,
    before: int | None = Query(
        default=None, description="seq of the oldest message you already have"
    ),
    limit: int = Query(default=50, ge=1, le=200),
) -> MessageListOut:
    messages, next_cursor = chat_service.list_messages(member, room_id, before=before, limit=limit)
    return MessageListOut(
        messages=[MessageOut.model_validate(message) for message in messages],
        next_cursor=next_cursor,
    )


@router.post(
    "/{room_id}/messages",
    response_model=MessageOut,
    status_code=status.HTTP_201_CREATED,
    summary="Send a text message",
)
def send_message(room_id: uuid.UUID, payload: MessageCreateIn, member: ReadyMember) -> MessageOut:
    ratelimit.allow("message", member.id, limit=get_settings().messages_per_minute, window=60)
    return MessageOut.model_validate(chat_service.send_text(member, room_id, payload))


@router.post(
    "/{room_id}/messages/voice",
    response_model=MessageOut,
    status_code=status.HTTP_201_CREATED,
    summary="Send a voice note (multipart audio upload)",
)
def send_voice(
    room_id: uuid.UUID,
    member: ReadyMember,
    file: UploadFile = File(...),
    duration_ms: int | None = Form(default=None, ge=0),
    caption: str | None = Form(default=None, max_length=4000),
    client_message_id: uuid.UUID | None = Form(default=None),
) -> MessageOut:
    ratelimit.allow("voice", member.id, limit=get_settings().messages_per_minute, window=60)
    message = chat_service.send_voice(
        member,
        room_id,
        upload=file,
        duration_ms=duration_ms,
        caption=caption,
        client_message_id=client_message_id,
    )
    return MessageOut.model_validate(message)


@router.post(
    "/{room_id}/read",
    response_model=ReadOut,
    summary="Mark a room read up to a sequence number",
)
def mark_read(room_id: uuid.UUID, payload: ReadIn, member: ReadyMember) -> ReadOut:
    last_read = chat_service.mark_read(member, room_id, payload.seq)
    return ReadOut(room_id=room_id, last_read_seq=last_read)


@router.post(
    "/{room_id}/position",
    response_model=PositionOut,
    summary="Report where you are standing in the room",
)
def report_position(room_id: uuid.UUID, payload: PositionIn, member: HotMember) -> PositionOut:
    return PositionOut.model_validate(positions_service.report(member, room_id, payload))


@router.get(
    "/{room_id}/positions",
    response_model=RoomPositionsOut,
    summary="Everyone's last position in the room; silent members are left out",
)
def list_positions(room_id: uuid.UUID, member: HotMember) -> RoomPositionsOut:
    return RoomPositionsOut.model_validate(positions_service.overview(member, room_id))


@router.delete(
    "/{room_id}/position",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Drop your position now, for leaving the room",
)
def clear_position(room_id: uuid.UUID, member: HotMember) -> None:
    positions_service.clear(member, room_id)


@router.delete(
    "/{room_id}/messages/{message_id}",
    response_model=MessageOut,
    summary="Delete your own message (admins can delete any)",
)
def delete_message(room_id: uuid.UUID, message_id: uuid.UUID, member: ReadyMember) -> MessageOut:
    return MessageOut.model_validate(chat_service.delete_message(member, room_id, message_id))


@admin_router.post(
    "", response_model=RoomOut, status_code=status.HTTP_201_CREATED, summary="Create a room"
)
def create_room(payload: RoomCreateIn, actor: AdminMember) -> RoomOut:
    return RoomOut.model_validate(chat_service.create_room(actor, payload))

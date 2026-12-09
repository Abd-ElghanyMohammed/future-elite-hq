"""Chat: rooms, messages, read state.

Reliability rules:
- every message has a global monotonic `seq`; clients order and de-duplicate by it
- a sender may pass `client_message_id`, so a retried send returns the original
  message instead of duplicating it
- read state is the highest seq a member has read per room, which also drives
  unread counts
- websocket clients can reconnect with `after_seq` and replay what they missed
"""

from __future__ import annotations

import uuid

import psycopg2
from fastapi import UploadFile

from .. import db, storage
from ..config import get_settings
from ..errors import ForbiddenError, NotFoundError, UploadError, ValidationError
from ..models import Member, Message, MessageKind, Room, RoomKind
from ..realtime import hub
from ..repositories import messages as messages_repo
from ..repositories import rooms as rooms_repo
from ..schemas import MessageCreateIn, MessageOut, RoomCreateIn

MAX_MESSAGE_LENGTH = 4000


def message_event(message: Message) -> dict:
    return {
        "type": "message",
        "message": MessageOut.model_validate(message).model_dump(mode="json"),
    }


def _publish(message: Message) -> None:
    hub.publish(str(message.room_id), message_event(message))


def list_rooms(viewer: Member) -> list[Room]:
    with db.session() as cur:
        return rooms_repo.list_rooms(cur, viewer.id)


def _room_for(cur, viewer: Member, room_id: uuid.UUID) -> Room:
    """The room, if this member may be in it.

    A chat or upload room is open to every active member; a meeting room is open
    only to the members listed in room_members, plus admins. Anything else is
    reported as missing, so a stranger cannot even confirm the room exists.
    """
    room = rooms_repo.get_room(cur, room_id, viewer.id)
    if room is None:
        raise NotFoundError("Room not found")
    if (
        room.kind is RoomKind.MEETING
        and not viewer.is_admin
        and not rooms_repo.can_access(cur, room_id, viewer.id)
    ):
        raise NotFoundError("Room not found")
    return room


def get_room(viewer: Member, room_id: uuid.UUID) -> Room:
    with db.session() as cur:
        return _room_for(cur, viewer, room_id)


def last_seq(viewer: Member, room_id: uuid.UUID) -> int:
    get_room(viewer, room_id)
    with db.session() as cur:
        return messages_repo.max_seq(cur, room_id)


def create_room(actor: Member, payload: RoomCreateIn) -> Room:
    if not actor.is_admin:
        raise ForbiddenError("Admin only")
    with db.session() as cur:
        if rooms_repo.find_by_name(cur, payload.name) is not None:
            raise ValidationError("A room with that name already exists")
        room_id = rooms_repo.create(cur, name=payload.name, kind=payload.kind)
        room = rooms_repo.get_room(cur, room_id, actor.id)
    if room is None:  # pragma: no cover - the row was just written
        raise NotFoundError("Room not found")
    return room


def list_messages(
    viewer: Member,
    room_id: uuid.UUID,
    *,
    before: int | None,
    limit: int,
) -> tuple[list[Message], int | None]:
    get_room(viewer, room_id)
    with db.session() as cur:
        newest_first = messages_repo.list_messages(cur, room_id, limit=limit, before=before)
    messages = list(reversed(newest_first))
    next_cursor = messages[0].seq if len(messages) == limit else None
    return messages, next_cursor


def messages_after(
    viewer: Member, room_id: uuid.UUID, after_seq: int, limit: int = 200
) -> list[Message]:
    """Replay for reconnecting websocket clients."""
    get_room(viewer, room_id)
    with db.session() as cur:
        newest_first = messages_repo.list_messages(cur, room_id, limit=limit, after_seq=after_seq)
    return list(reversed(newest_first))


def _get_or_create_message(
    cur,
    *,
    room_id: uuid.UUID,
    viewer: Member,
    body: str | None,
    kind: MessageKind,
    client_message_id: uuid.UUID | None,
    file_path: str | None = None,
    file_size: int | None = None,
    mime_type: str | None = None,
    duration_ms: int | None = None,
) -> tuple[uuid.UUID, bool]:
    if client_message_id is not None:
        existing = messages_repo.find_by_client_id(cur, room_id, viewer.id, client_message_id)
        if existing is not None:
            return existing.id, False

    message_id = messages_repo.create(
        cur,
        room_id=room_id,
        author_id=viewer.id,
        body=body,
        kind=kind,
        file_path=file_path,
        file_size=file_size,
        mime_type=mime_type,
        duration_ms=duration_ms,
        client_message_id=client_message_id,
    )
    return message_id, True


def send_text(viewer: Member, room_id: uuid.UUID, payload: MessageCreateIn) -> Message:
    if len(payload.body) > MAX_MESSAGE_LENGTH:
        raise ValidationError(f"Message is longer than {MAX_MESSAGE_LENGTH} characters")

    with db.session() as cur:
        _room_for(cur, viewer, room_id)
        try:
            message_id, created = _get_or_create_message(
                cur,
                room_id=room_id,
                viewer=viewer,
                body=payload.body,
                kind=MessageKind.TEXT,
                client_message_id=payload.client_message_id,
            )
        except psycopg2.errors.UniqueViolation:
            # Another request with the same client_message_id won the race.
            existing = messages_repo.find_by_client_id(
                cur, room_id, viewer.id, payload.client_message_id
            )
            if existing is None:
                raise
            message_id, created = existing.id, False

        message = messages_repo.get_message(cur, message_id)
        if message is None:  # pragma: no cover - the row was just written
            raise NotFoundError("Message not found")
        rooms_repo.mark_read(cur, room_id, viewer.id, message.seq)

    if created:
        _publish(message)
    return message


def send_voice(
    viewer: Member,
    room_id: uuid.UUID,
    *,
    upload: UploadFile,
    duration_ms: int | None,
    caption: str | None,
    client_message_id: uuid.UUID | None,
) -> Message:
    settings = get_settings()

    with db.session() as cur:
        _room_for(cur, viewer, room_id)

        try:
            stored = storage.get_storage().save(
                upload,
                subdir="voice",
                allowed_types=storage.VOICE_TYPES,
                max_bytes=settings.max_voice_bytes,
            )
        except storage.StorageError as exc:
            raise UploadError(str(exc)) from exc

        try:
            message_id, created = _get_or_create_message(
                cur,
                room_id=room_id,
                viewer=viewer,
                body=(caption or "").strip() or None,
                kind=MessageKind.VOICE,
                client_message_id=client_message_id,
                file_path=stored.key,
                file_size=stored.file_size,
                mime_type=stored.mime_type,
                duration_ms=duration_ms,
            )
            message = messages_repo.get_message(cur, message_id)
            if message is None:  # pragma: no cover
                raise NotFoundError("Message not found")
            rooms_repo.mark_read(cur, room_id, viewer.id, message.seq)
        except Exception:
            storage.get_storage().delete(stored.key)
            raise

    if created:
        _publish(message)
    return message


def mark_read(viewer: Member, room_id: uuid.UUID, seq: int) -> int:
    with db.session() as cur:
        _room_for(cur, viewer, room_id)
        highest = messages_repo.max_seq(cur, room_id)
        last_read = rooms_repo.mark_read(cur, room_id, viewer.id, min(seq, highest))
    hub.publish(
        str(room_id),
        {
            "type": "read",
            "room_id": str(room_id),
            "member_id": str(viewer.id),
            "last_read_seq": last_read,
        },
    )
    return last_read


def delete_message(viewer: Member, room_id: uuid.UUID, message_id: uuid.UUID) -> Message:
    with db.session() as cur:
        _room_for(cur, viewer, room_id)
        message = messages_repo.get_message(cur, message_id)
        if message is None or message.room_id != room_id or message.deleted_at is not None:
            raise NotFoundError("Message not found")
        if message.author.id != viewer.id and not viewer.is_admin:
            raise ForbiddenError("You can only delete your own messages")
        messages_repo.soft_delete(cur, message_id)
        deleted = messages_repo.get_message(cur, message_id)

    hub.publish(
        str(room_id),
        {"type": "message_deleted", "room_id": str(room_id), "message_id": str(message_id)},
    )
    if deleted is None:  # pragma: no cover
        raise NotFoundError("Message not found")
    return deleted

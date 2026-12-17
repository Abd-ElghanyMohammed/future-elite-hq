"""The desk computer: one member's own files, and the name and password they set.

Every function takes the caller and works from their token; none accepts a
member id from a request. That is what keeps one computer closed to everyone
else, including the leader.
"""

from __future__ import annotations

import uuid

from fastapi import UploadFile

from .. import db, storage
from ..config import get_settings
from ..errors import ForbiddenError, NotFoundError, UploadError, ValidationError
from ..models import Member
from ..repositories import desktop as desktop_repo
from ..security import hash_password

DESKTOP_TYPES: dict[str, str] = dict(storage.SUBMISSION_TYPES)
DESKTOP_QUOTA_BYTES = 200 * 1024 * 1024


def _row(row: dict) -> dict:
    return {
        "id": str(row["id"]),
        "file_name": row["file_name"],
        "mime_type": row["mime_type"],
        "byte_size": int(row["byte_size"]),
        "created_at": row["created_at"].isoformat(),
    }


def overview(member: Member) -> dict:
    with db.session() as cur:
        rows = desktop_repo.list_for_member(cur, member.id)
        info = desktop_repo.computer(cur, member.id)
        used = desktop_repo.total_bytes(cur, member.id)
    return {
        "computer_name": info.get("computer_name") or member.display_name,
        "has_password": bool(info.get("computer_password_hash")),
        "used_bytes": used,
        "quota_bytes": DESKTOP_QUOTA_BYTES,
        "files": [_row(row) for row in rows],
    }


def upload(member: Member, upload_file: UploadFile) -> dict:
    settings = get_settings()
    with db.session() as cur:
        used = desktop_repo.total_bytes(cur, member.id)
    if used >= DESKTOP_QUOTA_BYTES:
        raise ValidationError("Your computer is full")
    try:
        stored = storage.get_storage().save(
            upload_file,
            subdir="desktop",
            allowed_types=DESKTOP_TYPES,
            max_bytes=min(settings.max_submission_bytes, DESKTOP_QUOTA_BYTES),
        )
    except storage.StorageError as exc:
        raise UploadError(str(exc)) from exc
    try:
        with db.session() as cur:
            row = desktop_repo.create(
                cur,
                member_id=member.id,
                file_name=stored.file_name,
                mime_type=stored.mime_type,
                byte_size=stored.file_size,
                storage_key=stored.key,
            )
    except Exception:
        storage.get_storage().delete(stored.key)
        raise
    return _row(row)


def _own(cur, member: Member, file_id: uuid.UUID) -> dict:
    row = desktop_repo.get(cur, file_id)
    if row is None:
        raise NotFoundError("File not found")
    if row["member_id"] != member.id:
        raise ForbiddenError("That file is on someone else's computer")
    return row


def delete(member: Member, file_id: uuid.UUID) -> None:
    with db.session() as cur:
        row = _own(cur, member, file_id)
        desktop_repo.delete(cur, file_id)
    try:
        storage.get_storage().delete(row["storage_key"])
    except storage.StorageError:
        pass


def open_file(member: Member, file_id: uuid.UUID) -> storage.StoredObject:
    with db.session() as cur:
        row = _own(cur, member, file_id)
    try:
        return storage.get_storage().open(row["storage_key"])
    except storage.StorageError as exc:
        raise NotFoundError("File not found") from exc


def update_settings(member: Member, *, computer_name=None, password=None) -> dict:
    name = None
    if computer_name is not None:
        name = str(computer_name).strip()
        if not 1 <= len(name) <= 40:
            raise ValidationError("A computer name is 1 to 40 characters")
    password_hash = None
    if password is not None:
        if len(str(password)) < 6:
            raise ValidationError("The computer password needs at least 6 characters")
        password_hash = hash_password(str(password))
    with db.session() as cur:
        desktop_repo.set_computer(cur, member.id, name=name, password_hash=password_hash)
        info = desktop_repo.computer(cur, member.id)
    return {
        "computer_name": info.get("computer_name") or member.display_name,
        "has_password": bool(info.get("computer_password_hash")),
    }

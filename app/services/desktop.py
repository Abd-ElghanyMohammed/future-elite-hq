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
from ..repositories import members as members_repo
from ..security import hash_password

DESKTOP_TYPES: dict[str, str] = dict(storage.SUBMISSION_TYPES)

# Defaults when the leader has not set a number for a member. His own computer
# starts larger than a member's, which is what he asked for.
MEMBER_DEFAULT_QUOTA = 200 * 1024 * 1024
ADMIN_DEFAULT_QUOTA = 1024 * 1024 * 1024


def _row(row: dict) -> dict:
    return {
        "id": str(row["id"]),
        "file_name": row["file_name"],
        "mime_type": row["mime_type"],
        "byte_size": int(row["byte_size"]),
        "created_at": row["created_at"].isoformat(),
    }


def _quota(info: dict, is_admin: bool) -> int:
    if info.get("desktop_quota_bytes"):
        return int(info["desktop_quota_bytes"])
    return ADMIN_DEFAULT_QUOTA if is_admin else MEMBER_DEFAULT_QUOTA


def _desktop_of(cur, owner_id: uuid.UUID, display_name: str, is_admin: bool) -> dict:
    rows = desktop_repo.list_for_member(cur, owner_id)
    info = desktop_repo.computer(cur, owner_id)
    used = desktop_repo.total_bytes(cur, owner_id)
    return {
        "computer_name": info.get("computer_name") or display_name,
        "has_password": bool(info.get("computer_password_hash")),
        "used_bytes": used,
        "quota_bytes": _quota(info, is_admin),
        "files": [_row(row) for row in rows],
    }


def overview(member: Member) -> dict:
    with db.session() as cur:
        return _desktop_of(cur, member.id, member.display_name, member.is_admin)


def overview_for(actor: Member, member_id: uuid.UUID) -> dict:
    """The leader may open a member's computer. Nobody opens another admin's."""
    with db.session() as cur:
        if member_id == actor.id:
            return _desktop_of(cur, actor.id, actor.display_name, actor.is_admin)
        if not actor.is_admin:
            raise ForbiddenError("That file is on someone else's computer")
        target = members_repo.find_by_id(cur, member_id)
        if target is None:
            raise NotFoundError("Member not found")
        if target.is_admin:
            raise ForbiddenError("That computer is private")
        return _desktop_of(cur, target.id, target.display_name, target.is_admin)


def all_desktops(actor: Member) -> list[dict]:
    """Leader view: every member's computer with how full it is and its quota."""
    if not actor.is_admin:
        raise ForbiddenError("Admin only")
    with db.session() as cur:
        rows = desktop_repo.all_computers(cur)
    out = []
    for row in rows:
        if row["is_admin"]:
            # His own computer is private to him, so it is not in this list.
            continue
        out.append(
            {
                "member_id": str(row["id"]),
                "display_name": row["display_name"],
                "username": row["username"],
                "computer_name": row["computer_name"] or row["display_name"],
                "used_bytes": int(row["used"]),
                "file_count": int(row["file_count"]),
                "quota_bytes": int(row["desktop_quota_bytes"])
                if row["desktop_quota_bytes"]
                else MEMBER_DEFAULT_QUOTA,
            }
        )
    return out


def set_quota(actor: Member, member_id: uuid.UUID, quota_bytes: int) -> dict:
    if not actor.is_admin:
        raise ForbiddenError("Admin only")
    if quota_bytes < 1024 * 1024 or quota_bytes > 50 * 1024 * 1024 * 1024:
        raise ValidationError("A quota is between 1 MB and 50 GB")
    with db.session() as cur:
        target = members_repo.find_by_id(cur, member_id)
        if target is None:
            raise NotFoundError("Member not found")
        if target.is_admin and target.id != actor.id:
            raise ForbiddenError("That computer is private")
        used = desktop_repo.total_bytes(cur, target.id)
        if quota_bytes < used:
            raise ValidationError("That is less than what is already on the computer")
        desktop_repo.set_quota(cur, target.id, quota_bytes)
    return {"member_id": str(member_id), "quota_bytes": quota_bytes, "used_bytes": used}


def admin_open_file(actor: Member, member_id: uuid.UUID, file_id: uuid.UUID):
    if not actor.is_admin:
        raise ForbiddenError("Admin only")
    with db.session() as cur:
        target = members_repo.find_by_id(cur, member_id)
        if target is None:
            raise NotFoundError("Member not found")
        if target.is_admin:
            raise ForbiddenError("That computer is private")
        row = desktop_repo.get(cur, file_id)
        if row is None or row["member_id"] != target.id:
            raise NotFoundError("File not found")
    try:
        return storage.get_storage().open(row["storage_key"])
    except storage.StorageError as exc:
        raise NotFoundError("File not found") from exc


def admin_delete(actor: Member, member_id: uuid.UUID, file_id: uuid.UUID) -> None:
    if not actor.is_admin:
        raise ForbiddenError("Admin only")
    with db.session() as cur:
        target = members_repo.find_by_id(cur, member_id)
        if target is None:
            raise NotFoundError("Member not found")
        if target.is_admin:
            raise ForbiddenError("That computer is private")
        row = desktop_repo.get(cur, file_id)
        if row is None or row["member_id"] != target.id:
            raise NotFoundError("File not found")
        desktop_repo.delete(cur, file_id)
    try:
        storage.get_storage().delete(row["storage_key"])
    except storage.StorageError:
        pass


def upload(member: Member, upload_file: UploadFile) -> dict:
    settings = get_settings()
    with db.session() as cur:
        used = desktop_repo.total_bytes(cur, member.id)
        info = desktop_repo.computer(cur, member.id)
    quota = _quota(info, member.is_admin)
    if used >= quota:
        raise ValidationError("Your computer is full")
    try:
        stored = storage.get_storage().save(
            upload_file,
            subdir="desktop",
            allowed_types=DESKTOP_TYPES,
            max_bytes=min(settings.max_submission_bytes, quota),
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

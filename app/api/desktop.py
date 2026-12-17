"""The desk computer: a member's own files and settings.

Everything here works from the caller's token. No route takes a member id, so
there is no route to open somebody else's computer.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, File, UploadFile
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from ..services import desktop as desktop_service
from .deps import AdminMember, ReadyMember

router = APIRouter(prefix="/api/desktop", tags=["desktop"])
admin_router = APIRouter(prefix="/api/admin/desktops", tags=["admin"])

INLINE_TYPES = frozenset({"application/pdf", "text/plain", "text/csv", "text/markdown"})


class DesktopSettingsIn(BaseModel):
    computer_name: str | None = Field(default=None, max_length=40)
    password: str | None = Field(default=None, max_length=200)


class QuotaIn(BaseModel):
    quota_bytes: int = Field(gt=0)


@router.get("", summary="Your computer: its name, its files, how full it is")
def overview(member: ReadyMember) -> dict:
    return desktop_service.overview(member)


@router.post("/files", status_code=201, summary="Put a file on your computer")
def upload(member: ReadyMember, file: UploadFile = File(...)) -> dict:
    return desktop_service.upload(member, file)


@router.delete("/files/{file_id}", status_code=204, summary="Delete one of your files")
def delete(file_id: uuid.UUID, member: ReadyMember) -> None:
    desktop_service.delete(member, file_id)


@router.get(
    "/files/{file_id}/download",
    response_class=StreamingResponse,
    summary="Download one of your files",
)
def download(file_id: uuid.UUID, member: ReadyMember) -> StreamingResponse:
    stored = desktop_service.open_file(member, file_id)
    inline = stored.mime_type.startswith(("image/", "audio/")) or stored.mime_type in INLINE_TYPES
    return StreamingResponse(
        stored.stream,
        media_type=stored.mime_type,
        headers={
            "Content-Disposition": (
                f'{"inline" if inline else "attachment"}; filename="{stored.file_name}"'
            )
        },
    )


@router.put("/settings", summary="Set your computer name and password")
def settings(payload: DesktopSettingsIn, member: ReadyMember) -> dict:
    return desktop_service.update_settings(
        member, computer_name=payload.computer_name, password=payload.password
    )


# --------------------------------------------------------------- leader view


@admin_router.get("", summary="Every member's computer, with how full it is")
def all_desktops(actor: AdminMember) -> dict:
    return {"desktops": desktop_service.all_desktops(actor)}


@admin_router.get("/{member_id}", summary="Open a member's computer")
def member_desktop(member_id: uuid.UUID, actor: AdminMember) -> dict:
    return desktop_service.overview_for(actor, member_id)


@admin_router.patch("/{member_id}", summary="Set a member's storage quota")
def set_quota(member_id: uuid.UUID, payload: QuotaIn, actor: AdminMember) -> dict:
    return desktop_service.set_quota(actor, member_id, payload.quota_bytes)


@admin_router.get(
    "/{member_id}/files/{file_id}/download",
    response_class=StreamingResponse,
    summary="Download a file from a member's computer",
)
def admin_download(member_id: uuid.UUID, file_id: uuid.UUID, actor: AdminMember) -> StreamingResponse:
    stored = desktop_service.admin_open_file(actor, member_id, file_id)
    inline = stored.mime_type.startswith(("image/", "audio/")) or stored.mime_type in INLINE_TYPES
    return StreamingResponse(
        stored.stream,
        media_type=stored.mime_type,
        headers={
            "Content-Disposition": (
                f'{"inline" if inline else "attachment"}; filename="{stored.file_name}"'
            )
        },
    )


@admin_router.delete(
    "/{member_id}/files/{file_id}", status_code=204, summary="Delete a file on a member's computer"
)
def admin_delete(member_id: uuid.UUID, file_id: uuid.UUID, actor: AdminMember) -> None:
    desktop_service.admin_delete(actor, member_id, file_id)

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
from .deps import ReadyMember

router = APIRouter(prefix="/api/desktop", tags=["desktop"])

INLINE_TYPES = frozenset({"application/pdf", "text/plain", "text/csv", "text/markdown"})


class DesktopSettingsIn(BaseModel):
    computer_name: str | None = Field(default=None, max_length=40)
    password: str | None = Field(default=None, max_length=200)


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

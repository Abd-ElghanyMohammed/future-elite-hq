from __future__ import annotations

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from ..services import files as files_service
from .deps import ReadyMember

router = APIRouter(prefix="/api/files", tags=["files"])


@router.get(
    "/{key:path}",
    response_class=StreamingResponse,
    summary="Download an uploaded file (submission files are restricted to owner and admin)",
)
def download(key: str, member: ReadyMember) -> StreamingResponse:
    stored = files_service.resolve_download(member, key)
    return StreamingResponse(
        stored.stream,
        media_type=stored.mime_type,
        headers={"Content-Disposition": f'inline; filename="{stored.file_name}"'},
    )

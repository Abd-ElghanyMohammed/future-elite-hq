from __future__ import annotations

from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from ..services import files as files_service
from .deps import ReadyMember

router = APIRouter(prefix="/api/files", tags=["files"])

# Types a browser may render in place. Everything else - archives, office
# documents - is downloaded instead, so an upload can never be displayed as a
# document the sender chose the type of. X-Content-Type-Options: nosniff is set
# on every response by app/middleware.py.
INLINE_TYPES = frozenset({"application/pdf", "text/plain", "text/csv", "text/markdown"})


def _disposition(mime_type: str) -> str:
    if mime_type.startswith(("image/", "audio/")) or mime_type in INLINE_TYPES:
        return "inline"
    return "attachment"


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
        headers={
            "Content-Disposition": (
                f'{_disposition(stored.mime_type)}; filename="{stored.file_name}"'
            )
        },
    )

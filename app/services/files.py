"""Download authorisation for uploaded files."""

from __future__ import annotations

from .. import db, storage
from ..errors import ForbiddenError, NotFoundError
from ..models import Member
from ..repositories import submissions as submissions_repo
from ..storage import StoredObject


def resolve_download(member: Member, key: str) -> StoredObject:
    """Check access, then hand back a stream. Storage-agnostic by design."""
    if key.startswith("submissions/"):
        with db.session() as cur:
            submission = submissions_repo.find_by_file_path(cur, key)
        if submission is None:
            raise NotFoundError("File not found")
        if submission.member_id != member.id and not member.is_admin:
            raise ForbiddenError("This file belongs to another member's submission")

    try:
        return storage.get_storage().open(key)
    except storage.StorageError as exc:
        raise NotFoundError("File not found") from exc

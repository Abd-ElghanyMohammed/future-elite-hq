"""Download authorisation for uploaded files."""

from __future__ import annotations

from .. import db, storage
from ..errors import ForbiddenError, NotFoundError
from ..models import Member
from ..repositories import messages as messages_repo
from ..repositories import rooms as rooms_repo
from ..repositories import submissions as submissions_repo
from ..storage import StoredObject


def resolve_download(member: Member, key: str) -> StoredObject:
    """Check access, then hand back a stream. Storage-agnostic by design.

    Two kinds of stored file, two rules:

    * a submission belongs to the member who sent it (and to admins);
    * a voice note belongs to the room it was posted in, so anyone who may be in
      that room may hear it and nobody else may.

    Anything else - a key nobody recorded - is reported as missing. Guessing a
    key is not a way in: the keys are random, and this check does not rely on
    that.
    """
    if key.startswith("submissions/"):
        with db.session() as cur:
            submission = submissions_repo.find_by_file_path(cur, key)
            if submission is None:
                raise NotFoundError("File not found")
            if submission.member_id != member.id and not member.is_admin:
                raise ForbiddenError("This file belongs to another member's submission")
    elif key.startswith("voice/"):
        with db.session() as cur:
            message = messages_repo.find_by_file_path(cur, key)
            if message is None:
                raise NotFoundError("File not found")
            if not member.is_admin and not rooms_repo.can_access(cur, message.room_id, member.id):
                raise ForbiddenError("This voice note is in a room you are not in")
    else:
        raise NotFoundError("File not found")

    try:
        return storage.get_storage().open(key)
    except storage.StorageError as exc:
        raise NotFoundError("File not found") from exc

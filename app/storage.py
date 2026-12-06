"""File storage behind one interface.

Call sites (task submissions, voice notes, downloads) talk to `get_storage()`
and never to a path, so moving to S3/R2 later means adding one implementation
here and changing STORAGE_BACKEND - no router or service changes.

The local implementation writes under UPLOAD_DIR. That directory is ephemeral on
most PaaS hosts (Render's free tier wipes it on deploy and spin-down), which is
why object storage is the next step, not an optimisation.
"""

from __future__ import annotations

import abc
import contextlib
import mimetypes
import re
import uuid
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import BinaryIO

from fastapi import UploadFile

from .config import get_settings

CHUNK = 64 * 1024

# mime type -> extension we store it with
SUBMISSION_TYPES: dict[str, str] = {
    "application/pdf": ".pdf",
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "text/plain": ".txt",
    "text/markdown": ".md",
    "text/csv": ".csv",
    "application/zip": ".zip",
    "application/msword": ".doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
}

VOICE_TYPES: dict[str, str] = {
    "audio/webm": ".webm",
    "audio/ogg": ".ogg",
    "audio/mpeg": ".mp3",
    "audio/mp4": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/aac": ".aac",
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
}


class StorageError(Exception):
    """Raised for rejected or missing files; the message is safe to show the client."""


@dataclass(frozen=True)
class StoredFile:
    key: str  # relative key, e.g. "submissions/ab12....pdf"
    file_name: str  # original client filename
    file_size: int
    mime_type: str


@dataclass(frozen=True)
class StoredObject:
    stream: BinaryIO
    file_name: str
    mime_type: str


class Storage(abc.ABC):
    """What every backend must provide."""

    @abc.abstractmethod
    def save(
        self,
        upload: UploadFile,
        *,
        subdir: str,
        allowed_types: dict[str, str],
        max_bytes: int,
    ) -> StoredFile: ...

    @abc.abstractmethod
    def open(self, key: str) -> StoredObject: ...

    @abc.abstractmethod
    def delete(self, key: str) -> None: ...

    @abc.abstractmethod
    def exists(self, key: str) -> bool: ...


_SAFE_KEY = re.compile(r"^[A-Za-z0-9._/-]+$")


class LocalDiskStorage(Storage):
    def __init__(self, root: Path) -> None:
        self.root = root
        self.root.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        if not key or not _SAFE_KEY.match(key) or ".." in Path(key).parts:
            raise StorageError("invalid file key")
        root = self.root.resolve()
        path = (root / key).resolve()
        if root not in path.parents:
            raise StorageError("invalid file key")
        return path

    def save(
        self,
        upload: UploadFile,
        *,
        subdir: str,
        allowed_types: dict[str, str],
        max_bytes: int,
    ) -> StoredFile:
        if upload is None or not upload.filename:
            raise StorageError("no file provided")

        mime = (upload.content_type or "").split(";")[0].strip().lower()
        if mime not in allowed_types:
            allowed = ", ".join(sorted(allowed_types))
            raise StorageError(f"unsupported file type {mime or 'unknown'}; allowed: {allowed}")

        key = f"{subdir}/{uuid.uuid4().hex}{allowed_types[mime]}"
        target = self._path(key)
        target.parent.mkdir(parents=True, exist_ok=True)

        size = 0
        try:
            with target.open("wb") as out:
                while True:
                    chunk = upload.file.read(CHUNK)
                    if not chunk:
                        break
                    size += len(chunk)
                    if size > max_bytes:
                        raise StorageError(f"file is larger than {max_bytes // (1024 * 1024)} MB")
                    out.write(chunk)
            if size == 0:
                raise StorageError("file is empty")
        except Exception:
            target.unlink(missing_ok=True)
            raise
        finally:
            upload.file.close()

        return StoredFile(key=key, file_name=upload.filename, file_size=size, mime_type=mime)

    def open(self, key: str) -> StoredObject:
        path = self._path(key)
        if not path.is_file():
            raise StorageError("file not found")
        media_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        return StoredObject(stream=path.open("rb"), file_name=path.name, mime_type=media_type)

    def delete(self, key: str) -> None:
        with contextlib.suppress(StorageError):
            self._path(key).unlink(missing_ok=True)

    def exists(self, key: str) -> bool:
        try:
            return self._path(key).is_file()
        except StorageError:
            return False


@lru_cache(maxsize=1)
def get_storage() -> Storage:
    settings = get_settings()
    if settings.storage_backend == "local":
        return LocalDiskStorage(settings.upload_dir)
    raise RuntimeError(
        f"unknown STORAGE_BACKEND '{settings.storage_backend}'; implement it in app/storage.py"
    )

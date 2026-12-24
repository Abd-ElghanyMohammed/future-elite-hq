"""File storage behind one interface.

Call sites (task submissions, voice notes, downloads) talk to `get_storage()`
and never to a path, so moving to S3/R2 later means adding one implementation
here and changing STORAGE_BACKEND - no router or service changes.

Two implementations: local disk (development, and any host with a real disk) and
S3-compatible object storage (Neon Object Storage, R2, B2, S3). Both write the
same keys, so a file row means the same thing either way and moving between them
is a copy of the objects, not a change to the database.
"""

from __future__ import annotations

import abc
import contextlib
import io
import mimetypes
import re
import tempfile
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

# A member can hand work in as a note, a file or a voice note, so the audio types
# a browser recorder produces are accepted for submissions too, under the same
# size ceiling as everything else.
SUBMISSION_TYPES = {**SUBMISSION_TYPES, **VOICE_TYPES}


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


class S3Storage(Storage):
    """Object storage over any S3-compatible endpoint.

    Works with Neon Object Storage, Cloudflare R2, Backblaze B2 and AWS S3: the
    only differences are the endpoint, the region and the credentials, all of
    which come from the environment (see app/config.py). Path-style addressing
    is on because the smaller providers do not serve virtual-hosted buckets.
    """

    def __init__(
        self,
        *,
        bucket: str,
        endpoint: str | None = None,
        region: str | None = None,
        access_key_id: str | None = None,
        secret_access_key: str | None = None,
        prefix: str = "",
    ) -> None:
        import boto3
        from botocore.config import Config

        self.bucket = bucket
        self.prefix = prefix.strip("/")
        self._client = boto3.client(
            "s3",
            endpoint_url=endpoint or None,
            region_name=region or None,
            aws_access_key_id=access_key_id or None,
            aws_secret_access_key=secret_access_key or None,
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
                retries={"max_attempts": 3, "mode": "standard"},
            ),
        )

    def _object(self, key: str) -> str:
        if not key or not _SAFE_KEY.match(key) or ".." in Path(key).parts:
            raise StorageError("invalid file key")
        return f"{self.prefix}/{key}" if self.prefix else key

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
        size = 0
        buffer = tempfile.SpooledTemporaryFile(max_size=CHUNK)
        try:
            while True:
                chunk = upload.file.read(CHUNK)
                if not chunk:
                    break
                size += len(chunk)
                if size > max_bytes:
                    raise StorageError(f"file is larger than {max_bytes // (1024 * 1024)} MB")
                buffer.write(chunk)
            if size == 0:
                raise StorageError("file is empty")
            buffer.seek(0)
            self._client.upload_fileobj(
                buffer, self.bucket, self._object(key), ExtraArgs={"ContentType": mime}
            )
        except StorageError:
            raise
        except Exception as exc:  # botocore errors, network, permissions
            raise StorageError("could not store the file") from exc
        finally:
            buffer.close()
            upload.file.close()

        return StoredFile(key=key, file_name=upload.filename, file_size=size, mime_type=mime)

    def open(self, key: str) -> StoredObject:
        from botocore.exceptions import ClientError

        name = self._object(key)
        try:
            response = self._client.get_object(Bucket=self.bucket, Key=name)
        except ClientError as exc:
            code = str(exc.response.get("Error", {}).get("Code", ""))
            if code in {"NoSuchKey", "404", "NotFound"}:
                raise StorageError("file not found") from exc
            raise StorageError("could not read the file") from exc
        except Exception as exc:
            raise StorageError("could not read the file") from exc

        media_type = (
            response.get("ContentType")
            or mimetypes.guess_type(name)[0]
            or "application/octet-stream"
        )
        return StoredObject(
            stream=_ObjectStream(response["Body"]),
            file_name=Path(name).name,
            mime_type=media_type,
        )

    def delete(self, key: str) -> None:
        with contextlib.suppress(Exception):
            self._client.delete_object(Bucket=self.bucket, Key=self._object(key))

    def exists(self, key: str) -> bool:
        try:
            self._client.head_object(Bucket=self.bucket, Key=self._object(key))
            return True
        except Exception:
            return False


class _ObjectStream(io.RawIOBase):
    """A file-like view of a boto3 StreamingBody, for StreamingResponse."""

    def __init__(self, body, chunk_size: int = CHUNK) -> None:
        self._body = body
        self._chunk_size = chunk_size

    def readable(self) -> bool:
        return True

    def read(self, size: int = -1) -> bytes:
        return self._body.read(size if size and size > 0 else self._chunk_size)

    def __iter__(self):
        while True:
            chunk = self._body.read(self._chunk_size)
            if not chunk:
                return
            yield chunk

    def close(self) -> None:
        with contextlib.suppress(Exception):
            self._body.close()
        super().close()


@lru_cache(maxsize=1)
def get_storage() -> Storage:
    settings = get_settings()
    backend = settings.storage_backend
    if backend == "local":
        return LocalDiskStorage(settings.upload_dir)
    if backend == "s3":
        missing = [
            name
            for name, value in (
                ("S3_BUCKET", settings.s3_bucket),
                ("S3_ACCESS_KEY_ID", settings.s3_access_key_id),
                ("S3_SECRET_ACCESS_KEY", settings.s3_secret_access_key),
            )
            if not value
        ]
        if missing:
            raise RuntimeError(f"STORAGE_BACKEND=s3 requires {', '.join(missing)}")
        return S3Storage(
            bucket=settings.s3_bucket,
            endpoint=settings.s3_endpoint,
            region=settings.s3_region,
            access_key_id=settings.s3_access_key_id,
            secret_access_key=settings.s3_secret_access_key,
            prefix=settings.s3_prefix,
        )
    raise RuntimeError(
        f"unknown STORAGE_BACKEND '{backend}'; use 'local' or 's3' (see app/storage.py)"
    )

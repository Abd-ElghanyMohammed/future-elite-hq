"""Domain errors.

Services raise these instead of FastAPI exceptions, so business rules stay
independent of HTTP. main.py maps them to status codes in one place.
"""

from __future__ import annotations


class AppError(Exception):
    status_code = 400
    code = "bad_request"

    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class AuthError(AppError):
    status_code = 401
    code = "unauthorized"


class ForbiddenError(AppError):
    status_code = 403
    code = "forbidden"


class PasswordChangeRequiredError(AppError):
    status_code = 403
    code = "password_change_required"


class ProfileIncompleteError(AppError):
    status_code = 403
    code = "profile_incomplete"


class NotFoundError(AppError):
    status_code = 404
    code = "not_found"


class ConflictError(AppError):
    status_code = 409
    code = "conflict"


class ValidationError(AppError):
    status_code = 422
    code = "validation_error"


class UploadError(AppError):
    status_code = 400
    code = "upload_rejected"


class RateLimitedError(AppError):
    """Too many attempts right now. `retry_after` is what the client waits.

    The default code is the sign-in one the login screen reacts to; anything else
    that is merely busy passes its own code (see app/ratelimit.py).
    """

    status_code = 429
    code = "too_many_attempts"

    def __init__(self, message: str, retry_after: int = 60, code: str | None = None) -> None:
        super().__init__(message)
        self.retry_after = retry_after
        if code:
            self.code = code


class AccountLockedError(AppError):
    """The account is locked for a while, even for the right password."""

    status_code = 423
    code = "account_locked"

    def __init__(self, message: str, retry_after: int = 900) -> None:
        super().__init__(message)
        self.retry_after = retry_after

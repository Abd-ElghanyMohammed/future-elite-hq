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

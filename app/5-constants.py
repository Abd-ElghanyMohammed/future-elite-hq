"""Fixed lists shared by validation, the API docs and the front end.

DEPARTMENTS is a single source of truth: the member profile form, the admin
editor and the database all validate against it, and GET /api/meta publishes it
so the front end never hard-codes a copy.
"""

from __future__ import annotations

from .models import EMOJIS

DEPARTMENTS: tuple[str, ...] = (
    "Computer Science",
    "Information Systems",
    "Software Engineering",
    "Artificial Intelligence",
    "Data Science",
    "Cybersecurity",
    "Information Technology",
    "Computer Engineering",
    "Communications Engineering",
    "Electrical Engineering",
    "Mechatronics Engineering",
    "Business Administration",
    "Economics",
    "Mass Communication",
    "Design",
)

SECTION_PATTERN_DESCRIPTION = "1-20 characters, e.g. 'A' or 'Section 3'"

MAX_POST_LENGTH = 2000
MAX_MESSAGE_LENGTH = 4000

__all__ = ["DEPARTMENTS", "EMOJIS", "MAX_MESSAGE_LENGTH", "MAX_POST_LENGTH"]

"""Fixed values shared by validation, the API docs and the front end.

DEPARTMENT is the team's university department. The whole team is in it, so it is
not a choice: no request model accepts it, no screen edits it, and every insert
writes this one value. It stays on the members table so exports and the admin
view can show it.

If that ever stops being true, change the value here and add a migration that
updates the rows already stored (see migrations/002_member_department.sql).
"""

from __future__ import annotations

from .models import EMOJIS

DEPARTMENT: str = "Cybersecurity"

SECTION_PATTERN_DESCRIPTION = "1-20 characters, e.g. 'A' or 'Section 3'"

MAX_POST_LENGTH = 2000
MAX_MESSAGE_LENGTH = 4000

__all__ = ["DEPARTMENT", "EMOJIS", "MAX_MESSAGE_LENGTH", "MAX_POST_LENGTH"]

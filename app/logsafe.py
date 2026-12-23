"""Keep session tokens out of the logs.

The WebSocket handshake is the one place a browser can hand this app a token in
a URL (``/ws/rooms/<id>?token=...``), and uvicorn writes that request line to the
log verbatim. A token in a log file is a working session for anybody who can
read the log, so the query value is scrubbed before the record is formatted.
"""

from __future__ import annotations

import logging
import re

_TOKEN_IN_URL = re.compile(r"(token=)[^&\s\"']+", re.IGNORECASE)
_REPLACEMENT = r"\1[redacted]"


class RedactTokens(logging.Filter):
    """Replace every ``token=...`` value in a log record with ``[redacted]``."""

    def filter(self, record: logging.LogRecord) -> bool:
        try:
            message = record.getMessage()
        except Exception:  # a record that does not format is not ours to fix
            return True
        if "token=" not in message.lower():
            return True
        record.msg = _TOKEN_IN_URL.sub(_REPLACEMENT, message)
        record.args = ()
        return True


def install() -> None:
    """Attach the filter to every logger uvicorn writes request lines through."""
    for name in ("uvicorn", "uvicorn.error", "uvicorn.access", ""):
        logger = logging.getLogger(name)
        if not any(isinstance(item, RedactTokens) for item in logger.filters):
            logger.addFilter(RedactTokens())

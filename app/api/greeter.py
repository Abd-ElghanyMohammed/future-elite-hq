"""The greeter's answer store, in process — and nothing else.

The store is vendored into this app exactly as its author shipped it, under
`app/greeter/`: the runtime that matches a question, the SQLite store, and the
recorded clips. `app/greeter/VENDOR.md` records the sha256 of every file, and
`tests/test_greeter_store.py` fails the build if the copy ever drifts from it.

This module is the one seam between the figure and that store. It answers with
the store's own row, untouched, so the four cases the card cares about are the
store's own `kind`:

    store_hit                      the row's clip
    miss, no_clip, step_missing    the refusal clip
    guard                          the off-topic line (not the refusal)
    ambiguous                      the asking line
    step_explain                   that step's re-explanation

There is no second matcher here and no second set of answers: the matching is
`service.route` in the vendored runtime, and every word and clip a player hears
was recorded by the store's author. If the store cannot be read at all, the
answer is the refusal with `kind: "store_unreadable"` — a character who does not
know is honest, and the card still has a clip to play for it.
"""

from __future__ import annotations

import hashlib
import logging
import os
import re
import sqlite3
import sys
from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse, JSONResponse, Response

log = logging.getLogger(__name__)

router = APIRouter(prefix="/api/greeter", tags=["greeter"])

HERE = Path(__file__).resolve().parent.parent  # app/
# The vendored tree is laid out the way its package is: runtime/, greeter.db and
# audio/ at one root. That is not tidiness - the runtime resolves a row's clip
# relative to that root, so a clip moved out of audio/ makes every row
# unservable and the store answers nothing at all.
GREETER_DIR = HERE / "greeter"
RUNTIME_DIR = GREETER_DIR / "runtime"
DB_PATH = GREETER_DIR / "greeter.db"
AUDIO_DIR = GREETER_DIR / "audio"

MAX_QUESTION_CHARS = 300
CLIP_NAME = re.compile(r"^[A-Za-z0-9._-]{1,80}\.mp3$")

_runtime = None


def _load_runtime():
    """Import the vendored service once, pointed at the vendored store.

    service2.py reads its paths from the environment at import time, so they are
    set here rather than edited there: the file stays byte for byte what its
    author shipped.
    """
    global _runtime
    if _runtime is not None:
        return _runtime
    if str(RUNTIME_DIR) not in sys.path:
        sys.path.insert(0, str(RUNTIME_DIR))
    import service2  # noqa: PLC0415 - imported here so the path is set first

    _runtime = service2
    return _runtime


def _connect() -> sqlite3.Connection:
    # read-write: the store keeps its own request log, and their answer() may
    # write to it. A read-only handle made answer() return nothing at all.
    return sqlite3.connect(str(DB_PATH), timeout=2.0)


def _row(con: sqlite3.Connection, answer_id: str) -> dict | None:
    cur = con.execute("SELECT id, text, audio FROM answers WHERE id = ?", (answer_id,))
    got = cur.fetchone()
    if not got:
        return None
    return {"id": got[0], "text": got[1], "audio": got[2]}


def _unreadable(reason: str) -> JSONResponse:
    log.warning("greeter store unreadable: %s", reason)
    return JSONResponse(
        {"kind": "store_unreadable", "answer_id": "not_in_rules", "audio_url": "", "text": ""},
        status_code=503,
    )


@router.post("/ask")
async def ask(request: Request) -> JSONResponse:
    """One question in, one recorded answer out, from the store's own matcher."""
    try:
        body = await request.json()
    except Exception:
        body = {}
    if not isinstance(body, dict):
        body = {}

    step = body.get("step")
    question = body.get("q")
    if isinstance(step, str) and step.strip():
        payload_step = step.strip()[:40]
        payload_q = ""
    elif isinstance(question, str) and question.strip():
        payload_step = None
        payload_q = question.strip()[:MAX_QUESTION_CHARS]
    else:
        # Nothing was asked. That is the refusal, not an error, and not a
        # question for the store: the figure still has something true to say.
        return JSONResponse(
            {
                "kind": "miss",
                "answer_id": "not_in_rules",
                "audio_url": "/audio/not_in_rules.mp3",
                "text": "",
            }
        )

    player = body.get("player")
    player = player[:64] if isinstance(player, str) else "anon"

    try:
        runtime = _load_runtime()
        con = _connect()
        try:
            # their matcher, their kind: answer() returns (row, kind, extra) and
            # decides which of the five this question is. Nothing below decides.
            row, kind, extra = runtime.answer(con, payload_q, player, step=payload_step)
        finally:
            con.close()
    except Exception as exc:  # noqa: BLE001 - any failure to read is the same failure
        return _unreadable(type(exc).__name__)

    if row is None:
        return _unreadable("no playable clip")

    # the same fields their own handler sends, so the card sees one shape
    out = {
        "question": payload_q,
        "player": player,
        "step": payload_step,
        "kind": kind,
        "answer_id": row[0],
        "text": row[1],
        "text_sha256": hashlib.sha256((row[1] or "").encode()).hexdigest(),
        "audio_sha256": row[3],
        "audio_url": "/audio/%s%s" % (row[0], os.path.splitext(row[2])[1]),
    }
    out.update({k: v for k, v in (extra or {}).items() if v is not None})
    return JSONResponse(out)


@router.get("/audio/{name}")
async def clip(name: str) -> Response:
    """The clip a row names, from the vendored store, with its row's hash on it."""
    if not CLIP_NAME.match(name):
        return Response(status_code=404)
    path = AUDIO_DIR / name
    if not path.is_file():
        return Response(status_code=404)
    try:
        con = _connect()
        try:
            got = con.execute("SELECT audio_sha FROM answers WHERE audio LIKE ?", (f"%{name}",)).fetchone()
        finally:
            con.close()
    except Exception:  # noqa: BLE001
        got = None
    headers = {"X-Audio-SHA256": got[0]} if got and got[0] else {}
    return FileResponse(path, media_type="audio/mpeg", headers=headers)

"""The vendored greeter store: the copy has not drifted, and every clip is real.

Two failures this is here to catch. First, somebody editing the vendored runtime:
it is its author's code and a change to it must be a deliberate act, so the
sha256 of every file is checked against app/greeter/VENDOR.md. Second, a row whose
clip is missing or whose bytes changed: the app must not offer an answer it
cannot play, and a build that ships one is a build that fails here instead of at
a player's question.
"""
from __future__ import annotations

import hashlib
import re
import sqlite3
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
GREETER = ROOT / "app" / "greeter"
VENDOR = GREETER / "VENDOR.md"
DB = GREETER / "greeter.db"
AUDIO = GREETER / "audio"


def _vendor_hashes() -> dict[str, str]:
    rows = {}
    for line in VENDOR.read_text(encoding="utf-8").splitlines():
        m = re.match(r"\| (runtime/[^ |]+|greeter\.db) \| ([0-9a-f]{64}) \|", line)
        if m:
            rows[m.group(1)] = m.group(2)
    return rows


def test_vendored_files_match_their_recorded_hashes():
    hashes = _vendor_hashes()
    assert hashes, "VENDOR.md lists no files"
    drifted = []
    for rel, want in hashes.items():
        path = GREETER / rel
        assert path.is_file(), f"{rel} is missing from the vendored copy"
        got = hashlib.sha256(path.read_bytes()).hexdigest()
        if got != want:
            drifted.append(rel)
    assert not drifted, f"vendored files changed: {drifted}"


def test_every_row_has_its_clip_and_the_bytes_match():
    con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    try:
        rows = list(con.execute("SELECT id, audio, audio_sha FROM answers"))
    finally:
        con.close()
    assert rows, "the store has no rows"
    missing, changed = [], []
    for answer_id, audio, sha in rows:
        if not audio:
            missing.append(answer_id)
            continue
        path = AUDIO / Path(audio).name
        if not path.is_file():
            missing.append(answer_id)
            continue
        if hashlib.sha256(path.read_bytes()).hexdigest() != sha:
            changed.append(answer_id)
    assert not missing, f"rows without their clip: {missing[:10]}"
    assert not changed, f"clips whose bytes changed: {changed[:10]}"


def test_the_store_answers_the_five_kinds():
    """The outcome mapping is the store's, so it is the store that is asked."""
    import os
    import sys

    runtime_dir = str(GREETER / "runtime")
    if runtime_dir not in sys.path:
        sys.path.insert(0, runtime_dir)
    import service2

    con = sqlite3.connect(f"file:{DB}?mode=ro", uri=True)
    try:
        hit = service2.answer(con, "المنشار بيعمل إيه", "test")
        miss = service2.answer(con, "الجولة بتخلص امتى", "test")
        guard = service2.answer(con, "مين كسب ماتش الأهلي امبارح", "test")
        ambiguous = service2.answer(con, "الجامر بيأجل", "test")
        step = service2.answer(con, "", "test", step="load")
    finally:
        con.close()

    assert hit["kind"] == "store_hit" and hit["answer_id"] == "saw"
    assert miss["kind"] == "miss" and miss["answer_id"] == "not_in_rules"
    assert guard["kind"] == "guard" and guard["answer_id"] == "off_topic"
    assert ambiguous["kind"] == "ambiguous" and ambiguous["answer_id"] == "ambiguous"
    assert step["kind"] == "step_explain" and step["answer_id"] == "re_load"
    for row in (hit, miss, guard, ambiguous, step):
        assert row.get("audio_url"), f"{row['kind']} has no clip"
        assert (AUDIO / Path(row["audio_url"]).name).is_file(), row["audio_url"]

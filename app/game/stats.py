"""The counters a match keeps, one row per seat.

The clip ends a match with a block of numbers over the cash case, so the match
counts the things a seat does rather than reading them off the round after the
fact. They are part of the match, not the round: a best-of-three adds up.

Nothing here decides anything. A counter is bumped where the action already
resolved, so the numbers can never disagree with what the two screens saw.
"""

from __future__ import annotations

STAT_KEYS = ("shots", "ejected", "loaded", "cigarettes", "beerMl")

# a can of beer is a can of beer: the clip counts millilitres, so the eject that
# a beer performs is worth the drink, not a sip
BEER_ML = 330


def empty() -> dict:
    """One seat's counters, all at zero."""
    return {key: 0 for key in STAT_KEYS}


def bump(match: dict, seat: int, key: str, amount: int = 1) -> dict:
    """Add to one seat's counter. A match from before this existed still works."""
    if seat not in (0, 1) or key not in STAT_KEYS or amount == 0:
        return match
    rows = [dict(row) for row in (match.get("stats") or [empty(), empty()])]
    while len(rows) < 2:
        rows.append(empty())
    rows[seat][key] = rows[seat].get(key, 0) + amount
    return {**match, "stats": rows}


def rows(match: dict) -> list:
    """The counters as a view sends them: two plain dicts, never shared."""
    stored = match.get("stats") or []
    return [dict(stored[i]) if i < len(stored) else empty() for i in (0, 1)]

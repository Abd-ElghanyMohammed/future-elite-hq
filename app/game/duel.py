"""One round of a two-seat duel: the seats, the turn, the tube, the win, and what
a seat may see.

A port of `src/office/duel.js`. Everything here is a pure function of a state
dict: no clock, no randomness, no network. The order in the tube, a random deal
and the time are passed in, never read here.

What this file owns:
  - the state and the only legal ways it may change
  - what each seat may do right now (legal_actions)
  - what each seat may SEE (public_view). The server sends this and nothing
    else, so the hidden order never reaches a browser.
  - the win condition

What it does not own: how a shot resolves, what an item does, generating a load
and dealing items. That is `rules.py`.
"""

from __future__ import annotations

import copy

from .facts import ITEMS, LIMITS, SEATS, is_seat  # noqa: F401  (re-exported for the callers)
from .items import (  # noqa: F401  (re-exported for the callers)
    can_carry,
    close_steal,
    give_item,
    item_blocked,
    open_steal,
    spend_item,
)

RULES = {
    "hp": 4,
    "hpMax": LIMITS["hp"]["max"],
    # No faded charges: the rules spec settles that every charge heals.
    "faded": 0,
    "itemSlots": LIMITS["itemSlots"],
    "itemsPerLoad": LIMITS["itemsPerLoad"]["min"],
    "items": ["cigarettes", "jammer", "glass", "beer", "saw"],
    "damage": {"live": 1, "sawed": 2},
}

PHASES = ["lobby", "seated", "turn", "paused", "over"]


def _empty_seat(index: int, rules: dict) -> dict:
    return {
        "index": index,
        "memberId": None,
        "name": "",
        "hp": rules["hp"],
        "hpMax": rules["hpMax"],
        "faded": rules["faded"],
        "items": [],
        "seated": False,
    }


def _clamp(value: object, lo: int, hi: int, fallback: int) -> int:
    try:
        number = round(float(value))  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return fallback
    return max(lo, min(hi, number))


def normalise_rules(input_rules: dict | None = None) -> dict:
    """Rules from whatever the caller passed, clamped to what the game allows."""
    merged = {**RULES, **(input_rules or {})}
    items = [i for i in (merged.get("items") or RULES["items"]) if i in ITEMS]
    return {
        "hp": _clamp(merged["hp"], LIMITS["hp"]["min"], LIMITS["hp"]["max"], RULES["hp"]),
        "hpMax": _clamp(merged["hpMax"], LIMITS["hp"]["min"], LIMITS["hp"]["max"], RULES["hpMax"]),
        "faded": _clamp(merged["faded"], 0, LIMITS["hp"]["max"], RULES["faded"]),
        "itemSlots": _clamp(merged["itemSlots"], 1, LIMITS["itemSlots"], RULES["itemSlots"]),
        "itemsPerLoad": _clamp(
            merged["itemsPerLoad"],
            LIMITS["itemsPerLoad"]["min"],
            LIMITS["itemsPerLoad"]["max"],
            RULES["itemsPerLoad"],
        ),
        "items": items or list(RULES["items"]),
        "damage": {**RULES["damage"], **(merged.get("damage") or {})},
    }


def new_game(*, id: str | None = None, rules: dict | None = None, now: int = 0) -> dict:
    """A game that has not started: two empty seats, no tube, no winner."""
    r = normalise_rules(rules)
    return {
        "id": id,
        "rules": r,
        "phase": "lobby",
        "seats": [_empty_seat(0, r), _empty_seat(1, r)],
        "turn": 0,
        "load": 0,
        "tube": [],
        "revealedTo": None,
        "called": None,
        "ejected": None,
        "sawed": False,
        "cuffed": None,
        "cuffLastBy": None,
        "jammed": None,
        "steal": None,
        "paused": None,
        "log": [],
        "winner": None,
        "startedAt": None,
        "updatedAt": now,
    }


def take_seat(
    state: dict, seat: int, *, member_id: str, name: str = "", now: int | None = None
) -> dict:
    if not is_seat(seat) or not member_id:
        return state
    if state["phase"] != "lobby":
        return state
    if any(s["memberId"] == member_id and s["index"] != seat for s in state["seats"]):
        return state
    next_state = copy.deepcopy(state)
    next_state["seats"][seat]["memberId"] = member_id
    next_state["seats"][seat]["name"] = name
    next_state["updatedAt"] = state["updatedAt"] if now is None else now
    return next_state


def mark_seated(state: dict, seat: int, now: int | None = None) -> dict:
    if not is_seat(seat):
        return state
    next_state = copy.deepcopy(state)
    next_state["seats"][seat]["seated"] = True
    if (
        all(s["seated"] and s["memberId"] for s in next_state["seats"])
        and next_state["phase"] == "lobby"
    ):
        next_state["phase"] = "seated"
    next_state["updatedAt"] = state["updatedAt"] if now is None else now
    return next_state


def check_tube(tube: object) -> str | None:
    """Is this a legal load?

    Two to eight shells, and the live count is max(1, total // 2) with blank
    taking the rest: on an odd count the extra shell is always a blank, and live
    is capped at four. A load is therefore never live-ahead, and a live-ahead
    tube is refused here rather than quietly allowed.
    """
    if not isinstance(tube, list):
        return "the tube is not a list"
    size = len(tube)
    if size < LIMITS["tube"]["min"] or size > LIMITS["tube"]["max"]:
        return f"a load is {LIMITS['tube']['min']} to {LIMITS['tube']['max']} shells"
    live = sum(1 for s in tube if s == "live")
    blank = sum(1 for s in tube if s == "blank")
    if live + blank != size:
        return "a shell is live or blank, nothing else"
    want_live = max(1, size // 2)
    if live != want_live:
        return f"a generated load is {want_live} live and {size - want_live} blank"
    return None


def chambered(state: dict) -> str | None:
    return state["tube"][0] if state["tube"] else None


def start(
    state: dict, *, tube: list, first: int = 0, now: int | None = None
) -> tuple[dict, str | None]:
    """Put a load in the gun, reset the health and hand the first turn out."""
    problem = check_tube(tube)
    if problem:
        return state, problem
    next_state = copy.deepcopy(state)
    next_state.update(
        {
            "phase": "turn",
            "load": state["load"] + 1,
            "tube": list(tube),
            "turn": first if is_seat(first) else 0,
            "revealedTo": None,
            "called": None,
            "ejected": None,
            "sawed": False,
            "cuffed": None,
            "cuffLastBy": None,
            "jammed": None,
            "paused": None,
            "winner": None,
            "startedAt": state["startedAt"] or (state["updatedAt"] if now is None else now),
            "updatedAt": state["updatedAt"] if now is None else now,
        }
    )
    for seat_state in next_state["seats"]:
        seat_state["hp"] = seat_state["hpMax"]
    return append_log(
        next_state, kind="load", now=next_state["updatedAt"], detail=f"{len(tube)} shells"
    ), None


def reload(
    state: dict, *, tube: list, first: int | None = None, now: int | None = None
) -> tuple[dict, str | None]:
    """A new load in the same round: the tube changes, health does not."""
    problem = check_tube(tube)
    if problem:
        return state, problem
    holder = state["turn"] if first is None else first
    next_state = copy.deepcopy(state)
    next_state.update(
        {
            "phase": "turn",
            "load": state["load"] + 1,
            "tube": list(tube),
            "turn": holder if is_seat(holder) else 0,
            "revealedTo": None,
            "called": None,
            "ejected": None,
            "sawed": False,
            "cuffed": None,
            "cuffLastBy": None,
            "jammed": None,
            "paused": None,
            "updatedAt": state["updatedAt"] if now is None else now,
        }
    )
    return append_log(
        next_state, kind="load", now=next_state["updatedAt"], detail=f"{len(tube)} shells"
    ), None


def fire(state: dict, now: int | None = None) -> tuple[dict, str | None]:
    """Take the chambered shell out of the tube. The caller resolves what it hit."""
    if not state["tube"]:
        return state, None
    shell = state["tube"][0]
    next_state = copy.deepcopy(state)
    next_state["tube"] = state["tube"][1:]
    next_state["revealedTo"] = None
    next_state["updatedAt"] = state["updatedAt"] if now is None else now
    return next_state, shell


def empty_tube(state: dict) -> bool:
    return not state["tube"]


def damage(state: dict, seat: int, amount: int, now: int | None = None) -> dict:
    """The only way health changes: clamped at nothing, and the win settled here."""
    if not is_seat(seat):
        return state
    points = max(0, round(amount or 0))
    if not points:
        return state
    me = state["seats"][seat]
    hp = 0 if me["hp"] <= me["faded"] else max(0, me["hp"] - points)
    next_state = copy.deepcopy(state)
    next_state["seats"][seat]["hp"] = hp
    next_state["updatedAt"] = state["updatedAt"] if now is None else now
    if hp <= 0:
        return end_game(next_state, 1 - seat, "health", now)
    return next_state


def heal(state: dict, seat: int, amount: int, now: int | None = None) -> dict:
    if not is_seat(seat):
        return state
    points = max(0, round(amount or 0))
    me = state["seats"][seat]
    if me["hp"] <= me["faded"]:
        return {**state, "updatedAt": state["updatedAt"] if now is None else now}
    next_state = copy.deepcopy(state)
    next_state["seats"][seat]["hp"] = min(me["hpMax"], me["hp"] + points)
    next_state["updatedAt"] = state["updatedAt"] if now is None else now
    return next_state


def advance_turn(state: dict, *, keep: bool = False, now: int | None = None) -> dict:
    """Whose turn is next.

    A blank fired at yourself does NOT end the turn: you act again, and blanks
    can be chained indefinitely. Shooting yourself live ends it, shooting the
    other seat ends it either way, and being shot costs the victim no turn.

    The phone's call is not cleared here: it describes the tube, not the turn,
    so it lives until the tube is replaced. The private reveal is cleared,
    because a look at the chambered shell is worth one turn.
    """
    next_state = copy.deepcopy(state)
    next_state["revealedTo"] = None
    next_state["ejected"] = None
    next_state["sawed"] = False
    next_state["updatedAt"] = state["updatedAt"] if now is None else now
    if keep:
        return next_state
    other = 1 - state["turn"]
    if next_state["cuffed"] == other:
        next_state["cuffed"] = None
        next_state["turn"] = state["turn"]
        return next_state
    if next_state["jammed"] == other:
        next_state["jammed"] = None
        next_state["turn"] = state["turn"]
        return next_state
    next_state["turn"] = other
    next_state["cuffLastBy"] = None
    return next_state


def use_jammer(state: dict, seat: int, now: int | None = None) -> dict:
    """Apply the jammer: the skip and the no-repeat mark in one place."""
    if not is_seat(seat):
        return state
    next_state = copy.deepcopy(state)
    next_state["cuffed"] = 1 - seat
    next_state["cuffLastBy"] = seat
    next_state["updatedAt"] = state["updatedAt"] if now is None else now
    return append_log(next_state, kind="item", seat=seat, now=next_state["updatedAt"], item="jammer")


def end_game(state: dict, seat: int, reason: str = "health", now: int | None = None) -> dict:
    if not is_seat(seat):
        return state
    next_state = copy.deepcopy(state)
    next_state.update(
        {
            "phase": "over",
            "winner": seat,
            "paused": None,
            "updatedAt": state["updatedAt"] if now is None else now,
        }
    )
    return append_log(
        next_state, kind="over", seat=seat, now=next_state["updatedAt"], detail=reason
    )


def pause(state: dict, seat: int, reason: str = "away", now: int | None = None) -> dict:
    if state["phase"] != "turn":
        return state
    stamp = state["updatedAt"] if now is None else now
    return {
        **state,
        "phase": "paused",
        "paused": {"seat": seat, "reason": reason, "at": stamp},
        "updatedAt": stamp,
    }


def resume(state: dict, now: int | None = None) -> dict:
    if state["phase"] != "paused":
        return state
    return {
        **state,
        "phase": "turn",
        "paused": None,
        "updatedAt": state["updatedAt"] if now is None else now,
    }


def legal_actions(state: dict, seat: int) -> list[dict]:
    if not is_seat(seat) or state["phase"] != "turn" or state["turn"] != seat:
        return []
    me = state["seats"][seat]
    other = state["seats"][1 - seat]
    if not me["memberId"] or not other["memberId"]:
        return []
    out = [{"kind": "shoot", "at": "self"}, {"kind": "shoot", "at": "other"}]
    for item_id in dict.fromkeys(me["items"]):
        if not item_blocked(state, seat, item_id):
            out.append({"kind": "item", "item": item_id})
    return out


def public_view(state: dict, seat: int | None = None) -> dict:
    """The one view a browser is allowed to have.

    The tube is a count, never an order: the chambered shell appears only for
    the seat a magnifying glass was used by, and the shell a beer ejected is
    public because the game shows it to both seats.
    """
    you = seat if is_seat(seat) else None
    live = sum(1 for s in state["tube"] if s == "live")
    called = state["called"]
    return {
        "id": state["id"],
        "phase": state["phase"],
        "load": state["load"],
        "turn": state["turn"],
        "you": you,
        "rules": {
            "hpMax": state["rules"]["hpMax"],
            "faded": state["rules"]["faded"],
            "itemSlots": state["rules"]["itemSlots"],
            "damage": dict(state["rules"]["damage"]),
        },
        "seats": [
            {
                "index": s["index"],
                "memberId": s["memberId"],
                "name": s["name"],
                "hp": s["hp"],
                "hpMax": s["hpMax"],
                "faded": s["faded"],
                "items": list(s["items"]),
                "seated": s["seated"],
            }
            for s in state["seats"]
        ],
        "tube": {"left": len(state["tube"]), "live": live, "blank": len(state["tube"]) - live},
        "chamber": chambered(state) if you is not None and state["revealedTo"] == you else None,
        "called": (
            {"index": called["index"], "shell": called["shell"]}
            if you is not None and called and called["seat"] == you
            else None
        ),
        "ejected": state["ejected"],
        "sawed": state["sawed"],
        "cuffed": state["cuffed"],
        "jammed": state["jammed"],
        "steal": (
            {
                "by": state["steal"]["by"],
                "item": state["steal"]["item"],
                "deadline": state["steal"]["deadline"],
            }
            if state["steal"]
            else None
        ),
        "paused": state["paused"],
        "legal": [] if you is None else legal_actions(state, you),
        "log": state["log"][-20:],
        "winner": state["winner"],
        "updatedAt": state["updatedAt"],
    }


def append_log(
    state: dict,
    *,
    kind: str,
    seat: int | None = None,
    detail: str = "",
    now: int | None = None,
    item: str | None = None,
) -> dict:
    """A short, ordered account of what happened, kept to the last 200 entries."""
    entry = {
        "at": state["updatedAt"] if now is None else now,
        "kind": kind,
        "seat": seat,
        "detail": detail,
    }
    if item is not None:
        entry["item"] = item
    return {**state, "log": [*state["log"], entry][-200:]}

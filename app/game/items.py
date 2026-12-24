"""The inventory: what a seat carries, what it may use, and the one open steal.

These are the model's rules about items, not the items' effects; the effects are
`rules.py`.
"""

from __future__ import annotations

from .facts import ITEMS, is_seat


def can_carry(state: dict, seat: int) -> bool:
    seats = state["seats"]
    if not (0 <= seat < len(seats)):
        return False
    return len(seats[seat]["items"]) < state["rules"]["itemSlots"]


def give_item(state: dict, seat: int, item_id: str) -> dict:
    if not is_seat(seat) or item_id not in ITEMS or not can_carry(state, seat):
        return state
    seats = [dict(s) for s in state["seats"]]
    seats[seat] = {**seats[seat], "items": [*seats[seat]["items"], item_id]}
    return {**state, "seats": seats}


def item_blocked(state: dict, seat: int, item_id: str) -> str | None:
    """Why this seat may not use this item right now, or None when they may.

    The effect is the rules piece; whether the button may be pressed at all is
    here, so the client and the server cannot disagree about it.
    """
    if not is_seat(seat):
        return "no such seat"
    me = state["seats"][seat]
    if item_id not in ITEMS:
        return "no such item"
    if item_id not in me["items"]:
        return "you do not have it"
    if state["phase"] != "turn":
        return "the game is not running"
    if state["turn"] != seat:
        return "it is not your turn"
    # A cigarette at full health is allowed and consumed, the heal just clamps:
    # that is the original's behaviour, and refusing it here would be our
    # invention.
    if item_id == "saw" and state["sawed"]:
        return "the barrel is already sawed"
    if item_id == "jammer" and state["cuffed"] == 1 - seat:
        return "they are already jammed"
    # Not on two of your own turns in a row. With two seats a skip hands the
    # turn straight back, so without this the other seat would never act.
    if item_id == "jammer" and state["cuffLastBy"] == seat:
        return "not on two of your own turns in a row"
    # The burner phone needs two shells left after the current one. The tube
    # holds the chambered shell too, so a load of two leaves only one behind it.
    if item_id == "phone" and len(state["tube"]) < 3:
        return "two shells have to be left after this one"
    if item_id == "beer" and not state["tube"]:
        return "there is nothing to eject"
    if item_id == "glass" and state["revealedTo"] == seat:
        return "you have already looked"
    if item_id == "adrenaline" and not state["seats"][1 - seat]["items"]:
        return "they have nothing to take"
    return None


def spend_item(state: dict, seat: int, item_id: str) -> dict:
    """Spend one of an item: the inventory side only."""
    if not is_seat(seat):
        return state
    items = list(state["seats"][seat]["items"])
    if item_id not in items:
        return state
    items.remove(item_id)
    seats = [dict(s) for s in state["seats"]]
    seats[seat] = {**seats[seat], "items": items}
    return {**state, "seats": seats}


def open_steal(state: dict, *, by: int, item: str, deadline: int, now: int = 0) -> dict:
    """An open adrenaline steal: the thief has a window to pick."""
    if not is_seat(by) or item not in ITEMS:
        return state
    return {**state, "steal": {"by": by, "item": item, "deadline": deadline}, "updatedAt": now}


def close_steal(state: dict, now: int = 0) -> dict:
    if not state.get("steal"):
        return state
    return {**state, "steal": None, "updatedAt": now}

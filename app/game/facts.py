"""The catalogue and the limits: the two facts the model and the items share."""

from __future__ import annotations

SEATS = 2

LIMITS = {
    "tube": {"min": 2, "max": 8},
    "hp": {"min": 2, "max": 5},
    "itemSlots": 4,
    "itemsPerLoad": {"min": 2, "max": 5},
}

ITEMS = {
    "cigarettes": {
        "name": "Cigarettes",
        "mode": "base",
        "effect": "restore one health, never past the maximum",
    },
    "cuffs": {
        "name": "Handcuffs",
        "mode": "base",
        "effect": (
            "the other seat loses their next turn; it cannot be used on the same opponent "
            "twice in a row, and the skip dies when the tube is reloaded"
        ),
    },
    "glass": {
        "name": "Magnifying glass",
        "mode": "base",
        "effect": "reveal the chambered shell to the seat that used it",
    },
    "beer": {
        "name": "Beer",
        "mode": "base",
        "effect": "eject the chambered shell and show it to both seats",
    },
    "saw": {
        "name": "Handsaw",
        "mode": "base",
        "effect": "the next live shell does two points of damage",
    },
    "adrenaline": {
        "name": "Adrenaline",
        "mode": "later",
        "effect": "take one of the other seat items and use it at once",
    },
    "phone": {
        "name": "Burner phone",
        "mode": "later",
        "effect": (
            "name a random shell after the chambered one, counted from the current shell; it may "
            "name the seventh or eighth - the original refusing to is a bug, not a rule"
        ),
    },
    "inverter": {
        "name": "Inverter",
        "mode": "later",
        "effect": "flip the chambered shell from live to blank, or back",
    },
}

ITEM_IDS = list(ITEMS)


def is_seat(value: object) -> bool:
    """A seat is one of the two indexes and nothing else."""
    return value in (0, 1) and not isinstance(value, bool)

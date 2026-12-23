"""The avatar config: its documented default, and the one place that validates it.

Shape (version 1), stored as jsonb on members.avatar_config:

    {"version": 1,
     "body": "male" | "female",
     "skin": "tone1" .. "tone6",
     "build": "slim" | "average" | "heavy",
     "height": "short" | "average" | "tall",
     "hair": <id>, "hairColor": <id>,
     "outfit": <id>,
     "outfitColors": {"primary": "#rrggbb", "secondary": "#rrggbb"},
     "shoes": <id>,
     "accessories": [<id>, ...],
     "beauty": {"lip": <id>, "blush": 0..100, "liner": bool, "lashes": bool,
                "shadow": <id>, "nails": <id>},
     "face": {"brows": <id>, "beard": <id> | null}}

What the default means
----------------------
A member whose avatar_config is NULL has never saved one, and the renderer then
draws exactly the look it draws today (derived from members.avatar and the
member's own seed). Nobody's avatar changes when the column appears.

DEFAULT_CONFIG below is what the editor starts from, and what any field missing
from a stored config falls back to. It is deliberately neutral rather than a
copy of one member's look: it exists so a config can always be completed, not so
that every member becomes the same person.

Validation
----------
normalise() is the only door into the column. It rejects anything it does not
understand - unknown keys, unknown ids, wrong types - and clamps the few numbers
it accepts, so a stored config is always complete, drawable and free of client
invention.
"""

from __future__ import annotations

import re
from typing import Any

from . import avatar_catalog as catalog
from .errors import ValidationError

VERSION = 1

HEX = re.compile(r"^#[0-9a-fA-F]{6}$")

# The library's own defaults (its normCfg / S tables), so a member who saves
# without touching a control gets what the editor showed them.
DEFAULT_CONFIG: dict[str, Any] = {
    "version": VERSION,
    "body": "male",
    "skin": "tone2",
    "build": "average",
    "height": "average",
    "hair": "fade",
    "hairColor": "black",
    "outfit": "tee",
    "outfitColors": {"primary": "#17213c", "secondary": "#d6d0c2"},
    "shoes": "low",
    "accessories": [],
    "beauty": {
        "lip": "natural",
        "blush": 0.5,
        "liner": False,
        "lashes": False,
        "shadow": "none",
        "nails": "natural",
    },
    "face": {"brows": "soft", "beard": None},
}

TOP_KEYS = set(DEFAULT_CONFIG)
BEAUTY_KEYS = set(DEFAULT_CONFIG["beauty"])
FACE_KEYS = set(DEFAULT_CONFIG["face"])
COLOR_KEYS = {"primary", "secondary"}
MAX_ACCESSORIES = 13


def default_config() -> dict[str, Any]:
    """A fresh, complete copy: callers may mutate it without touching the constant."""
    return {
        **DEFAULT_CONFIG,
        "outfitColors": dict(DEFAULT_CONFIG["outfitColors"]),
        "accessories": [],
        "beauty": dict(DEFAULT_CONFIG["beauty"]),
        "face": dict(DEFAULT_CONFIG["face"]),
    }


def _fail(message: str) -> None:
    raise ValidationError(f"avatar config: {message}")


def _obj(value: Any, where: str, allowed: set[str]) -> dict[str, Any]:
    if not isinstance(value, dict):
        _fail(f"{where} must be an object")
    unknown = sorted(set(value) - allowed)
    if unknown:
        _fail(f"{where} has unknown field(s): {', '.join(unknown)}")
    return value


def _choice(value: Any, where: str) -> str:
    allowed = catalog.SETS[where]
    if not isinstance(value, str) or value not in allowed:
        _fail(f"{where} must be one of: {', '.join(allowed)}")
    return value


def _hex(value: Any, where: str) -> str:
    if not isinstance(value, str) or not HEX.match(value):
        _fail(f"{where} must be a colour like #4f6fa8")
    return value.lower()


def _bool(value: Any, where: str) -> bool:
    if not isinstance(value, bool):
        _fail(f"{where} must be true or false")
    return value


def _unit(value: Any, where: str) -> float:
    """A 0..1 amount, clamped: the library's blush is a fraction, not a percent."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        _fail(f"{where} must be a number between 0 and 1")
    return round(max(0.0, min(1.0, float(value))), 4)


def normalise(payload: Any) -> dict[str, Any]:
    """Validate a client payload and return the complete config to store.

    Every field is optional except `version`; anything absent is taken from
    DEFAULT_CONFIG, so a partially filled editor still stores a whole config.
    """
    data = _obj(payload, "config", TOP_KEYS)

    version = data.get("version", VERSION)
    if isinstance(version, bool) or not isinstance(version, int) or version != VERSION:
        _fail(f"version must be {VERSION}")

    config = default_config()

    for key in ("body", "skin", "build", "height", "hair", "hairColor", "outfit", "shoes"):
        if key in data:
            config[key] = _choice(data[key], key)

    if "outfitColors" in data:
        colors = _obj(data["outfitColors"], "outfitColors", COLOR_KEYS)
        for key in COLOR_KEYS:
            if key in colors:
                config["outfitColors"][key] = _hex(colors[key], f"outfitColors.{key}")

    if "accessories" in data:
        accessories = data["accessories"]
        if not isinstance(accessories, list):
            _fail("accessories must be a list")
        kept: list[str] = []
        for item in accessories:
            choice = _choice(item, "accessories")
            if choice not in kept:  # the same accessory twice is one accessory
                kept.append(choice)
        if len(kept) > MAX_ACCESSORIES:
            _fail(f"at most {MAX_ACCESSORIES} accessories")
        config["accessories"] = kept

    if "beauty" in data:
        beauty = _obj(data["beauty"], "beauty", BEAUTY_KEYS)
        for key in ("lip", "shadow", "nails"):
            if key in beauty:
                config["beauty"][key] = _choice(beauty[key], f"beauty.{key}")
        if "blush" in beauty:
            config["beauty"]["blush"] = _unit(beauty["blush"], "beauty.blush")
        for key in ("liner", "lashes"):
            if key in beauty:
                config["beauty"][key] = _bool(beauty[key], f"beauty.{key}")

    if "face" in data:
        face = _obj(data["face"], "face", FACE_KEYS)
        if "brows" in face:
            config["face"]["brows"] = _choice(face["brows"], "face.brows")
        if "beard" in face:
            beard = face["beard"]
            config["face"]["beard"] = None if beard is None else _choice(beard, "face.beard")

    return config

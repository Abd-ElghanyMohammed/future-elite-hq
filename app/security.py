from __future__ import annotations

import datetime as dt
import secrets

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

_hasher = PasswordHasher(time_cost=3, memory_cost=64 * 1024, parallelism=2)

# Short, unambiguous words: readable when read aloud in a meeting.
_WORDS = [
    "amber",
    "anchor",
    "apricot",
    "archer",
    "autumn",
    "badger",
    "bamboo",
    "banjo",
    "basil",
    "beacon",
    "birch",
    "biscuit",
    "bison",
    "blossom",
    "bramble",
    "breeze",
    "bronze",
    "cabin",
    "cactus",
    "camel",
    "candle",
    "canyon",
    "cedar",
    "chalk",
    "cherry",
    "cinder",
    "cobalt",
    "comet",
    "copper",
    "coral",
    "cotton",
    "cricket",
    "crystal",
    "daisy",
    "dune",
    "eagle",
    "ember",
    "falcon",
    "feather",
    "fern",
    "fiddle",
    "finch",
    "flint",
    "forest",
    "fossil",
    "garnet",
    "ginger",
    "glacier",
    "granite",
    "harbor",
    "hazel",
    "heron",
    "hollow",
    "indigo",
    "island",
    "ivory",
    "jasmine",
    "juniper",
    "kettle",
    "lantern",
    "lark",
    "lemon",
    "lilac",
    "linen",
    "lizard",
    "lobster",
    "lotus",
    "lunar",
    "maple",
    "marble",
    "meadow",
    "mint",
    "mirror",
    "monsoon",
    "moss",
    "nectar",
    "nickel",
    "noble",
    "north",
    "oak",
    "oasis",
    "olive",
    "onyx",
    "opal",
    "orbit",
    "orchid",
    "otter",
    "oyster",
    "paddle",
    "pebble",
    "pepper",
    "pine",
    "planet",
    "plum",
    "pocket",
    "pollen",
    "prairie",
    "prism",
    "quartz",
    "quill",
    "raven",
    "reef",
    "ripple",
    "river",
    "robin",
    "saffron",
    "sage",
    "salmon",
    "sapphire",
    "sequoia",
    "shadow",
    "silver",
    "sparrow",
    "spice",
    "spruce",
    "star",
    "stone",
    "summit",
    "sunset",
    "thistle",
    "thunder",
    "timber",
    "topaz",
    "tulip",
    "tundra",
    "velvet",
    "violet",
    "walnut",
    "willow",
    "window",
]


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False
    except Exception:  # malformed stored hash
        return False


def generate_password() -> str:
    """Three words plus two digits, e.g. 'maple-otter-canyon73'."""
    words = [secrets.choice(_WORDS) for _ in range(3)]
    digits = f"{secrets.randbelow(90) + 10}"
    return f"{words[0]}-{words[1]}-{words[2]}{digits}"


def create_token(member_id: str, secret_key: str, ttl_minutes: int, token_version: int = 0) -> str:
    """A bearer token carrying the member's token_version.

    The version is what makes revocation possible: changing a password bumps the
    member's version, and every token minted before that stops verifying.
    """
    now = dt.datetime.now(dt.timezone.utc)
    payload = {
        "sub": str(member_id),
        "ver": int(token_version),
        "iat": int(now.timestamp()),
        "exp": int((now + dt.timedelta(minutes=ttl_minutes)).timestamp()),
    }
    return jwt.encode(payload, secret_key, algorithm="HS256")


def token_issued_at(token: str, secret_key: str) -> dt.datetime | None:
    """When the token was minted, from its iat claim.

    Raises jwt.PyJWTError when the token does not verify. None when it carries no
    readable iat, which older tokens may not.
    """
    payload = jwt.decode(token, secret_key, algorithms=["HS256"])
    raw = payload.get("iat")
    if raw is None:
        return None
    try:
        return dt.datetime.fromtimestamp(int(raw), dt.timezone.utc)
    except (TypeError, ValueError, OSError):
        return None


def decode_token(token: str, secret_key: str) -> tuple[str, int]:
    """Returns (member id, token version). Raises jwt.PyJWTError when invalid."""
    payload = jwt.decode(token, secret_key, algorithms=["HS256"])
    sub = payload.get("sub")
    if not sub:
        raise jwt.InvalidTokenError("token has no subject")
    raw_version = payload.get("ver", 0)
    try:
        version = int(raw_version)
    except (TypeError, ValueError) as exc:
        raise jwt.InvalidTokenError("token has an unreadable version") from exc
    return str(sub), version

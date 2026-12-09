"""Rate limiting and lockout.

The state lives in this process, like the websocket hub and the position board:
the app runs as one uvicorn worker, so a dictionary is the whole store. A restart
forgets the counters, which is fine for what is guarded here (sign-in attempts,
uploads, message rates): a restart also ends whatever an attacker was doing.

The sign-in policy is a public contract - the login screen reads these two codes
and nothing else - so it is spelled out in the README under "Rate limits":

  429 / code "too_many_attempts"   short cooldown after repeated failures
  423 / code "account_locked"      the account itself is locked for a while

Both carry ``retry_after_seconds`` in the body and ``Retry-After`` on the
response. A successful sign-in clears every counter for that account.
"""

from __future__ import annotations

import math
import threading
import time
from collections import deque
from typing import Any

from .config import get_settings
from .errors import AccountLockedError, RateLimitedError

# A hard ceiling on tracked keys, so a scan of random usernames cannot grow the
# dictionaries without bound. Oldest entries go first when it is reached.
MAX_KEYS = 50_000

# How the cooldown climbs after the first failure at ``login_max_attempts``. The
# first waits ``login_cooldown_seconds``, the next twice that, and from this step
# on every further failure waits the full ``login_lockout_seconds`` instead of
# doubling again. With the defaults the ladder is 60 s, 120 s, then 900 s for the
# sixth failure in the window and every one after it.
COOLDOWN_STEEP_STEP = 2


class SlidingWindow:
    """How many times something happened in the last ``window`` seconds."""

    def __init__(self, max_keys: int = MAX_KEYS) -> None:
        self._lock = threading.Lock()
        self._events: dict[str, deque[float]] = {}
        self._max_keys = max_keys

    @staticmethod
    def _trim(events: deque[float], now: float, window: float) -> None:
        cutoff = now - window
        while events and events[0] <= cutoff:
            events.popleft()

    def count(self, key: str, window: float) -> int:
        now = time.monotonic()
        with self._lock:
            events = self._events.get(key)
            if not events:
                return 0
            self._trim(events, now, window)
            return len(events)

    def hit(self, key: str, *, limit: int, window: float) -> tuple[bool, int]:
        """Record one event. Returns ``(allowed, seconds_until_room)``."""
        now = time.monotonic()
        with self._lock:
            events = self._events.get(key)
            if events is None:
                if len(self._events) >= self._max_keys:
                    self._make_room_locked(now, window)
                events = self._events[key] = deque()
            self._trim(events, now, window)
            if len(events) >= limit:
                wait = events[0] + window - now
                return False, max(1, int(math.ceil(wait)))
            events.append(now)
            return True, 0

    def clear(self, key: str) -> None:
        with self._lock:
            self._events.pop(key, None)

    def reset(self) -> None:
        with self._lock:
            self._events.clear()

    def _make_room_locked(self, now: float, window: float) -> None:
        stale = [
            key for key, events in self._events.items() if not events or events[-1] <= now - window
        ]
        for key in stale:
            self._events.pop(key, None)
        if len(self._events) < self._max_keys:
            return
        oldest = sorted(self._events, key=lambda key: self._events[key][-1])
        for key in oldest[: max(1, self._max_keys // 4)]:
            self._events.pop(key, None)


_actions = SlidingWindow()


def allow(action: str, identity: Any, *, limit: int, window: float) -> None:
    """Count one use of ``action`` by ``identity``; raise 429 past ``limit`` per ``window``."""
    allowed, retry = _actions.hit(f"{action}:{identity}", limit=limit, window=window)
    if not allowed:
        raise RateLimitedError(
            f"Too many requests. Try again in {retry} seconds.",
            retry_after=retry,
            code="too_many_requests",
        )


def forget(action: str, identity: Any) -> None:
    _actions.clear(f"{action}:{identity}")


def anonymous_allowed(ip: str) -> tuple[bool, int]:
    """The per-address budget for requests that carry no token."""
    settings = get_settings()
    return _actions.hit(f"anonymous:{ip}", limit=settings.unauth_requests_per_minute, window=60)


def client_ip(host: str | None, forwarded_for: str | None) -> str:
    """The address to count against.

    Behind a proxy (Codespaces, alwaysdata, nginx) the socket peer is the proxy,
    so the original client is the first entry of X-Forwarded-For. That header is
    only trustworthy when the app is not reachable directly, which is what
    TRUST_PROXY_HEADERS says; every per-account limit holds either way.
    """
    if get_settings().trust_proxy_headers and forwarded_for:
        first = forwarded_for.split(",")[0].strip()
        if first:
            return first
    return host or "unknown"


class _Attempts:
    __slots__ = ("cooldown_until", "failures", "locked_until")

    def __init__(self) -> None:
        self.failures: deque[float] = deque()
        self.cooldown_until = 0.0
        self.locked_until = 0.0


def _cooldown_error(retry: int) -> RateLimitedError:
    return RateLimitedError(
        f"Too many failed sign-in attempts. Try again in {retry} seconds.",
        retry_after=retry,
    )


def _locked_error(retry: int) -> AccountLockedError:
    return AccountLockedError(
        f"This account is locked after too many failed sign-ins. Try again in {retry} seconds.",
        retry_after=retry,
    )


class LoginGuard:
    """Failed sign-ins per username and per client address, with lockout.

    Username state is the account's own protection and cannot be dodged by
    changing addresses; the address state stops one client spraying many
    usernames. A successful sign-in forgets both.
    """

    def __init__(self, max_keys: int = MAX_KEYS) -> None:
        self._lock = threading.Lock()
        self._by_user: dict[str, _Attempts] = {}
        self._by_ip: dict[str, _Attempts] = {}
        self._max_keys = max_keys

    def _state(self, table: dict[str, _Attempts], key: str, now: float, window: float) -> _Attempts:
        state = table.get(key)
        if state is None:
            if len(table) >= self._max_keys:
                for stale in [
                    item
                    for item, value in table.items()
                    if value.cooldown_until <= now
                    and value.locked_until <= now
                    and (not value.failures or value.failures[-1] <= now - window)
                ]:
                    table.pop(stale, None)
            state = table[key] = _Attempts()
        while state.failures and state.failures[0] <= now - window:
            state.failures.popleft()
        return state

    def check(self, username: str, ip: str) -> None:
        """Refuse before the password is even looked at, when a wait is running.

        An attempt made while a cooldown is running still counts: someone who
        keeps hammering walks up the ladder and reaches the lockout, and a
        legitimate member who simply mistyped waits the short cooldown out.
        """
        now = time.monotonic()
        with self._lock:
            user = self._by_user.get(username)
            if user is not None and user.locked_until > now:
                raise _locked_error(int(math.ceil(user.locked_until - now)))
            by_ip = self._by_ip.get(ip)
            if by_ip is not None and by_ip.cooldown_until > now:
                raise _cooldown_error(int(math.ceil(by_ip.cooldown_until - now)))
            if user is not None and user.cooldown_until > now:
                self._count_locked(username, ip, now)
                self._raise_state_locked(username, now)

    def failure(self, username: str, ip: str) -> None:
        """Record a failed sign-in; raise 429/423 when this failure starts a wait."""
        now = time.monotonic()
        with self._lock:
            self._count_locked(username, ip, now)
            self._raise_state_locked(username, now)

    def _count_locked(self, username: str, ip: str, now: float) -> None:
        settings = get_settings()
        user = self._state(self._by_user, username, now, settings.login_window_seconds)
        user.failures.append(now)
        count = len(user.failures)
        if count >= settings.login_lockout_attempts:
            user.locked_until = now + settings.login_lockout_seconds
            user.cooldown_until = user.locked_until
        elif count >= settings.login_max_attempts:
            step = count - settings.login_max_attempts
            if step >= COOLDOWN_STEEP_STEP:
                cooldown = settings.login_lockout_seconds
            else:
                cooldown = settings.login_cooldown_seconds * (2**step)
            user.cooldown_until = now + cooldown

        by_ip = self._state(self._by_ip, ip, now, settings.login_window_seconds)
        by_ip.failures.append(now)
        if len(by_ip.failures) >= settings.login_ip_max_failures:
            by_ip.cooldown_until = now + settings.login_cooldown_seconds

    def _raise_state_locked(self, username: str, now: float) -> None:
        user = self._by_user.get(username)
        if user is None:
            return
        if user.locked_until > now:
            raise _locked_error(int(math.ceil(user.locked_until - now)))
        if user.cooldown_until > now:
            raise _cooldown_error(int(math.ceil(user.cooldown_until - now)))

    def success(self, username: str, ip: str) -> None:
        with self._lock:
            self._by_user.pop(username, None)
            self._by_ip.pop(ip, None)

    def forget(self, username: str) -> None:
        """Drop an account's failures; an admin password reset makes them moot."""
        with self._lock:
            self._by_user.pop(username, None)

    def reset(self) -> None:
        with self._lock:
            self._by_user.clear()
            self._by_ip.clear()


_login = LoginGuard()


def login_guard() -> LoginGuard:
    return _login


_ws_failures = SlidingWindow()


def ws_handshake_blocked(ip: str) -> int:
    """Seconds to refuse this address's websocket handshakes, or 0 to let it try.

    Only failed handshakes are counted, so a client that reconnects normally is
    never punished; an address that keeps presenting bad tokens is.
    """
    settings = get_settings()
    count = _ws_failures.count(f"ws:{ip}", settings.ws_handshake_window_seconds)
    if count >= settings.ws_handshake_failures:
        return settings.ws_handshake_window_seconds
    return 0


def ws_handshake_failed(ip: str) -> None:
    settings = get_settings()
    _ws_failures.hit(f"ws:{ip}", limit=10**9, window=settings.ws_handshake_window_seconds)


def reset_all() -> None:
    """Forget every counter. Used by the test harness between cases."""
    _actions.reset()
    _login.reset()
    _ws_failures.reset()

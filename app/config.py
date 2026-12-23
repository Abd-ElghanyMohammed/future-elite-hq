from __future__ import annotations

import os
import secrets
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

BASE_DIR = Path(__file__).resolve().parent.parent


def load_dotenv(path: Path) -> None:
    """Minimal .env loader: KEY=VALUE lines, # comments, no interpolation."""
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


def _bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _first_env(*names: str) -> str | None:
    """First non-empty environment value among names, else None."""
    for name in names:
        value = os.environ.get(name, "").strip()
        if value:
            return value
    return None


def _int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if raw is None or raw.strip() == "":
        return default
    try:
        return int(raw)
    except ValueError as exc:
        raise RuntimeError(f"{name} must be an integer, got {raw!r}") from exc


@dataclass(frozen=True)
class Settings:
    database_url: str
    secret_key: str
    token_ttl_minutes: int
    upload_dir: Path
    storage_backend: str
    max_submission_bytes: int
    max_voice_bytes: int
    admin_username: str | None
    admin_password: str | None
    admin_display_name: str
    cors_origins: tuple[str, ...]
    sweep_interval_seconds: int
    activity_write_interval_seconds: int
    online_window_seconds: int
    position_ttl_seconds: int
    inactivity_notice_days: int
    agora_app_id: str | None = None
    agora_app_certificate: str | None = field(default=None, repr=False)
    meeting_monthly_cap: int = 20
    meeting_timezone: str = "Africa/Cairo"
    meeting_token_seconds: int = 7200
    secret_key_is_ephemeral: bool = field(default=False)
    # Object storage (STORAGE_BACKEND=s3). Empty means "not configured".
    s3_endpoint: str | None = None
    s3_bucket: str | None = None
    s3_region: str | None = None
    s3_prefix: str = ""
    s3_access_key_id: str | None = field(default=None, repr=False)
    s3_secret_access_key: str | None = field(default=None, repr=False)
    # Rate limits and lockout (app/ratelimit.py, README "Rate limits").
    trust_proxy_headers: bool = True
    enable_docs: bool = False
    unauth_requests_per_minute: int = 120
    login_max_attempts: int = 4
    login_window_seconds: int = 900
    login_cooldown_seconds: int = 60
    login_lockout_attempts: int = 10
    login_lockout_seconds: int = 900
    login_ip_max_failures: int = 30
    messages_per_minute: int = 30
    uploads_per_hour: int = 60
    password_change_failures: int = 5
    ws_handshake_failures: int = 20
    ws_handshake_window_seconds: int = 300
    # A session with no authenticated request for this long is over: the token
    # is revoked and the member signs in again. Longer than the client's visible
    # 10 minutes on purpose, so a slow member is never cut off mid-action; the
    # client timer is the courtesy, this is the control.
    session_idle_hard_minutes: int = 15


def _default_database_url() -> str:
    user = os.environ.get("PGUSER") or os.environ.get("USER") or "postgres"
    host = os.environ.get("PGHOST") or "127.0.0.1"
    port = os.environ.get("PGPORT") or "5432"
    db = os.environ.get("PGDATABASE") or "future_elite_hq"
    return f"postgresql://{user}@{host}:{port}/{db}"


def _normalise_origin(origin: str) -> str:
    """Return an origin with the scheme and host lowercased.

    Scheme and host are case-insensitive, and browsers lowercase the host
    before sending it in Origin. Without this, a configured
    "https://Example.COM" would never match a request from
    "https://example.com".
    """
    entry = origin.strip()
    parts = urlsplit(entry)
    if not parts.scheme or not parts.netloc:
        return entry.lower()
    return urlunsplit(
        (parts.scheme.lower(), parts.netloc.lower(), parts.path.rstrip("/"), "", "")
    )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    load_dotenv(BASE_DIR / ".env")

    secret_key = os.environ.get("SECRET_KEY", "").strip()
    ephemeral = False
    if not secret_key or secret_key == "change-me-in-production":
        # Development convenience only: tokens stop working after a restart.
        secret_key = secrets.token_urlsafe(48)
        ephemeral = True

    # Normalised and de-duplicated so any casing of a host matches: entries that
    # differ only by case collapse to one. Refusal is unchanged; only listed
    # origins are allowed.
    origins = tuple(
        dict.fromkeys(
            _normalise_origin(entry)
            for entry in os.environ.get(
                "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
            ).split(",")
            if entry.strip()
        )
    )

    upload_dir = Path(os.environ.get("UPLOAD_DIR", str(BASE_DIR / "uploads"))).expanduser()
    if not upload_dir.is_absolute():
        upload_dir = (BASE_DIR / upload_dir).resolve()

    return Settings(
        database_url=os.environ.get("DATABASE_URL", "").strip() or _default_database_url(),
        secret_key=secret_key,
        token_ttl_minutes=_int("TOKEN_TTL_MINUTES", 7 * 24 * 60),
        upload_dir=upload_dir,
        storage_backend=os.environ.get("STORAGE_BACKEND", "local").strip().lower(),
        max_submission_bytes=_int("MAX_SUBMISSION_MB", 10) * 1024 * 1024,
        max_voice_bytes=_int("MAX_VOICE_MB", 10) * 1024 * 1024,
        admin_username=(os.environ.get("ADMIN_USERNAME", "").strip().lower() or None),
        admin_password=(os.environ.get("ADMIN_PASSWORD", "").strip() or None),
        admin_display_name=os.environ.get("ADMIN_DISPLAY_NAME", "Team Leader").strip()
        or "Team Leader",
        cors_origins=origins,
        sweep_interval_seconds=_int("SWEEP_INTERVAL_SECONDS", 60),
        activity_write_interval_seconds=_int("ACTIVITY_WRITE_INTERVAL_SECONDS", 60),
        online_window_seconds=_int("ONLINE_WINDOW_SECONDS", 300),
        position_ttl_seconds=_int("POSITION_TTL_SECONDS", 15),
        inactivity_notice_days=_int("INACTIVITY_NOTICE_DAYS", 7),
        agora_app_id=(os.environ.get("AGORA_APP_ID", "").strip() or None),
        agora_app_certificate=(os.environ.get("AGORA_APP_CERTIFICATE", "").strip() or None),
        meeting_monthly_cap=_int("MEETING_MONTHLY_CAP", 20),
        meeting_timezone=os.environ.get("MEETING_TIMEZONE", "").strip() or "Africa/Cairo",
        meeting_token_seconds=_int("MEETING_TOKEN_SECONDS", 7200),
        secret_key_is_ephemeral=ephemeral,
        s3_endpoint=_first_env("S3_ENDPOINT", "AWS_ENDPOINT_URL_S3"),
        s3_bucket=_first_env("S3_BUCKET", "AWS_BUCKET"),
        s3_region=_first_env("S3_REGION", "AWS_REGION"),
        s3_prefix=os.environ.get("S3_PREFIX", "").strip(),
        s3_access_key_id=_first_env("S3_ACCESS_KEY_ID", "AWS_ACCESS_KEY_ID"),
        s3_secret_access_key=_first_env("S3_SECRET_ACCESS_KEY", "AWS_SECRET_ACCESS_KEY"),
        trust_proxy_headers=_bool("TRUST_PROXY_HEADERS", True),
        enable_docs=_bool("ENABLE_DOCS", False),
        unauth_requests_per_minute=_int("UNAUTH_REQUESTS_PER_MINUTE", 120),
        login_max_attempts=_int("LOGIN_MAX_ATTEMPTS", 4),
        session_idle_hard_minutes=_int("SESSION_IDLE_HARD_MINUTES", 15),
        login_window_seconds=_int("LOGIN_WINDOW_SECONDS", 900),
        login_cooldown_seconds=_int("LOGIN_COOLDOWN_SECONDS", 60),
        login_lockout_attempts=_int("LOGIN_LOCKOUT_ATTEMPTS", 10),
        login_lockout_seconds=_int("LOGIN_LOCKOUT_SECONDS", 900),
        login_ip_max_failures=_int("LOGIN_IP_MAX_FAILURES", 30),
        messages_per_minute=_int("MESSAGES_PER_MINUTE", 30),
        uploads_per_hour=_int("UPLOADS_PER_HOUR", 60),
        password_change_failures=_int("PASSWORD_CHANGE_FAILURES", 5),
        ws_handshake_failures=_int("WS_HANDSHAKE_FAILURES", 20),
        ws_handshake_window_seconds=_int("WS_HANDSHAKE_WINDOW_SECONDS", 300),
    )

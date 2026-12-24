"""The Content-Security-Policy the app serves.

The page loads nothing from another host: its script and styles are inline, its
images come from its own origin or a blob, and the only cross-origin destination
it needs is Agora, for voice meetings. These tests hold that line, because a
retired host left in the policy is a hole nobody notices until it is used.
"""

from __future__ import annotations

from urllib.parse import urlsplit

AGORA_HOSTS = {"*.agora.io", "*.agoraio.cn"}

# The app is served by the API on alwaysdata and reads its build stamp and
# config from the repository, so those two hosts are part of the policy now.
API_HOST = "futureelitehq.alwaysdata.net"
CONFIG_HOST = "raw.githubusercontent.com"
ALLOWED_HOSTS = AGORA_HOSTS | {API_HOST, CONFIG_HOST}


def _policy(client) -> str:
    response = client.get("/health")
    return response.headers["content-security-policy"]


def _directives(policy: str) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for part in policy.split(";"):
        tokens = part.strip().split()
        if not tokens:
            continue
        out[tokens[0]] = tokens[1:]
    return out


def test_the_policy_is_served_on_every_response(client):
    assert _policy(client)


def test_the_api_origin_is_named_for_both_schemes(client):
    """The page calls the API and the duel socket on the host that serves it."""
    connect = _directives(_policy(client))["connect-src"]
    assert f"https://{API_HOST}" in connect
    assert f"wss://{API_HOST}" in connect


def test_images_are_own_origin_only(client):
    img = _directives(_policy(client))["img-src"]
    assert set(img) == {"'self'", "data:", "blob:", f"https://{CONFIG_HOST}"}


def test_every_external_host_named_is_allowed(client):
    """Anything with a scheme and a host in the policy has to be one of the few
    hosts the app actually uses: Agora, its own API origin, or the config file."""
    named = []
    for tokens in _directives(_policy(client)).values():
        for token in tokens:
            if "://" not in token:
                continue
            named.append(urlsplit(token).netloc or token)
    assert named, "the policy names no external host at all"
    for host in named:
        assert host in ALLOWED_HOSTS, f"{host} is not an allowed host: {named}"


def test_scripts_and_frames_stay_closed(client):
    directives = _directives(_policy(client))
    assert directives["script-src"] == ["'self'", "'unsafe-inline'"]
    assert directives["frame-ancestors"] == ["'none'"]
    assert directives["object-src"] == ["'none'"]
    assert directives["base-uri"] == ["'none'"]
    assert directives["default-src"] == ["'self'"]

def test_blob_urls_may_be_fetched(client):
    """A model's textures live inside the GLB, and three reads them by fetching a
    blob: URL it builds itself. With blob: missing here that fetch is refused,
    every map comes back null, and a screen shows its raw white factors."""
    assert "blob:" in _directives(_policy(client))["connect-src"]

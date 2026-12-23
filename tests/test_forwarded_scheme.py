"""The scheme a proxied request is answered with.

TLS ends at the platform proxy, so the ASGI scope says http for every request the
app serves in production. Anything Starlette builds from that scope - the
trailing-slash redirect above all - then points the client at a plain-http URL,
which this app bounces back to https. These tests hold the fix: the proxy's
X-Forwarded-Proto decides the scheme, and the redirects stay inside https.
"""

from __future__ import annotations

FORWARDED = {"X-Forwarded-Proto": "https"}


def _location(response) -> str:
    return response.headers["location"]


def test_a_trailing_slash_redirect_stays_on_https(client):
    response = client.get("/api/meta/", headers=FORWARDED, follow_redirects=False)
    assert response.status_code == 307
    assert _location(response) == "http://127.0.0.1:8000/api/meta".replace(
        "http://", "https://"
    )


def test_the_app_shell_redirect_stays_on_https(client):
    response = client.get("/app", headers=FORWARDED, follow_redirects=False)
    assert response.status_code == 307
    assert _location(response) == "https://127.0.0.1:8000/app/"


def test_a_trailing_slash_redirect_on_a_real_route_stays_on_https(client):
    response = client.get("/api/rooms/", headers=FORWARDED, follow_redirects=False)
    assert response.status_code == 307
    assert _location(response) == "https://127.0.0.1:8000/api/rooms"


def test_the_root_redirect_is_still_relative(client):
    for headers in ({}, FORWARDED):
        response = client.get("/", headers=headers, follow_redirects=False)
        assert response.status_code in (301, 307, 308)
        assert _location(response) == "/app/"


def test_without_the_header_nothing_changes(client):
    """A plain-http request on a local host is served, not upgraded, and the
    redirect it gets is still the local http one - the fix only follows the
    proxy's own answer."""
    response = client.get("/api/meta/", follow_redirects=False)
    assert response.status_code == 307
    assert _location(response) == "http://127.0.0.1:8000/api/meta"

    assert client.get("/health").status_code == 200


def test_a_forwarded_https_request_is_not_redirected_again(client):
    """The app's own http-to-https redirect must not fire on a request the proxy
    already served over https."""
    response = client.get("/health", headers={**FORWARDED, "Host": "new-production-3a97.up.railway.app"})
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_the_header_is_read_case_insensitively(client):
    response = client.get(
        "/api/meta/", headers={"x-forwarded-proto": "HTTPS"}, follow_redirects=False
    )
    assert response.status_code == 307
    assert _location(response).startswith("https://")

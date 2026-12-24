"""The web UI is served by the API itself, on the same origin.

The front end in app/static/frontend is the build the office rebuild produces: one
self-contained index.html with its script inlined, not the older chunked bundle
(index.html plus hashed files under assets/) and not the first single-file page
(app.css / app.js). The page reads /app/config.json at runtime for its API base.
"""

from __future__ import annotations

import re


def test_root_redirects_to_the_app(client):
    response = client.get("/", follow_redirects=False)
    assert response.status_code in (301, 307, 308)
    assert response.headers["location"] == "/app/"


def test_login_page_is_served_at_app(client):
    response = client.get("/app/")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")

    body = response.text
    assert "Future Elite HQ" in body
    # the built page mounts the app into #root
    assert 'id="root"' in body
    # the build is one file: its module script is inline, so there is nothing
    # under ./assets/ to fetch
    assert re.search(r'<script type="module"[^>]*>', body)
    assert "./assets/" not in body


def test_the_shell_is_self_contained(client):
    """One document, no external script or stylesheet to go missing behind it."""
    body = client.get("/app/").text
    assert not re.search(r'<script[^>]+src="', body)
    assert not re.search(r'<link[^>]+rel="stylesheet"', body)
    # the app reads its API base from config.json at runtime
    assert "config.json" in body


def test_the_config_is_served_and_same_origin(client):
    response = client.get("/app/config.json")
    assert response.status_code == 200
    assert "json" in response.headers["content-type"]
    assert response.json()["apiBase"] == ""


def test_unknown_static_path_serves_the_app_shell(client):
    """The single-page app answers unknown paths with its own shell, so a deep
    link works; it is not a 404."""
    response = client.get("/app/missing.html")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert 'id="root"' in response.text

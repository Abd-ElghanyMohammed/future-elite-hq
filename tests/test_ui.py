"""The web UI is served by the API itself, on the same origin.

The front end in app/static/frontend is the Vite build that production runs: a
small index.html that loads hashed asset files, not the older single-file page
(app.css / app.js) the tests used to describe.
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
    # the built page mounts the app into #root and loads hashed assets
    assert 'id="root"' in body
    assert re.search(r'\./assets/index-[A-Za-z0-9_-]+\.js', body)


def test_static_assets_are_served(client):
    body = client.get("/app/").text
    css_path = re.search(r'href="\./(assets/index-[A-Za-z0-9_-]+\.css)"', body)
    js_path = re.search(r'src="\./(assets/index-[A-Za-z0-9_-]+\.js)"', body)
    assert css_path and js_path, body[:400]

    css = client.get("/app/" + css_path.group(1))
    assert css.status_code == 200
    assert css.headers["content-type"].startswith("text/css")

    js = client.get("/app/" + js_path.group(1))
    assert js.status_code == 200
    assert "javascript" in js.headers["content-type"]


def test_unknown_static_path_serves_the_app_shell(client):
    """The single-page app answers unknown paths with its own shell, so a deep
    link works; it is not a 404."""
    response = client.get("/app/missing.html")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert 'id="root"' in response.text

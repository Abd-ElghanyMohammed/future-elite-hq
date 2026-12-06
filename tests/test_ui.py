"""The web UI is served by the API itself, on the same origin."""

from __future__ import annotations


def test_root_redirects_to_the_app(client):
    response = client.get("/", follow_redirects=False)
    assert response.status_code in (307, 308)
    assert response.headers["location"] == "/app/"


def test_login_page_is_served_at_app(client):
    response = client.get("/app/")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")

    body = response.text
    assert "Future Elite HQ" in body
    assert 'id="login-form"' in body
    assert 'id="profile-department"' in body
    assert "/app/app.css" in body
    assert "/app/app.js" in body


def test_static_assets_are_served(client):
    css = client.get("/app/app.css")
    assert css.status_code == 200
    assert css.headers["content-type"].startswith("text/css")

    js = client.get("/app/app.js")
    assert js.status_code == 200
    assert "javascript" in js.headers["content-type"]


def test_unknown_static_path_is_not_found(client):
    assert client.get("/app/missing.html").status_code == 404

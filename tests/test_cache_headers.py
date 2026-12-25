"""Cache-Control on the app the API serves.

The bundle at /app/ is one index.html whose name never changes, and the files
beside it are not content-hashed either: a new build overwrites them in place.
Left with no Cache-Control at all, a browser applies heuristic freshness from
Last-Modified and can hand someone an older build than the one being served -
two people opening the same URL saw different versions of the office. So
everything under /app/ revalidates, and the files that name the build are not
stored at all.
"""

from __future__ import annotations


def _cache_control(response) -> str:
    return response.headers.get("cache-control", "")


def test_the_shell_revalidates(client):
    value = _cache_control(client.get("/app/"))
    assert "no-cache" in value
    assert "must-revalidate" in value
    # no positive lifetime: nothing under /app/ is reused without asking
    assert "max-age=0" in value


def test_a_deep_link_revalidates_too(client):
    """An unknown path answers with the shell, so it carries the shell's policy."""
    response = client.get("/app/some/deep/link")
    assert response.status_code == 200
    assert "no-cache" in _cache_control(response)


def test_the_files_that_name_the_build_are_not_stored(client):
    for path in ("/app/version.json", "/app/config.json"):
        assert "no-store" in _cache_control(client.get(path)), path


def test_an_asset_is_not_given_a_long_lifetime(client):
    """audio/ and models/ keep their names across builds, so they revalidate."""
    value = _cache_control(client.get("/app/favicon.svg"))
    assert "no-cache" in value
    assert "max-age=0" in value


def test_the_api_keeps_its_own_headers(client):
    assert _cache_control(client.get("/health")) == ""


def test_the_worker_path_retires_a_worker_instead_of_serving_the_shell(client):
    """A worker left over from an earlier build has to be replaceable, so this
    path answers with a script that unregisters instead of the app shell."""
    response = client.get("/app/sw.js")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/javascript")
    assert "unregister" in response.text
    assert 'id="root"' not in response.text


def test_a_content_hashed_asset_is_kept_forever(client):
    """The build puts its JavaScript and CSS in /app/assets/ with a content hash
    in the name, so a change of content is a change of name and the old file is
    never asked for again. Those may be cached for a year."""
    value = _cache_control(client.get("/app/assets/index-abc123.js"))
    assert "immutable" in value
    assert "max-age=31536000" in value


def test_the_shell_and_the_scripts_are_compressed(client):
    """A four megabyte page sent raw is most of the wait on a mobile link."""
    response = client.get("/app/", headers={"accept-encoding": "gzip"})
    assert response.headers.get("content-encoding") == "gzip"

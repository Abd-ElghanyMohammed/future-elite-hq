"""Does the app boot? One command, no database.

The duel's socket is imported by the app factory, so a name that goes missing
from that module takes the whole server down and every test that builds a client
with it. That failure is an import, not a query, so it can be caught without a
Postgres server: import the factory, build an app, then import every module under
`app/` and fail loudly on the first one that will not load.

    python3 tools/boot-check.py

Exit code 0 means the app imports and builds. Anything else prints the module and
the traceback that stopped it.
"""

from __future__ import annotations

import importlib
import pkgutil
import sys
import traceback
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))


def main() -> int:
    failures = []

    try:
        import app
        from app.main import create_app

        built = create_app()
        routes = len(built.routes)
        if routes < 10:
            failures.append(("app.main", f"the app built with only {routes} routes"))
        print(f"ok   app.main builds, {routes} routes")
    except Exception:
        print("FAIL app.main")
        traceback.print_exc()
        return 1

    for found in pkgutil.walk_packages(app.__path__, "app."):
        name = found.name
        if ".tests" in name:
            continue
        try:
            importlib.import_module(name)
        except Exception:
            failures.append((name, traceback.format_exc()))
            print(f"FAIL {name}")
        else:
            print(f"ok   {name}")

    if failures:
        for name, detail in failures:
            print(f"\n---- {name} ----\n{detail}")
        print(f"boot-check: {len(failures)} module(s) failed to import")
        return 1
    print("boot-check: every module imports and the app builds")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

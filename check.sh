#!/usr/bin/env bash
# One command: lint, format check, tests.
set -euo pipefail
cd "$(dirname "$0")"

./.venv/bin/ruff check app tests
./.venv/bin/black --check app tests
./.venv/bin/pytest -q "$@"

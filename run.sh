#!/usr/bin/env bash
# One command: install deps if needed, migrate, serve.
set -euo pipefail
cd "$(dirname "$0")"

PYTHON="${PYTHON:-python3}"

if [ ! -d .venv ]; then
  echo "creating virtualenv..."
  "$PYTHON" -m venv .venv
fi

./.venv/bin/pip install --quiet --disable-pip-version-check -r requirements.txt

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

echo "applying migrations..."
./.venv/bin/python -m app.migrate

echo "serving on http://${HOST:-127.0.0.1}:${PORT:-8000} (docs at /docs)"
exec ./.venv/bin/uvicorn app.main:app \
  --host "${HOST:-127.0.0.1}" \
  --port "${PORT:-8000}" \
  ${RELOAD:+--reload}

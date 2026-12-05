#!/usr/bin/env bash
# Run NOMAD on this computer without Docker: http://localhost:8000
#   ./scripts/run_local.sh            build the app once if needed, then start
#   ./scripts/run_local.sh --build    rebuild the app first (after pulling changes)
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -d .venv ]; then
  echo "Creating .venv and installing Python packages …"
  python3 -m venv .venv
  .venv/bin/pip install -q -r requirements.txt
fi
# shellcheck disable=SC1091
source .venv/bin/activate

if [ "${1:-}" = "--build" ] || [ ! -f frontend/dist/index.html ]; then
  echo "Building the app …"
  (cd frontend && { [ -d node_modules ] || npm ci; } && npm run build)
fi

echo "NOMAD: http://localhost:8000  (Ctrl+C to stop)"
exec uvicorn api.main:app --host 127.0.0.1 --port 8000

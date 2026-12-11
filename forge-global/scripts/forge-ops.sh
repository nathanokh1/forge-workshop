#!/usr/bin/env bash
# forge-ops.sh — local HTTP server for memory/ops + open dashboard

set -euo pipefail

PROJECT_ROOT="${1:-$(pwd)}"
PORT="${FORGE_OPS_PORT:-8766}"
OPS_DIR="$PROJECT_ROOT/memory/ops"
SERVER_FILE="$OPS_DIR/.ops-server.mjs"

if [[ ! -f "$OPS_DIR/dashboard.html" ]]; then
  echo "[ERROR] memory/ops/dashboard.html not found. Run from a Forge project root." >&2
  exit 1
fi

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js required." >&2
  exit 1
fi

if ! lsof -i ":$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  export FORGE_OPS_PORT="$PORT"
  node "$SERVER_FILE" &
  sleep 1
  echo "[OK] Ops server started on http://127.0.0.1:$PORT"
else
  echo "[OK] Ops server already running on port $PORT"
fi

URL="http://127.0.0.1:$PORT/dashboard.html"
if command -v open >/dev/null 2>&1; then open "$URL"
elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL"
else echo "Open $URL in your browser"
fi

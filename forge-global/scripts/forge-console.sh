#!/usr/bin/env bash
# forge-console — build the local Console snapshot and serve it on 127.0.0.1:8771
set -euo pipefail

BACKGROUND=0
NO_BROWSER=0
for arg in "$@"; do
  case "$arg" in
    --background|-Background) BACKGROUND=1 ;;
    --no-browser|-NoBrowser) NO_BROWSER=1 ;;
  esac
done

FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"
FORGE_GLOBAL="$FORGE_DIR/forge-global"
# Prefer the copy next to this script when running from a checkout.
SCRIPT_GLOBAL="$(cd "$(dirname "$0")/.." && pwd)"
if [ -f "$SCRIPT_GLOBAL/console/server.mjs" ]; then
  FORGE_GLOBAL="$SCRIPT_GLOBAL"
fi

PORT="${FORGE_CONSOLE_PORT:-8771}"
HOST="${FORGE_CONSOLE_HOST:-127.0.0.1}"
URL="http://${HOST}:${PORT}/"
SERVER="$FORGE_GLOBAL/console/server.mjs"
SNAP="$FORGE_GLOBAL/bin/forge-console-snapshot.mjs"

resolve_node() {
  if command -v node >/dev/null 2>&1; then
    command -v node
    return 0
  fi
  return 1
}

console_up() {
  if command -v curl >/dev/null 2>&1; then
    body="$(curl -fsS --max-time 2 "$URL" 2>/dev/null || true)"
    echo "$body" | grep -qi "Forge Console"
  else
    return 1
  fi
}

open_browser() {
  if [ "$NO_BROWSER" = 1 ]; then return 0; fi
  if command -v open >/dev/null 2>&1; then open "$URL" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1 || true
  fi
}

if [ ! -f "$SERVER" ]; then
  echo "[ERROR] Console server missing at $SERVER" >&2
  exit 1
fi

if ! NODE_BIN="$(resolve_node)"; then
  echo "[ERROR] Node.js required for forge-console" >&2
  exit 1
fi

if console_up; then
  echo "Forge Console already running at $URL"
  open_browser
  exit 0
fi

if [ -f "$SNAP" ]; then
  "$NODE_BIN" "$SNAP" || true
fi

export FORGE_CONSOLE_PORT="$PORT"
export FORGE_CONSOLE_HOST="$HOST"

if [ "$BACKGROUND" = 1 ]; then
  nohup "$NODE_BIN" "$SERVER" >/dev/null 2>&1 &
  pid=$!
  up=0
  for _ in $(seq 1 30); do
    sleep 0.4
    if console_up; then up=1; break; fi
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
  done
  if [ "$up" != 1 ]; then
    echo "[ERROR] Forge Console did not start on $URL" >&2
    exit 1
  fi
  echo "Forge Console -> $URL (background PID $pid)"
  open_browser
  exit 0
fi

echo "Forge Console -> $URL"
echo "  Also try http://localhost:${PORT}/ (binds ::1 when available)"
echo "  (leave this terminal open; Ctrl+C to stop)"
open_browser
exec "$NODE_BIN" "$SERVER"

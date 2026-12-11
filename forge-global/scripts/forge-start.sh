#!/usr/bin/env bash
# forge-start — run this before every Cursor session
# Checks for a newer Forge release, starts Layer 0 RAG

set -e
FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"

echo "⚒  Forge starting..."

# Newer release? (never updates on its own; forge-update does that)
node "$FORGE_DIR/forge-global/bin/forge-release.mjs" check 2>/dev/null || true

# Check if port 8765 is already in use (portable: lsof → ss → netstat fallback)
_port_in_use() {
  local port=$1
  lsof -i:"$port" -sTCP:LISTEN > /dev/null 2>&1 && return 0
  ss -tlnp 2>/dev/null | grep -q ":${port} " && return 0
  netstat -tlnp 2>/dev/null | grep -q ":${port} " && return 0
  return 1
}

if _port_in_use 8765; then
  echo "✓ agentmemory already running on :8765"
else
  AM_BIN=$(which agentmemory 2>/dev/null || echo "$HOME/.local/bin/agentmemory")
  if [ -x "$AM_BIN" ]; then
    "$AM_BIN" serve --port 8765 >> "$FORGE_DIR/logs/agentmemory.log" 2>&1 &
    sleep 1
    echo "✓ agentmemory started on :8765"
  else
    echo "✗ agentmemory not found — run forge-machine-setup.sh first"
  fi
fi

# Refresh AGENTS.md / Claude Code files when this is a Forge project
if [ -d "memory/ops" ] && command -v node >/dev/null 2>&1; then
  node "$FORGE_DIR/forge-global/bin/forge-agents.mjs" "$(pwd)" || true
fi

echo ""
echo "✓ Forge ready — open Cursor or Claude Code"
echo "  Prompts: $FORGE_DIR/forge-global/SESSION-START.md"

#!/usr/bin/env bash
# forge-orchestrator.sh — poll project, run handoff rules

set -euo pipefail

PROJECT_ROOT="${1:-$(pwd)}"
ONCE=false

for arg in "$@"; do
  if [[ "$arg" == "--once" ]]; then ONCE=true
  fi
done

FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"
FORGE_GLOBAL="$FORGE_DIR/forge-global"

INDEX=""
for c in \
  "$FORGE_GLOBAL/orchestrator/index.js" \
  "$FORGE_DIR/orchestrator/index.js" \
  "$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/orchestrator/index.js"; do
  if [[ -f "$c" ]]; then INDEX="$c"; break; fi
done

if [[ ! -f "$INDEX" ]]; then
  echo "[ERROR] forge-orchestrator not found. Update ~/.forge from GitHub." >&2
  exit 1
fi

ORCH_DIR="$(dirname "$INDEX")"

ARGS=("$INDEX" "--project" "$PROJECT_ROOT")
if $ONCE; then ARGS+=("--once"); fi

cd "$ORCH_DIR"
exec node "${ARGS[@]}"

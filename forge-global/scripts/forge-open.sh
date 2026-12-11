#!/usr/bin/env bash
# forge-open — open Linear project page + Forge Hub
set -euo pipefail

FORCE=""
FROM_HOOK=""
for arg in "$@"; do
  case "$arg" in
    --force) FORCE="--force" ;;
    --from-hook) FROM_HOOK="--from-hook" ;;
  esac
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FORGE_GLOBAL="$(cd "$SCRIPT_DIR/.." && pwd)"
OPEN_JS="$FORGE_GLOBAL/bin/forge-open.mjs"

if [[ -z "${FORGE_DIR:-}" ]]; then
  export FORGE_DIR="$(cd "$FORGE_GLOBAL/.." && pwd)"
fi

if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js required for forge-open" >&2
  exit 1
fi

# shellcheck disable=SC2086
exec node "$OPEN_JS" $FORCE $FROM_HOOK

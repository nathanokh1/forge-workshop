#!/usr/bin/env bash
# forge-go — wire + start + open Forge Hub

set -euo pipefail
FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"
FORGE_GLOBAL="$FORGE_DIR/forge-global"
HERE="$(pwd)"

echo ""
echo "  FORGE"
echo "  Wire · Start · Go"
echo ""

"$FORGE_GLOBAL/scripts/forge-init.sh" "$@"
"$FORGE_GLOBAL/scripts/forge-start.sh" "$HERE"

PORT=8766
while lsof -i ":$PORT" -sTCP:LISTEN >/dev/null 2>&1 && [ "$PORT" -lt 8866 ]; do PORT=$((PORT+1)); done
mkdir -p memory/ops
# Update only these fields; keep the rest (e.g. the linear block).
node -e '
  const fs = require("fs");
  const [file, name, dir, port] = process.argv.slice(1);
  let j = {};
  try { j = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); } catch {}
  Object.assign(j, { name, path: dir, ops_port: Number(port), hub_url: `http://127.0.0.1:${port}/hub.html` });
  fs.writeFileSync(file, JSON.stringify(j, null, 2) + "\n");
' memory/ops/project.json "$(basename "$HERE")" "$HERE" "$PORT"

node "$FORGE_GLOBAL/orchestrator/index.js" --project "$HERE" --once 2>/dev/null || true

"$FORGE_GLOBAL/scripts/forge-ops.sh" "$HERE" "$PORT" || true

echo ""
echo "  Forge is live. Hub: http://127.0.0.1:$PORT/hub.html"
echo "  Open Cursor and tell the agent what you're building."
echo ""

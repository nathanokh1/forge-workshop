#!/usr/bin/env bash
# forge-update: move Forge to the newest tagged release (shows what's new, asks first).
#   forge-update            update
#   forge-update --yes      update without asking
#   forge-update --version  print the installed version
FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"
exec node "$FORGE_DIR/forge-global/bin/forge-release.mjs" "${@:-update}"

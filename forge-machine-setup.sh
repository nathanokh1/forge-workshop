#!/usr/bin/env bash
# forge-machine-setup.sh (root convenience copy)
# Delegates to the real script inside forge-global/.
#
# macOS / Linux one-liner:
#   curl -fsSL https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-machine-setup.sh | bash
#
# Windows users: use forge-global/scripts/windows/forge-machine-setup.ps1

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-.}")" && pwd)"
REAL="$SCRIPT_DIR/forge-global/scripts/forge-machine-setup.sh"

if [ -f "$REAL" ]; then
  exec bash "$REAL" "$@"
fi
# Piped from curl: fetch the real script and run it.
exec bash -c "$(curl -fsSL https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/forge-machine-setup.sh)" forge-machine-setup "$@"

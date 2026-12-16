#!/usr/bin/env bash
# forge-tray.sh: start Forge on a Linux desktop. Puts up the tray icon (forge-tray.py),
# which starts the Console in the background. Without tray support it just starts the
# Console, and opens it when asked (--open).
HERE="$(cd "$(dirname "$0")" && pwd)"
export FORGE_DIR="${FORGE_DIR:-$(cd "$HERE/../../.." && pwd)}"
export PATH="$HOME/.local/bin:/usr/local/bin:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1

if command -v python3 >/dev/null 2>&1; then
  python3 "$HERE/forge-tray.py" "$@" &
  pid=$!
  sleep 2
  # Still running: the tray is up (or another tray took over and exited 0).
  if kill -0 "$pid" 2>/dev/null; then disown "$pid" 2>/dev/null; exit 0; fi
  wait "$pid"; code=$?
  [ "$code" != 3 ] && exit "$code"
fi

# No tray support: start the Console on its own.
args=(--background)
case " $* " in *" --open "*) ;; *) args+=(--no-browser) ;; esac
exec bash "$HERE/../forge-console.sh" "${args[@]}"

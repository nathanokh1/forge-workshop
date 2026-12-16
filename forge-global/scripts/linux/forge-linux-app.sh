#!/usr/bin/env bash
# forge-linux-app.sh: add "Forge Console" to the apps menu on a Linux desktop. Opening it
# starts the Forge tray icon, which runs the Console in the background, and opens the
# Console. Safe to run again.
#
#   forge-linux-app.sh [--start]   --start: put the tray icon up now (no browser)
set -e
[ "$(uname -s)" = "Linux" ] || { echo "This is for Linux."; exit 0; }
HERE="$(cd "$(dirname "$0")" && pwd)"
FORGE_GLOBAL="$(cd "$HERE/../.." && pwd)"
APPS="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
mkdir -p "$APPS"
cat > "$APPS/forge-console.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=Forge Console
Comment=Forge tray icon and Console
Exec=bash "$HERE/forge-tray.sh" --open
Icon=$FORGE_GLOBAL/console/icons/icon-192.png
Terminal=false
Categories=Development;
DESK

if ! python3 -c 'import gi; gi.require_version("Gtk", "3.0")' >/dev/null 2>&1; then
  echo "! For the tray icon, install python3-gi and gir1.2-ayatanaappindicator3-0.1 (Debian/Ubuntu names)."
  echo "  GNOME also needs the AppIndicator extension. Without them the app still opens the Console."
fi

for arg in "$@"; do
  [ "$arg" = "--start" ] && { bash "$HERE/forge-tray.sh" >/dev/null 2>&1 || true; }
done
echo "✓ Forge Console in your apps menu: $APPS/forge-console.desktop"

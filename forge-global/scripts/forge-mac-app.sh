#!/usr/bin/env bash
# forge-mac-app.sh: make "Forge Console" an app on your Mac.
# Puts Forge Console.app in ~/Applications, so you can open it from Launchpad, Spotlight
# (Cmd+Space, type "Forge") or the Dock. Opening it starts the Console if it isn't running
# and opens it in your browser.
#
# With the Xcode Command Line Tools (git needs them, so most Macs have them) the app is
# also a menu bar item: scripts/mac/ForgeMenu.swift, compiled here with swiftc. Without
# them it's a plain launcher. Safe to run again; it only recompiles when the source changed.
#
#   forge-mac-app.sh [--start]   --start: put the menu bar item up now (no browser)
set -e
[ "$(uname -s)" = "Darwin" ] || { echo "This is for macOS."; exit 0; }

START=0
for arg in "$@"; do [ "$arg" = "--start" ] && START=1; done

HERE="$(cd "$(dirname "$0")" && pwd)"
FORGE_DIR="${FORGE_DIR:-$(cd "$HERE/../.." && pwd)}"
APP="$HOME/Applications/Forge Console.app"
ICON_SRC="$FORGE_DIR/forge-global/console/icons/icon-512.png"

mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources"

cat > "$APP/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Forge Console</string>
  <key>CFBundleDisplayName</key><string>Forge Console</string>
  <key>CFBundleIdentifier</key><string>com.forge.console</string>
  <key>CFBundleExecutable</key><string>forge-console</string>
  <key>CFBundleIconFile</key><string>forge</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
PLIST

# The menu bar item, compiled from Swift when the tools are there.
SRC="$HERE/mac/ForgeMenu.swift"
BIN="$APP/Contents/MacOS/forge-menu"
STAMP="$APP/Contents/Resources/forge-menu.sha256"
MENU=0
if [ -f "$SRC" ] && xcrun --find swiftc >/dev/null 2>&1; then
  SUM="$(shasum -a 256 "$SRC" | cut -d' ' -f1)"
  if [ -x "$BIN" ] && [ "$(cat "$STAMP" 2>/dev/null)" = "$SUM" ]; then
    MENU=1
  elif xcrun swiftc -O -o "$BIN.new" "$SRC" -framework AppKit >/dev/null 2>&1; then
    mv -f "$BIN.new" "$BIN"; echo "$SUM" > "$STAMP"; MENU=1; REBUILT=1
  else
    rm -f "$BIN.new"
    echo "! Couldn't build the Forge menu bar item; the app opens the Console without it."
  fi
else
  echo "! No Swift compiler (xcode-select --install adds it). The app opens the Console without a menu bar item."
fi

# Apps opened from Finder don't get your shell's PATH or FORGE_DIR, so set them here.
if [ "$MENU" = 1 ]; then
cat > "$APP/Contents/MacOS/forge-console" <<RUN
#!/bin/bash
export FORGE_DIR="\${FORGE_DIR:-$FORGE_DIR}"
exec "\$(dirname "\$0")/forge-menu" "\$@"
RUN
else
rm -f "$BIN" "$STAMP"
cat > "$APP/Contents/MacOS/forge-console" <<RUN
#!/bin/bash
export PATH="/opt/homebrew/bin:/usr/local/bin:\$HOME/.local/bin:/usr/bin:/bin:\$PATH"
[ -s "\$HOME/.nvm/nvm.sh" ] && . "\$HOME/.nvm/nvm.sh" >/dev/null 2>&1
export FORGE_DIR="\${FORGE_DIR:-$FORGE_DIR}"
exec /bin/bash "\$FORGE_DIR/forge-global/scripts/forge-console.sh" --background
RUN
fi
chmod +x "$APP/Contents/MacOS/forge-console"

# Icon from Forge's own PNG (sips and iconutil come with macOS).
if [ -f "$ICON_SRC" ] && command -v sips >/dev/null 2>&1 && command -v iconutil >/dev/null 2>&1; then
  SET="$(mktemp -d)/forge.iconset"; mkdir -p "$SET"
  for s in 16 32 128 256 512; do
    sips -z $s $s "$ICON_SRC" --out "$SET/icon_${s}x${s}.png" >/dev/null 2>&1 || true
    d=$((s * 2)); [ $d -le 512 ] && sips -z $d $d "$ICON_SRC" --out "$SET/icon_${s}x${s}@2x.png" >/dev/null 2>&1 || true
  done
  iconutil -c icns "$SET" -o "$APP/Contents/Resources/forge.icns" 2>/dev/null || true
  rm -rf "$(dirname "$SET")"
fi
touch "$APP"

if [ "$MENU" = 1 ]; then
  # A new build replaces a menu bar item that's already running (the Console keeps running).
  if [ "${REBUILT:-0}" = 1 ] && pgrep -f "$APP/Contents/MacOS/forge-menu" >/dev/null 2>&1; then
    osascript -e 'quit app "Forge Console"' >/dev/null 2>&1 || true
    sleep 1
    START=1
  fi
  [ "$START" = 1 ] && open -g -a "$APP" --args --at-logon >/dev/null 2>&1 || true
fi

echo "✓ Forge Console app: $APP"
[ "$MENU" = 1 ] && echo "  It lives in the menu bar: pause, start, stop, quit, and Settings to start Forge when you log in."
echo "  Open it from Launchpad, or Cmd+Space and type Forge. Drag it to the Dock to keep it handy."

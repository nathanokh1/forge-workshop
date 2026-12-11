#!/usr/bin/env bash
# forge-mac-app.sh: make "Forge Console" an app on your Mac.
# Puts Forge Console.app in ~/Applications, so you can open it from Launchpad, Spotlight
# (Cmd+Space, type "Forge") or the Dock. Opening it starts the Console if it isn't running
# and opens it in your browser. Safe to run again.
set -e
[ "$(uname -s)" = "Darwin" ] || { echo "This is for macOS."; exit 0; }

FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"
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

# Apps opened from Finder don't get your shell's PATH, so find Node the usual places.
cat > "$APP/Contents/MacOS/forge-console" <<'RUN'
#!/bin/bash
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:/usr/bin:/bin:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1
FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"
exec /bin/bash "$FORGE_DIR/forge-global/scripts/forge-console.sh" --background
RUN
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

echo "✓ Forge Console app: $APP"
echo "  Open it from Launchpad, or Cmd+Space and type Forge. Drag it to the Dock to keep it handy."

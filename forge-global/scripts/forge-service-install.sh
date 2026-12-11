#!/usr/bin/env bash
# forge-service-install.sh
# Installs agentmemory as a background service.
# macOS: LaunchAgent (starts at login, restarts on crash)
# Linux: systemd user service (starts at login, restarts on crash)
# Run once: bash ~/.forge/forge-global/scripts/forge-service-install.sh

set -e

FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"
LOG_DIR="$HOME/.forge/logs"
# mcp-memory-service installs a "memory" command (pipx or pip --user put it in ~/.local/bin).
AM_BIN=$(command -v memory 2>/dev/null || echo "$HOME/.local/bin/memory")

mkdir -p "$LOG_DIR"

# ── Detect OS ─────────────────────────────────────────────────────────────────
OS="unknown"
case "$(uname -s)" in
  Darwin) OS="macos" ;;
  Linux)  OS="linux" ;;
  *)      echo "✗ Unsupported OS: $(uname -s)"; exit 1 ;;
esac

echo "→ Installing agentmemory as a background service ($OS)..."
echo "  Binary: $AM_BIN"

# ── macOS: LaunchAgent ────────────────────────────────────────────────────────
if [ "$OS" = "macos" ]; then
  PLIST="$HOME/Library/LaunchAgents/com.forge.agentmemory.plist"

  cat > "$PLIST" << PLISTEOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN"
  "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>com.forge.agentmemory</string>

  <key>ProgramArguments</key>
  <array>
    <string>${AM_BIN}</string>
    <string>launch</string>
    <string>--port</string>
    <string>8765</string>
  </array>

  <key>RunAtLoad</key>
  <true/>

  <key>KeepAlive</key>
  <true/>

  <key>StandardOutPath</key>
  <string>${LOG_DIR}/agentmemory.log</string>

  <key>StandardErrorPath</key>
  <string>${LOG_DIR}/agentmemory.error.log</string>

  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${HOME}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string>
  </dict>
</dict>
</plist>
PLISTEOF

  launchctl unload "$PLIST" 2>/dev/null || true
  launchctl load "$PLIST"

  echo "✓ agentmemory LaunchAgent installed and loaded"
  echo "  Starts automatically on login"
  echo "  Logs: $LOG_DIR/agentmemory.log"
  echo ""
  echo "  Check status: launchctl list | grep forge"
  echo "  Stop:         launchctl unload $PLIST"
  echo "  Restart:      launchctl unload $PLIST && launchctl load $PLIST"
fi

# ── Linux: systemd user service ───────────────────────────────────────────────
if [ "$OS" = "linux" ]; then
  SERVICE_DIR="$HOME/.config/systemd/user"
  SERVICE_FILE="$SERVICE_DIR/agentmemory.service"

  mkdir -p "$SERVICE_DIR"

  cat > "$SERVICE_FILE" << SERVICEEOF
[Unit]
Description=Forge agentmemory RAG service
After=network.target

[Service]
Type=simple
ExecStart=${AM_BIN} launch --port 8765
Restart=always
RestartSec=5
StandardOutput=append:${LOG_DIR}/agentmemory.log
StandardError=append:${LOG_DIR}/agentmemory.error.log
Environment=PATH=/usr/local/bin:/usr/bin:/bin:$HOME/.local/bin

[Install]
WantedBy=default.target
SERVICEEOF

  # Reload, enable, and start
  systemctl --user daemon-reload
  systemctl --user enable agentmemory
  systemctl --user start agentmemory

  # Persist across logouts (requires systemd-logind, available on most distros)
  loginctl enable-linger "$USER" 2>/dev/null && \
    echo "  Session linger enabled (agentmemory survives logout)" || \
    echo "  Note: run 'sudo loginctl enable-linger $USER' to survive logouts"

  echo "✓ agentmemory systemd user service installed and started"
  echo "  Starts automatically on login"
  echo "  Logs: $LOG_DIR/agentmemory.log"
  echo ""
  echo "  Check status: systemctl --user status agentmemory"
  echo "  Stop:         systemctl --user stop agentmemory"
  echo "  Restart:      systemctl --user restart agentmemory"
  echo "  Remove:       systemctl --user disable agentmemory && rm $SERVICE_FILE"
fi

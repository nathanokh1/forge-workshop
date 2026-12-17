#!/usr/bin/env bash
# forge-key.sh NAME: save one API key for Forge. Opened by the Console's Connections > Keys.
# Typing is hidden. Saves it in the shell file your login shell reads (~/.zshrc on most Macs).
set -e
NAME="${1:-}"
case "$NAME" in
  ANTHROPIC_API_KEY) LABEL="Anthropic (Claude)" ;;
  CURSOR_API_KEY)    LABEL="Cursor" ;;
  BRAVE_API_KEY)     LABEL="Brave Search" ;;
  LINEAR_API_KEY)    LABEL="Linear" ;;
  *) echo "Unknown key name: $NAME"; exit 2 ;;
esac

case "$(basename "${SHELL:-}")" in
  zsh)  RC="$HOME/.zshrc" ;;
  bash) RC="$HOME/.bashrc"; [ "$(uname -s)" = "Darwin" ] && RC="$HOME/.bash_profile" ;;
  *)    RC="$HOME/.bashrc"; [ "$(uname -s)" = "Darwin" ] && RC="$HOME/.zshrc" ;;
esac

printf '\033]0;Forge: add your %s key\007' "$LABEL"
echo ""
echo "  Forge: add your $LABEL key"
echo ""
echo "  Paste the key and press Enter. It won't show while you paste."
echo "  Press Enter on an empty line to cancel."
echo ""
read -rsp "  Key: " KEY
echo ""
KEY="$(printf '%s' "$KEY" | tr -d '[:space:]')"
if [ -z "$KEY" ]; then
  echo ""; echo "  Cancelled. Nothing changed."; sleep 2; exit 0
fi

touch "$RC"
TMP="$(mktemp)"
grep -v "^[[:space:]]*export $NAME=" "$RC" > "$TMP" || true
ESCAPED="$(printf '%s' "$KEY" | sed "s/'/'\\\\''/g")"
printf "export %s='%s'\n" "$NAME" "$ESCAPED" >> "$TMP"
cat "$TMP" > "$RC"
rm -f "$TMP"
KEY=""; ESCAPED=""

# Remember when (never what), so the Console can remind you to rotate it.
CONFIG_TOOL="$(cd "$(dirname "$0")/.." && pwd)/bin/forge-config.mjs"
node "$CONFIG_TOOL" set "keys.$NAME.savedAt" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" 2>/dev/null || true
node "$CONFIG_TOOL" set "keys.$NAME.snoozedUntil" "" 2>/dev/null || true

echo ""
echo "  Saved to $RC."
echo "  Restart Cursor or Claude Code so they pick it up, then press Refresh in the Console."
echo ""
read -rp "  Press Enter to close " _ || true

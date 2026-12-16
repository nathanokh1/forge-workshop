#!/usr/bin/env bash
# forge-uninstall.sh: remove Forge from this Mac or Linux account.
#
# Removes: the Forge commands in your shell files, the memory background service, the
# Claude Code forge-projects skill. Moves (doesn't delete) ~/.forge to ~/.forge-uninstalled-<date>,
# so your settings and your own Charter can come back.
# Keeps: your projects, your saved memories, any API keys in your shell files.
#
#   curl -fsSL https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/forge-uninstall.sh | bash
#   ... | bash -s -- --yes      (no question)

main() {
FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"
TTY=/dev/tty; [ -r /dev/tty ] || TTY=/dev/stdin
IS_FORGE=0; [ -f "$FORGE_DIR/forge-global/.cursor/rules/000-charter.mdc" ] && IS_FORGE=1

echo ""
echo "Forge uninstall"
echo "---------------"
if [ "$IS_FORGE" = 1 ]; then echo "  Forge install: $FORGE_DIR"; else echo "  No Forge install at $FORGE_DIR (cleaning up the rest anyway)"; fi
echo "  Keeps your projects, your saved memories and your API keys."
if [[ " $* " != *" --yes "* ]]; then
  read -rp "Remove Forge from this computer? [y/N] " a < "$TTY" || a=""
  [[ "$a" =~ ^[yY] ]] || { echo "Nothing changed."; return 0; }
fi
ok() { echo "  ✓ $1"; }

# 1. Console
pkill -f "Forge Console.app/Contents/MacOS/forge-menu" 2>/dev/null && ok "Closed the Forge menu bar item"
pkill -f "forge-global/scripts/linux/forge-tray.py" 2>/dev/null && ok "Closed the Forge tray icon"
pkill -f "forge-global/console/server.mjs" 2>/dev/null && ok "Stopped the Console"

# 2. Memory background service (the memory program and your memories stay)
PLIST="$HOME/Library/LaunchAgents/com.forge.agentmemory.plist"
if [ -f "$PLIST" ]; then
  launchctl unload "$PLIST" 2>/dev/null || true
  rm -f "$PLIST"; ok "Removed the memory startup service"
fi
if [ -f "$HOME/.config/systemd/user/agentmemory.service" ]; then
  systemctl --user disable --now agentmemory 2>/dev/null || true
  rm -f "$HOME/.config/systemd/user/agentmemory.service"
  systemctl --user daemon-reload 2>/dev/null || true
  ok "Removed the memory startup service"
fi

# 3. Shell files: the Forge block and the GitHub-token line
for rc in "$HOME/.zshrc" "$HOME/.bashrc" "$HOME/.bash_profile"; do
  [ -f "$rc" ] || continue
  grep -q "FORGE_DIR\|forge: github token from gh" "$rc" || continue
  cp "$rc" "$rc.before-forge-uninstall"
  awk '
    /^# ── Forge/ { skip = 1; next }
    skip && /^# ──────/ { skip = 0; next }
    skip { next }
    /forge: github token from gh/ { next }
    /FORGE_DIR\/forge-global\/scripts\// { next }
    /^export FORGE_DIR=/ { next }
    { print }
  ' "$rc.before-forge-uninstall" > "$rc"
  ok "Removed Forge from $rc (backup: $rc.before-forge-uninstall)"
done

# 3b. Mac app
if [ -d "$HOME/Applications/Forge Console.app" ]; then rm -rf "$HOME/Applications/Forge Console.app"; ok "Removed the Forge Console app"; fi
if [ -f "$HOME/Library/LaunchAgents/com.forge.menu.plist" ]; then rm -f "$HOME/Library/LaunchAgents/com.forge.menu.plist"; ok "Forge no longer starts when you log in"; fi
for f in "${XDG_CONFIG_HOME:-$HOME/.config}/autostart/forge.desktop" "${XDG_DATA_HOME:-$HOME/.local/share}/applications/forge-console.desktop"; do
  if [ -f "$f" ]; then rm -f "$f"; ok "Removed $f"; fi
done

# 4. Claude Code skill (a link into Forge; removing the link never touches Forge's copy)
SKILL="$HOME/.claude/skills/forge-projects"
if [ -L "$SKILL" ]; then rm "$SKILL"; ok "Removed the forge-projects skill from Claude Code"; fi

# 5. Move the install aside (only a real Forge install, never anything else)
if [ "$IS_FORGE" = 1 ]; then
  DEST="$HOME/.forge-uninstalled-$(date +%Y%m%d-%H%M)"
  mv "$FORGE_DIR" "$DEST" && ok "Moved $FORGE_DIR to $DEST"
fi

echo ""
echo "Forge is removed. Open a new terminal before installing again."
echo "Your projects still have Forge's files; adding them to Forge again reconnects them."
[ "$IS_FORGE" = 1 ] && echo "Your old settings and Charter are in $DEST. Delete that folder when you don't need it."
return 0
}

main "$@"

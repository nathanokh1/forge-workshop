#!/usr/bin/env bash
# forge-machine-setup.sh
# Run ONCE on a new macOS or Linux machine. Installs Forge globally.
#
# macOS / Linux one-liner:
#   curl -fsSL https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/forge-machine-setup.sh | bash
#
# Windows: use forge-global/scripts/windows/forge-machine-setup.ps1 instead.

set -e

# Everything runs inside main(), called on the last line. With curl | bash, bash then
# reads the whole script before any step runs, so no installer can swallow the rest of it.
main() {

FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"
FORGE_REPO="https://github.com/nathanokh1/forge-workshop.git"

# ── Detect OS ─────────────────────────────────────────────────────────────────
OS="unknown"
case "$(uname -s)" in
  Darwin) OS="macos" ;;
  Linux)  OS="linux" ;;
  *)
    echo "✗ Unsupported OS: $(uname -s)"
    echo "  Windows users: run scripts/windows/forge-machine-setup.ps1"
    exit 1
    ;;
esac

# Shell config file: go by your login shell ($SHELL), not the shell running this
# script (with curl | bash that's always bash, even on a zsh Mac).
case "$(basename "${SHELL:-}")" in
  zsh)  SHELLRC="$HOME/.zshrc" ;;
  bash) SHELLRC="$HOME/.bashrc"; [ "$OS" = "macos" ] && SHELLRC="$HOME/.bash_profile" ;;
  *)    SHELLRC="$HOME/.bashrc"; [ "$OS" = "macos" ] && SHELLRC="$HOME/.zshrc" ;;
esac

echo ""
echo "⚒  Forge machine setup ($OS)"
echo "─────────────────────────────────────────"

# Questions read from the keyboard, even when this script arrives via curl | bash.
TTY=/dev/tty
[ -r /dev/tty ] || TTY=/dev/stdin
ask_yes() { local a; read -rp "$1 [Y/n] " a < "$TTY" || a=""; [[ ! "$a" =~ ^[nN] ]]; }

# ── 0. Prerequisites: Git, Python 3.10+, Node.js 18+ (with npm) ───────────────
# macOS's built-in python3 is too old for Forge's memory, so look for a newer one.
find_python() {
  PY=""
  for c in python3.12 python3.11 python3.13 python3.10 /opt/homebrew/bin/python3.12 /usr/local/bin/python3.12 /opt/homebrew/bin/python3 /usr/local/bin/python3 python3; do
    if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' 2>/dev/null; then
      PY="$(command -v "$c")"; return 0
    fi
  done
  return 1
}
node_ok() { command -v node >/dev/null 2>&1 && [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -ge 18 ]; }
check_prereqs() {
  missing=()
  command -v git >/dev/null 2>&1 || missing+=(git)
  find_python || missing+=(python3)
  node_ok || missing+=(node)
  command -v npm >/dev/null 2>&1 || missing+=(npm)
}
check_prereqs
if [ ${#missing[@]} -gt 0 ]; then
  echo "→ Forge needs: ${missing[*]} (Git, Python 3.10+, Node.js 18+)"
  # Package names for what's missing. Nothing you already have gets upgraded.
  pkgs=()
  for m in "${missing[@]}"; do
    case "$m" in git) pkgs+=(git) ;; python3) pkgs+=(python@3.12) ;; node|npm) [[ " ${pkgs[*]} " == *" node "* ]] || pkgs+=(node) ;; esac
  done
  if [ "$OS" = "macos" ]; then
    if ! command -v brew >/dev/null 2>&1; then
      if ask_yes "  Install Homebrew (the standard Mac package manager)? It asks for your Mac password."; then
        /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" < "$TTY"
        for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do [ -x "$b" ] && eval "$("$b" shellenv)"; done
      fi
    fi
    if command -v brew >/dev/null 2>&1 && ask_yes "  Install ${pkgs[*]} with Homebrew now?"; then
      HOMEBREW_NO_INSTALL_UPGRADE=1 HOMEBREW_NO_AUTO_UPDATE=1 brew install "${pkgs[@]}" < /dev/null || true
      # Node that's there but older than 18 needs an upgrade; nothing else gets upgraded.
      if command -v node >/dev/null 2>&1 && ! node_ok; then HOMEBREW_NO_AUTO_UPDATE=1 brew upgrade node < /dev/null || true; fi
    fi
  elif command -v apt-get >/dev/null 2>&1; then
    if ask_yes "  Install them with apt now? It asks for your password."; then
      sudo apt-get update -qq < "$TTY"
      sudo apt-get install -y git python3 python3-venv nodejs npm < "$TTY"
    fi
  fi
  hash -r
  check_prereqs
  if [ ${#missing[@]} -gt 0 ]; then
    echo "✗ Still missing: ${missing[*]}"
    echo "  Install them, open a new terminal, and run this again."
    exit 1
  fi
fi
echo "✓ Git, Python $("$PY" -c 'import platform; print(platform.python_version())'), Node.js $(node -v) ready"

# GitHub tool (gh): optional. The Console's "From GitHub" and agents' pull requests use it.
if ! command -v gh >/dev/null 2>&1; then
  if [ "$OS" = "macos" ] && command -v brew >/dev/null 2>&1; then
    if ask_yes "  Optional: install the GitHub tool (gh) for adding projects from GitHub?"; then
      HOMEBREW_NO_INSTALL_UPGRADE=1 HOMEBREW_NO_AUTO_UPDATE=1 brew install gh < /dev/null || echo "! gh didn't install. You can add it later: brew install gh"
    fi
  else
    echo "  Optional: install the GitHub tool (gh) later from https://cli.github.com to add projects from GitHub."
  fi
fi

# ── 1. Clone or update Forge ──────────────────────────────────────────────────
if [ -d "$FORGE_DIR/.git" ]; then
  echo "✓ Forge already installed at $FORGE_DIR (forge-update moves it to the newest release)"
else
  echo "→ Cloning Forge to $FORGE_DIR..."
  git clone --quiet "$FORGE_REPO" "$FORGE_DIR"
  node "$FORGE_DIR/forge-global/bin/forge-release.mjs" pin || true
  echo "✓ Forge installed"
fi

# ── 2. Install agentmemory (mcp-memory-service, same as Windows) ─────────────
echo "→ Installing agentmemory (mcp-memory-service). The first install takes a few minutes..."
export PATH="$HOME/.local/bin:$PATH"
if command -v memory >/dev/null 2>&1; then
  echo "✓ agentmemory already installed"
  MEMORY_OK=1
elif MEMVENV="$HOME/.local/share/forge/memory" && "$PY" -m venv "$MEMVENV" < /dev/null \
    && "$MEMVENV/bin/pip" install --quiet --upgrade pip < /dev/null 2>"$MEMVENV/install.log" \
    && "$MEMVENV/bin/pip" install --quiet mcp-memory-service < /dev/null 2>>"$MEMVENV/install.log"; then
  mkdir -p "$HOME/.local/bin"
  ln -sf "$MEMVENV/bin/memory" "$HOME/.local/bin/memory"
  echo "✓ agentmemory installed"
  MEMORY_OK=1
else
  echo "! agentmemory didn't install. Forge still works; agents just won't have long-term memory yet."
  echo "  Details: ~/.local/share/forge/memory/install.log. Run this installer again to retry (it skips what's done)."
  MEMORY_OK=0
fi

# ── 3. Install as background service ─────────────────────────────────────────
if [ "$MEMORY_OK" = 1 ]; then
  echo "→ Installing agentmemory as background service..."
  bash "$FORGE_DIR/forge-global/scripts/forge-service-install.sh" || echo "! Background service not installed. Run forge-start to start memory by hand."
fi

# ── 4. Install Playwright ─────────────────────────────────────────────────────
echo "→ Installing Playwright..."
if ! command -v npm &>/dev/null; then
  echo "✗ npm not found — install Node.js first (https://nodejs.org)"
  echo "  Skipping Playwright. Install manually later:"
  echo "  npm install -g @playwright/mcp && npx playwright install chromium"
else
  if npm install -g @playwright/mcp --silent 2>/dev/null && npx playwright install chromium >/dev/null 2>&1; then
    echo "✓ Playwright installed"
  else
    echo "! Playwright skipped (npm may need permissions). Agents can still work without the browser tool."
  fi
fi

# ── 5. Wire shell aliases and auto-hook ──────────────────────────────────────
echo "→ Wiring shell aliases to $SHELLRC..."

SHELL_BLOCK="
# ── Forge ─────────────────────────────────────────────────────────────────
export FORGE_DIR=\"\$HOME/.forge\"
alias forge-start=\"bash \$FORGE_DIR/forge-global/scripts/forge-start.sh\"
alias forge-update=\"bash \$FORGE_DIR/forge-global/scripts/forge-update.sh\"
alias forge-init=\"bash \$FORGE_DIR/forge-global/scripts/forge-init.sh\"
alias forge-open=\"bash \$FORGE_DIR/forge-global/scripts/forge-open.sh\"
alias forge-console=\"bash \$FORGE_DIR/forge-global/scripts/forge-console.sh\"
alias forge-first-run=\"bash \$FORGE_DIR/forge-global/scripts/forge-first-run.sh\"
alias forge-uninstall=\"bash \$FORGE_DIR/forge-global/scripts/forge-uninstall.sh\"
source \"\$FORGE_DIR/forge-global/scripts/forge-shell-hook.sh\"
# ──────────────────────────────────────────────────────────────────────────"

touch "$SHELLRC"
if grep -q "forge-shell-hook" "$SHELLRC" 2>/dev/null; then
  echo "✓ Shell already configured"
else
  echo "$SHELL_BLOCK" >> "$SHELLRC"
  echo "✓ Aliases and auto-hook added to $SHELLRC"
fi

# ── 6. Clone agent-skills upstream library ────────────────────────────────────
if [ ! -d "$HOME/agent-skills" ]; then
  echo "→ Cloning agent-skills..."
  git clone --quiet https://github.com/addyosmani/agent-skills.git "$HOME/agent-skills"
  echo "✓ agent-skills cloned to ~/agent-skills"
else
  echo "✓ agent-skills already present"
fi

# ── Done: launch first-run wizard ─────────────────────────────────────────────
echo ""
echo "─────────────────────────────────────────"
# Claude Code: the forge-projects skill works in every folder, so "add this to Forge" works anywhere.
if [ -d "$FORGE_DIR/forge-global/skills/forge-projects" ] && [ ! -e "$HOME/.claude/skills/forge-projects" ]; then
  mkdir -p "$HOME/.claude/skills"
  ln -s "$FORGE_DIR/forge-global/skills/forge-projects" "$HOME/.claude/skills/forge-projects"
fi

# Mac: a Forge Console app in ~/Applications (Launchpad, Spotlight, Dock).
# It also puts Forge in the menu bar (pause, start, stop, start at login).
if [ "$OS" = "macos" ]; then bash "$FORGE_DIR/forge-global/scripts/forge-mac-app.sh" || true; fi
# Linux desktops: a Forge Console entry in the apps menu, and a tray icon where supported.
if [ "$OS" != "macos" ] && { [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; }; then
  bash "$FORGE_DIR/forge-global/scripts/linux/forge-linux-app.sh" || true
fi

echo "✓ Forge machine setup complete"
echo ""
echo "Starting first-run setup wizard..."
echo "─────────────────────────────────────────"
echo ""

FIRST_RUN_SCRIPT="$FORGE_DIR/forge-global/scripts/forge-first-run.sh"
if [ -f "$FIRST_RUN_SCRIPT" ]; then
  bash "$FIRST_RUN_SCRIPT" < "$TTY"
  # Finish on the Console's Welcome screen.
  echo "→ Opening the Forge Console..."
  bash "$FORGE_DIR/forge-global/scripts/forge-console.sh" --background || echo "  Run forge-console to open it."
else
  echo "[WARNING] forge-first-run.sh not found. Run it manually:"
  echo "  bash $FORGE_DIR/forge-global/scripts/forge-first-run.sh"
fi

}

main "$@"

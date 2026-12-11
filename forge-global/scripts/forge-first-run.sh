#!/usr/bin/env bash
# forge-first-run.sh
# First-time setup for Forge on macOS and Linux. Two questions: your name and
# your projects folder. Both go into your Forge config. Keys are optional extras.
#
# Run automatically after forge-machine-setup.sh, or manually any time:
#   bash ~/.forge/forge-global/scripts/forge-first-run.sh
#   bash ~/.forge/forge-global/scripts/forge-first-run.sh --reconfigure

set -e

FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"
RECONFIGURE=false
[[ "$*" == *"--reconfigure"* ]] && RECONFIGURE=true

# --- Detect shell rc file ----------------------------------------------------
if [ -n "$ZSH_VERSION" ] || [ "$SHELL" = "/bin/zsh" ] || [ "$SHELL" = "/usr/bin/zsh" ]; then
  SHELLRC="$HOME/.zshrc"
else
  SHELLRC="$HOME/.bashrc"
fi

# --- Helpers -----------------------------------------------------------------

print_header() {
  echo ""
  echo "============================================="
  echo "  Forge - First Run Setup"
  echo "============================================="
  echo ""
}

ask_value() {
  local label="$1"
  local description="$2"
  local how_to_get="$3"
  local default_val="$4"
  local current_val="$5"
  local optional="$6"

  # Skip if already set and not reconfiguring
  if [ "$RECONFIGURE" = false ] && [ -n "$current_val" ]; then
    echo "[OK] $label already set" >&2
    echo "$current_val"
    return
  fi

  # UI on stderr so command substitution only captures the value
  echo "--- $label ---" >&2
  echo "    $description" >&2
  if [ -n "$how_to_get" ]; then
    if [[ "$how_to_get" == *$'\n'* ]]; then
      while IFS= read -r line || [ -n "$line" ]; do
        [ -n "$line" ] && echo "    $line" >&2
      done <<< "$how_to_get"
    else
      echo "    Get it: $how_to_get" >&2
    fi
  fi
  [ "$optional" = "true" ] && echo "    (optional - press Enter to skip)" >&2
  [ -n "$default_val" ]   && echo "    Default: $default_val" >&2
  echo "" >&2

  local prompt="    Enter value"
  [ -n "$default_val" ] && prompt="    Enter value (Enter = use default)"
  read -rp "$prompt: " input

  if [ -z "$input" ]; then
    if [ -n "$default_val" ]; then
      echo "    Using default: $default_val" >&2
      echo "$default_val"
      return
    fi
    if [ "$optional" = "true" ]; then
      echo "    Skipped." >&2
      echo ""
      return
    fi
    echo "    [WARNING] No value entered. Run forge-first-run later to set this." >&2
    echo ""
    return
  fi

  echo "$input"
}

set_rc_value() {
  local key="$1"
  local value="$2"
  local rc_file="$3"

  touch "$rc_file"

  # Remove any existing line for this key (commented or not)
  local tmp
  tmp=$(mktemp)
  grep -v "^\s*#\?\s*export\s*${key}\s*=" "$rc_file" > "$tmp" 2>/dev/null || true
  mv "$tmp" "$rc_file"

  # Append the new value
  echo "export ${key}=\"${value}\"" >> "$rc_file"
}

# --- Current values -----------------------------------------------------------

CONFIG_TOOL="$FORGE_DIR/forge-global/bin/forge-config.mjs"
cfg_get() { node "$CONFIG_TOOL" get "$1" 2>/dev/null || true; }
cfg_set() { node "$CONFIG_TOOL" set "$1" "$2"; }

current_name="$(cfg_get approver)"
current_projects_path="$(cfg_get projectsPath)"
[ -z "$current_projects_path" ] && current_projects_path="${YOUR_PROJECTS_PATH:-}"

print_header
echo "Two quick questions and you're done. Run forge-first-run --reconfigure to change them later."
echo ""

# --- 1. Your name -------------------------------------------------------------

echo "1 of 2 - Your name"
default_name="$(id -F 2>/dev/null || git config --global user.name 2>/dev/null || echo "${USER:-}")"
approver=$(ask_value "Your name" \
  "You're the Approver. Forge's agents ask you before anything risky, and your name goes on your own Charter." \
  "" "$default_name" "$current_name" "false")

# --- 2. Projects folder -------------------------------------------------------

echo ""
echo "2 of 2 - Your projects folder"
suggested="$HOME/Projects"
for c in "$HOME/Projects" "$HOME/projects" "$HOME/Developer" "$HOME/code" "$HOME/src"; do
  if [ -d "$c" ]; then suggested="$c"; break; fi
done
projects_path=$(ask_value "Projects folder" \
  "The folder that holds your code projects. The Console lists what's in it so you can add projects to Forge." \
  "" "$suggested" "$current_projects_path" "false")
projects_path="${projects_path/#\~/$HOME}"
if [ -n "$projects_path" ] && [ ! -d "$projects_path" ]; then
  mkdir -p "$projects_path"
  echo "    Created $projects_path"
fi

[ -n "$approver" ] && cfg_set approver "$approver"
if [ -n "$projects_path" ]; then
  cfg_set projectsPath "$projects_path"
  set_rc_value "YOUR_PROJECTS_PATH" "$projects_path" "$SHELLRC"
  export YOUR_PROJECTS_PATH="$projects_path"
fi

node "$FORGE_DIR/forge-global/bin/forge-mcp.mjs" 2>/dev/null || true

# Your own Charter additions file gets your name (only if it still has the placeholder).
MY_CHARTER="$FORGE_DIR/forge-global/.cursor/rules/001-my-charter.mdc"
if [ -n "$approver" ] && [ -f "$MY_CHARTER" ] && grep -q "Approver: (your name)" "$MY_CHARTER"; then
  APPROVER="$approver" node -e 'const fs=require("fs");const f=process.argv[1];fs.writeFileSync(f,fs.readFileSync(f,"utf8").replace("Approver: (your name)","Approver: "+process.env.APPROVER));' "$MY_CHARTER"
fi

# --- Accounts -------------------------------------------------------------------
# GitHub (recommended), Linear (optional), and an AI coding tool. Each can be skipped
# and connected later from the Console: Connections.

open_url() { if command -v open >/dev/null 2>&1; then open "$1"; elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$1" >/dev/null 2>&1; fi; }

echo ""
echo "Accounts"
echo "  Forge connects to a few accounts. Skip any of them; you can connect later in the Console (Connections)."

# GitHub
echo ""
echo "  GitHub (recommended): agents open pull requests for you, and you can add projects from your repos."
if command -v gh >/dev/null 2>&1; then
  if gh auth status >/dev/null 2>&1; then
    echo "    [OK] Signed in to GitHub"
  else
    read -rp "    Do you have a GitHub account? [y = sign in now / n = I need one / s = skip] " ans
    if [[ "$ans" =~ ^[yY] ]]; then
      echo "    Your browser opens. Approve Forge there, then come back here."
      gh auth login --web --git-protocol https || true
    elif [[ "$ans" =~ ^[nN] ]]; then
      echo "    Opening github.com/signup. It's free. Sign in later from the Console: Connections, then Sign in."
      open_url "https://github.com/signup"
    fi
  fi
  if ! grep -q "forge: github token from gh" "$SHELLRC" 2>/dev/null; then
    echo '[ -z "$GITHUB_TOKEN" ] && command -v gh >/dev/null 2>&1 && export GITHUB_TOKEN="$(gh auth token 2>/dev/null)"  # forge: github token from gh' >> "$SHELLRC"
  fi
else
  echo "    The GitHub tool (gh) isn't installed, so this is skipped for now."
  echo "    Get it later: brew install gh (Mac) or https://cli.github.com, then Connections in the Console."
fi

# Linear
echo ""
echo "  Linear (optional): use it as your project board. Without it, each project has a simple local board."
if [ "$(cfg_get linear.enabled)" = "true" ]; then
  echo "    [OK] Linear is on"
else
  read -rp "    Do you already use Linear for planning? Most people can skip this. [y/N] " ans
  if [[ "$ans" =~ ^[yY] ]]; then
    cfg_set linear.enabled true
    node "$FORGE_DIR/forge-global/bin/forge-mcp.mjs" 2>/dev/null || true
    echo "    [OK] Linear is on. Your agent signs you in the first time it uses Linear."
  fi
fi

# AI coding tool
echo ""
tools=""
if command -v cursor >/dev/null 2>&1 || [ -d "/Applications/Cursor.app" ]; then tools="Cursor"; fi
if command -v claude >/dev/null 2>&1; then tools="${tools:+$tools, }Claude Code"; fi
if [ -n "$tools" ]; then
  echo "  [OK] AI coding tool found: $tools"
else
  echo "  AI coding tool: you'll work in Cursor (https://cursor.com) or Claude Code (https://claude.com/claude-code)."
  echo "    Neither was found on this computer yet. Install one whenever you're ready; Forge is already set up for both."
fi

# --- Optional: keys for extras --------------------------------------------------

if [ "$RECONFIGURE" = true ] || { [ -z "${ANTHROPIC_API_KEY:-}" ] && [ -z "${CURSOR_API_KEY:-}" ] && [ -z "${BRAVE_API_KEY:-}" ]; }; then
  echo ""
  echo "Forge works without any keys. Keys only turn on extras. You can also add them later in the Console: Connections, Keys."
  read -rp "Add optional keys now? [y/N] " ans
  if [[ "$ans" =~ ^[yY] ]]; then
    k=$(ask_value "Cursor API key" "Lets Forge start Cursor agents on its own." "cursor.com/settings, API Keys" "" "${CURSOR_API_KEY:-}" "true")
    [ -n "$k" ] && set_rc_value "CURSOR_API_KEY" "$k" "$SHELLRC"
    k=$(ask_value "Anthropic API key" "Lets Forge start Claude agents on its own." "console.anthropic.com, API Keys" "" "${ANTHROPIC_API_KEY:-}" "true")
    [ -n "$k" ] && set_rc_value "ANTHROPIC_API_KEY" "$k" "$SHELLRC"
    k=$(ask_value "Brave Search key" "Web search for the Researcher agent. Free tier available." "api.search.brave.com" "" "${BRAVE_API_KEY:-}" "true")
    [ -n "$k" ] && set_rc_value "BRAVE_API_KEY" "$k" "$SHELLRC"
  fi
fi

# --- Done ---------------------------------------------------------------------

echo ""
echo "============================================="
echo "  Forge is set up"
echo "============================================="
echo "  Approver        : $approver"
echo "  Projects folder : $projects_path"
echo ""
echo "Next: open the Console (forge-console) and press Add to Forge on a project."
echo ""

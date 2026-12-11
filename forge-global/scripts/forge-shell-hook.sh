#!/usr/bin/env bash
# forge-shell-hook.sh
# Add to ~/.zshrc to auto-init Forge when you cd into any project.
# Source this file: echo 'source ~/.forge/scripts/forge-shell-hook.sh' >> ~/.zshrc

FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"

_forge_auto_init() {
  # Skip if not a git repo
  [ -d ".git" ] || return

  # Skip if already initialized (agents symlink exists)
  [ -L ".cursor/agents" ] && return

  # Skip the Forge repo itself
  [ "$(pwd)" = "$FORGE_DIR" ] && return

  echo ""
  echo "⚒  Forge: new project detected — auto-initializing..."

  # Detect new vs existing
  if [ -f "package.json" ] || [ -f "requirements.txt" ] || \
     [ -f "*.md" ] || [ -d "src" ] || [ -d "app" ]; then
    bash "$FORGE_DIR/scripts/forge-init.sh" --existing --silent
  else
    bash "$FORGE_DIR/scripts/forge-init.sh" --silent
  fi
}

# Hook into cd
_forge_chpwd() {
  _forge_auto_init
}

# Zsh
if [ -n "$ZSH_VERSION" ]; then
  autoload -U add-zsh-hook
  add-zsh-hook chpwd _forge_chpwd
fi

# Bash
if [ -n "$BASH_VERSION" ]; then
  PROMPT_COMMAND="${PROMPT_COMMAND:+$PROMPT_COMMAND;}_forge_chpwd"
fi

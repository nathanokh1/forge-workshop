#!/usr/bin/env bash
# forge-pack.sh — Forge pack manager for macOS and Linux
# Usage:
#   forge list                        -- list all available packs
#   forge install tech/web-app        -- install a built-in pack
#   forge install username/repo       -- install a community pack from GitHub
#   forge remove tech/web-app         -- remove a pack from current project
#   forge packs                       -- show installed packs in current project

set -e

FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"
PACKS_DIR="$FORGE_DIR/forge-global/packs"
REGISTRY="$PACKS_DIR/packs-registry.json"
PROJECT_DIR="$(pwd)"
CURSOR_RULES="$PROJECT_DIR/.cursor/rules"
INSTALLED_FILE="$PROJECT_DIR/.forge-packs.json"

COMMAND="${1:-list}"
PACK_ARG="${2:-}"

# --- Helpers -----------------------------------------------------------------

check_registry() {
  if [ ! -f "$REGISTRY" ]; then
    echo "[ERROR] Registry not found: $REGISTRY"
    echo "        Make sure FORGE_DIR is set correctly."
    exit 1
  fi
}

get_installed_packs() {
  if [ -f "$INSTALLED_FILE" ]; then
    cat "$INSTALLED_FILE"
  else
    echo '{"packs":{}}'
  fi
}

is_installed() {
  local key="$1"
  if [ -f "$INSTALLED_FILE" ]; then
    python3 -c "import json,sys; d=json.load(open('$INSTALLED_FILE')); print('yes' if '$key' in d.get('packs',{}) else 'no')" 2>/dev/null || echo "no"
  else
    echo "no"
  fi
}

record_install() {
  local key="$1"
  local version="$2"
  local source="$3"
  local date
  date=$(date "+%Y-%m-%d %H:%M")
  python3 -c "
import json, sys
try:
  d = json.load(open('$INSTALLED_FILE'))
except:
  d = {'packs': {}}
d['packs']['$key'] = {'version': '$version', 'installed_at': '$date', 'source': '$source'}
json.dump(d, open('$INSTALLED_FILE','w'), indent=2)
print('[OK] Recorded install.')
"
}

remove_install() {
  local key="$1"
  python3 -c "
import json
try:
  d = json.load(open('$INSTALLED_FILE'))
  d['packs'].pop('$key', None)
  json.dump(d, open('$INSTALLED_FILE','w'), indent=2)
  print('[OK] Removed from installed list.')
except:
  print('[WARN] Could not update installed file.')
"
}

# --- Commands ----------------------------------------------------------------

case "$COMMAND" in

  list)
    check_registry
    echo ""
    echo "Forge Pack Registry"
    echo "============================================================"
    echo "[OK] = installed in this project"
    echo ""

    python3 -c "
import json
registry = json.load(open('$REGISTRY'))
installed = {}
try:
  installed = json.load(open('$INSTALLED_FILE')).get('packs', {})
except:
  pass

current_domain = ''
for key in sorted(registry['packs'].keys()):
  pack = registry['packs'][key]
  domain = pack.get('domain', '')
  if domain != current_domain:
    print(f'  {domain.upper()}')
    current_domain = domain
  status = '[OK]' if key in installed else '    '
  name = f'    {key}'
  desc = pack.get('description', '')
  print(f'  {status}  {name:<40} {desc}')

print('')
print('Install a pack: forge install <pack-name>')
print('')
"
    ;;

  packs)
    echo ""
    echo "Installed packs in: $PROJECT_DIR"
    echo ""
    python3 -c "
import json
try:
  d = json.load(open('$INSTALLED_FILE'))
  packs = d.get('packs', {})
  if not packs:
    print('  No packs installed. Run: forge install <pack-name>')
  for key, val in packs.items():
    print(f'  [OK] {key}')
    print(f'       installed: {val.get(\"installed_at\",\"?\")}  version: {val.get(\"version\",\"?\")}')
except:
  print('  No packs installed.')
print('')
"
    ;;

  install)
    if [ -z "$PACK_ARG" ]; then
      echo "[ERROR] Usage: forge install <pack-name>"
      exit 1
    fi

    # Parse version tag
    PACK_KEY="${PACK_ARG%@*}"
    PACK_VERSION="${PACK_ARG##*@}"
    [ "$PACK_VERSION" = "$PACK_KEY" ] && PACK_VERSION=""

    PACK_PATH="$PACKS_DIR/$PACK_KEY"
    IS_COMMUNITY=false

    if [ ! -d "$PACK_PATH" ]; then
      if echo "$PACK_KEY" | grep -qE "^[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+$"; then
        IS_COMMUNITY=true
        echo "Fetching community pack: $PACK_KEY ..."
        CLONE_TARGET="/tmp/forge-pack-$(echo "$PACK_KEY" | tr '/' '-')"
        git clone "https://github.com/$PACK_KEY.git" "$CLONE_TARGET" 2>/dev/null
        PACK_PATH="$CLONE_TARGET"
      else
        echo "[ERROR] Pack not found: $PACK_KEY"
        echo "        Run 'forge list' to see available packs."
        exit 1
      fi
    fi

    MANIFEST="$PACK_PATH/forge-pack.json"
    if [ ! -f "$MANIFEST" ]; then
      echo "[ERROR] forge-pack.json not found in: $PACK_PATH"
      exit 1
    fi

    VERSION=$(python3 -c "import json; print(json.load(open('$MANIFEST')).get('version','1.0.0'))")
    NAME=$(python3 -c "import json; print(json.load(open('$MANIFEST')).get('name','?'))")
    DESC=$(python3 -c "import json; print(json.load(open('$MANIFEST')).get('description',''))")

    echo ""
    echo "Installing: $NAME v$VERSION"
    echo "  $DESC"
    echo ""

    mkdir -p "$CURSOR_RULES"

    # Copy rules
    RULES_SRC="$PACK_PATH/rules"
    if [ -d "$RULES_SRC" ]; then
      for f in "$RULES_SRC"/*.mdc; do
        [ -f "$f" ] || continue
        fname=$(basename "$f")
        prefix="pack-$(echo "$PACK_KEY" | tr '/' '-')-"
        dest="$CURSOR_RULES/${prefix}${fname}"
        cp "$f" "$dest"
        echo "  [OK] Installed rule: ${prefix}${fname}"
      done
    fi

    # Copy agents
    AGENTS_SRC="$PACK_PATH/agents"
    if [ -d "$AGENTS_SRC" ]; then
      AGENTS_DEST="$PROJECT_DIR/.cursor/agents"
      mkdir -p "$AGENTS_DEST"
      for f in "$AGENTS_SRC"/*; do
        [ -f "$f" ] || continue
        fname=$(basename "$f")
        prefix="pack-$(echo "$PACK_KEY" | tr '/' '-')-"
        cp "$f" "$AGENTS_DEST/${prefix}${fname}"
        echo "  [OK] Installed agent: $fname"
      done
    fi

    SOURCE="forge-builtin"
    [ "$IS_COMMUNITY" = true ] && SOURCE="github:$PACK_KEY"
    record_install "$PACK_KEY" "$VERSION" "$SOURCE"

    echo ""
    echo "[OK] $PACK_KEY installed successfully."
    echo ""
    echo "Restart Cursor to activate the new agent rules."
    echo ""
    ;;

  remove)
    if [ -z "$PACK_ARG" ]; then
      echo "[ERROR] Usage: forge remove <pack-name>"
      exit 1
    fi

    PREFIX="pack-$(echo "$PACK_ARG" | tr '/' '-')-"
    find "$CURSOR_RULES" -name "${PREFIX}*" -delete 2>/dev/null || true
    find "$PROJECT_DIR/.cursor/agents" -name "${PREFIX}*" -delete 2>/dev/null || true
    echo "  [OK] Removed files for: $PACK_ARG"

    remove_install "$PACK_ARG"
    echo "[OK] $PACK_ARG removed. Restart Cursor to deactivate."
    ;;

  *)
    echo "Usage: forge <command> [pack]"
    echo "  forge list                  -- show all packs"
    echo "  forge packs                 -- show installed packs"
    echo "  forge install tech/web-app  -- install a pack"
    echo "  forge install user/repo     -- install community pack"
    echo "  forge remove tech/web-app   -- remove a pack"
    ;;
esac

#!/usr/bin/env bash
# forge-init — wire Forge into the current project (agents, skills, ops, memory)

set -e

FORGE_DIR="${FORGE_DIR:-$HOME/.forge}"
FORGE_GLOBAL="$FORGE_DIR/forge-global"
EXISTING=false
SILENT=false

for arg in "$@"; do
  [[ "$arg" == "--existing" ]] && EXISTING=true
  [[ "$arg" == "--silent" ]] && SILENT=true
done

if [ "$EXISTING" = false ]; then
  has_source=false
  for indicator in package.json requirements.txt Gemfile go.mod src/ app/ lib/; do
    [ -e "$indicator" ] && has_source=true && break
  done
  [ -d ".cursor/rules" ] && has_source=true
  [ -f "README.md" ] && has_source=true
  $has_source && EXISTING=true
fi

[ "$SILENT" = false ] && echo "⚒  forge-init ($([ "$EXISTING" = true ] && echo existing || echo new))"

mkdir -p .cursor/rules

# Agents: a real folder in each project, with one link per Forge role. A project's
# own agents (and pack agents) are real files that stay in that project.
if [ "$(pwd -P)" != "$(cd "$FORGE_GLOBAL" && pwd -P)" ]; then
  if [ -L ".cursor/agents" ]; then
    # Old layout: the whole folder was a link. rm on the link (no trailing slash)
    # removes only the link, never the global agents it points to.
    rm ".cursor/agents"
    [ "$SILENT" = false ] && echo "  ~ .cursor/agents is now a real folder (one link per Forge role)"
  fi
  mkdir -p .cursor/agents
  for f in "$FORGE_GLOBAL/.cursor/agents/"*.md; do
    [ -f "$f" ] || continue
    n="$(basename "$f")"
    [ -e ".cursor/agents/$n" ] || [ -L ".cursor/agents/$n" ] || ln -s "$f" ".cursor/agents/$n"
  done
fi

# The Approver's own Charter page: made once from the template, never overwritten.
MY_CHARTER="$FORGE_GLOBAL/.cursor/rules/001-my-charter.mdc"
if [ ! -f "$MY_CHARTER" ] && [ -f "$FORGE_GLOBAL/templates/my-charter.mdc" ]; then
  APPROVER=""
  if [ -f "$FORGE_DIR/config.json" ] && command -v node >/dev/null 2>&1; then
    APPROVER=$(node -e 'try{process.stdout.write(String(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8").replace(/^﻿/,"")).approver||""))}catch(e){}' "$FORGE_DIR/config.json")
  fi
  [ -z "$APPROVER" ] && APPROVER="(your name)"
  node -e 'const fs=require("fs");fs.writeFileSync(process.argv[2],fs.readFileSync(process.argv[1],"utf8").split("{{APPROVER}}").join(process.argv[3]))' \
    "$FORGE_GLOBAL/templates/my-charter.mdc" "$MY_CHARTER" "$APPROVER" 2>/dev/null \
    || sed "s/{{APPROVER}}/$APPROVER/" "$FORGE_GLOBAL/templates/my-charter.mdc" > "$MY_CHARTER"
  [ "$SILENT" = false ] && echo "  ✓ Your Charter page: $MY_CHARTER"
fi

for f in "$FORGE_GLOBAL/.cursor/rules/"*.mdc; do
  fname=$(basename "$f")
  [ ! -f ".cursor/rules/$fname" ] && [ ! -L ".cursor/rules/$fname" ] && ln -sf "$f" ".cursor/rules/$fname"
done

# Build your MCP list (templates/mcp-servers.json + config.json) before linking it.
command -v node >/dev/null 2>&1 && node "$FORGE_GLOBAL/bin/forge-mcp.mjs" 2>/dev/null || true
[ ! -L ".cursor/mcp.json" ] && ln -sf "$FORGE_GLOBAL/.cursor/mcp.json" .cursor/mcp.json
[ ! -L "skills" ] && ln -sf "$FORGE_GLOBAL/skills" skills
[ ! -L ".obsidian" ] && ln -sf "$FORGE_GLOBAL/.obsidian" .obsidian

for f in FORGE-EXPLAINED.md CODEBASE.md SESSION-START.md GETTING-STARTED.md; do
  src="$FORGE_GLOBAL/$f"
  [ -f "$src" ] && [ ! -f "$f" ] && [ ! -L "$f" ] && ln -sf "$src" "$f"
done

mkdir -p memory/{learnings,map,ops} docs docs/console tests/evals

_copy_template() {
  [ ! -f "$2" ] && cp "$FORGE_GLOBAL/templates/$1" "$2"
}

# Starter Console rooms (do not overwrite an existing one)
if [ ! -f "docs/console/console.json" ] && [ -f "$FORGE_GLOBAL/templates/console/console.json" ]; then
  cp "$FORGE_GLOBAL/templates/console/console.json" "docs/console/console.json"
  PROJECT_NAME=$(basename "$(pwd)")
  if command -v node >/dev/null 2>&1; then
    node -e '
      const fs=require("fs");
      const p="docs/console/console.json";
      const j=JSON.parse(fs.readFileSync(p,"utf8"));
      j.title=process.argv[1];
      fs.writeFileSync(p, JSON.stringify(j,null,2)+"\n");
    ' "$PROJECT_NAME" 2>/dev/null || true
  fi
fi

_copy_template forge-changelog.md  memory/forge-changelog.md
_copy_template backlog.md          memory/backlog.md
_copy_template LEARNINGS.md        memory/learnings/LEARNINGS.md
_copy_template ERRORS.md           memory/learnings/ERRORS.md
_copy_template FEATURE_REQUESTS.md memory/learnings/FEATURE_REQUESTS.md
_copy_template capability-map.md   memory/map/capability-map.md
_copy_template doc-index.md        memory/map/doc-index.md
_copy_template app-graph.md        memory/map/app-graph.md
_copy_template mcp-map.md          memory/map/mcp-map.md

if [ -d "$FORGE_GLOBAL/templates/ops" ]; then
  for f in "$FORGE_GLOBAL/templates/ops/"*; do
    base=$(basename "$f")
    [ ! -f "memory/ops/$base" ] && cp "$f" "memory/ops/$base"
  done
fi

if [ ! -f .cursor/rules/project.mdc ]; then
  PROJECT=$(basename "$(pwd)")
  cat > .cursor/rules/project.mdc << RULEEOF
---
description: Project-specific rules for ${PROJECT}. Extends global Forge.
globs:
alwaysApply: true
---
# Project: ${PROJECT}
## Stack overrides
## Conventions
## Notes
RULEEOF
fi

[ ! -f .gitignore ] && cp "$FORGE_GLOBAL/templates/gitignore" .gitignore
# Security ratings and findings never go in git, even in a .gitignore made before Forge.
if ! grep -qxE '/?\.forge/security/?|/?\.forge/' .gitignore 2>/dev/null; then
  [ -s .gitignore ] && [ -n "$(tail -c1 .gitignore)" ] && echo >> .gitignore
  printf '%s\n' "# Forge security ratings and findings stay on this computer" ".forge/security/" >> .gitignore
fi

PROJECT=$(basename "$(pwd)")
TIMESTAMP=$(date '+%Y-%m-%d %H:%M')
CAP_MAP="$FORGE_GLOBAL/memory/map/capability-map.md"
if [ -f "$CAP_MAP" ]; then
  grep -q "$PROJECT" "$CAP_MAP" 2>/dev/null || \
    printf "\n| %s | _(set by forge-setup)_ | _(set by forge-setup)_ | $(git remote get-url origin 2>/dev/null || echo '_(local)_') |" \
    "$PROJECT" >> "$CAP_MAP"
fi

GLOBAL_LOG="$FORGE_GLOBAL/memory/forge-changelog.md"
if [ -f "$GLOBAL_LOG" ]; then
  cat >> "$GLOBAL_LOG" << LOGEOF

### $TIMESTAMP
- SETUP: forge-init — $PROJECT ($([ "$EXISTING" = true ] && echo existing || echo new))
  path: $(pwd)
LOGEOF
fi

# Linear stub (agent links via Linear MCP after OAuth)
OPS_PJ="memory/ops/project.json"
if [ -f "$OPS_PJ" ] && command -v node >/dev/null 2>&1; then
  node -e '
    const fs=require("fs");
    const p="memory/ops/project.json";
    const j=JSON.parse(fs.readFileSync(p,"utf8"));
    if(!j.linear){j.linear={projectId:null,projectUrl:null,milestones:{},lastOpenedAt:null};fs.writeFileSync(p,JSON.stringify(j,null,2)+"\n");}
    if(!j.name){j.name=require("path").basename(process.cwd());fs.writeFileSync(p,JSON.stringify(j,null,2)+"\n");}
    j.path=process.cwd();
    fs.writeFileSync(p,JSON.stringify(j,null,2)+"\n");
  ' 2>/dev/null || true
fi

# Register this project in ~/.forge/config.json for the multi-project Console
if command -v node >/dev/null 2>&1; then
  node -e '
    const fs=require("fs");
    const os=require("os");
    const path=require("path");
    const home=process.env.FORGE_DIR || path.join(os.homedir(), ".forge");
    const cfgPath=process.env.FORGE_CONFIG || path.join(home, "config.json");
    const template=path.join(process.env.FORGE_DIR || home, "forge-global", "templates", "config.json");
    let cfg={};
    try { cfg=JSON.parse(fs.readFileSync(cfgPath,"utf8").replace(/^\uFEFF/, "")); }
    catch {
      try { cfg=JSON.parse(fs.readFileSync(template,"utf8")); } catch { cfg={ projects:[], forgeConsole:{ url:"http://127.0.0.1:8771" } }; }
    }
    if(!Array.isArray(cfg.projects)) cfg.projects=[];
    const root=process.cwd();
    const name=path.basename(root);
    const id=name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "project";
    const exists=cfg.projects.some((p)=>p && path.resolve(p.path||"")===root);
    if(!exists) cfg.projects.push({ id, name, path: root });
    if(!cfg.forgeConsole || !cfg.forgeConsole.url) cfg.forgeConsole={ url:"http://127.0.0.1:8771" };
    fs.mkdirSync(path.dirname(cfgPath), { recursive:true });
    fs.writeFileSync(cfgPath, JSON.stringify(cfg,null,2)+"\n");
  ' 2>/dev/null || true
fi

# Claude Code, Grok Build and other AGENTS.md agents
if command -v node >/dev/null 2>&1 && [ -f "$FORGE_GLOBAL/bin/forge-agents.mjs" ]; then
  if [ "$SILENT" = true ]; then
    node "$FORGE_GLOBAL/bin/forge-agents.mjs" "$(pwd)" --quiet || true
  else
    node "$FORGE_GLOBAL/bin/forge-agents.mjs" "$(pwd)" || true
  fi
elif [ "$SILENT" = false ]; then
  echo "  ⚠ Node not found: AGENTS.md and Claude Code setup skipped"
fi

if [ "$SILENT" = false ]; then
  echo "✓ Forge ready in $(pwd)"
  echo "  Run forge-go to start Hub + services, or open Cursor or Claude Code directly"
  echo "  Linear: ask the agent to link after Linear MCP is signed in"
fi

# Forge

**Forge is the harness, not the model.** It gives any AI coding agent (Cursor,
Claude Code, Grok Build, or anything that reads `AGENTS.md`) the same team of
agent roles, long-term memory, skills and safety rules in every project, on any
model you choose. Install once per computer. Works on Mac, Windows and Linux.

- **Agent team:** six roles (Architect, Builder, Reviewer and more) that plan, build and check each other.
- **Persistent memory:** each project remembers decisions, backlog and context across sessions (local RAG, no cloud).
- **The Charter:** ten fixed safety rules for every agent, plus your own additions.
- **Skills:** reusable playbooks agents pick up as needed, and new ones they write during real work.
- **The Console:** a local dashboard for all your projects: board, flows, changes, security and artifacts.

In each project Forge writes a marked section into `AGENTS.md` (and a `CLAUDE.md`
that loads it), Claude Code subagents and skills under `.claude/`, and its MCP
servers into `.mcp.json`. Your own text and settings in those files are kept.

---

## Install

One command, two questions, no keys. **Step by step: [QUICKSTART.md](forge-global/QUICKSTART.md).**

**Mac / Linux**
```bash
curl -fsSL https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/forge-machine-setup.sh | bash
```

**Windows** (PowerShell, no admin needed)
```powershell
irm https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/windows/forge-machine-setup.ps1 | iex
```

**Needs:** Git, Python 3.10+, Node.js 18+, and Cursor, Claude Code or another `AGENTS.md` agent.
**Accounts:** GitHub (free, recommended) and Linear (optional). The wizard walks you through both; see [QUICKSTART](forge-global/QUICKSTART.md#accounts-youll-want).
The installer gets Git, Python and Node.js if they're missing (asking first), installs Forge to
`~/.forge`, starts agentmemory in the background, asks your name and projects
folder, and opens the Console so you can add your first project.

---

## Using Forge

**That's it. You don't do anything else.**

- Add a project from the Console (**Projects**, then **Add to Forge**), or just `cd` into a git repo and Forge sets it up
- Open the folder in Cursor or Claude Code: the agent reads its own memory and reports ready
- The agent tells you the project state and top backlog item. Start working.

No prompts to paste. No setup commands. No manual orientation.

---

## What happens automatically

```
cd my-project                   ← shell hook detects new project
  → forge-init runs silently    ← links agents, rules, skills
  → memory/ created             ← per-project memory initialized

Open Cursor                     ← constitution loads via alwaysApply
  → agent reads memory          ← orients from backlog + doc-index + RAG
  → agent reports ready         ← "✓ [project]. Next: [backlog item]."
  → you start working           ← no setup needed
```

---

## Forge Console

Local multi-project board at `http://127.0.0.1:8771` (also `http://localhost:8771`).

```powershell
forge-console                 # foreground; leave the window open
forge-console -Background     # detached + opens the browser
forge-console -InstallShortcut
forge-console -InstallAutostart   # optional; off by default
forge-console -RemoveAutostart
```

On Windows, the Forge icon on the Desktop and Start Menu starts a **tray icon** that keeps the Console running in the background with no terminal windows. Right-click it to open the Console, pause background checks (update checks and the library sync), start, stop or restart the Console, quit, or open Settings to turn "Start Forge when Windows starts" on or off. `forge-console -InstallAutostart` turns on the same setting.

On a Mac, the Forge Console app (Launchpad, Spotlight, Dock) lives in the **menu bar** with the same menu; its Settings turn "Start Forge when you log in" on or off. It's built on your Mac with the Xcode Command Line Tools (`xcode-select --install`); without them the app opens the Console with no menu bar item. On a Linux desktop, "Forge Console" in the apps menu starts a **tray icon** with the same menu (needs `python3-gi` and `gir1.2-ayatanaappindicator3-0.1`; GNOME also needs the AppIndicator extension).

```bash
forge-console
forge-console --background
```

If the port is already the Console, the command exits 0 and reuses it. Prefer `127.0.0.1` if `localhost` fails in an old browser. More: [docs/console-hosting.md](docs/console-hosting.md).

---

## Platform notes

| Feature | macOS | Linux | Windows |
|---------|-------|-------|---------|
| Shell hook | zsh / bash (chpwd) | bash / zsh (PROMPT_COMMAND) | PowerShell (`Set-Location` override) |
| Background service | LaunchAgent | systemd user service | Task Scheduler |
| Symlinks | native | native | native (Developer Mode) or junctions |
| One-command install | `curl \| bash` | `curl \| bash` | `irm \| iex` |

**Windows symlinks:** Developer Mode (Settings, System, For developers) gives true
symlinks. Without it, forge-init uses directory junctions and file links, which work
the same for Forge.

---

## How Forge stays current

agentmemory runs as a background service: it starts on login and stays on.
`~/.forge` pulls the latest Forge on session open. All projects update via symlinks.
Skill Smith writes new skills to `~/.forge/forge-global/skills/` during real work,
immediately available everywhere. You review, commit, push.

---

## What lives where

| Thing | macOS / Linux | Windows |
|-------|---------------|---------|
| Forge source | `~/.forge/` | `%USERPROFILE%\.forge\` |
| Agents, rules, skills | `~/.forge/forge-global/.cursor/`, `~/.forge/forge-global/skills/` | same under `%USERPROFILE%\.forge\` |
| Project memory | `project/memory/` (real files) | same |
| Forge's own history | `~/.forge/forge-global/memory/forge-changelog.md` | same |
| All projects index | `~/.forge/forge-global/memory/map/capability-map.md` | same |
| Service logs | `~/.forge/logs/` | same |

---

## Credits
- Skills: [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills) (MIT)
- Layer 0: [mcp-memory-service](https://github.com/doobidoo/mcp-memory-service) (Apache 2.0)
- Works with [Cursor](https://cursor.com), [Claude Code](https://claude.com/claude-code) and any agent that reads `AGENTS.md`. MIT License.

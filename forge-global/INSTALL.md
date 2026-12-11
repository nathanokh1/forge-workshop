# Install reference

Most people only need [QUICKSTART.md](QUICKSTART.md): one command, two questions.
This page is for installing by hand, or checking what the installer did.

## What the installer does

| Step | Mac / Linux | Windows |
|------|-------------|---------|
| Get Git, Python 3.10+, Node.js 18+ (asks first) | Homebrew (Mac) or apt (Ubuntu) | winget |
| Install Forge | clone to `~/.forge` | clone to `%USERPROFILE%\.forge` |
| Long-term memory | `mcp-memory-service`, run at login on port 8765 (LaunchAgent or systemd user service) | same, run by Task Scheduler |
| Browser tool | `@playwright/mcp` plus Chromium | same |
| Commands | `forge-console`, `forge-init`, `forge-update`, `forge-open`, `forge-start` in your shell | same, plus `forge-doctor` and `forge-first-run` |
| Your settings | two questions, saved to `config.json` | same |
| Finish | opens the Console | same |

Every step is safe to run again. It skips what's already done.

## By hand

```bash
# 1. Get Forge
git clone https://github.com/nathanokh1/forge-workshop.git ~/.forge

# 2. Memory (pipx keeps it separate from your other Python)
pipx install mcp-memory-service
bash ~/.forge/forge-global/scripts/forge-service-install.sh

# 3. Your two settings
bash ~/.forge/forge-global/scripts/forge-first-run.sh
```

Windows (PowerShell):
```powershell
git clone https://github.com/nathanokh1/forge-workshop.git "$env:USERPROFILE\.forge"
python -m pip install mcp-memory-service
& "$env:USERPROFILE\.forge\forge-global\scripts\windows\forge-service-install.ps1"
& "$env:USERPROFILE\.forge\forge-global\scripts\windows\forge-first-run.ps1"
```

## Your config

`~/.forge/config.json` (Windows: `%USERPROFILE%\.forge\config.json`). The wizard
fills the first two. Everything else is optional.

| Key | What it does |
|-----|--------------|
| `approver` | Your name. Agents ask you before anything risky. |
| `projectsPath` | Folder that holds your projects. The Console lists it. |
| `sharedLibrary` | Your own shared code package, if you keep one. Blank skips library checks. |
| `linear` | Turn on Linear as the board: `enabled`, `workspace`, `teamKey`. Off by default; then `memory/backlog.md` is the board. |
| `forgeConsole.url` | Address of a Console you host yourself. Blank means the local one. |

Change a value from the command line:
```bash
node ~/.forge/forge-global/bin/forge-config.mjs set approver "Sam Lee"
```

## Optional keys

None are needed for normal use. The easy way: Console, **Connections**, **Keys**. Each key says what it's
for, **Get a key** opens the right page, and **Add key** opens a small window where you paste it (typing
hidden). The Console only ever shows whether a key is set, never the key.

| Key | Turns on |
|-----|----------|
| GitHub sign-in (`gh auth login`) | Agents open branches and pull requests. Forge reads the token from `gh`; nothing is stored in a file. |
| `CURSOR_API_KEY` | Forge starts Cursor agents on its own. |
| `ANTHROPIC_API_KEY` | Forge starts Claude agents on its own. |
| `BRAVE_API_KEY` | Web search for the Researcher agent. |

## Add Forge to a project

The easy way: Console, **Projects**, **Add to Forge**.

From a terminal:
```bash
cd ~/Projects/my-app
forge-init --existing   # existing project: merges, never overwrites your files
forge-init              # brand new empty project
```

## Keeping Forge current

```bash
forge-update   # shows what changed in the newest release, asks, then updates
```

## Windows symlinks

Developer Mode (Settings, System, For developers) lets Forge link its rule files.
Without it Forge uses folder junctions and file links, which work the same.

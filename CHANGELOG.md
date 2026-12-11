# Changelog

Forge moves in tagged releases. `forge-update` shows what's new and asks before it updates.

## v0.1.3 (2026-12-11)

- **Keys in Connections:** each API key shows what it's for, whether it's set, and whether a tool you turned on needs it. **Get a key** opens the provider's key page. **Add key** opens a small Terminal or PowerShell window that takes the key with typing hidden, so keys never go through the browser. The Console never shows a key's value.
- **Windows:** keys are saved as account settings, so Cursor and Claude Code see them without a PowerShell profile.

## v0.1.2 (2026-12-11)

- **Mac / Linux installer:** with `curl | bash`, Homebrew could swallow the rest of the installer, so Forge setup never finished. The installer now reads itself fully before it starts.
- **Mac / Linux installer:** installs only the tools that are missing, and never upgrades ones you already have. Before, it ran a full `brew install` of git, python, node, gh and pipx, which upgraded everything and could build for a long time on Intel Macs.
- **GitHub tool (gh)** is its own optional question.
- **Memory** installs into its own Python environment (`~/.local/share/forge/memory`), so pipx isn't needed.
- **Memory** looks for Python 3.10 or newer (macOS's built-in python3 is too old) and says how to get one, instead of a wall of pip errors.
- **Reconnect:** after a reinstall, folders that already have Forge's files show up under **+ Add project**, On this computer, with a **Reconnect** button.
- **Uninstall:** `forge-uninstall` on Mac, Linux and Windows. Removes Forge's commands, service and shortcuts; moves the install aside; keeps projects, memories and keys.
- **Requirements checked:** the installer now checks for Python 3.10+ and Node.js 18+ (not just that they exist) and offers to install them, on Mac, Linux and Windows. QUICKSTART lists what you need.
- **Mac:** Forge's commands go in the file your login shell reads (`~/.zshrc` on most Macs). Before, they went to `~/.bashrc`, which zsh never reads.

## v0.1.1 (2026-12-11)

- **Walkthrough:** the Console shows a short tour the first time it opens. Press **?** to see it again.
- **+ Add project:** add a folder from this computer, or copy one of your GitHub repos and add Forge to it, in one click.
- **Connections:** see and change what's linked: GitHub sign-in, Linear, and agent tools (powerful ones ask before turning on).
- **How it works:** what Forge does and what each Console room is for.
- **Chat:** the `forge-projects` skill works in every Claude Code folder. Say "add this to Forge", or ask how to add a project.
- **Windows:** rules and agents are now real links without admin when Developer Mode is on (they were copies). Old copies turn into links on the next forge-init.
- **Windows:** forge-doctor reads your projects folder from config.json, accepts a GitHub sign-in, and treats Brave as optional.

## v0.1.0 (2026-12-10)

First public release.

- **Setup:** one command on Mac, Windows or Linux. Gets Git, Python and Node if they're missing (asks first). Two questions: your name and your projects folder. No keys needed.
- **Console:** a local dashboard at `http://127.0.0.1:8771` for all your projects: Overview, Board, Flows, Changes, and a Projects screen to add folders to Forge and open them in Cursor or Claude Code.
- **Any agent:** each project gets an `AGENTS.md` section, `CLAUDE.md`, Claude Code subagents and skills, and MCP servers, so Cursor, Claude Code, Grok Build and other `AGENTS.md` agents share one setup.
- **The Charter:** ten fixed safety rules for every agent. Your own additions live in `001-my-charter.mdc`, which Forge never overwrites.
- **MCP servers:** memory, GitHub and a browser are on. Filesystem, computer-use, SSH, Brave and Linear are opt in (`forge-mcp.mjs enable <name>`).
- **Linear optional:** off by default; `memory/backlog.md` is the board until you turn it on.
- **Updates:** `forge-update` follows tagged releases only.

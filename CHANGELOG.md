# Changelog

Forge moves in tagged releases. `forge-update` shows what's new and asks before it updates.

## v0.1.4 (2026-12-11)

### In plain words

- When a new version of Forge is out, the Console shows an Update button with what's new. One click updates Forge and restarts the Console.
- Forge reminds you to replace your API keys every 90 days and walks you through it.

### Details

- **Update button:** the Console checks for a newer release (at most once an hour), shows an **Update to vX** button, and opens the plain-words notes for every release since yours. **Update now** moves Forge to the release and restarts the Console. How it works shows your version and a **Check for updates** button.
- **Key rotation:** Forge records when each key was saved (never the key). After 90 days (`keyRotationDays` in config.json), or for keys saved before dates were kept, the key shows **time to rotate** and the Connections button shows a badge. **Rotate** walks through making a new key, saving it, and deleting the old one. **Remind me in 30 days** snoozes it.
- **CHANGELOG:** every release now has an "In plain words" list, which is what the Update window shows.

## v0.1.3 (2026-12-11)

### In plain words

- You can add API keys from the Console now. Each key says what it's for, and a small window takes the key so it never goes through your browser.

### Details

- **Keys in Connections:** each API key shows what it's for, whether it's set, and whether a tool you turned on needs it. **Get a key** opens the provider's key page. **Add key** opens a small Terminal or PowerShell window that takes the key with typing hidden, so keys never go through the browser. The Console never shows a key's value.
- **Windows:** keys are saved as account settings, so Cursor and Claude Code see them without a PowerShell profile.

## v0.1.2 (2026-12-11)

### In plain words

- Installing on a Mac is faster and finishes properly. It only installs what's missing and no longer upgrades things you already have.
- You can remove Forge with forge-uninstall. Your projects and memories stay.
- Projects that had Forge before show up with a Reconnect button.

### Details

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

### In plain words

- The Console shows you around the first time you open it.
- Add a project from your computer or from GitHub with one button.
- Turn GitHub, Linear and agent tools on and off in Connections.
- On Windows, Forge's rules stay up to date after an update.

### Details

- **Walkthrough:** the Console shows a short tour the first time it opens. Press **?** to see it again.
- **+ Add project:** add a folder from this computer, or copy one of your GitHub repos and add Forge to it, in one click.
- **Connections:** see and change what's linked: GitHub sign-in, Linear, and agent tools (powerful ones ask before turning on).
- **How it works:** what Forge does and what each Console room is for.
- **Chat:** the `forge-projects` skill works in every Claude Code folder. Say "add this to Forge", or ask how to add a project.
- **Windows:** rules and agents are now real links without admin when Developer Mode is on (they were copies). Old copies turn into links on the next forge-init.
- **Windows:** forge-doctor reads your projects folder from config.json, accepts a GitHub sign-in, and treats Brave as optional.

## v0.1.0 (2026-12-10)

### In plain words

- First release. One command sets up Forge, and the Console shows all your projects.

### Details

First public release.

- **Setup:** one command on Mac, Windows or Linux. Gets Git, Python and Node if they're missing (asks first). Two questions: your name and your projects folder. No keys needed.
- **Console:** a local dashboard at `http://127.0.0.1:8771` for all your projects: Overview, Board, Flows, Changes, and a Projects screen to add folders to Forge and open them in Cursor or Claude Code.
- **Any agent:** each project gets an `AGENTS.md` section, `CLAUDE.md`, Claude Code subagents and skills, and MCP servers, so Cursor, Claude Code, Grok Build and other `AGENTS.md` agents share one setup.
- **The Charter:** ten fixed safety rules for every agent. Your own additions live in `001-my-charter.mdc`, which Forge never overwrites.
- **MCP servers:** memory, GitHub and a browser are on. Filesystem, computer-use, SSH, Brave and Linear are opt in (`forge-mcp.mjs enable <name>`).
- **Linear optional:** off by default; `memory/backlog.md` is the board until you turn it on.
- **Updates:** `forge-update` follows tagged releases only.

# Forge Quickstart

About 10 minutes. You answer two questions. No keys needed.

## What you need

| | |
|---|---|
| **Computer** | Mac, Windows 10 or 11, or Linux (Ubuntu or Debian for the automatic installs) |
| **Git** | any recent version |
| **Python** | 3.10 or newer (for Forge's memory). The python3 built into macOS is too old. |
| **Node.js** | 18 or newer (for the Console) |
| **An AI coding tool** | Cursor, Claude Code, or another agent that reads `AGENTS.md` |
| **Optional** | GitHub tool (`gh`) for adding projects from GitHub. Linear, if you want it as your board. |

You don't have to install Git, Python or Node yourself. The installer checks the versions and offers to
install what's missing (Homebrew on Mac, winget on Windows, apt on Ubuntu), without upgrading anything you
already have. On some Macs, Homebrew has to build Python from source, which can take a while.

## Accounts you'll want

| Account | Why | Get one |
|---|---|---|
| **GitHub** (recommended, free) | Agents open pull requests for you, and you can add projects from your repos | [github.com/signup](https://github.com/signup) |
| **An AI coding tool** | Where you actually work with the agent | [Cursor](https://cursor.com) or [Claude Code](https://claude.com/claude-code) |
| **Linear** (optional) | Use it as your project board. Skip it unless you already use Linear | [linear.app](https://linear.app) |

The setup wizard asks about each one, and you can skip any of them and connect later in the
Console under **Connections**. No API keys are needed to start.

## 1. Run one command

**Mac** (Terminal)
```bash
curl -fsSL https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/forge-machine-setup.sh | bash
```

**Windows** (PowerShell, no admin needed)
```powershell
irm https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/windows/forge-machine-setup.ps1 | iex
```

**Linux**: same as Mac.

If Git, Python 3.10+ or Node.js 18+ are missing, the installer offers to install them
for you. Say yes. Your computer may ask for your password.

## 2. Answer two questions

1. **Your name.** You're the Approver: agents ask you before anything risky.
2. **Your projects folder.** Where your code lives, like `~/Projects` or `C:\Projects`.
   If it doesn't exist yet, Forge creates it.

Then it asks about your accounts. All of them are fine to skip:

- **GitHub:** if you have an account, it signs you in through your browser (no token to copy). If you don't, it opens the free sign-up page.
- **Linear:** only if you already use it.
- **AI coding tool:** it checks whether Cursor or Claude Code is installed and tells you where to get one if not.
- **Add optional keys?** Only for agents that start on their own. Normal use needs none. You can also add keys later from the Console: **Connections**, then **Keys**.

## 3. Add a project in the Console

Setup ends by opening the **Forge Console** in your browser
(`http://127.0.0.1:8771`). It runs only on your computer, and a short walkthrough shows you around.

- Press **+ Add project** and pick one from this computer or from GitHub.
- Forge sets up its agent team, memory and rules there.
- Press **Open in Cursor**, or **Copy Claude Code command** and paste it in a terminal.

The agent reads the project's memory, tells you where things stand, and you start working.

## Adding more projects

Four ways, all doing the same thing:

- **Console:** press **+ Add project**, then pick **On this computer**, **From GitHub** or **From Linear**.
- **Chat:** open any folder in Claude Code or Cursor and say *"add this to Forge"*.
- **GitHub:** say *"add my repo owner/name to Forge"*. The agent copies it into your projects folder.
- **Linear** (if you turned it on): say *"start a Forge project from my Linear project X"*.

**Connections** in the Console shows what's linked: GitHub, Linear, and the agent tools you can switch on or off.
Press **?** in the Console any time to see the walkthrough again.

## Is Forge on?

Ask your agent *"What's the first rule of your Charter?"* With Forge on, it quotes it.

## Opening the Console again

Closed it? It's easy to get back:

- **Mac:** open **Forge Console** from Launchpad, or press Cmd+Space and type *Forge*. Drag it to your Dock to keep it handy.
- **Windows:** the **Forge Console** icon on your desktop or in the Start menu.
- **Any browser:** go to **http://127.0.0.1:8771** and bookmark it.
- **Terminal:** `forge-console`

The Console shows your Forge version at the top.

## Every day after that

- Open the Console any time: `forge-console`
- Open a project in Cursor or Claude Code like you normally do. Forge is already there.
- Get the newest release of Forge: `forge-update`

## Your own rules

Forge has ten fixed safety rules, **The Charter**, the same for everyone.
Your own additions go in `001-my-charter.mdc`. It's yours: Forge never overwrites it
and it never leaves your computer.

- Windows: `%USERPROFILE%\.forge\forge-global\.cursor\rules\001-my-charter.mdc`
- Mac / Linux: `~/.forge/forge-global/.cursor/rules/001-my-charter.mdc`

## Uninstall

Run `forge-uninstall`. It removes Forge's commands, background service and Console shortcuts, and moves
the install folder aside (to `.forge-uninstalled-<date>`) instead of deleting it. Your projects, saved
memories and API keys stay.

If the `forge-uninstall` command isn't there (older installs):

- Mac / Linux: `curl -fsSL https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/forge-uninstall.sh | bash`
- Windows: `irm https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/windows/forge-uninstall.ps1 | iex`

## If something goes wrong

- Windows: run `forge-doctor`. It checks every part and tells you the fix.
- Re-run the install command. It's safe to run again; it skips what's done.
- Change your answers: `forge-first-run -Reconfigure` (Windows) or
  `bash ~/.forge/forge-global/scripts/forge-first-run.sh --reconfigure` (Mac / Linux).

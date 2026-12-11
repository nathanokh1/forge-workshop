# Forge Quickstart

About 10 minutes. You answer two questions. No keys needed.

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

If Git, Python or Node.js are missing, the installer offers to install them for you
(Homebrew on Mac, winget on Windows, apt on Ubuntu). Say yes. Your computer may ask
for your password.

## 2. Answer two questions

1. **Your name.** You're the Approver: agents ask you before anything risky.
2. **Your projects folder.** Where your code lives, like `~/Projects` or `C:\Projects`.
   If it doesn't exist yet, Forge creates it.

After that it asks two yes/no extras. Both are fine to skip:

- **Sign in to GitHub?** Lets agents open pull requests. Uses your browser, no token to copy.
- **Add optional keys?** Only for agents that start on their own. Normal use needs none.

## 3. Add a project in the Console

Setup ends by opening the **Forge Console** in your browser
(`http://127.0.0.1:8771`). It runs only on your computer.

- **Projects** lists the folders in your projects folder.
- Press **Add to Forge** on one. Forge sets up its agent team, memory and rules there.
- Press **Open in Cursor**, or **Copy Claude Code command** and paste it in a terminal.

The agent reads the project's memory, tells you where things stand, and you start working.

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

## If something goes wrong

- Windows: run `forge-doctor`. It checks every part and tells you the fix.
- Re-run the install command. It's safe to run again; it skips what's done.
- Change your answers: `forge-first-run -Reconfigure` (Windows) or
  `bash ~/.forge/forge-global/scripts/forge-first-run.sh --reconfigure` (Mac / Linux).

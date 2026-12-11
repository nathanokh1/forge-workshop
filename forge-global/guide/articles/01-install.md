---
title: Install Forge
section: Getting set up
summary: What the one command does, what you need first, and how long it takes.
minutes: 3
---

Forge installs with one command. It takes about 10 minutes and asks you two questions.

## What you need

- **A computer:** Mac, Windows 10 or 11, or Linux.
- **Git, Python 3.10 or newer, and Node.js 18 or newer.** You don't have to get these yourself. The installer checks and offers to install what's missing.
- **An AI coding tool:** [Cursor](https://cursor.com) or [Claude Code](https://claude.com/claude-code). Forge works with any agent that reads `AGENTS.md`.
- **A GitHub account** (free) is recommended. See *Connect GitHub*.

## The command

On a Mac or Linux, open Terminal and run:

```
curl -fsSL https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/forge-machine-setup.sh | bash
```

On Windows, open PowerShell and run:

```
irm https://raw.githubusercontent.com/nathanokh1/forge-workshop/main/forge-global/scripts/windows/forge-machine-setup.ps1 | iex
```

## What happens

1. It checks for Git, Python and Node.js, and offers to install any that are missing. Nothing you already have gets upgraded.
2. It copies Forge to a folder called `.forge` in your home folder.
3. It sets up Forge's memory to run in the background.
4. It asks your name and where your projects live.
5. It opens the Console, where you add your first project.

## If something goes wrong

Running the command again is safe. It skips whatever is already done. On Windows, `forge-doctor` checks every part and tells you the fix.

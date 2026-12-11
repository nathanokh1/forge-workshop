---
title: Add your first project
section: Getting set up
summary: Three ways to bring a project into Forge, and how to tell it worked.
minutes: 3
---

A project is any folder of code. Adding it to Forge gives it Forge's agent roles, memory and rules. Your own files stay as they are.

## Three ways to add one

- **From this computer:** in the Console press **+ Add project**, then **On this computer**, and pick a folder from your projects folder.
- **From GitHub:** **+ Add project**, then **From GitHub**. Forge copies the repo into your projects folder and adds itself. You need to be signed in to GitHub.
- **In chat:** open any folder in Claude Code or Cursor and say *"add this to Forge"*. This works for folders outside your projects folder too.

## Start working

Open the project in Cursor or Claude Code like you normally do. To check that Forge is on, ask:

> What's the first rule of your Charter?

With Forge on, the agent quotes it. Then just tell it what you want to build.

## What Forge added

- `AGENTS.md`: a marked section with the rules every agent follows. Your own text in that file is kept.
- `CLAUDE.md`: one line that points Claude Code at `AGENTS.md`.
- `memory/`: the project's notes, decisions and board.
- `.cursor/` and `.claude/`: links to Forge's roles and skills.

Removing Forge from a project is just deleting those, but you won't usually need to.

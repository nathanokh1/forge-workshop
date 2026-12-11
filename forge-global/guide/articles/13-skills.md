---
title: Skills
section: How Forge works
summary: Reusable playbooks agents pick up when a task needs them, and how new ones get made.
minutes: 2
---

A skill is a short playbook for one kind of task, saved as a folder with a `SKILL.md` file. When a task matches, the agent reads the skill and follows it. When it doesn't, the skill stays out of the way and costs nothing.

## Examples that come with Forge

- **verify-change:** prove a change works before calling it done.
- **test-driven-development:** write the test first, then the code.
- **debugging-and-error-recovery:** a calm, step-by-step way to find a bug.
- **security-and-hardening:** check for common security mistakes.
- **forge-projects:** add a project to Forge from chat.

There are about 25 in all, under `forge-global/skills/`.

## New skills

The **Skill-smith** role writes a new skill when the team keeps hitting the same gap. Skills are plain text, so you can read them, edit them or write your own from `skills/_template`.

## Where they show up

Claude Code lists them under each project's `.claude/skills`. Cursor reads them through Forge's rules. The same skill works in both.

---
title: Memory
section: How Forge works
summary: How a project remembers decisions and lessons between sessions, and where those notes live.
minutes: 3
---

AI models forget everything when a session ends. Forge gives each project a memory, so the next session starts from where the last one stopped.

## Four kinds of memory

1. **Working docs** in `docs/`: the brief, research, plan, handoff and review for the current work.
2. **Learnings** in `memory/learnings/`: short lessons that should outlive one task, like a correction or a gotcha.
3. **Capability map** in `memory/map/capability-map.md`: what already exists, so nobody rebuilds it.
4. **Doc index** in `memory/map/doc-index.md`: a list of every doc, so an agent opens only the one it needs.

These are plain files in your project. You can read and edit them.

## The memory service

Forge also runs a small service on your computer, sometimes called agentmemory, that makes those notes searchable by meaning. An agent can ask "how did we handle sign in?" and find the right note even if it used different words. If the service isn't running, agents fall back to reading the files. Nothing is sent to the cloud.

## Keeping it useful

Memory only helps if it's short and current. Agents keep entries brief, never write secrets into them, and update old notes instead of piling up new ones.

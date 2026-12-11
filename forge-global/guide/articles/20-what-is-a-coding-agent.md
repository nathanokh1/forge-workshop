---
title: What a coding agent is
section: Learn AI
summary: The difference between chatting with an AI and an agent that does the work, and what that means for you.
minutes: 3
---

A chat assistant answers. A coding agent acts. It reads your files, runs commands, edits code, checks the result, and keeps going until the task is done or it needs you.

## The loop

Under the hood, an agent repeats one loop:

1. **Look:** read the request and the relevant files.
2. **Decide:** pick the next step.
3. **Act:** use a tool: edit a file, run tests, search.
4. **Check:** read what happened, then go back to step 2.

The AI model does the deciding. Everything else (the tools, the rules, the memory) is the harness around it. Forge is a harness.

## What agents are good at

- Turning a clear description into working code.
- Reading a large codebase faster than you can.
- Repetitive changes across many files.
- Explaining code and errors.

## Where they need you

- **Deciding what to build.** Agents are only as good as the goal you give them.
- **Judging trade-offs** that depend on your users, money or time.
- **Approving risky steps,** like deleting data or publishing. Forge's Charter makes agents ask.

## A good habit

Ask for a plan before a big change, read it, then say go. It's quicker than undoing the wrong thing.

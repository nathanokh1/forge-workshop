---
title: Agents and roles
section: How Forge works
summary: Forge's six roles, what each one owns, and how work passes between them.
minutes: 3
---

An AI coding agent does better with a clear job. Forge gives it six roles, each with one responsibility, and they hand work to each other through short documents in `docs/`.

## The six roles

- **Ideation** turns a fuzzy idea into a clear, scoped brief. It's used at the start of anything new, or whenever scope is unclear.
- **Researcher** looks for what already exists: libraries, open-source code, docs. It runs before anything gets built from scratch.
- **Architect** turns the brief into a technical plan: stack, data model, files, steps. It checks for reuse first.
- **Builder** writes the code against the plan, in small steps you can review.
- **Code reviewer** checks the changes before they're merged. It only reads; it never edits.
- **Skill-smith** notices when the team lacks a capability, then finds or writes a skill for it.

## How work flows

Ideation, then Research, then Architect, then Builder, then Code review. Each role reads what the one before it wrote and writes its own handoff. You can see the shape in **Flows**.

## Do you have to use them?

No. You can just talk to your agent normally. The roles are there for bigger work, and the agent picks the right one when it helps. In Claude Code they show up under `/agents`.

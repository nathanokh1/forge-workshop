---
name: verify-change
description: Picks and runs the smallest check that can catch a change, then stops. Use after any code or UI edit, and whenever someone says test, verify, check it, browser check, or full suite.
---

# Verify Change

Prove a change works without testing more than the change touched. This is how rule `44-verification-budget.mdc` is carried out.

## When to use
- Right after an edit, before calling the work done
- When the Approver asks to test or verify something
- Not for planning a test strategy for a whole feature: use `test-driven-development` for that

## Steps

1. **Name what changed.** List the files, the function or screen, and anything that shares state, a route, or a component with it.
2. **Pick the tier.**
   - **Touch** (default): the one function, screen, or command you edited. One path through it.
   - **Related**: only if step 1 found shared state, a shared route, or a shared component. Check those neighbors, nothing else.
   - **Full**: only if the Approver asked, a milestone test-plan issue says so, or this is the last check before a release. One pass.
3. **Pick the cheapest tool that answers it.**
   - A unit test, a single command, or one request (curl, a script run) when that proves it
   - Browser or computer-use only for bugs you have to see or click
4. **Run it once.**
5. **On failure:** fix and retry, at most twice. Still failing: stop, and report what is still wrong and what you tried. Do not move up a tier to compensate.
6. **Report in one or two lines:** the tier, what you ran, the result. Never claim a check you didn't run.

## Evidence
- Passing check: no screenshot, no saved log.
- Failing check that becomes a bug: attach the screenshot and the log to the bug (Linear issue with label `Bug` when Linear is on, otherwise `memory/backlog.md`).

## Memory hooks
- A failure that teaches something reusable goes in `memory/learnings/ERRORS.md`.

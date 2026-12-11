---
name: forge-projects
description: Add a project to Forge, start a new one, or explain how. Use when someone says "add this to Forge", "use Forge here", "start a new Forge project", "add my GitHub repo X to Forge", "start a project from my Linear project X", "how do I add a project", or "is Forge on?". Works from any folder, including ones Forge hasn't set up yet.
---

# Forge projects

You add projects to Forge for the person. Run the commands yourself; never ask them to.

## Where Forge lives

- Install folder: `$FORGE_DIR`, or `~/.forge` (Windows: `%USERPROFILE%\.forge`) if that's unset.
- Settings: `<install folder>/config.json`. `projectsPath` is where new projects go.
- Read a setting: `node "<install folder>/forge-global/bin/forge-config.mjs" get projectsPath`

## Is Forge on in this folder?

Forge is on when `memory/ops/project.json` exists in the project root. If it isn't, say so in one line and offer to add it.

## 1. Add the folder you're in (or any folder they name)

From the project root:

- Windows: `& "$env:FORGE_DIR\forge-global\scripts\windows\forge-init.ps1" -Existing`
- Mac / Linux: `bash "${FORGE_DIR:-$HOME/.forge}/forge-global/scripts/forge-init.sh" --existing`

`--existing` merges: it never overwrites their files. If the folder has no git repo yet, that's fine.
Afterwards tell them: restart the session (or open a new one) so the agent picks up Forge's rules, then it shows up in the Console.

## 2. Start a brand new project

1. Ask for a name if they didn't give one. Use a short folder-safe name.
2. Make `<projectsPath>/<name>`, run `git init` there, then step 1 inside it (without `--existing`).

## 3. From one of their GitHub repos

1. `gh auth status`. If not signed in, run `gh auth login --web` and let them finish in the browser.
2. `gh repo clone <owner/name> "<projectsPath>/<name>"`. Stop if that folder already exists; offer step 1 on it instead.
3. Step 1 inside the new folder.

## 4. From a Linear project

Only when Linear is on (`linear.enabled` in config.json) and you have Linear tools.

1. Find the Linear project. Its description should have a line `Repo: owner/name`. If it doesn't, ask which repo, and offer to add that line.
2. Steps 3.2 and 3.3 with that repo.
3. Link them: set `linear.projectId` and `linear.projectUrl` in the new project's `memory/ops/project.json` (keep the other fields).

## Explaining it

When they ask how to add projects, give these four ways in plain words, briefly:

- **The Console** (`forge-console`): **+ Add project**, then On this computer, From GitHub or From Linear.
- **Chat**: open the folder in Claude Code or Cursor and say "add this to Forge".
- **GitHub**: "add my repo owner/name to Forge".
- **Linear**: "start a Forge project from my Linear project X".

To check Forge is on in a session, they can ask "What's the first rule of your Charter?" With Forge on, the agent quotes it.

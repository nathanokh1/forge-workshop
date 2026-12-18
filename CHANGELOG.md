# Changelog

Forge moves in tagged releases. `forge-update` shows what's new and asks before it updates.

## v0.1.24 (2026-12-18)

### In plain words

- Work your AI pushes to GitHub now shows up in the Console on your computer by itself. Every couple of minutes the Console checks GitHub and catches the project folder up, like `git pull`, so new artifacts and flows appear without a press.
- It only catches up when that's safe: the folder is on main, has no commits of its own waiting, and none of your unsaved changes touch a file that changed on GitHub. Your unsaved work is kept. If it can't, it says which files are in the way.
- Fixed: older versions copied GitHub's files into the folder by hand, which made a later `git pull` refuse. Those copies are now cleared up automatically when they match GitHub.
- Flows refresh on their own too, for projects with or without Linear.

## v0.1.23 (2026-12-17)

### In plain words

- New **Connect your AI** window, from Artifacts, Flows and Project settings. One press teaches the project's agents (Claude Code, Cursor, Codex) to save mockups, docs and flows into the Console by themselves. It also gives copy-ready prompts: bring in your claude.ai work, draw this project's flows, and instructions for a claude.ai or ChatGPT project.
- Artifacts keep themselves in step both ways. New work on this computer goes to GitHub by itself, and items saved straight to GitHub come down by themselves. A send never removes what's only on GitHub.
- Flows (docs/console/console.json) and agent instructions (AGENTS.md) go to GitHub with the library, so the website shows the same flows. A newer copy on GitHub is never overwritten.
- Project settings shows two more rows: AI agents and Flows.
- Empty Flows and Artifacts tabs now have a Connect your AI button instead of instructions to edit files.
- Fixed: a project with the starter console.json was called "Project" instead of its own name.

## v0.1.22 (2026-12-17)

### In plain words

- Boards link to Linear by themselves: a project with no Linear link in its files uses the Linear project with the same name (or folder name). Projects like Bap now show their real cards with nothing to type.
- New **Project settings** button at the top. One window per project shows its folder, GitHub repo, Linear board, artifacts and security sharing, each with a light and a button: Link, Turn off, Turn on, Send to GitHub, Open on GitHub, Open in Linear, Set up. **Check again** asks GitHub and Linear right now.
- The "Local notes, not Linear" banner now has a **Link to Linear** button instead of instructions to edit a file. After you link, the Board switches over by itself.

### Details

- `lib/project-status.mjs` (`projectStatus`, `setProjectLink`), `listLinearProjects` and `nameMatches` in `lib/linear.mjs`. `GET /api/console/project-status` (this computer only), `POST /api/console/project-link` (writes `linear` in memory/ops/project.json; `{ off: true }` turns Linear off for a project).

## v0.1.21 (2026-12-17)

### In plain words

- Fixed: Send to GitHub failed with "the push to GitHub failed" when your project folder was behind GitHub. Send now puts the artifacts straight onto GitHub's main branch, on top of whatever is there. It doesn't use or change the branch you're working on, and none of your other work goes with it.
- New guide article with two pictures: how artifacts and security ratings each get to your website (Library, "How artifacts and security ratings get to your website").

### Details

- `sendArtifacts` fetches origin/<default>, builds the commit in a throwaway index (main's tree with `.forge/artifacts/` swapped in), pushes `<commit>:refs/heads/<default>`, and retries on a race. It refuses if anything outside `.forge/artifacts/` (other than a narrowed `.gitignore`) or anything in `.forge/security/` would be sent.
- The bar compares the library with GitHub's main as last fetched.

## v0.1.20 (2026-12-17)

### In plain words

- Fixed: a website copy of the Console showed fewer artifacts than the Console on your computer. The website reads each project's GitHub repo, and artifacts saved on your computer were never sent there.
- Artifacts: a bar above the drop zone now says whether the library is on GitHub. Press Send to GitHub to send it. Only the `.forge/artifacts/` folder is committed and pushed; your other work and your security ratings never go with it.
- Once a library is on GitHub, files you drop in are sent by themselves.
- If the project's .gitignore hid all of `.forge/`, Send narrows that line to `.forge/security/` so the library can go up and ratings still stay private.
- The website copy now says why a library is empty instead of just "No artifacts yet".

### Details

- New `console/lib/artifacts-git.mjs` (`artifactsGitState`, `sendArtifacts`). `GET /api/console/artifacts` adds `github` on this computer; new `POST /api/console/artifacts/send` (local only).
- Tests: `artifacts-git.test.mjs`.

## v0.1.19 (2026-12-17)

### In plain words

- Fixed: picking another project could leave the page stuck on Loading. Switching projects now always loads the new one, and the page fades in so the change is easy to see.
- Security: the threat library opens on one group (Web apps, AI apps, Exploited now) instead of one long list. Press All to see everything; long groups show 30 at first with a Show all button.
- Security: switch between a List and a Cards view. Press High threat, Consider or Safe to see only those.
- Security: Site sharing moved to a button at the top of the tab. It opens a window that says plainly whether sending to your site works.
- Buttons, tabs, chips and cards lift and light up on hover. Windows, toasts and lists ease in. All motion is off for people who ask their computer for less motion.

### Details

- `console.js`: `renderSync` handles no board; `loadBoard` numbers each load so a switch is never ignored. Security and Artifacts render without waiting for the board.
- `console.js`: `SEC_CATS`, `secCat`, the `sec-cat`, `sec-view`, `sec-status`, `sec-more` and `hr-open` actions, and `hrSheet` in place of the bottom panel. A failed send keeps the saved state and shows its reason.
- `console.css`: Security top bar, card grid and segmented toggle; hover and motion rules inside `prefers-reduced-motion: no-preference`.

## v0.1.18 (2026-12-17)

### In plain words

- Fixed: after updating to v0.1.17, the Board could still show "Local notes". The Console keeps a saved list of your projects, and the list saved by the older version still said those projects weren't linked to Linear. The Console now reads each project's Linear link from its files every time, so the saved list can't hide it.

### Details

- `lib/snapshot.mjs`: `linkFor` holds the link lookup, and `relink` re-reads it for a project from a saved `snapshot.json`. `server.mjs` `ensureSnapshot` relinks every project it loads.

## v0.1.17 (2026-12-17)

### In plain words

- Fixed: the Board still showed "Local notes" for projects linked to Linear. Forge now finds the Linear link where your projects actually keep it, the Linear address in `memory/backlog.md` (or CLAUDE.md, AGENTS.md, README.md). It also finds a project whose address holds only its name, like `/project/atelier`.
- Projects with no Linear address say how to add one.

### Details

- `lib/linear.mjs`: `findLinearLink` reads the first `https://linear.app/<team>/project/<slug>` from the project's files when `memory/ops/project.json` has no `linear`. When Linear doesn't take the address as an id, Forge searches by slug id or name, and as a last step lists the workspace's projects and matches them.

## v0.1.16 (2026-12-17)

### In plain words

- The Board now reads Linear live: when you open it, switch projects, every minute, and when you press Refresh. It says "Updated from Linear at 8:04 PM". Moving a card changes it in Linear.
- Forge needs a Linear personal API key for this. Add it in Connections, under Keys (Linear). Until you do, the Board says so in red.
- The Board never shows cards that aren't from Linear without saying so. If Linear can't be reached you get a red banner with the reason, a Retry button, and your last Linear copy with its time. Projects not linked to Linear show their notes, labeled "Local notes, not Linear."
- The Artifacts tab is now a grid of boxes with real previews. Click one for a large view, or open its own page to see it full size and export it. Drop files on the tab to add them, and mark items private.
- New, off unless you turn it on: "Show my security ratings on my hosted Console" in the Security tab. See the Guide article "Security ratings on your hosted Console" for what it sends and how to delete it.
- The footer shows the Console's Forge version, on this computer and on a website copy.

### Details

- New `console/lib/linear.mjs`: loads LINEAR_API_KEY from the environment, the Windows user registry, the PowerShell profile or shell profile files; tries the project UUID and URL slug before a short id like P-NOK-1, which Linear's API doesn't accept. The last good copy of each Board is kept outside any repo (`%LOCALAPPDATA%\Forge\linear-cache` on Windows).
- `snapshot.json` is now only an offline copy, never the Board's main source.
- New routes: `/api/console/artifacts/file` (only files the manifest lists; saved pages run sandboxed), `/api/console/artifacts/upload`, `/api/console/artifacts/private`, `/api/console/hosted-ratings`.
- New `console/lib/hosted-ratings.mjs`. Its setting and secret live in the app settings folder, never in a repo. With it off, nothing is sent.
- New `docs/releasing.md` with the release checklist.

## v0.1.15 (2026-12-16)

### In plain words

- On a Mac, Forge now lives in the menu bar, with the same menu as the Windows tray icon: open the Console, pause background checks, start, stop or restart the Console, quit, and Settings to start Forge when you log in. The icon appears after you update; if it doesn't, open the Forge Console app from Launchpad or Spotlight. It's built on your Mac the first time, which needs Apple's free developer tools; if they're missing, the app works as before.
- On a Linux desktop, "Forge Console" in your apps menu starts a tray icon with the same menu.
- The Console never opens a Terminal window on a Mac or Linux; it always runs in the background.

### Details

- New `scripts/mac/ForgeMenu.swift`, compiled by `forge-mac-app.sh` with swiftc (only when it changed). Every update rebuilds the app and puts the menu bar item up. Settings: `~/Library/Application Support/Forge/tray.json`; log-in item: `~/Library/LaunchAgents/com.forge.menu.plist`.
- New `scripts/linux/forge-tray.py`, `forge-tray.sh` and `forge-linux-app.sh`. Without tray support it starts the Console on its own. Updates refresh it on desktops only, never on servers.
- forge-uninstall removes the menu bar item, the tray icon and their log-in items.

## v0.1.14 (2026-12-16)

### In plain words

- No more terminal windows flashing on Windows. They came from Forge checking for updates in the background; those checks now run hidden.
- Forge has a tray icon on Windows (next to the clock). Click it to open the Console. Right-click it to pause background checks, start, stop or restart the Console, quit Forge, or open Settings to choose whether Forge starts with Windows.
- The Desktop and Start Menu icons now start the tray icon, which starts the Console. If Forge already started with Windows, it now starts the tray icon instead.

### Details

- `windowsHide: true` on every child process the Console, forge-release and forge-open start; a test checks it.
- New `scripts/windows/forge-tray.ps1` and `forge-tray.vbs`. Tray settings live in `%LOCALAPPDATA%\Forge\tray.json`; autostart is the `Forge.lnk` shortcut in the Startup folder.
- New Console routes for the tray: `GET /api/console/status`, `POST /api/console/pause`, `POST /api/console/stop`. While paused there are no update checks and no automatic library sync.
- forge-uninstall closes the tray icon and removes its shortcut.

## v0.1.13 (2026-12-16)

### In plain words

- Your agents now know where artifacts go. When you ask Claude Code or Cursor for a mockup, doc, plan, slides or report, it saves the file in the project's `.forge/artifacts/` folder and adds it to the list, so it shows in the Artifacts tab.
- An empty Artifacts tab now says how to fill it.

### Details

- New rule `45-forge-artifacts.mdc`: when to save an artifact, the manifest format, categories and formats, and private items. Claude Code picks it up through AGENTS.md the next time it starts in a project. Cursor picks it up after `forge-init` runs again in the project.

## v0.1.12 (2026-12-16)

### In plain words

- Security has a Sync library button. It fills the threat library with the OWASP Top 10, the OWASP Top 10 for AI (LLM) apps, and vulnerabilities CISA says are being exploited right now. It also syncs on its own when the Console starts and every 7 days after.
- New threats show a New tag until you rate them. The sync never rates anything for you.
- When a project's Artifacts tab is empty, it now says which folder it looked in, so you can tell if the project points at the wrong copy.

### Details

- New `lib/security-sync.mjs` and `forge-global/security/owasp.json`. KEV entries come from cisa.gov (last 90 days, up to 50). If cisa.gov can't be reached, OWASP is still added and the Console shows the error.
- `POST /api/console/security/sync` (this computer only). `GET /api/console/security` adds `canSync`, `syncing` and `lastSync`.
- `GET /api/console/artifacts` adds `folder` on this computer.
- The Security text no longer mentions NVD or MITRE ATT&CK; those aren't synced.

## v0.1.11 (2026-12-16)

### In plain words

- Projects added on Windows no longer show "docs/console/console.json is not valid JSON." Windows saved that file in a way the Console couldn't read; it now reads it either way, and new projects get a clean file.

### Details

- The Console, the Guide, forge-agents and the orchestrator strip a UTF-8 byte-order mark before reading JSON.
- Windows forge-init writes console.json, memory/ops/project.json and config.json without a byte-order mark.
- A console.json that really is broken now says what's wrong with it.

## v0.1.10 (2026-12-16)

### In plain words

- The Update button shows up much sooner after a new release: within about 15 minutes, or right away when you come back to the Console tab.

### Details

- The Console asks GitHub for new releases every 15 minutes (was 6 hours) and again when the tab comes back into view after 5 minutes away. The server keeps GitHub's answer for 10 minutes (was an hour).

## v0.1.9 (2026-12-16)

### In plain words

- The Console can now run as a copy on your own website and keep itself up to date. Each Forge release exports the Console's files, and the website picks them up.
- On the website, Security is read-only: your threat ratings and findings never leave the computer that runs Forge.

### Details

- **New:** `forge-global/console/export-hosted.mjs <dir>` writes the browser files, `artifacts-schema.mjs` (the manifest checks, no file access) and `hosted.json` (version, Guide articles, Guide content, security statuses) for a website copy.
- **Website mode:** when `/api/console/projects` answers `hosted: true`, the Console shows the website's address under Running on and says Security is read-only there.
- **Styles:** `console.css` no longer carries page-level rules (moved into `index.html`) and uses the page's font variables when it has them, so a website can import it unchanged.

## v0.1.8 (2026-12-16)

### In plain words

- Two new rooms in every project: **Security** and **Artifacts**. They sit right after Changes, and Projects is always last.
- Security keeps a threat library and lets you rate each threat. A threat can only be marked safe when a passing audit is linked to it.
- Artifacts lists the mockups, docs and other files saved in a project's `.forge/artifacts/` folder.
- `forge-update` puts the Forge Console icon back on your Windows desktop and Start Menu if it went missing.

### Details

- **Security:** threat library (threats, vectors, audits) read from `security/library.json` beside your Forge config. Ratings and findings live in each project's `.forge/security/`, which is always gitignored. Forge adds that rule for you, and `forge-init` adds it to new projects. Ratings can only be changed from this computer.
- **Artifacts:** reads `.forge/artifacts/manifest.json`, checks file paths, flags missing previews and private files that git already tracks, and keeps the folder's `.gitignore` and LFS rules in step with the manifest.
- **Tab ids** `security`, `artifacts` and the other Console rooms are reserved, so a project tab can't replace them.
- **Windows:** `forge-update` re-creates the desktop and Start Menu shortcuts on every run, like the Mac app.

## v0.1.7 (2026-12-11)

### In plain words

- The Glossary moved into the Library. The Library now has two views: Articles and Glossary, with every term from A to Z.

### Details

- **Library:** **Articles** and **Glossary** views. The Glossary lists the Guide's terms and every project's own terms A to Z, with a letter bar and an "All projects / This project" filter. Search results for a term jump to it in the Glossary.
- The separate Glossary room is gone. Old links to it open the Library's Glossary.

## v0.1.6 (2026-12-11)

### In plain words

- On a Mac, Forge Console is now an app: find it in Launchpad or by searching for Forge.
- The Console shows your Forge version at the top.
- Updating from the terminal now restarts the Console too, so you see the new version right away.

### Details

- **Mac app:** `Forge Console.app` in `~/Applications`, made by the installer and by your next update. Opening it starts the Console if needed and opens it in your browser. `forge-uninstall` removes it.
- **Version** readout in the Console's top bar.
- **forge-update** asks a running Console to restart after updating (new `/api/console/restart`, local-only).
- **Releases are tagged automatically** when VERSION changes on main, after the tests pass (GitHub Actions). No manual tag step.
- QUICKSTART and the Guide explain how to open the Console again.

## v0.1.5 (2026-12-11)

### In plain words

- The Console now has a Forge Guide: 20 short articles on setting up, how Forge works and AI basics, plus diagrams and a glossary of AI words.
- A new Library room searches everything, the Guide and all your projects, in plain words.
- Setup now walks you through your accounts: it signs you in to GitHub or helps you make an account, and asks about Linear only if you use it.

### Details

- **Forge Guide:** a built-in, read-only project listed first in the Console. Its Checklist ticks itself off as you set up (Forge installed, GitHub signed in, first project added). Flows has 5 diagrams, Features lists what Forge does, and the Glossary has 43 AI and Forge terms. Content lives in `forge-global/guide` and updates with releases.
- **Library:** a room in every project. Browse the Guide's articles by section, read them in the Console, or search the Guide and all your projects with typo and synonym help. Press `/` to search.
- **Accounts:** the setup wizard has an Accounts step for GitHub (sign in, or open the free sign-up page), Linear (optional) and your AI coding tool. On Windows it offers to install the GitHub tool. The walkthrough has a matching "Connect your accounts" step, and QUICKSTART lists the accounts you'll want.
- The Console starts on your own first project; the Forge Guide when you have none yet.

## v0.1.4 (2026-12-11)

### In plain words

- When a new version of Forge is out, the Console shows an Update button with what's new. One click updates Forge and restarts the Console.
- Forge reminds you to replace your API keys every 90 days and walks you through it.

### Details

- **Update button:** the Console checks for a newer release (at most once an hour), shows an **Update to vX** button, and opens the plain-words notes for every release since yours. **Update now** moves Forge to the release and restarts the Console. How it works shows your version and a **Check for updates** button.
- **Key rotation:** Forge records when each key was saved (never the key). After 90 days (`keyRotationDays` in config.json), or for keys saved before dates were kept, the key shows **time to rotate** and the Connections button shows a badge. **Rotate** walks through making a new key, saving it, and deleting the old one. **Remind me in 30 days** snoozes it.
- **CHANGELOG:** every release now has an "In plain words" list, which is what the Update window shows.

## v0.1.3 (2026-12-11)

### In plain words

- You can add API keys from the Console now. Each key says what it's for, and a small window takes the key so it never goes through your browser.

### Details

- **Keys in Connections:** each API key shows what it's for, whether it's set, and whether a tool you turned on needs it. **Get a key** opens the provider's key page. **Add key** opens a small Terminal or PowerShell window that takes the key with typing hidden, so keys never go through the browser. The Console never shows a key's value.
- **Windows:** keys are saved as account settings, so Cursor and Claude Code see them without a PowerShell profile.

## v0.1.2 (2026-12-11)

### In plain words

- Installing on a Mac is faster and finishes properly. It only installs what's missing and no longer upgrades things you already have.
- You can remove Forge with forge-uninstall. Your projects and memories stay.
- Projects that had Forge before show up with a Reconnect button.

### Details

- **Mac / Linux installer:** with `curl | bash`, Homebrew could swallow the rest of the installer, so Forge setup never finished. The installer now reads itself fully before it starts.
- **Mac / Linux installer:** installs only the tools that are missing, and never upgrades ones you already have. Before, it ran a full `brew install` of git, python, node, gh and pipx, which upgraded everything and could build for a long time on Intel Macs.
- **GitHub tool (gh)** is its own optional question.
- **Memory** installs into its own Python environment (`~/.local/share/forge/memory`), so pipx isn't needed.
- **Memory** looks for Python 3.10 or newer (macOS's built-in python3 is too old) and says how to get one, instead of a wall of pip errors.
- **Reconnect:** after a reinstall, folders that already have Forge's files show up under **+ Add project**, On this computer, with a **Reconnect** button.
- **Uninstall:** `forge-uninstall` on Mac, Linux and Windows. Removes Forge's commands, service and shortcuts; moves the install aside; keeps projects, memories and keys.
- **Requirements checked:** the installer now checks for Python 3.10+ and Node.js 18+ (not just that they exist) and offers to install them, on Mac, Linux and Windows. QUICKSTART lists what you need.
- **Mac:** Forge's commands go in the file your login shell reads (`~/.zshrc` on most Macs). Before, they went to `~/.bashrc`, which zsh never reads.

## v0.1.1 (2026-12-11)

### In plain words

- The Console shows you around the first time you open it.
- Add a project from your computer or from GitHub with one button.
- Turn GitHub, Linear and agent tools on and off in Connections.
- On Windows, Forge's rules stay up to date after an update.

### Details

- **Walkthrough:** the Console shows a short tour the first time it opens. Press **?** to see it again.
- **+ Add project:** add a folder from this computer, or copy one of your GitHub repos and add Forge to it, in one click.
- **Connections:** see and change what's linked: GitHub sign-in, Linear, and agent tools (powerful ones ask before turning on).
- **How it works:** what Forge does and what each Console room is for.
- **Chat:** the `forge-projects` skill works in every Claude Code folder. Say "add this to Forge", or ask how to add a project.
- **Windows:** rules and agents are now real links without admin when Developer Mode is on (they were copies). Old copies turn into links on the next forge-init.
- **Windows:** forge-doctor reads your projects folder from config.json, accepts a GitHub sign-in, and treats Brave as optional.

## v0.1.0 (2026-12-10)

### In plain words

- First release. One command sets up Forge, and the Console shows all your projects.

### Details

First public release.

- **Setup:** one command on Mac, Windows or Linux. Gets Git, Python and Node if they're missing (asks first). Two questions: your name and your projects folder. No keys needed.
- **Console:** a local dashboard at `http://127.0.0.1:8771` for all your projects: Overview, Board, Flows, Changes, and a Projects screen to add folders to Forge and open them in Cursor or Claude Code.
- **Any agent:** each project gets an `AGENTS.md` section, `CLAUDE.md`, Claude Code subagents and skills, and MCP servers, so Cursor, Claude Code, Grok Build and other `AGENTS.md` agents share one setup.
- **The Charter:** ten fixed safety rules for every agent. Your own additions live in `001-my-charter.mdc`, which Forge never overwrites.
- **MCP servers:** memory, GitHub and a browser are on. Filesystem, computer-use, SSH, Brave and Linear are opt in (`forge-mcp.mjs enable <name>`).
- **Linear optional:** off by default; `memory/backlog.md` is the board until you turn it on.
- **Updates:** `forge-update` follows tagged releases only.

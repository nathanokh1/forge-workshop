# Changelog

Forge moves in tagged releases. `forge-update` shows what's new and asks before it updates.

## v0.1.0 (2026-12-10)

First public release.

- **Setup:** one command on Mac, Windows or Linux. Gets Git, Python and Node if they're missing (asks first). Two questions: your name and your projects folder. No keys needed.
- **Console:** a local dashboard at `http://127.0.0.1:8771` for all your projects: Overview, Board, Flows, Changes, and a Projects screen to add folders to Forge and open them in Cursor or Claude Code.
- **Any agent:** each project gets an `AGENTS.md` section, `CLAUDE.md`, Claude Code subagents and skills, and MCP servers, so Cursor, Claude Code, Grok Build and other `AGENTS.md` agents share one setup.
- **The Charter:** ten fixed safety rules for every agent. Your own additions live in `001-my-charter.mdc`, which Forge never overwrites.
- **MCP servers:** memory, GitHub and a browser are on. Filesystem, computer-use, SSH, Brave and Linear are opt in (`forge-mcp.mjs enable <name>`).
- **Linear optional:** off by default; `memory/backlog.md` is the board until you turn it on.
- **Updates:** `forge-update` follows tagged releases only.

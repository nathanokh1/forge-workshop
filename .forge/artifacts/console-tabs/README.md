# Console tabs 07 Security and 08 Artifacts

Design handoff for two new Forge Console tabs. Written from a Claude chat on 2026-12-15.

## Files here

| File | What it is |
|---|---|
| `security-tab.png` | Picture of the Security tab mockup |
| `artifacts-tab.png` | Picture of the Artifacts tab mockup |
| `security-tab.dc.html` | Mockup source (Claude Design format: HTML plus a small template language, `sc-for` loops and `{{holes}}`). Use it for exact colors, spacing, copy and the sample data, not as code to ship. |
| `artifacts-tab.dc.html` | Same, for Artifacts |
| `plan-whiteboard.md` | The whiteboard plan, written out as text |
| `manifest.json` | First entries for this folder's manifest, in the format the Artifacts tab will read |

Live versions (Nathan's Claude account): mockup https://claude.ai/artifact/BmAKggGLStophh34ENSdvN, whiteboard https://claude.ai/artifact/M9q5QUUEXvQuUfxV8xPXyn

## Decisions

- Both tabs belong to the Console, not to Forge the project. They show for whatever project the PROJECT dropdown has open, after 06 Changes.
- Match the existing Console look (nathanokh.com/console): black ground, gold accent, numbered mono tab labels, serif project title, gold corner ticks on cards. The mockup approximates it; the live Console's own styles win where they differ.
- Sample data in the mockups (threats, ratings, artifact cards) is made up. Do not ship it.

## 07 Security

Sub-tabs: Threat library, Audits, Runs, Findings.

Threat library:
- A per-project list of threats, attack vectors and audits that apply to the project, with search and filters (All, Threats, Vectors, Audits).
- Each row: name, type tag, short description, source (e.g. OWASP LLM01, MITRE T1195) and a status dot on the right.
- Status: clear = no threat, red = high threat, orange = consideration, green = safe.
- Green only when a passing audit backs it. An agent cannot mark something safe by saying so.
- Clicking a row opens a detail panel: full description, the four status buttons, threat vectors, a success roadmap (checklist of requirements, done or not), Run audit, and who last reviewed it.
- Stat cards on top: tracked, high, consider, safe, when the library last synced.
- The library updates itself on a schedule (weekly is fine) from OWASP (Top 10 and LLM Top 10), CISA Known Exploited Vulnerabilities, NVD and MITRE ATT&CK. New entries arrive unrated for review.

Security agents (from the whiteboard): Red agent attacks a throwaway copy of the project, Findings are recorded with severity and agent comments, Blue agent opens a fix PR, Verifier reruns the test and closes the finding only when it passes.

Guardrails:
- Only test targets the project owns. Use a throwaway copy, never production without explicit opt-in. Allowed targets are listed in the project's Charter.
- Findings stay local: `.forge/security/` is gitignored. forge-workshop is public.

## 08 Artifacts

- Library lives in each project's own repo at `.forge/artifacts/`, with a `manifest.json` index.
- Ways in: drag and drop (Claude exports), Choose files, and agents saving their own outputs. With no project open, ask which project.
- Categories: Mockups, Docs, Whiteboards, Slides, Reports.
- Each card shows a picture of the artifact (a PNG saved when the item comes in), name, category, source, a default format and the other formats it can export to, plus an Export button.
- Default format per category, matching what Claude exports:
  - Mockup (Claude Design): PNG, also PDF
  - Whiteboard: PNG only
  - Doc: Markdown, also PDF and DOCX
  - Slides: PDF, also PPTX
  - Report: Markdown, also PDF
  - Hand-built page: HTML
- Side panel shows the selected item's manifest entry, which agents read it, Open and Mark private.
- Private items stay gitignored. Heavy binaries go to Git LFS.
- MCP endpoint lets any agent (Claude Code, Grok, ChatGPT) list and read the library. Bind it to localhost and scope it to the open project.

## Manifest entry fields

`id, title, category, default, exports, file, preview, source, project, tags, description, private, lfs, added`

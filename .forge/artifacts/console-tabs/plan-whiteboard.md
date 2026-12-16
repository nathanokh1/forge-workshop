# Whiteboard: Forge Console, two proposed additions

Text version of https://claude.ai/artifact/M9q5QUUEXvQuUfxV8xPXyn

## 1. Security testing agents

Loop:
1. Red agent attacks a throwaway copy of the project.
2. Findings are recorded with severity and agent comments.
3. Blue agent opens a fix PR.
4. Verifier reruns the test and closes the finding when it passes.
5. The loop runs again on every change. Verifier audit reports are saved to the artifacts library.

Guardrails:
- Only test targets you own. Use a throwaway copy, never production without opt-in.
- Findings stay local and gitignored, since forge-workshop is public.

Test catalog by project type (proposed, set in the Charter):

| Test | Web app | API | Game |
|---|---|---|---|
| OWASP Top 10, auth | Required | Required | Recommended |
| Authorization, rate limits | Recommended | Required | Optional |
| Secrets, dependency CVEs | Required | Required | Required |
| Save tampering, client trust | n/a | n/a | Required |
| Anti-cheat | n/a | n/a | Optional |

Console sub-tabs: Overview (urgent risks), Runs (history, rerun), Catalog (required / optional), Findings (severity, comments, status). In the later mockup these became Threat library, Audits, Runs, Findings.

## 2. Artifacts library, one per project

Flow:
1. Claude artifacts come in exported or dragged and dropped. Agents also save their own outputs.
2. They land in the project repo at `.forge/artifacts/` with a manifest (type, source, tags, description, private flag).
3. An MCP endpoint, scoped to the open project, lets any agent list and read them.
4. Claude Code, Grok and ChatGPT read through that endpoint.

Notes:
- Drag and drop asks which project it belongs to. Heavy files go to Git LFS; items flagged private stay gitignored.

Claude export formats:

| Artifact | Exports as | Suggested for Forge |
|---|---|---|
| Whiteboard | PNG | PNG |
| Doc | Word, PDF, Markdown | Markdown |
| Slides | PowerPoint, PDF | PDF |
| Design / mockup | PDF, image | PNG + PDF |
| Hand-built page | HTML | HTML |

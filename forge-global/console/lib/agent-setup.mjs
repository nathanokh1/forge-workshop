/**
 * Connect your AI: teach a project's agents (Claude Code, Cursor, Codex, any AGENTS.md
 * reader) to keep the Console's Artifacts and Flows filled in, and give ready-to-paste
 * prompts for the rest (bringing in claude.ai work, chats with no file access).
 *
 * The teaching is a managed block in the project's AGENTS.md (and CLAUDE.md when that
 * file doesn't already load AGENTS.md). Re-running rewrites the block, never duplicates it.
 */

import fs from "node:fs";
import path from "node:path";

const BEGIN = "<!-- forge:console-agents >>> (managed by the Forge Console, edit there) -->";
const END = "<!-- <<< forge:console-agents -->";
export const BLOCK_VERSION = 1;

export function agentBlock() {
  return [
    BEGIN,
    "## Forge Console: artifacts and flows (v" + BLOCK_VERSION + ")",
    "",
    "Keep the Forge Console for this project filled in as you work. Do it without being asked.",
    "",
    "**Artifacts.** When you make or update a mockup, doc, whiteboard, slide deck, report or page for this project, save it in `.forge/artifacts/`:",
    "",
    "1. Put the files in `.forge/artifacts/<id>/` (`<id>`: lowercase letters, digits and dashes). Save an image as PNG. For anything that isn't an image, also save a `preview.png` picture of it when you can.",
    "2. Add or update its entry in `.forge/artifacts/manifest.json` (`{ \"version\": 1, \"project\": \"<project>\", \"items\": [...] }`). Each entry has: `id`, `title`, `category` (mockup, doc, whiteboard, slides, report or page), `default` (its file type), `exports` (file types it can be saved as), `file` and `preview` (paths inside `.forge/artifacts/`, `preview` may be null), `source` (where it was made, like claude-chat, claude-code or cursor), `project`, `tags`, `description`, `private` (true keeps it out of git), `lfs` (true for PDFs and Office files) and `added` (YYYY-MM-DD).",
    "3. Never put secrets, keys or anything from `.forge/security/` in an artifact.",
    "",
    "The Console shows the library right away and sends it to GitHub by itself once the project's library is on GitHub.",
    "",
    "**Flows.** Keep `docs/console/console.json` → `flows.items` describing how this app works: one item per important flow, each `{ \"id\", \"title\", \"text\", \"mermaid\" }`, where `mermaid` is a `flowchart` diagram. Update them when the code changes how a flow works. Keep the rest of the file as it is.",
    END,
  ].join("\n");
}

function replaceBlock(text, block) {
  const re = new RegExp("\\n?" + BEGIN.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\\s\\S]*?" + END.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\n?");
  const kept = String(text || "").replace(re, "\n").replace(/\n+$/, "");
  return (kept ? kept + "\n\n" : "") + block + "\n";
}

function read(file) { try { return fs.readFileSync(file, "utf8"); } catch { return null; } }

/** Which instruction files to write: AGENTS.md always; CLAUDE.md too unless it loads AGENTS.md. */
function targets(root) {
  const out = ["AGENTS.md"];
  const claude = read(path.join(root, "CLAUDE.md"));
  if (claude !== null && !/@AGENTS\.md/.test(claude)) out.push("CLAUDE.md");
  return out;
}

/** Does this project's agent setup teach the Console's artifacts and flows, and which version? */
export function agentSetupState(root) {
  if (!root) return { state: "off", text: "" };
  const files = targets(root);
  const have = files.filter((f) => (read(path.join(root, f)) || "").includes(BEGIN));
  const current = have.filter((f) => (read(path.join(root, f)) || "").includes("(v" + BLOCK_VERSION + ")"));
  if (current.length === files.length) return { state: "ok", files, text: "Your agents save artifacts and keep flows up to date by themselves (" + files.join(" and ") + ")." };
  if (have.length) return { state: "warn", files, text: "Your agents' instructions are out of date. Update them." };
  return { state: "warn", files, text: "Your agents don't know about the Console yet, so new work doesn't show up here by itself." };
}

/** Write or refresh the managed block. Returns the files written. */
export function writeAgentSetup(root) {
  if (!root || !fs.existsSync(root)) throw new Error("The project folder isn't on this computer.");
  const files = targets(root);
  for (const f of files) {
    const file = path.join(root, f);
    const before = read(file);
    fs.writeFileSync(file, replaceBlock(before === null ? "# Agent instructions\n" : before, agentBlock()));
  }
  return files;
}

/** Ready-to-paste prompts for one project. */
export function agentPrompts(name) {
  const n = String(name || "this project");
  return [
    {
      id: "import",
      title: "Bring in your claude.ai work",
      where: "Paste into Claude Code, opened in this project's folder.",
      text: "Find my claude.ai artifacts and designs for " + n + " (use the claude-artifacts connector: list my artifacts and search for \"" + n + "\"). For each one that belongs to " + n + " and isn't already in .forge/artifacts/manifest.json, save it into .forge/artifacts/ the way AGENTS.md describes: the file itself, a PNG preview, and a manifest entry with source \"claude-chat\". Show me the list before you save, then save them all.",
    },
    {
      id: "flows",
      title: "Draw this project's flows",
      where: "Paste into Claude Code, Cursor or Codex, opened in this project's folder.",
      text: "Read this project's code and write its main flows into docs/console/console.json under flows.items: one item per important flow (sign-in, the main loop, saving, syncing and so on), each with id, title, a one-line text and a mermaid flowchart. Replace the starter flow. Keep the rest of the file as it is.",
    },
    {
      id: "chat",
      title: "For a claude.ai or ChatGPT project (no file access)",
      where: "Paste into the project's instructions in claude.ai or ChatGPT.",
      text: "This work belongs to " + n + ". Whenever you finish a mockup, doc, whiteboard, slide deck or report, also give it to me as a file I can download: an image as PNG, a doc as Markdown, slides as PDF. Name the file after its title, and add one line saying what it is. I'll drop it into the Forge Console's Artifacts tab for " + n + ".",
    },
  ];
}

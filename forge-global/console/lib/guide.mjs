/**
 * The Forge Guide: a built-in, read-only project that ships with Forge.
 * Content lives in forge-global/guide (console.json + articles/*.md) and updates with releases.
 * Its board is a getting-started checklist worked out from this computer's setup.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

export const GUIDE_ID = "forge-guide";
const GUIDE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "guide");

function readJson(f) { try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, "")); } catch { return null; } }

/** Articles: guide/articles/*.md with a small frontmatter block. */
export function loadArticles(dir = path.join(GUIDE_DIR, "articles")) {
  let files = [];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith(".md")).sort(); } catch { return []; }
  return files.map((f) => {
    const raw = fs.readFileSync(path.join(dir, f), "utf8").replace(/\r\n/g, "\n");
    const m = raw.match(/^---\n([\s\S]*?)\n---\n?/);
    const meta = {};
    if (m) for (const line of m[1].split("\n")) { const i = line.indexOf(":"); if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim(); }
    return {
      id: f.replace(/^\d+-/, "").replace(/\.md$/, ""),
      title: meta.title || f,
      section: meta.section || "More",
      summary: meta.summary || "",
      minutes: Number(meta.minutes) || 2,
      body: m ? raw.slice(m[0].length).trim() : raw.trim(),
    };
  });
}

export function guideContent() {
  return readJson(path.join(GUIDE_DIR, "console.json"));
}

const STATUSES = [
  { id: "g-todo", name: "Todo", type: "unstarted" },
  { id: "g-prog", name: "In Progress", type: "started" },
  { id: "g-done", name: "Done", type: "completed" },
];

/** The getting-started checklist, ticked from what's actually set up. `st` is setupState(). */
export function guideBoard(st = {}, projectCount = 0) {
  const ms = [
    { id: "g-m1", name: "1: Set up" },
    { id: "g-m2", name: "2: First project" },
    { id: "g-m3", name: "3: Learn" },
  ];
  const card = (n, title, done, m, description, optional) => {
    const s = STATUSES[done ? 2 : 0];
    return { id: "GUIDE-" + n, uuid: "guide-" + n, title, status: s.name, statusId: s.id, statusType: s.type,
      milestone: m.name, milestoneId: m.id, labels: optional ? ["Optional"] : [], updatedAt: "", description, url: "" };
  };
  const gh = st.github || {};
  const issues = [
    card(1, "Install Forge", true, ms[0], "Done. You're looking at the Console."),
    card(2, "Sign in to GitHub", !!gh.signedIn, ms[0], "Connections, then Sign in. Lets agents open pull requests and lets you add projects from GitHub. Read: Connect GitHub."),
    card(3, "Connect Linear", !!(st.linear && st.linear.enabled), ms[0], "Only if you already use Linear. Connections, then Turn on. Read: Connect Linear.", true),
    card(4, "Add your first project", projectCount > 0, ms[1], "+ Add project, then pick a folder or a GitHub repo. Read: Add your first project."),
    card(5, "Open it in Cursor or Claude Code", false, ms[1], "Ask the agent \"What's the first rule of your Charter?\" to see Forge is on."),
    card(6, "Read: How Forge works", false, ms[2], "Library, then How Forge works. Five short reads."),
    card(7, "Read: What a coding agent is", false, ms[2], "Library, then Learn AI."),
  ];
  return {
    boardSource: "guide",
    project: { id: GUIDE_ID, name: "Forge Guide", url: "", color: "#c49e44", description: "Learn Forge and AI coding. Read-only; updates with Forge." },
    statuses: STATUSES, labels: [{ id: "g-opt", name: "Optional", color: "#85b7eb" }],
    milestones: ms, issues, canceled: null, linearAt: null,
    content: guideContent(), contentNote: "", repo: null,
  };
}

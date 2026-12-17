/**
 * Build a multi-project Console snapshot from the user's Forge config
 * and each project's docs/console/console.json + board source.
 *
 * Board source:
 *   - linear when memory/ops/project.json links the project to Linear. If Linear can't be
 *     reached, the last good Linear copy with linearError set (never backlog.md).
 *   - local (memory/backlog.md, read-only, "Local notes, not Linear") only for projects
 *     that aren't linked.
 *
 * Never writes secrets. Treat paths and file contents as untrusted input.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { createHash } from "crypto";
import { fileURLToPath } from "url";
import { fetchBoard, findLinearLink, isLinked, readLastGood, saveLastGood } from "./linear.mjs";

const LOCAL_STATUSES = [
  { id: "local-backlog", name: "Backlog", type: "backlog", color: "#6e6e78" },
  { id: "local-todo", name: "Todo", type: "unstarted", color: "#85b7eb" },
  { id: "local-progress", name: "In Progress", type: "started", color: "#c49e44" },
  { id: "local-review", name: "In Review", type: "started", color: "#ed93b1" },
  { id: "local-done", name: "Done", type: "completed", color: "#97c459" },
];

const STATUS_ALIASES = {
  backlog: "Backlog",
  todo: "Todo",
  "to-do": "Todo",
  "in-progress": "In Progress",
  "in progress": "In Progress",
  "in-review": "In Review",
  "in review": "In Review",
  review: "In Review",
  done: "Done",
  blocked: "Backlog",
  hold: "Backlog",
};

export function readJson(file, fallback = null) {
  try {
    const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function findForgeConfig(env = process.env, home = os.homedir()) {
  // FORGE_CONFIG (tests, custom setups), then the install Forge is running from, then ~/.forge.
  const candidates = [
    env.FORGE_CONFIG,
    env.FORGE_DIR && path.join(env.FORGE_DIR, "config.json"),
    path.join(path.dirname(path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))))), "config.json"),
    path.join(home, ".forge", "config.json"),
  ].filter(Boolean);
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      return { path: file, data: readJson(file, {}) || {} };
    }
  }
  return { path: candidates[0], data: {} };
}

function stableId(seed) {
  return createHash("sha1").update(String(seed)).digest("hex").slice(0, 12);
}

function slugId(name, projectPath) {
  const base = String(name || path.basename(projectPath || "project"))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return base || `project-${stableId(projectPath)}`;
}

function safeResolve(p) {
  if (!p || typeof p !== "string") return null;
  try {
    const resolved = path.resolve(p);
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) return null;
    return resolved;
  } catch {
    return null;
  }
}

/**
 * Which Linear project a Forge project uses: memory/ops/project.json "linear"; else the
 * Console's project list; else the first Linear project address in the project's backlog
 * or agent instructions. Read from the project's files each time, so a link added later
 * (or a Console update that reads links from more places) shows up without a rebuild.
 */
export function linkFor(projectPath, entry = {}, pj = null, name = "") {
  if (!pj) pj = readJson(path.join(projectPath, "memory", "ops", "project.json"), {}) || {};
  // Turned off on purpose (Project settings, Unlink): don't look anywhere else.
  if (pj.linear && pj.linear.off === true) return { off: true };
  let linear = isLinked(pj.linear) ? pj.linear : isLinked(entry.linear) ? entry.linear : null;
  if (!linear) {
    const link = findLinearLink(projectPath) || (/linear\.app\/[^/]+\/project\//.test(String(entry.url || "")) ? { projectUrl: entry.url, from: "config" } : null);
    linear = link ? { projectUrl: link.projectUrl, linkedFrom: link.from } : {};
  }
  if (isLinked(linear)) linear = { ...linear, name: linear.name || String(name || entry.name || path.basename(projectPath)) };
  return linear;
}

/**
 * A project from a saved snapshot, with its Linear link read again from its files.
 * snapshot.json can be older than the Console reading it.
 */
export function relink(entry) {
  if (!entry || !entry.path) return entry;
  try {
    if (!fs.statSync(entry.path).isDirectory()) return entry;
  } catch {
    return entry;
  }
  // Only the project's own files count here, not the link the old snapshot saved.
  const linear = linkFor(entry.path, {}, null, entry.name);
  if (linear.off) return { ...entry, linear };
  if (!isLinked(linear)) return isLinked(entry.linear) ? entry : { ...entry, linear: {} };
  return { ...entry, linear, url: entry.url && !/linear\.app/.test(entry.url) ? entry.url : linear.projectUrl || entry.url || "" };
}

/**
 * Discover Forge projects from config.projects and an optional projects folder.
 */
export function discoverProjects(config = {}, env = process.env) {
  const found = new Map();

  const add = (entry) => {
    const projectPath = safeResolve(entry.path || entry.root || "");
    if (!projectPath) return;
    const ops = path.join(projectPath, "memory", "ops", "project.json");
    const pj = readJson(ops, {}) || {};
    const name = entry.name || pj.name || path.basename(projectPath);
    const id = entry.id || pj.linear?.projectId || slugId(name, projectPath);
    if (found.has(projectPath)) return;
    const linear = linkFor(projectPath, entry, pj, name);
    found.set(projectPath, {
      id: String(id),
      name: String(name),
      path: projectPath,
      linear,
      color: entry.color || "",
      url: linear.projectUrl || entry.url || "",
    });
  };

  const listed = Array.isArray(config.projects) ? config.projects : [];
  for (const entry of listed) {
    if (entry && typeof entry === "object") add(entry);
  }

  const projectsPath =
    safeResolve(config.projectsPath) ||
    safeResolve(env.YOUR_PROJECTS_PATH) ||
    null;
  if (projectsPath) {
    let kids = [];
    try {
      kids = fs.readdirSync(projectsPath, { withFileTypes: true });
    } catch {
      kids = [];
    }
    for (const ent of kids) {
      if (!ent.isDirectory()) continue;
      if (ent.name.startsWith(".")) continue;
      const root = path.join(projectsPath, ent.name);
      if (fs.existsSync(path.join(root, "memory", "ops", "project.json"))) {
        add({ path: root, name: ent.name });
      }
    }
  }

  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function statusByName(name) {
  return LOCAL_STATUSES.find((s) => s.name === name) || LOCAL_STATUSES[0];
}

function normalizeStatus(raw) {
  const key = String(raw || "backlog").trim().toLowerCase();
  return STATUS_ALIASES[key] || "Backlog";
}

/**
 * Parse memory/backlog.md into read-only board issues.
 * Supports bullet lists and simple markdown tables with a Status column.
 */
export function parseBacklogMarkdown(text, projectId) {
  const issues = [];
  if (!text || typeof text !== "string") return issues;
  const lines = text.split(/\r?\n/);

  let tableHeaders = null;
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("Related:")) continue;

    if (trimmed.startsWith("|") && trimmed.includes("|")) {
      const cells = trimmed
        .split("|")
        .map((c) => c.trim())
        .filter((c, i, arr) => !(i === 0 && c === "") && !(i === arr.length - 1 && c === ""));
      if (cells.every((c) => /^[-:]+$/.test(c))) continue;
      if (!tableHeaders) {
        tableHeaders = cells.map((c) => c.toLowerCase());
        continue;
      }
      const row = {};
      tableHeaders.forEach((h, i) => {
        row[h] = cells[i] || "";
      });
      const title =
        row["feature / task"] ||
        row.feature ||
        row.task ||
        row.title ||
        row.item ||
        cells.find((c) => c && c !== "_(fill during planning)_") ||
        "";
      if (!title || title.startsWith("_(") || title === "Priority") continue;
      const statusName = normalizeStatus(row.status || "todo");
      const st = statusByName(statusName);
      const idSeed = `${projectId}:${title}:${statusName}`;
      issues.push({
        uuid: `local-${stableId(idSeed)}`,
        id: `LOC-${issues.length + 1}`,
        title: title.slice(0, 250),
        url: "",
        updatedAt: "",
        description: row.notes || "",
        priority: row.priority || "",
        status: st.name,
        statusId: st.id,
        statusType: st.type,
        labels: [],
        milestone: "",
        milestoneId: "",
        assignee: "",
      });
      continue;
    }

    tableHeaders = null;
    const bullet = trimmed.match(/^[-*]\s+(.+)/);
    if (bullet) {
      const title = bullet[1].replace(/\*\*/g, "").trim();
      if (!title || title.length < 2) continue;
      const st = statusByName("Backlog");
      const idSeed = `${projectId}:bullet:${title}`;
      issues.push({
        uuid: `local-${stableId(idSeed)}`,
        id: `LOC-${issues.length + 1}`,
        title: title.slice(0, 250),
        url: "",
        updatedAt: "",
        description: "",
        priority: "",
        status: st.name,
        statusId: st.id,
        statusType: st.type,
        labels: [],
        milestone: "",
        milestoneId: "",
        assignee: "",
      });
    }
  }
  return issues;
}

export function loadContent(projectPath) {
  const file = path.join(projectPath, "docs", "console", "console.json");
  if (!fs.existsSync(file)) {
    return {
      content: null,
      contentNote: "This project has no docs/console/console.json yet. Run forge-init to add a starter.",
    };
  }
  try {
    // Windows PowerShell writes JSON with a byte-order mark; strip it.
    const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    if (raw.length > 1_500_000) {
      return { content: null, contentNote: "docs/console/console.json is too large." };
    }
    return { content: JSON.parse(raw), contentNote: "" };
  } catch (e) {
    return { content: null, contentNote: "docs/console/console.json is not valid JSON" + (e && e.message ? ": " + e.message : ".") };
  }
}

/**
 * A linked project's board from Linear, or, when Linear can't be reached, the last good
 * Linear copy marked with why (linearError). Never memory/backlog.md.
 */
export async function linearOrStale(project, opts = {}) {
  try {
    const board = await fetchBoard(project.linear, opts);
    saveLastGood(project.id, board, opts.cacheDir);
    return board;
  } catch (e) {
    const linearError = { reason: e.reason || "network", message: e.message || "Couldn't reach Linear." };
    const last = readLastGood(project.id, opts.cacheDir);
    if (last) return { ...last, boardSource: "linear", stale: true, linearError };
    return {
      boardSource: "linear", stale: true, linearError,
      project: { id: project.id, name: project.name, url: project.url || "", color: project.color || "", description: "" },
      statuses: [], labels: [], milestones: [], issues: [], canceled: null, linearAt: null,
    };
  }
}

function localBoard(project) {
  const backlogPath = path.join(project.path, "memory", "backlog.md");
  let text = "";
  try {
    if (fs.existsSync(backlogPath)) text = fs.readFileSync(backlogPath, "utf8");
  } catch {
    text = "";
  }
  const issues = parseBacklogMarkdown(text, project.id);
  return {
    boardSource: "local",
    project: {
      id: project.id,
      name: project.name,
      url: project.url || "",
      color: project.color || "",
      description: "",
    },
    statuses: LOCAL_STATUSES,
    labels: [],
    milestones: [],
    issues,
    canceled: null,
    linearAt: null,
  };
}

export async function buildProjectBoard(project, opts = {}) {
  const { content, contentNote } = loadContent(project.path);
  // Linked to Linear: Linear or its last good copy, clearly marked. Not linked: local notes.
  const board = isLinked(project.linear) ? await linearOrStale(project, opts) : localBoard(project);
  return {
    id: project.id,
    name: project.name,
    url: board.project.url || project.url || "",
    color: board.project.color || project.color || "",
    path: project.path,
    boardSource: board.boardSource,
    linearUrl: project.linear?.projectUrl || board.project.url || "",
    project: board.project,
    statuses: board.statuses,
    labels: board.labels,
    milestones: board.milestones,
    issues: board.issues,
    canceled: board.canceled,
    linearAt: board.linearAt,
    teamId: board.teamId || "",
    stale: !!board.stale,
    linearError: board.linearError || null,
    linear: project.linear || {},
    content,
    contentNote,
  };
}

/**
 * Build the full snapshot object (does not write disk).
 */
export async function buildSnapshot({ config, env = process.env, projects } = {}) {
  const cfg = config || findForgeConfig(env).data || {};
  const list = projects || discoverProjects(cfg, env);
  const boards = [];
  for (const project of list) {
    boards.push(await buildProjectBoard(project));
  }
  return {
    generatedAt: new Date().toISOString(),
    host: { runningOn: "This computer" },
    projects: boards,
  };
}

export function defaultSnapshotPath(consoleRoot) {
  return path.join(consoleRoot, "snapshot.json");
}

export function writeSnapshot(snapshot, outFile) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(snapshot, null, 2) + "\n", "utf8");
  return outFile;
}

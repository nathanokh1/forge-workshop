/**
 * Build a multi-project Console snapshot from the user's Forge config
 * and each project's docs/console/console.json + board source.
 *
 * Board source:
 *   - linear when the project is linked and LINEAR_API_KEY is set
 *   - local (memory/backlog.md, read-only) otherwise
 *
 * Never writes secrets. Treat paths and file contents as untrusted input.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { createHash } from "crypto";
import { fileURLToPath } from "url";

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
    found.set(projectPath, {
      id: String(id),
      name: String(name),
      path: projectPath,
      linear: pj.linear || {},
      color: entry.color || "",
      url: pj.linear?.projectUrl || entry.url || "",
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

async function linearBoard(project) {
  const key = (process.env.LINEAR_API_KEY || "").trim();
  const projectId = project.linear?.projectId || project.linear?.projectUuid;
  if (!key || !projectId) return null;

  const query = `query($id: String!) {
    project(id: $id) {
      id name url color description
      projectMilestones(first: 50) { nodes { id name sortOrder description } }
      issues(first: 100) {
        nodes {
          id identifier title url updatedAt description priorityLabel
          state { id name type }
          labels { nodes { id name } }
          projectMilestone { id name }
          assignee { name }
        }
      }
    }
  }`;

  try {
    const res = await fetch("https://api.linear.app/graphql", {
      method: "POST",
      headers: { Authorization: key, "Content-Type": "application/json" },
      body: JSON.stringify({ query, variables: { id: projectId } }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const node = json.data?.project;
    if (!node) return null;

    const HIDDEN = new Set(["canceled", "duplicate", "triage"]);
    const statusesSeen = new Map();
    const labelsSeen = new Map();
    const issues = [];
    for (const issue of node.issues?.nodes || []) {
      if (HIDDEN.has(issue.state?.type)) continue;
      if (issue.state) {
        statusesSeen.set(issue.state.id, {
          id: issue.state.id,
          name: issue.state.name,
          type: issue.state.type,
          color: "",
        });
      }
      for (const label of issue.labels?.nodes || []) {
        labelsSeen.set(label.id, { id: label.id, name: label.name, color: "" });
      }
      issues.push({
        uuid: issue.id,
        id: issue.identifier,
        title: issue.title,
        url: issue.url,
        updatedAt: issue.updatedAt,
        description: (issue.description || "").slice(0, 4000),
        priority: issue.priorityLabel || "",
        status: issue.state?.name || "Backlog",
        statusId: issue.state?.id || "",
        statusType: issue.state?.type || "backlog",
        labels: (issue.labels?.nodes || []).map((l) => l.name),
        milestone: issue.projectMilestone?.name || "",
        milestoneId: issue.projectMilestone?.id || "",
        assignee: issue.assignee?.name || "",
      });
    }

    return {
      boardSource: "linear",
      project: {
        id: node.id,
        name: node.name,
        url: node.url,
        color: node.color || "",
        description: node.description || "",
      },
      statuses: [...statusesSeen.values()],
      labels: [...labelsSeen.values()],
      milestones: (node.projectMilestones?.nodes || [])
        .slice()
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((m) => ({ id: m.id, name: m.name, description: m.description || "" })),
      issues,
      canceled: null,
      linearAt: Date.now(),
    };
  } catch {
    return null;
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

export async function buildProjectBoard(project) {
  const { content, contentNote } = loadContent(project.path);
  const live = await linearBoard(project);
  const board = live || localBoard(project);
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

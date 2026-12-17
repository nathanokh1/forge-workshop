/**
 * Linear for the local Console: read a project's board live, move, edit and create cards.
 *
 * The key (LINEAR_API_KEY) comes from the Console's environment, or from where Forge's key
 * setup saves it (Windows: the user environment in the registry; Mac and Linux: the shell
 * profile), so a key added after the Console started works without a restart. It is held
 * in memory only, never written anywhere.
 *
 * When Linear can't be reached, callers get a LinearError with a plain reason. The last
 * good copy of each board is kept in this computer's cache folder (never in a repo) so the
 * Board can show it, clearly marked, instead of anything that isn't from Linear.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { createHash } from "crypto";
import { spawnSync } from "child_process";

// FORGE_LINEAR_API points tests at a stand-in Linear.
const api = () => process.env.FORGE_LINEAR_API || "https://api.linear.app/graphql";
const HIDDEN = new Set(["canceled", "duplicate", "triage"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (v) => typeof v === "string" && UUID.test(v);

export class LinearError extends Error {
  /** reason: no-key | auth | not-found | network | refused */
  constructor(reason, message) { super(message); this.reason = reason; }
}

/* ---------- the key ---------- */

function clean(v) {
  let s = String(v || "").replace(/\r/g, "").trim();
  if (s.length >= 2 && ((s[0] === '"' && s.endsWith('"')) || (s[0] === "'" && s.endsWith("'")))) s = s.slice(1, -1).trim();
  return s.replace(/^bearer\s+/i, "").trim();
}

/** The Linear key and where it came from, or { key: "" }. Never logged, never written. */
export function linearKey(env = process.env, platform = process.platform, home = os.homedir()) {
  if (clean(env.LINEAR_API_KEY)) return { key: clean(env.LINEAR_API_KEY), source: "environment" };
  if (platform === "win32") {
    const r = spawnSync("reg", ["query", "HKCU\\Environment", "/v", "LINEAR_API_KEY"], { encoding: "utf8", windowsHide: true, timeout: 5000 });
    const m = /LINEAR_API_KEY\s+REG_\w+\s+(\S+)/.exec(r.stdout || "");
    if (r.status === 0 && m && clean(m[1])) return { key: clean(m[1]), source: "windows" };
    // Older Forge setups put keys in the PowerShell profile instead.
    const docs = path.join(env.USERPROFILE || home, "Documents");
    for (const f of [path.join(docs, "WindowsPowerShell", "Microsoft.PowerShell_profile.ps1"), path.join(docs, "PowerShell", "Microsoft.PowerShell_profile.ps1")]) {
      let text = "";
      try { text = fs.readFileSync(f, "utf8"); } catch { continue; }
      const p = /^\s*\$env:LINEAR_API_KEY\s*=\s*(['"])([^'"]+)\1/m.exec(text);
      if (p && clean(p[2])) return { key: clean(p[2]), source: "powershell-profile" };
    }
    return { key: "" };
  }
  for (const f of [".zshrc", ".bashrc", ".bash_profile", ".profile", ".zprofile"]) {
    let text = "";
    try { text = fs.readFileSync(path.join(home, f), "utf8"); } catch { continue; }
    const m = /^\s*export\s+LINEAR_API_KEY=(.+)$/m.exec(text);
    if (m && clean(m[1]) && !clean(m[1]).includes("$")) return { key: clean(m[1]), source: f };
  }
  return { key: "" };
}

/* ---------- which project ---------- */

/** True when memory/ops/project.json links the project to Linear. */
export function isLinked(linear) {
  return !!(linear && (linear.projectUuid || linear.projectId || linear.projectUrl || linear.projectSlug));
}

/**
 * The ids to try, best first: the project's UUID, then the slug from its Linear URL
 * (forge-1f09f9a031ff), then whatever projectId holds. A short id like "P-NOK-1" is not
 * something Linear's API accepts, which is why it goes last.
 */
export function projectRefs(linear = {}) {
  const out = [];
  const add = (v) => { v = String(v || "").trim(); if (v && !out.includes(v)) out.push(v); };
  add(linear.projectUuid);
  if (isUuid(linear.projectId)) add(linear.projectId);
  add(linear.projectSlug);
  const m = /\/project\/([^/?#]+)/.exec(String(linear.projectUrl || ""));
  if (m) add(decodeURIComponent(m[1]));
  add(linear.projectId);
  return out;
}

/** The first Linear project address in text, like https://linear.app/team/project/atelier-1a2b3c. */
export function linearUrlIn(text) {
  const m = /https:\/\/linear\.app\/[A-Za-z0-9_-]+\/project\/[A-Za-z0-9_%.-]+/.exec(String(text || ""));
  return m ? m[0] : "";
}

/**
 * Where a project says which Linear project it uses. Most Forge projects never wrote
 * memory/ops/project.json "linear"; they name the board in memory/backlog.md or their
 * agent instructions. The first Linear project address found wins.
 */
export const LINK_FILES = [path.join("memory", "backlog.md"), "CLAUDE.md", "AGENTS.md", path.join("memory", "ops", "OPS.md"), "README.md"];
export function findLinearLink(projectRoot) {
  for (const f of LINK_FILES) {
    let text = "";
    try { text = fs.readFileSync(path.join(projectRoot, f), "utf8"); } catch { continue; }
    const url = linearUrlIn(text);
    if (url) return { projectUrl: url, from: f.split(path.sep).join("/") };
  }
  return null;
}

/* ---------- talking to Linear ---------- */

async function gql(key, query, variables, fetchImpl) {
  const attempt = async (auth) => {
    let res;
    try {
      res = await fetchImpl(api(), { method: "POST", headers: { Authorization: auth, "Content-Type": "application/json" }, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(20000) });
    } catch (e) {
      throw new LinearError("network", "Couldn't reach Linear (" + ((e && e.cause && e.cause.code) || (e && e.name === "TimeoutError" ? "timed out" : e && e.message) || "network error") + ").");
    }
    const json = await res.json().catch(() => null);
    return { res, json };
  };
  let { res, json } = await attempt(key);
  const authFail = (r, j) => r.status === 401 || (j && (j.errors || []).some((e) => /auth|api key/i.test(e.message || "") || (e.extensions && e.extensions.code === "AUTHENTICATION_ERROR")));
  if (authFail(res, json)) ({ res, json } = await attempt("Bearer " + key));
  if (authFail(res, json)) throw new LinearError("auth", "Linear refused the key. It may be wrong, expired or revoked.");
  if (!res.ok || !json || (json.errors && json.errors.length && !json.data)) {
    const msg = ((json && json.errors) || []).map((e) => e.message).filter(Boolean).join(" ").replace(/lin_api_[A-Za-z0-9_]+/g, "[key]").slice(0, 200);
    throw new LinearError("refused", "Linear answered with an error" + (msg ? ": " + msg : " (" + res.status + ")."));
  }
  return json.data;
}

const PROJECT_Q = `query($id: String!) {
  project(id: $id) {
    id name url color description slugId
    teams(first: 5) { nodes { id key } }
    projectMilestones(first: 50) { nodes { id name sortOrder description } }
  }
}`;
const PROJECT_FIELDS = `id name url color description slugId
    teams(first: 5) { nodes { id key } }
    projectMilestones(first: 50) { nodes { id name sortOrder description } }`;
// When the address holds no id Linear's project(id:) accepts, find it by its short
// slug id or by name, the way the website does.
const PROJECT_SEARCH_Q = `query($slug: String!, $name: String!) {
  projects(first: 10, filter: { or: [{ slugId: { eq: $slug } }, { name: { eqIgnoreCase: $name } }] }) { nodes { ${PROJECT_FIELDS} } }
}`;
const PROJECT_LIST_Q = `query($after: String) {
  projects(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { ${PROJECT_FIELDS} } }
}`;
const TEAM_Q = `query($id: String!) {
  team(id: $id) {
    id key
    states(first: 50) { nodes { id name type position color } }
    labels(first: 100) { nodes { id name color } }
  }
}`;
const ISSUES_Q = `query($id: ID!, $after: String) {
  issues(first: 100, after: $after, filter: { project: { id: { eq: $id } } }) {
    nodes {
      id identifier title url updatedAt description priorityLabel
      state { id name type }
      labels { nodes { id name } }
      projectMilestone { id name }
      assignee { name }
    }
    pageInfo { hasNextPage endCursor }
  }
}`;

function needKey(env) {
  const { key } = linearKey(env);
  if (!key) throw new LinearError("no-key", "No Linear key on this computer. Add one in Connections, under Keys (LINEAR_API_KEY).");
  return key;
}

/** Find the project, trying each id in turn. */
async function findProject(key, linear, fetchImpl) {
  const refs = projectRefs(linear);
  if (!refs.length && !linear.name) throw new LinearError("not-found", "This project isn't linked to a Linear project.");
  for (const ref of refs) {
    let data;
    try { data = await gql(key, PROJECT_Q, { id: ref }, fetchImpl); }
    catch (e) { if (e.reason === "refused") continue; throw e; }
    if (data && data.project) return data.project;
  }
  // An address like /project/forge-1f09f9a031ff ends in the slug id; /project/atelier
  // is just a name. Search by both, plus the project's own name.
  const slugs = refs.filter((r) => !isUuid(r)).map((r) => r.replace(/^.*-([0-9a-f]{8,})$/i, "$1"));
  const names = [...new Set([linear.name, ...refs.filter((r) => !isUuid(r)).map((r) => r.replace(/-[0-9a-f]{8,}$/i, "").replace(/-/g, " "))].filter(Boolean).map(String))];
  for (const name of names.length ? names : [""]) {
    let data;
    try { data = await gql(key, PROJECT_SEARCH_Q, { slug: slugs[0] || "-", name: name || "-" }, fetchImpl); }
    catch (e) { if (e.reason === "refused") continue; throw e; }
    const nodes = (data && data.projects && data.projects.nodes) || [];
    const hit = nodes.find((n) => slugs.includes(n.slugId)) || nodes.find((n) => n.name.toLowerCase() === name.toLowerCase()) || nodes[0];
    if (hit) return hit;
  }
  // Last try: list the workspace's projects and match here.
  let after = null;
  for (let page = 0; page < 5; page++) {
    let data;
    try { data = await gql(key, PROJECT_LIST_Q, { after }, fetchImpl); } catch (e) { if (e.reason === "refused") break; throw e; }
    const nodes = (data && data.projects && data.projects.nodes) || [];
    const hit = nodes.find((n) => slugs.includes(n.slugId)) || nodes.find((n) => names.some((nm) => nm.toLowerCase() === String(n.name).toLowerCase()));
    if (hit) return hit;
    if (!data.projects.pageInfo || !data.projects.pageInfo.hasNextPage) break;
    after = data.projects.pageInfo.endCursor;
  }
  throw new LinearError("not-found", "Linear has no project matching " + refs.concat(names).join(" or ") + ". Check the Linear project link in memory/backlog.md.");
}

/** The whole board for one linked project, straight from Linear. */
export async function fetchBoard(linear, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const key = needKey(env);
  const p = await findProject(key, linear, fetchImpl);
  const team = (p.teams && p.teams.nodes && p.teams.nodes[0]) || null;
  const t = team ? (await gql(key, TEAM_Q, { id: team.id }, fetchImpl)).team : null;
  const raw = [];
  let after = null;
  for (let page = 0; page < 5; page++) {
    const d = await gql(key, ISSUES_Q, { id: p.id, after }, fetchImpl);
    raw.push(...d.issues.nodes);
    if (!d.issues.pageInfo.hasNextPage) break;
    after = d.issues.pageInfo.endCursor;
  }
  const states = t ? t.states.nodes : [];
  const seen = new Map();
  for (const i of raw) if (i.state) seen.set(i.state.id, i.state);
  const statuses = (states.length ? states : [...seen.values()])
    .filter((s) => !HIDDEN.has(s.type))
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((s) => ({ id: s.id, name: s.name, type: s.type, color: s.color || "" }));
  return {
    boardSource: "linear",
    project: { id: p.id, name: p.name, url: p.url, color: p.color || "", description: p.description || "" },
    teamId: t ? t.id : "",
    statuses,
    canceled: (states.find((s) => s.type === "canceled") || {}).id || null,
    labels: t ? t.labels.nodes.map((l) => ({ id: l.id, name: l.name, color: l.color || "" })) : [],
    milestones: (p.projectMilestones.nodes || []).slice().sort((a, b) => a.sortOrder - b.sortOrder)
      .map((m) => ({ id: m.id, name: m.name, description: m.description || "" })),
    issues: raw.filter((i) => !HIDDEN.has(i.state && i.state.type)).map((i) => ({
      uuid: i.id, id: i.identifier, title: i.title, url: i.url, updatedAt: i.updatedAt,
      description: (i.description || "").slice(0, 4000), priority: i.priorityLabel || "",
      status: (i.state && i.state.name) || "Backlog", statusId: (i.state && i.state.id) || "", statusType: (i.state && i.state.type) || "backlog",
      labels: (i.labels && i.labels.nodes || []).map((l) => l.name),
      milestone: (i.projectMilestone && i.projectMilestone.name) || "", milestoneId: (i.projectMilestone && i.projectMilestone.id) || "",
      assignee: (i.assignee && i.assignee.name) || "",
    })),
    linearAt: Date.now(),
  };
}

/** Move or edit a card. */
export async function updateIssue(id, input, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  if (!isUuid(id)) throw new LinearError("refused", "That isn't a Linear card.");
  const key = needKey(env);
  const change = {};
  if (input.title) change.title = String(input.title).slice(0, 250);
  if (isUuid(input.stateId)) change.stateId = input.stateId;
  if (Object.prototype.hasOwnProperty.call(input, "milestoneId")) change.projectMilestoneId = isUuid(input.milestoneId) ? input.milestoneId : null;
  if (Array.isArray(input.labelIds)) change.labelIds = input.labelIds.filter(isUuid);
  const d = await gql(key, `mutation($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success } }`, { id, input: change }, fetchImpl);
  if (!d.issueUpdate || !d.issueUpdate.success) throw new LinearError("refused", "Linear did not accept the change.");
}

/** Create a card in the board's project and team. Returns its identifier (NOK-123). */
export async function createIssue(board, input, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const key = needKey(env);
  if (!board || !board.teamId || !isUuid(board.project && board.project.id)) throw new LinearError("refused", "Open the Board once so Forge knows this project's Linear team.");
  const d = await gql(key, `mutation($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { identifier } } }`, { input: {
    teamId: board.teamId, projectId: board.project.id, title: String(input.title).slice(0, 250),
    description: input.description ? String(input.description).slice(0, 8000) : undefined,
    stateId: isUuid(input.stateId) ? input.stateId : undefined,
    projectMilestoneId: isUuid(input.milestoneId) ? input.milestoneId : undefined,
    labelIds: Array.isArray(input.labelIds) ? input.labelIds.filter(isUuid) : undefined,
  } }, fetchImpl);
  if (!d.issueCreate || !d.issueCreate.success || !d.issueCreate.issue) throw new LinearError("refused", "Linear did not create the card.");
  return d.issueCreate.issue.identifier;
}

/** A "Change" card: what the person wants changed, for the agent to pick up. */
export async function createChange(board, target, summary, opts = {}) {
  const label = (board.labels || []).find((l) => l.name === "Change");
  const todo = (board.statuses || []).find((s) => s.type === "unstarted");
  const short = summary.length > 80 ? summary.slice(0, 77) + "..." : summary;
  return createIssue(board, {
    title: target ? "Change: " + target + ": " + short : "Change: " + short,
    description: ((target ? "**Where:** " + target + "\n\n" : "") + summary + "\n\n_Sent from the Forge Console._"),
    stateId: todo && todo.id, labelIds: label ? [label.id] : undefined,
  }, opts);
}

/* ---------- the last good copy ---------- */

export function cacheDir(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.FORGE_LINEAR_CACHE) return env.FORGE_LINEAR_CACHE;
  if (platform === "win32") return path.join(env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "Forge", "linear-cache");
  if (platform === "darwin") return path.join(home, "Library", "Caches", "Forge", "linear-cache");
  return path.join(env.XDG_CACHE_HOME || path.join(home, ".cache"), "forge", "linear-cache");
}
const cacheFile = (projectId, dir) => path.join(dir, createHash("sha1").update(String(projectId)).digest("hex").slice(0, 16) + ".json");

export function saveLastGood(projectId, board, dir = cacheDir()) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const f = cacheFile(projectId, dir), tmp = f + ".tmp-" + process.pid;
    fs.writeFileSync(tmp, JSON.stringify(board));
    fs.renameSync(tmp, f);
  } catch { /* a cache is a nicety */ }
}

export function readLastGood(projectId, dir = cacheDir()) {
  try { const b = JSON.parse(fs.readFileSync(cacheFile(projectId, dir), "utf8")); return b && Array.isArray(b.issues) ? b : null; } catch { return null; }
}

/* ---------- finding a project's Linear project by name ---------- */

let projectListCache = { at: 0, key: "", list: null };
/** Every Linear project the key can see, cached for five minutes. [] without a key. */
export async function listLinearProjects({ env = process.env, fetchImpl = globalThis.fetch, fresh = false } = {}) {
  const { key } = linearKey(env);
  if (!key) return [];
  if (!fresh && projectListCache.list && projectListCache.key === key && Date.now() - projectListCache.at < 300000) return projectListCache.list;
  const list = [];
  let after = null;
  for (let page = 0; page < 5; page++) {
    const data = await gql(key, PROJECT_LIST_Q, { after }, fetchImpl);
    for (const n of (data && data.projects && data.projects.nodes) || []) list.push({ id: n.id, name: n.name, url: n.url, slugId: n.slugId });
    if (!data.projects.pageInfo || !data.projects.pageInfo.hasNextPage) break;
    after = data.projects.pageInfo.endCursor;
  }
  projectListCache = { at: Date.now(), key, list };
  return list;
}

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
/** Linear projects whose name matches the Forge project's name or folder name. */
export function nameMatches(list, ...names) {
  const want = names.map(norm).filter(Boolean);
  return (list || []).filter((p) => want.includes(norm(p.name)));
}

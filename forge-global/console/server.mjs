/**
 * Forge Console. Local by default.
 * Listens on 127.0.0.1 only, unless FORGE_CONSOLE_HOST is set.
 * A non-loopback host refuses to start unless FORGE_CONSOLE_TOKEN is set.
 * LINEAR_API_KEY is read (environment, then where Forge's key setup saved it) each time the
 * Board asks Linear. It is never written to disk. See lib/linear.mjs.
 *
 * Structure notes for later (out of scope now):
 * - PWA: serve /manifest.webmanifest + icons beside these static files
 * - Launcher / start-at-login: call this process, then open the install URL
 */
import http from "http";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { assertBindAllowed, isLoopbackHost } from "./lib/bind.mjs";
import {
  buildSnapshot,
  defaultSnapshotPath,
  findForgeConfig,
  readJson,
  writeSnapshot,
} from "./lib/snapshot.mjs";
import { checkCandidate, listCandidates, openInCursor, runForgeInit } from "./lib/projects.mjs";
import { cloneRepo, githubLogin, githubRepos, setLinear, setTool, setupState, snooze } from "./lib/setup.mjs";
import { applyUpdate, releaseStatus } from "../bin/forge-release.mjs";
import { spawn } from "child_process";
import { openKeyPrompt } from "./lib/keys.mjs";
import { GUIDE_ID, guideBoard, guideContent, loadArticles } from "./lib/guide.mjs";
import os from "os";
import { artifactsGitState, autoCatchUp, catchUp, sendArtifacts } from "./lib/artifacts-git.mjs";
import { agentPrompts, agentSetupState, writeAgentSetup } from "./lib/agent-setup.mjs";
import { ARTIFACT_TYPES, CATEGORIES, FORMATS, addArtifact, artifactFile, artifactReaders, guessCategory, readArtifacts, setPrivate } from "./lib/artifacts.mjs";
import { SecurityError, STATUSES, libraryPath, readLibrary, readRatings, setRating, setRoadmap } from "./lib/security.mjs";
import { syncDue, syncLibrary } from "./lib/security-sync.mjs";
import { LinearError, createChange, createIssue, isLinked, isUuid, listLinearProjects, nameMatches, updateIssue } from "./lib/linear.mjs";
import { projectStatus, setProjectLink } from "./lib/project-status.mjs";
import { linearOrStale, loadContent, relink } from "./lib/snapshot.mjs";
import { deleteFromSite, publicSettings, pushRatings, readSettings, turnOff, turnOn } from "./lib/hosted-ratings.mjs";

// Paused (from the tray or the Console): no update checks and no automatic library sync.
// Kept in a file beside config.json so it survives a restart.
const pausedFile = () => path.join(path.dirname(findForgeConfig().path), "console-paused");
function isPaused() { try { return fs.existsSync(pausedFile()); } catch { return false; } }
function setPaused(on) {
  const f = pausedFile();
  if (on) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, new Date().toISOString() + "\n"); }
  else if (fs.existsSync(f)) fs.unlinkSync(f);
}

// One sync at a time; the button and the weekly check share it.
let syncRunning = null;
let lastSync = null;
function runSecuritySync() {
  if (!syncRunning) {
    syncRunning = syncLibrary({ file: libraryPath(findForgeConfig().path) })
      .then((r) => { lastSync = r; return r; })
      .finally(() => { syncRunning = null; });
  }
  return syncRunning;
}
function syncIfDue() {
  try {
    if (isPaused()) return;
    if (readSettings().enabled) setTimeout(() => sendRatingsNow().catch((e) => console.error("Ratings to your site:", e.message || e)), 10000);
    if (syncDue(libraryPath(findForgeConfig().path))) runSecuritySync().catch((e) => console.error("Library sync:", e.message || e));
  } catch (e) {
    console.error("Library sync:", e.message || e);
  }
}

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.FORGE_CONSOLE_PORT || 8771);
const HOST = process.env.FORGE_CONSOLE_HOST || "127.0.0.1";
const TOKEN = process.env.FORGE_CONSOLE_TOKEN || "";
const LOOPBACK = isLoopbackHost(HOST);
const SNAPSHOT_FILE = process.env.FORGE_CONSOLE_SNAPSHOT || defaultSnapshotPath(ROOT);

const bind = assertBindAllowed(HOST, TOKEN);
if (!bind.ok) {
  console.error(bind.message);
  process.exit(1);
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

function send(res, code, body, type = "application/json; charset=utf-8") {
  const payload = Buffer.isBuffer(body) || typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(payload);
}

function readBody(req, limit = 8000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(new Error("bad json"));
      }
    });
    req.on("error", reject);
  });
}

function loadSnapshot() {
  return readJson(SNAPSHOT_FILE, null);
}

function authorized(req) {
  if (LOOPBACK) return true;
  const header = req.headers.authorization || "";
  const cookie = req.headers.cookie || "";
  return header === `Bearer ${TOKEN}` || cookie.split(";").some((part) => part.trim() === `forge_console=${TOKEN}`);
}

/**
 * Actions that change this computer (add Forge to a folder, open an editor) only run
 * when the Console is on this computer, and only for requests from the Console page
 * itself: right Host (stops DNS rebinding), same Origin, JSON body, and a custom
 * header that a plain cross-site form can't send.
 */
function localAction(req) {
  if (!LOOPBACK) return "Only available when the Console runs on this computer.";
  const host = String(req.headers.host || "").toLowerCase();
  const okHosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`, `[::1]:${PORT}`];
  if (!okHosts.includes(host)) return "Unexpected host.";
  const origin = req.headers.origin;
  if (origin && !okHosts.some((h) => origin.toLowerCase() === `http://${h}`)) return "Unexpected origin.";
  if (req.headers["x-forge-console"] !== "1") return "Missing Console header.";
  if (!String(req.headers["content-type"] || "").startsWith("application/json")) return "Expected JSON.";
  return "";
}

/** Rebuild the snapshot from fresh config (forge-init just registered a project) and return that project's id. */
async function rebuildAndFind(dir) {
  const { data: config } = findForgeConfig();
  const snap = await buildSnapshot({ config });
  writeSnapshot(snap, SNAPSHOT_FILE);
  const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
  const added = (snap.projects || []).find((x) => x.path && real(x.path) === real(dir));
  return added ? added.id : "";
}

function projectList(snap) {
  const guide = { id: GUIDE_ID, name: "Forge Guide", url: "", color: "#c49e44", path: "", guide: true };
  return [guide].concat((snap.projects || []).map((p) => ({
    id: p.id,
    name: p.name,
    url: p.url || "",
    color: p.color || "",
    path: LOOPBACK ? p.path || "" : "",
  })));
}

function boardPayload(entry) {
  if (!entry) return null;
  return {
    boardSource: entry.boardSource || "local",
    project: entry.project || { id: entry.id, name: entry.name, url: entry.url || "", color: entry.color || "", description: "" },
    statuses: entry.statuses || [],
    labels: entry.labels || [],
    milestones: entry.milestones || [],
    issues: entry.issues || [],
    canceled: entry.canceled ?? null,
    linearAt: entry.linearAt || null,
    stale: !!entry.stale,
    linearError: entry.linearError || null,
    content: entry.content,
    contentNote: entry.contentNote || "",
    repo: null,
  };
}

/*
 * Boards linked to Linear are read live: on open, on project switch, and on the page's
 * 60-second refresh. A 20-second memory keeps several tabs from asking Linear at once;
 * fresh=1 (Refresh, after a move) skips it. snapshot.json is only the offline copy.
 */
const liveCache = new Map();
async function liveBoard(entry, fresh) {
  const hit = liveCache.get(entry.id);
  if (!fresh && hit && Date.now() - hit.at < 20000) return hit.board;
  const board = await linearOrStale(entry);
  liveCache.set(entry.id, { at: Date.now(), board });
  return board;
}
async function boardFor(entry, fresh) {
  if (!isLinked(entry.linear)) return boardPayload(entry.path ? { ...entry, ...loadContent(entry.path) } : entry);
  const board = await liveBoard(entry, fresh);
  // console.json can change while the Console runs; read it each time too.
  const { content, contentNote } = entry.path ? loadContent(entry.path) : { content: entry.content, contentNote: entry.contentNote };
  // The page knows projects by their Console id; keep Linear's own id beside it.
  const project = { ...(board.project || {}), id: entry.id, linearId: (board.project && board.project.id) || "" };
  return boardPayload({ ...entry, ...board, project, content, contentNote });
}
async function entryForIssue(uuid) {
  const snap = await ensureSnapshot();
  for (const p of snap.projects || []) {
    const hit = liveCache.get(p.id);
    if (hit && (hit.board.issues || []).some((i) => i.uuid === uuid)) return p;
  }
  return null;
}

/* Opt-in copy of ratings to the user's own site (lib/hosted-ratings.mjs). Off by default. */
let pushTimer = null;
async function sendRatingsNow() {
  if (!readSettings().enabled) return { sent: false, reason: "off" };
  const snap = await ensureSnapshot();
  return pushRatings({ projects: snap.projects || [], library: readLibrary(libraryPath(findForgeConfig().path)) });
}
function scheduleRatingsPush() {
  if (!readSettings().enabled) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => sendRatingsNow().catch((e) => console.error("Ratings to your site:", e.message || e)), 3000);
}

/**
 * A project with no Linear link in its files uses the Linear project with the same name
 * (or folder name), when exactly one has it. Nothing to write by hand; Unlink in Project
 * settings turns this off for a project.
 */
async function autoLink(entry) {
  if (!entry || !entry.path || isLinked(entry.linear) || (entry.linear && entry.linear.off)) return entry;
  let hits = [];
  try { hits = nameMatches(await listLinearProjects(), entry.name, path.basename(entry.path)); } catch { return entry; }
  if (hits.length !== 1) return entry;
  const h = hits[0];
  return { ...entry, linear: { projectUuid: h.id, projectUrl: h.url, name: h.name, linkedFrom: "name" } };
}

async function ensureSnapshot() {
  let snap;
  if (fs.existsSync(SNAPSHOT_FILE)) {
    // Read each project's Linear link fresh: the saved snapshot may predate it.
    snap = loadSnapshot();
  } else {
    const { data: config } = findForgeConfig();
    snap = await buildSnapshot({ config });
    writeSnapshot(snap, SNAPSHOT_FILE);
  }
  if (snap && Array.isArray(snap.projects)) snap.projects = await Promise.all(snap.projects.map((e) => autoLink(relink(e))));
  return snap;
}

/** Move, edit or create a card in Linear, then forget the cached board so it re-reads. */
async function moveIssue(payload) {
  const snap = await ensureSnapshot();
  try {
    const uuid = payload.id || payload.uuid;
    if (uuid) {
      if (!isUuid(uuid)) return { code: 403, body: { error: "These cards aren't from Linear, so they can't be moved here." } };
      await updateIssue(uuid, payload);
      const entry = await entryForIssue(uuid);
      if (entry) liveCache.delete(entry.id); else liveCache.clear();
      return { code: 200, body: { ok: true } };
    }
    const entry = (snap.projects || []).find((p) => p.id === payload.project);
    if (!entry || !isLinked(entry.linear)) return { code: 400, body: { error: "This project isn't linked to Linear, so new cards can't be made here." } };
    if (!String(payload.title || "").trim()) return { code: 400, body: { error: "Give the card a title." } };
    const board = await liveBoard(entry, false);
    if (board.linearError) return { code: 503, body: { error: board.linearError.message } };
    const id = await createIssue(board, payload);
    liveCache.delete(entry.id);
    return { code: 200, body: { ok: true, id } };
  } catch (err) {
    if (err instanceof LinearError) return { code: err.reason === "no-key" ? 503 : 502, body: { error: err.message } };
    throw err;
  }
}

async function sendChange(payload) {
  const snap = await ensureSnapshot();
  const entry = (snap.projects || []).find((p) => p.id === payload.project);
  if (!entry || !isLinked(entry.linear)) return { code: 400, body: { error: "This project isn't linked to Linear. Change cards need Linear." } };
  const summary = String(payload.summary || "").trim().slice(0, 4000), target = String(payload.target || "").trim().slice(0, 120);
  if (!summary) return { code: 400, body: { error: "Say what should change." } };
  try {
    const board = await liveBoard(entry, false);
    if (board.linearError) return { code: 503, body: { error: board.linearError.message } };
    const id = await createChange(board, target, summary);
    liveCache.delete(entry.id);
    return { code: 200, body: { ok: true, id } };
  } catch (err) {
    if (err instanceof LinearError) return { code: err.reason === "no-key" ? 503 : 502, body: { error: err.message } };
    throw err;
  }
}

function loginPage() {
  return `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>Forge Console</title>
<body style="font-family:sans-serif;background:#0a0a0c;color:#e8ecf4;display:grid;place-items:center;height:100vh">
<form method="dialog" style="display:grid;gap:12px">
<h1>Forge Console</h1>
<input id="token" type="password" placeholder="Token" autocomplete="current-password">
<button id="go" type="button">Open</button>
<p id="err"></p>
<script>
document.getElementById("go").onclick = async () => {
  const res = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: document.getElementById("token").value }) });
  if (res.status === 204) location.reload();
  else document.getElementById("err").textContent = "That token was refused.";
};
</script></form></body></html>`;
}

export function createConsoleServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");
    if (!authorized(req) && url.pathname !== "/api/login") {
      if (url.pathname === "/" || url.pathname.endsWith(".html")) {
        send(res, 200, loginPage(), "text/html; charset=utf-8");
        return;
      }
      send(res, 401, { error: "Login required." });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/login") {
      try {
        const body = await readBody(req);
        if (!TOKEN || body.token !== TOKEN) {
          send(res, 401, { error: "No." });
          return;
        }
        res.writeHead(204, { "Set-Cookie": `forge_console=${TOKEN}; HttpOnly; SameSite=Strict; Path=/` });
        res.end();
      } catch {
        send(res, 400, { error: "Bad request." });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/snapshot") {
      try {
        const snap = (await ensureSnapshot()) || {};
        send(res, 200, snap);
      } catch {
        send(res, 404, { error: "No snapshot. Run forge-console." });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/snapshot/rebuild") {
      try {
        const { data: config } = findForgeConfig();
        const snap = await buildSnapshot({ config });
        writeSnapshot(snap, SNAPSHOT_FILE);
        send(res, 200, { ok: true, projects: snap.projects.length, generatedAt: snap.generatedAt });
      } catch (err) {
        send(res, 500, { error: err.message || "Rebuild failed." });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/console/welcome") {
      const { data: config } = findForgeConfig();
      const { root, folders } = LOOPBACK ? listCandidates(config) : { root: null, folders: [] };
      send(res, 200, { local: LOOPBACK, projectsPath: root, folders });
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/console/add") {
      const blocked = localAction(req);
      if (blocked) { send(res, 403, { error: blocked }); return; }
      try {
        const body = await readBody(req);
        const { data: config } = findForgeConfig();
        const check = checkCandidate(body.path, config);
        if (!check.ok) { send(res, 400, { error: check.error }); return; }
        const result = await runForgeInit(check.dir);
        if (!result.ok) { send(res, 500, { error: "forge-init did not finish.", output: result.output }); return; }
        send(res, 200, { ok: true, projectId: await rebuildAndFind(check.dir) });
      } catch (err) {
        send(res, 400, { error: err.message || "Bad request." });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/console/setup") {
      const { data: config } = findForgeConfig();
      send(res, 200, setupState(config, process.env, LOOPBACK));
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/console/github/repos") {
      if (!LOOPBACK) { send(res, 403, { error: "Only available when the Console runs on this computer." }); return; }
      try {
        const { data: config } = findForgeConfig();
        send(res, 200, { repos: githubRepos(config) });
      } catch (err) {
        send(res, 400, { error: err.message });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/console/update") {
      // Asking GitHub takes a moment, so remember the answer for 10 minutes unless asked fresh.
      const fresh = url.searchParams.get("fresh") === "1";
      if (!fresh && isPaused()) {
        send(res, 200, { current: releaseStatus({ fetch: false }).current, latest: "", available: false, reason: "paused" });
        return;
      }
      if (fresh || !updateCache || Date.now() - updateCache.at > 600000) {
        updateCache = { at: Date.now(), data: releaseStatus({ fetch: true }) };
      }
      send(res, 200, { ...updateCache.data, current: releaseStatus({ fetch: false }).current });
      return;
    }

    // For the tray: is it up, is it paused, which version.
    if (req.method === "GET" && url.pathname === "/api/console/status") {
      send(res, 200, { ok: true, paused: isPaused(), version: releaseStatus({ fetch: false }).current, pid: process.pid });
      return;
    }

    if (req.method === "POST" && (url.pathname === "/api/console/pause" || url.pathname === "/api/console/stop")) {
      const blocked = localAction(req);
      if (blocked) { send(res, 403, { error: blocked }); return; }
      if (url.pathname.endsWith("/stop")) {
        send(res, 200, { ok: true, stopping: true });
        setTimeout(() => process.exit(0), 200);
        return;
      }
      try {
        const body = await readBody(req);
        setPaused(body.paused === true);
        send(res, 200, { ok: true, paused: isPaused() });
      } catch (err) {
        send(res, 400, { error: err.message || "Bad request." });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/console/restart") {
      const blocked = localAction(req);
      if (blocked) { send(res, 403, { error: blocked }); return; }
      send(res, 200, { ok: true, restarting: true });
      setTimeout(restartSelf, 300);
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/console/update") {
      const blocked = localAction(req);
      if (blocked) { send(res, 403, { error: blocked }); return; }
      const r = applyUpdate();
      updateCache = null;
      if (!r.ok) { send(res, 409, { error: r.error }); return; }
      send(res, 200, { ...r, restarting: !r.unchanged });
      // The Console's own code just changed: start a fresh copy and step aside.
      if (!r.unchanged) setTimeout(restartSelf, 300);
      return;
    }

    const LOCAL_POSTS = ["/api/console/github/clone", "/api/console/github/login", "/api/console/linear", "/api/console/tool", "/api/console/key", "/api/console/key/snooze"];
    if (req.method === "POST" && LOCAL_POSTS.includes(url.pathname)) {
      const blocked = localAction(req);
      if (blocked) { send(res, 403, { error: blocked }); return; }
      try {
        const body = await readBody(req);
        const { data: config } = findForgeConfig();
        if (url.pathname.endsWith("/clone")) {
          const r = await cloneRepo(body.repo, config);
          send(res, 200, { ok: true, projectId: await rebuildAndFind(r.dir) });
        } else if (url.pathname.endsWith("/login")) {
          send(res, 200, githubLogin());
        } else if (url.pathname.endsWith("/key/snooze")) {
          snooze(String(body.name || ""));
          send(res, 200, { ok: true });
        } else if (url.pathname.endsWith("/key")) {
          send(res, 200, openKeyPrompt(String(body.name || "")));
        } else if (url.pathname.endsWith("/linear")) {
          setLinear(body.enabled === true);
          send(res, 200, { ok: true });
        } else {
          setTool(String(body.name || ""), body.on === true);
          send(res, 200, { ok: true });
        }
      } catch (err) {
        send(res, 400, { error: err.message || "Bad request." });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/console/open") {
      const blocked = localAction(req);
      if (blocked) { send(res, 403, { error: blocked }); return; }
      try {
        const body = await readBody(req);
        const snap = await ensureSnapshot();
        const entry = (snap.projects || []).find((x) => x.id === body.projectId);
        if (!entry || !entry.path) { send(res, 400, { error: "Unknown project." }); return; }
        const ok = await openInCursor(entry.path);
        send(res, ok ? 200 : 404, ok ? { ok: true } : { error: "Cursor isn't installed, or isn't on PATH." });
      } catch (err) {
        send(res, 400, { error: err.message || "Bad request." });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/console/library") {
      try {
        const snap = await ensureSnapshot();
        const slim = (p, content) => ({ id: p.id, name: p.name, content: content || null,
          issues: (p.issues || []).map((i) => ({ id: i.id, title: i.title, description: i.description || "", status: i.status })) });
        send(res, 200, {
          articles: loadArticles(),
          projects: [slim({ id: GUIDE_ID, name: "Forge Guide" }, guideContent())].concat((snap.projects || []).map((p) => slim(p, p.content))),
        });
      } catch (err) {
        send(res, 502, { error: err.message || "Library did not load." });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/console/projects") {
      try {
        const snap = await ensureSnapshot();
        send(res, 200, { projects: projectList(snap) });
      } catch (err) {
        send(res, 502, { error: err.message || "Projects did not load." });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/console/board") {
      try {
        const snap = await ensureSnapshot();
        const id = url.searchParams.get("project") || "";
        if (id === GUIDE_ID) {
          const { data: config } = findForgeConfig();
          send(res, 200, guideBoard(setupState(config, process.env, LOOPBACK), (snap.projects || []).length));
          return;
        }
        const entry = (snap.projects || []).find((p) => p.id === id);
        if (!entry) {
          send(res, 400, { error: "Pick a project." });
          return;
        }
        // Keep this folder in step with GitHub (flows, artifacts, agent notes) without a press.
        // Waits up to 4 seconds; if GitHub is slow, the page's next refresh shows what came down.
        if (LOOPBACK && entry.path) await Promise.race([autoCatchUp(entry.path), new Promise((r) => setTimeout(r, 4000))]);
        send(res, 200, await boardFor(entry, url.searchParams.get("fresh") === "1"));
      } catch (err) {
        send(res, 502, { error: err.message || "Board did not load." });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/console/security") {
      try {
        const id = url.searchParams.get("project") || "";
        const library = readLibrary(libraryPath(findForgeConfig().path));
        let ratings = {};
        if (id !== GUIDE_ID) {
          const snap = await ensureSnapshot();
          const entry = (snap.projects || []).find((p) => p.id === id);
          if (!entry) { send(res, 400, { error: "Pick a project." }); return; }
          if (entry.path) ratings = readRatings(entry.path);
        }
        // Ratings change only from this computer; a hosted Console shows them read-only.
        send(res, 200, { library, ratings, statuses: STATUSES, canRate: LOOPBACK && id !== GUIDE_ID, canSync: LOOPBACK, syncing: !!syncRunning, lastSync });
      } catch (err) {
        send(res, 502, { error: err.message || "Security did not load." });
      }
      return;
    }

    if (url.pathname === "/api/console/hosted-ratings") {
      if (!LOOPBACK) { send(res, 403, { error: "Only available when the Console runs on this computer." }); return; }
      if (req.method === "GET") { send(res, 200, publicSettings(readSettings())); return; }
      const blocked = localAction(req);
      if (blocked) { send(res, 403, { error: blocked }); return; }
      try {
        const body = await readBody(req);
        if (body.action === "on") {
          const s = turnOn(body.url);
          // The secret is shown once, so the user can give it to their site.
          send(res, 200, { ...publicSettings(s), secret: s.secret });
        } else if (body.action === "off") send(res, 200, publicSettings(turnOff()));
        else if (body.action === "send") {
          const r = await sendRatingsNow();
          send(res, r.sent ? 200 : r.reason === "off" ? 409 : 502, { ...publicSettings(readSettings()), ...(r.sent ? {} : { error: r.reason === "off" ? "The setting is off." : r.error }) });
        } else if (body.action === "delete") { await deleteFromSite(); send(res, 200, publicSettings(readSettings())); }
        else send(res, 400, { error: "Unknown action." });
      } catch (err) {
        send(res, 400, { error: err.message || "Not changed." });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/console/security/sync") {
      const blocked = localAction(req);
      if (blocked) { send(res, 403, { error: blocked }); return; }
      try {
        const result = await runSecuritySync();
        send(res, result.total ? 200 : 502, result.total ? result : { ...result, error: result.errors.join(" ") || "Nothing was synced." });
      } catch (err) {
        send(res, 502, { error: err.message || "Library sync failed." });
      }
      return;
    }

    if (req.method === "POST" && (url.pathname === "/api/console/security/rate" || url.pathname === "/api/console/security/roadmap")) {
      const blocked = localAction(req);
      if (blocked) { send(res, 403, { error: blocked }); return; }
      try {
        const body = await readBody(req);
        const snap = await ensureSnapshot();
        const entry = (snap.projects || []).find((p) => p.id === body.project);
        if (!entry || !entry.path) { send(res, 400, { error: "Pick a project." }); return; }
        const library = readLibrary(libraryPath(findForgeConfig().path));
        const id = String(body.id || "");
        const rating = url.pathname.endsWith("/rate")
          ? setRating(entry.path, library, { id, status: String(body.status || ""), auditId: String(body.audit || "") })
          : setRoadmap(entry.path, library, { id, item: String(body.item || ""), done: body.done === true });
        scheduleRatingsPush();
        send(res, 200, { ok: true, rating });
      } catch (err) {
        send(res, err instanceof SecurityError ? 409 : 400, { error: err.message || "Bad request." });
      }
      return;
    }

    if (req.method === "GET" && url.pathname === "/api/console/artifacts") {
      try {
        const id = url.searchParams.get("project") || "";
        const empty = { found: false, project: "", items: [], errors: [], categories: CATEGORIES };
        if (id === GUIDE_ID) { send(res, 200, empty); return; }
        const snap = await ensureSnapshot();
        const entry = (snap.projects || []).find((p) => p.id === id);
        if (!entry) { send(res, 400, { error: "Pick a project." }); return; }
        // The folder it read, so an empty tab says where it looked. Only on this computer.
        const where = LOOPBACK && entry.path ? { folder: path.join(entry.path, ".forge", "artifacts") } : {};
        // Whether the library is on GitHub, which is what a website copy of the Console reads.
        const github = LOOPBACK && entry.path ? await artifactsGitState(entry.path) : null;
        send(res, 200, { ...(entry.path ? readArtifacts(entry.path) : empty), categories: CATEGORIES, readers: artifactReaders(entry.path), canEdit: LOOPBACK && !!entry.path, github, ...where });
      } catch (err) {
        send(res, 502, { error: err.message || "Artifacts did not load." });
      }
      return;
    }

    // One file the manifest lists. HTML and SVG run sandboxed so a saved page can't act as the Console.
    if (req.method === "GET" && url.pathname === "/api/console/artifacts/file") {
      const snap = await ensureSnapshot();
      const entry = (snap.projects || []).find((p) => p.id === url.searchParams.get("project"));
      const hit = entry && entry.path ? artifactFile(entry.path, url.searchParams.get("path") || "") : null;
      if (!hit) { send(res, 404, { error: "Not found." }); return; }
      const headers = {
        "Content-Type": ARTIFACT_TYPES[hit.ext] || "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      };
      if (hit.ext === "html" || hit.ext === "svg") headers["Content-Security-Policy"] = "sandbox; default-src 'none'; img-src data: https:; style-src 'unsafe-inline' https:; font-src https: data:";
      if (url.searchParams.get("download") === "1") headers["Content-Disposition"] = 'attachment; filename="' + path.basename(hit.abs).replace(/["\\\r\n]/g, "") + '"';
      res.writeHead(200, headers);
      fs.createReadStream(hit.abs).pipe(res);
      return;
    }

    // Drop a file in the Artifacts tab: it is saved to the open project's .forge/artifacts/.
    if (req.method === "POST" && url.pathname === "/api/console/artifacts/upload") {
      const refused = localAction(req);
      if (refused) { send(res, 403, { error: refused }); return; }
      let tmp = "";
      try {
        const body = await readBody(req, 40 * 1024 * 1024);
        const snap = await ensureSnapshot();
        const entry = (snap.projects || []).find((p) => p.id === body.project);
        if (!entry || !entry.path) { send(res, 400, { error: "Pick a project to save it to." }); return; }
        const name = path.basename(String(body.name || "")).replace(/[^\w. -]/g, "_").replace(/^\.+/, "");
        const x = path.extname(name).slice(1).toLowerCase();
        if (!name || !FORMATS.concat("jpeg").includes(x)) { send(res, 400, { error: "That kind of file can't go in the library. Use " + FORMATS.join(", ").toUpperCase() + "." }); return; }
        const data = Buffer.from(String(body.data || ""), "base64");
        if (!data.length) { send(res, 400, { error: "The file is empty." }); return; }
        tmp = fs.mkdtempSync(path.join(os.tmpdir(), "forge-artifact-"));
        const src = path.join(tmp, name);
        fs.writeFileSync(src, data);
        const category = CATEGORIES[body.category] ? body.category : guessCategory(name);
        const item = addArtifact(entry.path, { srcPath: src, title: String(body.title || "").trim() || name.replace(/\.[^.]+$/, ""), category, source: "console-upload", project: entry.id, private: body.private === true });
        send(res, 200, { ok: true, item });
      } catch (err) {
        send(res, err.message === "too large" ? 413 : 400, { error: err.message === "too large" ? "That file is over 30 MB." : err.message || "Not saved." });
      } finally {
        if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
      }
      return;
    }

    // Project settings: is each connection working and in step, for one project.
    if (req.method === "GET" && url.pathname === "/api/console/project-status") {
      if (!LOOPBACK) { send(res, 403, { error: "Only available when the Console runs on this computer." }); return; }
      try {
        const snap = await ensureSnapshot();
        const entry = (snap.projects || []).find((p) => p.id === url.searchParams.get("project"));
        if (!entry || !entry.path) { send(res, 400, { error: "Pick a project." }); return; }
        const fresh = url.searchParams.get("fresh") === "1";
        if (fresh) { await listLinearProjects({ fresh: true }).catch(() => {}); liveCache.delete(entry.id); }
        const again = fresh ? (await ensureSnapshot()).projects.find((p) => p.id === entry.id) || entry : entry;
        send(res, 200, await projectStatus(again, { fresh, sharing: publicSettings(readSettings()) }));
      } catch (err) {
        send(res, 500, { error: err.message || "Couldn't check the project." });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/console/project-link") {
      const refused = localAction(req);
      if (refused) { send(res, 403, { error: refused }); return; }
      try {
        const body = await readBody(req);
        const snap = await ensureSnapshot();
        const entry = (snap.projects || []).find((p) => p.id === body.project);
        if (!entry || !entry.path) { send(res, 400, { error: "Pick a project." }); return; }
        const linear = setProjectLink(entry.path, { url: String(body.url || ""), name: String(body.name || ""), id: String(body.id || ""), off: body.off === true });
        liveCache.delete(entry.id);
        send(res, 200, { ok: true, linear });
      } catch (err) {
        send(res, 400, { error: err.message || "Not changed." });
      }
      return;
    }

    // Items on GitHub's main that this computer doesn't have yet come down.
    if (req.method === "POST" && url.pathname === "/api/console/artifacts/get") {
      const refused = localAction(req);
      if (refused) { send(res, 403, { error: refused }); return; }
      try {
        const body = await readBody(req);
        const snap = await ensureSnapshot();
        const entry = (snap.projects || []).find((p) => p.id === body.project);
        if (!entry || !entry.path) { send(res, 400, { error: "Pick a project." }); return; }
        const r = await catchUp(entry.path);
        if (r.updated) liveCache.delete(entry.id);
        send(res, 200, { ok: true, ...r, github: await artifactsGitState(entry.path) });
      } catch (err) {
        send(res, 400, { error: err.message || "Not copied." });
      }
      return;
    }

    // Connect your AI: is the project's agent setup teaching the Console, and prompts to paste.
    if (url.pathname === "/api/console/agent-setup") {
      if (req.method === "POST") { const refused = localAction(req); if (refused) { send(res, 403, { error: refused }); return; } }
      else if (!LOOPBACK) { send(res, 403, { error: "Only available when the Console runs on this computer." }); return; }
      try {
        const body = req.method === "POST" ? await readBody(req) : { project: url.searchParams.get("project") };
        const snap = await ensureSnapshot();
        const entry = (snap.projects || []).find((p) => p.id === body.project);
        if (!entry || !entry.path) { send(res, 400, { error: "Pick a project." }); return; }
        const written = req.method === "POST" ? writeAgentSetup(entry.path) : null;
        send(res, 200, { ok: true, written, state: agentSetupState(entry.path), prompts: agentPrompts(entry.name) });
      } catch (err) {
        send(res, 400, { error: err.message || "Not changed." });
      }
      return;
    }

    // Send the library to GitHub: commits .forge/artifacts/ only, then pushes.
    if (req.method === "POST" && url.pathname === "/api/console/artifacts/send") {
      const refused = localAction(req);
      if (refused) { send(res, 403, { error: refused }); return; }
      try {
        const body = await readBody(req);
        const snap = await ensureSnapshot();
        const entry = (snap.projects || []).find((p) => p.id === body.project);
        if (!entry || !entry.path) { send(res, 400, { error: "Pick a project." }); return; }
        send(res, 200, { ok: true, github: await sendArtifacts(entry.path) });
      } catch (err) {
        send(res, 400, { error: err.message || "Not sent." });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/console/artifacts/private") {
      const refused = localAction(req);
      if (refused) { send(res, 403, { error: refused }); return; }
      try {
        const body = await readBody(req);
        const snap = await ensureSnapshot();
        const entry = (snap.projects || []).find((p) => p.id === body.project);
        if (!entry || !entry.path) { send(res, 400, { error: "Pick a project." }); return; }
        send(res, 200, { ok: true, item: setPrivate(entry.path, String(body.id || ""), body.private === true) });
      } catch (err) {
        send(res, 400, { error: err.message || "Not changed." });
      }
      return;
    }

    if (req.method === "POST" && (url.pathname === "/api/console/issue" || url.pathname === "/api/linear-status")) {
      try {
        const body = await readBody(req);
        if (String(body.id || "").startsWith("guide-") || body.project === GUIDE_ID) {
          send(res, 400, { error: "The Forge Guide is read-only. Its checklist ticks itself off as you set things up." });
          return;
        }
        const result = await moveIssue(body);
        send(res, result.code, result.body);
      } catch (err) {
        send(res, 400, { error: err.message || "Bad request." });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/console/change") {
      const blocked = localAction(req);
      if (blocked) { send(res, 403, { error: blocked }); return; }
      try {
        const result = await sendChange(await readBody(req));
        send(res, result.code, result.body);
      } catch (err) {
        send(res, 400, { error: err.message || "Bad request." });
      }
      return;
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      send(res, 405, { error: "Method not allowed." });
      return;
    }

    const rel = url.pathname === "/" ? "/index.html" : url.pathname;
    const filePath = path.resolve(ROOT, "." + rel);
    if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
      send(res, 403, { error: "Forbidden." });
      return;
    }
    // Do not serve generated caches as browsable extras beyond explicit API.
    if (rel === "/linear-cache.json") {
      send(res, 404, { error: "Not found." });
      return;
    }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        send(res, 404, { error: "Not found." });
        return;
      }
      send(res, 200, data, MIME[path.extname(filePath)] || "application/octet-stream");
    });
  });
}

function displayHost(host) {
  return host === "::1" ? "[::1]" : host;
}

function consoleUrl(host, port) {
  return `http://${displayHost(host)}:${port}/`;
}

/** Default loopback bind: IPv4 and IPv6 so localhost and 127.0.0.1 both work. */
export function resolveListenHosts(host) {
  const h = String(host || "127.0.0.1").trim().toLowerCase();
  if (h === "127.0.0.1" || h === "localhost") return ["127.0.0.1", "::1"];
  if (h === "::1") return ["::1", "127.0.0.1"];
  return [host];
}

async function isForgeConsoleAlreadyRunning(host, port) {
  const hosts = resolveListenHosts(host);
  for (const h of hosts) {
    try {
      const res = await fetch(consoleUrl(h, port), {
        signal: AbortSignal.timeout(2000),
      });
      const text = await res.text();
      if (res.ok && /Forge Console/i.test(text)) return true;
    } catch {
      // try next host
    }
  }
  return false;
}

let updateCache = null;

/** Start a new Console from the updated code, then exit. The new one waits for this port. */
function restartSelf() {
  try {
    spawn(process.execPath, [fileURLToPath(import.meta.url)], {
      detached: true, stdio: "ignore", windowsHide: true,
      env: { ...process.env, FORGE_CONSOLE_RESTART: "1" },
    }).unref();
  } catch (err) {
    console.error("Restart failed:", err.message || err);
  }
  process.exit(0);
}

function listenOnce(server, host, port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off("listening", onListening);
      reject(err);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  if (process.env.FORGE_CONSOLE_RESTART) {
    // Started by an update: give the old Console a moment to let go of the port.
    delete process.env.FORGE_CONSOLE_RESTART;
    for (let i = 0; i < 40 && (await isForgeConsoleAlreadyRunning(HOST, PORT)); i++) await new Promise((r) => setTimeout(r, 250));
  }
  const hosts = resolveListenHosts(HOST);
  let snapshotReady = false;
  const ensureOnce = async () => {
    if (snapshotReady) return;
    snapshotReady = true;
    try {
      await ensureSnapshot();
    } catch (err) {
      console.error("Snapshot warning:", err.message || err);
    }
  };

  let bound = 0;
  for (const host of hosts) {
    const server = createConsoleServer();
    try {
      await listenOnce(server, host, PORT);
      bound += 1;
      await ensureOnce();
      console.log(`Forge Console ${consoleUrl(host, PORT)}`);
    } catch (err) {
      if (err?.code === "EADDRINUSE") {
        if (await isForgeConsoleAlreadyRunning(HOST, PORT)) {
          console.log(`Forge Console already running at ${consoleUrl("127.0.0.1", PORT)}`);
          process.exit(0);
        }
        // If the other loopback family is free, keep going; only fail if nothing binds.
        console.error(`Port ${PORT} is already in use on ${displayHost(host)}.`);
        continue;
      }
      if (err?.code === "EAFNOSUPPORT" || err?.code === "EADDRNOTAVAIL") {
        // IPv6 unavailable on this machine; IPv4 alone is fine.
        continue;
      }
      console.error(err?.message || String(err));
      process.exit(1);
    }
  }

  if (bound > 0 && process.env.FORGE_SECURITY_AUTOSYNC !== "0") {
    // Fill the threat library soon after start, then check daily; it re-syncs weekly.
    setTimeout(syncIfDue, 5000).unref();
    setInterval(syncIfDue, 86400000).unref();
  }

  if (bound === 0) {
    if (await isForgeConsoleAlreadyRunning(HOST, PORT)) {
      console.log(`Forge Console already running at ${consoleUrl("127.0.0.1", PORT)}`);
      process.exit(0);
    }
    console.error(`Port ${PORT} is already in use.`);
    process.exit(1);
  }
}

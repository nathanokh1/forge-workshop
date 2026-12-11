/**
 * Console Welcome screen: list folders, add Forge to one, and the local-only guards.
 * Run: node --test forge-global/test/
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkCandidate, listCandidates, runForgeInit } from "../console/lib/projects.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER = path.resolve(HERE, "..", "console", "server.mjs");

function sandbox() {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "forge-welcome-")));
  const projects = path.join(base, "Projects");
  for (const d of ["already", "app", "notes", ".hidden"]) fs.mkdirSync(path.join(projects, d), { recursive: true });
  fs.mkdirSync(path.join(projects, "already", "memory", "ops"), { recursive: true });
  fs.writeFileSync(path.join(projects, "already", "memory", "ops", "project.json"), "{}");
  fs.mkdirSync(path.join(projects, "app", ".git"));
  fs.writeFileSync(path.join(projects, "app", "README.md"), "# app\n");
  return { base, projects, config: { projectsPath: projects } };
}

test("lists folders not in this Forge yet, git repos first; old Forge folders can be reconnected", () => {
  const { projects, config } = sandbox();
  const { root, folders } = listCandidates(config, {});
  assert.equal(root, projects);
  assert.deepEqual(folders.map((f) => f.name), ["app", "already", "notes"]);
  assert.equal(folders[0].git, true);
  assert.equal(folders.find((f) => f.name === "already").reconnect, true, "has Forge files but isn't registered");
  const reg = listCandidates({ ...config, projects: [{ id: "already", path: path.join(projects, "already") }] }, {});
  assert.deepEqual(reg.folders.map((f) => f.name), ["app", "notes"], "registered projects are hidden");
});

test("refuses folders outside the projects folder, and ones already added", () => {
  const { base, projects, config } = sandbox();
  assert.equal(checkCandidate(base, config, {}).ok, false);
  assert.equal(checkCandidate(path.join(projects, "app", ".git"), config, {}).ok, false);
  assert.equal(checkCandidate(path.join(projects, "already"), config, {}).ok, true, "reconnect allowed");
  assert.equal(checkCandidate(path.join(projects, "already"), { ...config, projects: [{ path: path.join(projects, "already") }] }, {}).ok, false);
  assert.equal(checkCandidate(path.join(projects, "app"), config, {}).ok, true);
  assert.equal(checkCandidate(path.join(projects, "..", "Projects", "app"), config, {}).ok, true);
});

test("Add to Forge runs forge-init in that folder", { skip: process.platform === "win32" }, async () => {
  const { projects } = sandbox();
  const dir = path.join(projects, "app");
  const cfg = path.join(path.dirname(projects), "config.json");
  const r = await runForgeInit(dir, { ...process.env, HOME: path.dirname(projects), FORGE_CONFIG: cfg });
  assert.equal(r.ok, true, r.output);
  assert.ok(fs.existsSync(path.join(dir, "memory", "ops", "project.json")));
  assert.ok(fs.existsSync(path.join(dir, "AGENTS.md")));
  const saved = JSON.parse(fs.readFileSync(cfg, "utf8"));
  assert.ok(saved.projects.some((p) => p.path === dir), "registered in the test config, not the real one");
});

async function startServer(env) {
  const port = 18000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [SERVER], { env: { ...env, FORGE_CONSOLE_PORT: String(port) }, stdio: "ignore" });
  for (let i = 0; i < 50; i++) {
    try { await fetch(`http://127.0.0.1:${port}/api/console/welcome`); return { child, port }; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  child.kill(); throw new Error("server did not start");
}

test("server: add is refused from other sites and without the Console header", { skip: process.platform === "win32" }, async () => {
  const { base, projects } = sandbox();
  const forgeDir = path.join(base, "forgecfg");
  fs.mkdirSync(forgeDir);
  fs.writeFileSync(path.join(forgeDir, "config.json"), JSON.stringify({ projectsPath: projects }));
  const env = { ...process.env, HOME: base, USERPROFILE: base, FORGE_CONFIG: path.join(forgeDir, "config.json"), FORGE_CONSOLE_SNAPSHOT: path.join(base, "snap.json") };
  delete env.FORGE_DIR;
  for (const k of ["ANTHROPIC_API_KEY", "CURSOR_API_KEY", "BRAVE_API_KEY"]) delete env[k];
  env.ANTHROPIC_API_KEY = "sk-ant-test-secret-value";
  const { child, port } = await startServer(env);
  try {
    const url = `http://127.0.0.1:${port}/api/console/add`;
    const body = JSON.stringify({ path: path.join(projects, "notes") });
    const json = { "Content-Type": "application/json" };

    const w = await (await fetch(`http://127.0.0.1:${port}/api/console/welcome`)).json();
    assert.deepEqual(w.folders.map((f) => f.name), ["app", "already", "notes"]);

    assert.equal((await fetch(url, { method: "POST", headers: json, body })).status, 403, "no Console header");
    assert.equal((await fetch(url, { method: "POST", headers: { ...json, "X-Forge-Console": "1", Origin: "https://evil.example" }, body })).status, 403, "other origin");
    assert.equal((await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain", "X-Forge-Console": "1" }, body })).status, 403, "not JSON");
    const outside = await fetch(url, { method: "POST", headers: { ...json, "X-Forge-Console": "1" }, body: JSON.stringify({ path: base }) });
    assert.equal(outside.status, 400, "outside the projects folder");

    const ok = await fetch(url, { method: "POST", headers: { ...json, "X-Forge-Console": "1", Origin: `http://127.0.0.1:${port}` }, body });
    assert.equal(ok.status, 200, await ok.clone().text());
    assert.ok(fs.existsSync(path.join(projects, "notes", "memory", "ops", "project.json")));
    assert.ok((await ok.json()).projectId, "returns the new project's id so the Console can open it");

    const post = (p, b, extra = {}) => fetch(`http://127.0.0.1:${port}${p}`, { method: "POST", headers: { ...json, "X-Forge-Console": "1", ...extra }, body: JSON.stringify(b) });
    // The Forge Guide is listed first, read-only, with a live checklist
    const plist = (await (await fetch(`http://127.0.0.1:${port}/api/console/projects`)).json()).projects;
    assert.equal(plist[0].id, "forge-guide");
    const gb = await (await fetch(`http://127.0.0.1:${port}/api/console/board?project=forge-guide`)).json();
    assert.equal(gb.boardSource, "guide");
    assert.ok(gb.issues.length >= 5 && gb.content.flows.items.length === 5);
    assert.equal((await post("/api/console/issue", { id: "guide-1", stateId: "g-done" })).status, 400, "guide is read-only");
    const lib = await (await fetch(`http://127.0.0.1:${port}/api/console/library`)).json();
    assert.ok(lib.articles.length >= 20 && lib.projects[0].id === "forge-guide");

    // Setup screen data
    const st = await (await fetch(`http://127.0.0.1:${port}/api/console/setup`)).json();
    assert.equal(st.local, true);
    assert.ok(st.tools.find((t) => t.name === "agentmemory" && t.on && t.locked));
    assert.ok(!st.tools.some((t) => t.name === "linear"), "Linear is an account, not a tool switch");
    assert.equal(st.linear.enabled, false);

    const cfgFile = path.join(forgeDir, "config.json");
    // Switches need the Console header, like every action
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/console/tool`, { method: "POST", headers: json, body: JSON.stringify({ name: "filesystem", on: true }) })).status, 403);
    assert.equal((await post("/api/console/tool", { name: "filesystem", on: true })).status, 200);
    assert.deepEqual(JSON.parse(fs.readFileSync(cfgFile, "utf8")).mcp.enable, ["filesystem"]);
    assert.equal((await post("/api/console/tool", { name: "agentmemory", on: false })).status, 400, "memory can't be turned off");
    assert.equal((await post("/api/console/linear", { enabled: true })).status, 200);
    assert.equal(JSON.parse(fs.readFileSync(cfgFile, "utf8")).linear.enabled, true);
    // Keys: status only, never values
    const st2raw = await (await fetch(`http://127.0.0.1:${port}/api/console/setup`)).text();
    assert.ok(!st2raw.includes("sk-ant-test-secret-value"), "key value never leaves the server");
    const st2 = JSON.parse(st2raw);
    assert.equal(st2.keys.find((k) => k.name === "ANTHROPIC_API_KEY").set, true);
    assert.equal(st2.keys.find((k) => k.name === "BRAVE_API_KEY").set, false);
    assert.equal((await post("/api/console/tool", { name: "brave-search", on: true })).status, 200);
    const st3 = await (await fetch(`http://127.0.0.1:${port}/api/console/setup`)).json();
    assert.equal(st3.keys.find((k) => k.name === "BRAVE_API_KEY").needed, true, "a switched-on tool flags its missing key");
    assert.equal((await post("/api/console/key", { name: "PATH" })).status, 400, "only Forge's three keys");
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/console/key`, { method: "POST", headers: json, body: JSON.stringify({ name: "BRAVE_API_KEY" }) })).status, 403);
    assert.equal((await post("/api/console/key/snooze", { name: "ANTHROPIC_API_KEY" })).status, 200);
    assert.ok(JSON.parse(fs.readFileSync(cfgFile, "utf8")).keys.ANTHROPIC_API_KEY.snoozedUntil);
    const up = await (await fetch(`http://127.0.0.1:${port}/api/console/update`)).json();
    assert.ok(up.current, "update check reports your version");
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/console/update`, { method: "POST", headers: json, body: "{}" })).status, 403, "update needs the Console header");

    // Repo names are checked before anything runs
    assert.equal((await post("/api/console/github/clone", { repo: "../../evil" })).status, 400);
    assert.equal((await post("/api/console/github/clone", { repo: "a/b; rm -rf ~" })).status, 400);
  } finally {
    child.kill();
  }
});

test("forge-config finds the install it lives in when FORGE_DIR isn't set", async () => {
  const { configPath } = await import("../bin/forge-config.mjs");
  const own = path.resolve(HERE, "..", "..");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "forge-home-"));
  const p = configPath({});
  assert.ok(p === path.join(own, "config.json") || p.startsWith(os.homedir()), p);
  assert.equal(configPath({ FORGE_CONFIG: path.join(home, "x.json") }), path.join(home, "x.json"));
  assert.equal(configPath({ FORGE_DIR: home }), path.join(home, "config.json"));
});

test("project agents stay in the project; old folder link converts safely", { skip: process.platform === "win32" }, async () => {
  const { projects } = sandbox();
  const forgeGlobal = path.resolve(HERE, "..");
  const globalAgents = path.join(forgeGlobal, ".cursor", "agents");
  const before = fs.readdirSync(globalAgents).sort();
  const dir = path.join(projects, "app");
  // Old layout: the whole folder linked to the global agents.
  fs.mkdirSync(path.join(dir, ".cursor"), { recursive: true });
  fs.symlinkSync(globalAgents, path.join(dir, ".cursor", "agents"));
  const cfg = path.join(path.dirname(projects), "config.json");
  const r = await runForgeInit(dir, { ...process.env, HOME: path.dirname(projects), FORGE_CONFIG: cfg });
  assert.equal(r.ok, true, r.output);
  const projAgents = path.join(dir, ".cursor", "agents");
  assert.equal(fs.lstatSync(projAgents).isSymbolicLink(), false, "now a real folder");
  assert.deepEqual(fs.readdirSync(globalAgents).sort(), before, "global agents untouched");
  assert.deepEqual(fs.readdirSync(projAgents).sort(), before.filter((f) => f.endsWith(".md")));
  // A project's own agent stays in the project.
  fs.writeFileSync(path.join(projAgents, "pack-demo.md"), "# demo\n");
  assert.equal(fs.existsSync(path.join(globalAgents, "pack-demo.md")), false);
});

test("new users get only the safe MCP servers; config turns others on", async () => {
  const { buildMcp, enabledServers } = await import("../bin/forge-mcp.mjs");
  const catalog = JSON.parse(fs.readFileSync(path.resolve(HERE, "..", "templates", "mcp-servers.json"), "utf8"));
  assert.deepEqual(enabledServers(catalog, {}).sort(), ["agentmemory", "github", "playwright"]);
  const on = Object.keys(buildMcp(catalog, { linear: { enabled: true }, mcp: { enable: ["filesystem"], disable: ["playwright"] } }).mcpServers).sort();
  assert.deepEqual(on, ["agentmemory", "filesystem", "github", "linear"]);
});

test("forge-release picks the newest real version tag", async () => {
  const { newestTag } = await import("../bin/forge-release.mjs");
  assert.equal(newestTag(["v0.9.0", "v0.10.0", "v0.10.0-rc", "v0.2.1", "junk"]), "v0.10.0");
  assert.equal(newestTag([]), "");
});

test("release notes: plain words for each release between yours and the newest", async () => {
  const { parseReleaseNotes } = await import("../bin/forge-release.mjs");
  const md = "# Changelog\n\n## v0.1.3 (2026-12-11)\n\n### In plain words\n\n- Keys **in** the `Console`.\n\n### Details\n\n- tech\n\n" +
    "## v0.1.2 (2026-12-10)\n\n### In plain words\n\n- Faster Mac install.\n\n## v0.1.1\n\n- old\n";
  const r = parseReleaseNotes(md, "v0.1.1", "v0.1.3");
  assert.deepEqual(r.map((x) => x.version), ["v0.1.3", "v0.1.2"]);
  assert.deepEqual(r[0].notes, ["Keys in the Console."], "markdown stripped, details left out");
  assert.equal(r[0].date, "2026-12-11");
  assert.deepEqual(parseReleaseNotes(md, "v0.1.3", "v0.1.3"), [], "nothing newer than yours");
});

test("keys: rotate reminder by the date saved, never the value", async () => {
  const { keyStatus } = await import("../console/lib/keys.mjs");
  const now = Date.parse("2026-12-11T00:00:00Z");
  const env = { ANTHROPIC_API_KEY: "x", CURSOR_API_KEY: "y", BRAVE_API_KEY: "z" };
  const day = 86400000;
  const cfg = { keys: {
    ANTHROPIC_API_KEY: { savedAt: new Date(now - 100 * day).toISOString() },
    CURSOR_API_KEY: { savedAt: new Date(now - 10 * day).toISOString() },
    BRAVE_API_KEY: { snoozedUntil: new Date(now + 5 * day).toISOString() } } };
  const k = Object.fromEntries(keyStatus([], env, cfg, now).map((x) => [x.name, x]));
  assert.equal(k.ANTHROPIC_API_KEY.rotateDue, true, "older than 90 days");
  assert.equal(k.ANTHROPIC_API_KEY.ageDays, 100);
  assert.equal(k.CURSOR_API_KEY.rotateDue, false);
  assert.equal(k.BRAVE_API_KEY.rotateDue, false, "snoozed");
  assert.equal(keyStatus([], env, {}, now)[0].rotateDue, true, "no date known: suggest rotating");
  assert.equal(keyStatus([], {}, {}, now)[0].rotateDue, false, "not set: nothing to rotate");
  assert.ok(!JSON.stringify(keyStatus([], env, cfg, now)).includes('"x"'));
});

test("Forge Guide: articles, diagrams, glossary, and a library that finds them", async () => {
  const { loadArticles, guideContent, guideBoard } = await import("../console/lib/guide.mjs");
  const arts = loadArticles();
  assert.ok(arts.length >= 20, "about 20 articles");
  for (const a of arts) {
    assert.ok(a.title && a.section && a.summary && a.body.length > 300, "article " + a.id + " is complete");
    assert.ok(!/\u2014/.test(a.body + a.title + a.summary), "no em dashes in " + a.id);
  }
  assert.deepEqual([...new Set(arts.map((a) => a.section))], ["Getting set up", "How Forge works", "Learn AI"]);
  const c = guideContent();
  assert.equal(c.flows.items.length, 5);
  assert.ok(c.tabs.find((t) => t.kind === "glossary").terms.length >= 40);
  assert.ok(!JSON.stringify(c).includes("\u2014"));
  const b = guideBoard({ github: { signedIn: true }, linear: { enabled: false } }, 0);
  assert.equal(b.issues.find((i) => i.title === "Sign in to GitHub").statusType, "completed", "checklist ticks from real setup");
  assert.equal(b.issues.find((i) => i.title === "Add your first project").statusType, "unstarted");

  globalThis.window = {};
  const src = fs.readFileSync(path.resolve(HERE, "..", "console", "library.js"), "utf8");
  new Function("window", src)(globalThis.window);
  const L = globalThis.window.ForgeLibrary;
  const data = { articles: arts, projects: [{ id: "forge-guide", name: "Forge Guide", content: c, issues: [] }] };
  const top = (q) => L.search(q, data, {})[0];
  assert.equal(top("what is MCP").e.article, "mcp-explained");
  assert.equal(top("how do I add a project").e.article, "first-project");
  assert.equal(top("rotate my api keys").e.article, "api-keys");
  assert.ok(L.search("contxt window", data, {}).some((r) => r.e.title.toLowerCase().includes("context")), "typos still find it");
  assert.ok(L.md("| a | b |\n|---|---|\n| 1 | 2 |").includes("<table"), "tables render");
  assert.ok(!L.md("[x](javascript:alert(1))").includes("href"), "only https links");
});

test("restart needs the Console header; mac app script is valid bash", async () => {
  const { execFileSync } = await import("node:child_process");
  execFileSync("bash", ["-n", path.resolve(HERE, "..", "scripts", "forge-mac-app.sh")]);
  const { base, projects } = sandbox();
  const forgeDir = path.join(base, "fc"); fs.mkdirSync(forgeDir);
  fs.writeFileSync(path.join(forgeDir, "config.json"), JSON.stringify({ projectsPath: projects }));
  const env = { ...process.env, HOME: base, FORGE_CONFIG: path.join(forgeDir, "config.json"), FORGE_CONSOLE_SNAPSHOT: path.join(base, "s.json") };
  delete env.FORGE_DIR;
  const { child, port } = await startServer(env);
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/console/restart`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(r.status, 403);
  } finally { child.kill(); }
});

test("Library has the Glossary: terms A to Z from every project", async () => {
  globalThis.window = {};
  new Function("window", fs.readFileSync(path.resolve(HERE, "..", "console", "library.js"), "utf8"))(globalThis.window);
  const L = globalThis.window.ForgeLibrary;
  const { guideContent, loadArticles } = await import("../console/lib/guide.mjs");
  const mine = { id: "app", name: "My App", content: { tabs: [{ id: "glossary", kind: "glossary", terms: [{ name: "Zebra mode", kind: "Concept", text: "A dark theme." }] }] }, issues: [] };
  const data = { articles: loadArticles(), projects: [{ id: "forge-guide", name: "Forge Guide", content: guideContent(), issues: [] }, mine] };
  const main = { innerHTML: "" };
  globalThis.document = { activeElement: null, getElementById: () => null };
  Object.assign(L.state, { view: "glossary", gscope: "all", q: "", article: "" });
  L.render(main, { data, projectId: "app" });
  assert.ok(main.innerHTML.includes('id="term-mcp"') && main.innerHTML.includes("Zebra mode"), "guide and project terms together");
  assert.ok(main.innerHTML.indexOf("Zebra mode") > main.innerHTML.indexOf('id="term-mcp"'), "sorted A to Z");
  L.state.gscope = "this"; L.render(main, { data, projectId: "app" });
  assert.ok(main.innerHTML.includes("Zebra mode") && !main.innerHTML.includes('id="term-mcp"'), "this project only");
  const hit = L.search("mcp server", data, {}).find((r) => r.e.type === "Term");
  assert.ok(hit, "terms still searchable");
  delete globalThis.document;
});

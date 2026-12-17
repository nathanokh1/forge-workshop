/**
 * The local Board reads Linear live, and never passes anything else off as Linear cards.
 * Runs the real Console server against a stand-in Linear (FORGE_LINEAR_API).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { projectRefs, isLinked } from "../console/lib/linear.mjs";

const GLOBAL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const P_UUID = "0f3d8210-f1c8-4b3e-845c-853049d9bffd", TEAM = "df552ac0-3ef6-4947-b7aa-07bc02e7cf8a";
const S = { backlog: "11111111-1111-4111-8111-111111111111", todo: "22222222-2222-4222-8222-222222222222", prog: "33333333-3333-4333-8333-333333333333", done: "44444444-4444-4444-8444-444444444444" };

/** A small stand-in for Linear's GraphQL API. Accepts the UUID or the URL slug, like Linear; not "P-NOK-1". */
function fakeLinear(key) {
  const issues = [
    { id: "aaaaaaaa-0000-4000-8000-000000000370", identifier: "NOK-370", title: "Security and Artifacts tabs", state: S.done },
    { id: "aaaaaaaa-0000-4000-8000-000000000316", identifier: "NOK-316", title: "Move Forge to Anvil", state: S.prog },
    { id: "aaaaaaaa-0000-4000-8000-000000000378", identifier: "NOK-378", title: "Honest cards", state: S.backlog },
  ];
  const states = [
    { id: S.backlog, name: "Backlog", type: "backlog", position: 0, color: "#bbb" },
    { id: S.todo, name: "Todo", type: "unstarted", position: 1, color: "#ccc" },
    { id: S.prog, name: "In Progress", type: "started", position: 2, color: "#ff0" },
    { id: S.done, name: "Done", type: "completed", position: 3, color: "#0f0" },
  ];
  const stateOf = (id) => { const s = states.find((x) => x.id === id); return { id: s.id, name: s.name, type: s.type }; };
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const { query, variables } = JSON.parse(body);
      calls.push({ auth: req.headers.authorization, query, variables });
      const send = (o) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
      if (req.headers.authorization !== key && req.headers.authorization !== "Bearer " + key) return send({ errors: [{ message: "Authentication required, not authenticated", extensions: { code: "AUTHENTICATION_ERROR" } }] });
      if (/project\(id:/.test(query)) {
        if (variables.id !== P_UUID && variables.id !== "forge-1f09f9a031ff") return send({ errors: [{ message: "Entity not found: Project" }], data: null });
        return send({ data: { project: { id: P_UUID, name: "Forge", url: "https://linear.app/x/project/forge-1f09f9a031ff", color: "#c49e44", description: "", slugId: "1f09f9a031ff",
          teams: { nodes: [{ id: TEAM, key: "NOK" }] }, projectMilestones: { nodes: [{ id: "55555555-5555-4555-8555-555555555555", name: "M1", sortOrder: 1, description: "" }] } } } });
      }
      if (/projects\(first: 100/.test(query)) {
        const all = [{ id: P_UUID, name: "Forge", slugId: "1f09f9a031ff" }, { id: "77777777-7777-4777-8777-777777777777", name: "Atelier", slugId: "a1b2c3d4e5f6" }];
        return send({ data: { projects: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: all.map((p) => ({ ...p, url: "", color: "", description: "", teams: { nodes: [{ id: TEAM, key: "NOK" }] }, projectMilestones: { nodes: [] } })) } } });
      }
      if (/projects\(first/.test(query)) {
        if (fake.noFilter) return send({ errors: [{ message: "Field \"slugId\" is not defined by type ProjectFilter" }] });
        // Real Linear: search by slug id or by name.
        const all = [{ id: P_UUID, name: "Forge", slugId: "1f09f9a031ff" }, { id: "77777777-7777-4777-8777-777777777777", name: "Atelier", slugId: "a1b2c3d4e5f6" }];
        const hits = all.filter((p) => p.slugId === variables.slug || p.name.toLowerCase() === String(variables.name).toLowerCase());
        return send({ data: { projects: { nodes: hits.map((p) => ({ ...p, url: "https://linear.app/x/project/" + p.slugId, color: "", description: "", teams: { nodes: [{ id: TEAM, key: "NOK" }] }, projectMilestones: { nodes: [] } })) } } });
      }
      if (/team\(id:/.test(query)) return send({ data: { team: { id: TEAM, key: "NOK", states: { nodes: states }, labels: { nodes: [{ id: "66666666-6666-4666-8666-666666666666", name: "Change", color: "" }] } } } });
      if (/issues\(first/.test(query)) return send({ data: { issues: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: issues.map((i) => ({
        id: i.id, identifier: i.identifier, title: i.title, url: "https://linear.app/x/issue/" + i.identifier, updatedAt: "2026-12-16T00:00:00Z", description: "", priorityLabel: "No priority",
        state: stateOf(i.state), labels: { nodes: [] }, projectMilestone: null, assignee: null })) } } });
      if (/issueUpdate/.test(query)) { const i = issues.find((x) => x.id === variables.id); if (i && variables.input.stateId) i.state = variables.input.stateId; return send({ data: { issueUpdate: { success: !!i } } }); }
      if (/issueCreate/.test(query)) { const n = "NOK-" + (400 + issues.length); issues.push({ id: "aaaaaaaa-0000-4000-8000-0000000004" + String(issues.length).padStart(2, "0"), identifier: n, title: variables.input.title, state: variables.input.stateId || S.backlog }); return send({ data: { issueCreate: { success: true, issue: { identifier: n } } } }); }
      send({ errors: [{ message: "unknown query" }] });
    });
  });
  const fake = { server, issues, calls, noFilter: false };
  return fake;
}

function makeProject(base, name, linear) {
  const dir = path.join(base, name);
  fs.mkdirSync(path.join(dir, "memory", "ops"), { recursive: true });
  fs.writeFileSync(path.join(dir, "memory", "backlog.md"), "# Backlog\n\n## Ideas not yet on Linear\n\n- An idea\n- Another idea\n");
  fs.writeFileSync(path.join(dir, "memory", "ops", "project.json"), JSON.stringify({ name, path: dir, ...(linear ? { linear } : {}) }));
  return dir;
}

async function startConsole(env) {
  const port = 22000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [path.join(GLOBAL, "console", "server.mjs")], { env: { ...env, FORGE_CONSOLE_PORT: String(port) }, stdio: "ignore" });
  const url = (p) => `http://127.0.0.1:${port}${p}`;
  for (let i = 0; i < 50; i++) { try { await fetch(url("/api/console/status")); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  return { child, url, get: async (p) => (await fetch(url(p))).json(),
    post: (p, b) => fetch(url(p), { method: "POST", headers: { "Content-Type": "application/json", "X-Forge-Console": "1" }, body: JSON.stringify(b) }) };
}

function setup(withKey) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "forge-linear-"))), cfg = path.join(base, "cfg");
  const linked = makeProject(base, "forge", { projectId: "P-NOK-1", projectUuid: P_UUID, projectUrl: "https://linear.app/x/project/forge-1f09f9a031ff" });
  const notes = makeProject(base, "notes", null);
  fs.mkdirSync(cfg);
  fs.writeFileSync(path.join(cfg, "config.json"), JSON.stringify({ projects: [{ id: "forge", name: "forge", path: linked }, { id: "notes", name: "notes", path: notes }] }));
  const env = { ...process.env, HOME: base, USERPROFILE: base, FORGE_CONFIG: path.join(cfg, "config.json"), FORGE_CONSOLE_SNAPSHOT: path.join(base, "snap.json"),
    FORGE_SECURITY_AUTOSYNC: "0", FORGE_LINEAR_CACHE: path.join(base, "cache") };
  delete env.FORGE_DIR; delete env.LINEAR_API_KEY;
  if (withKey) env.LINEAR_API_KEY = withKey;
  return { base, env };
}

test("project ids: the UUID first, then the URL slug, and a short id like P-NOK-1 last", () => {
  assert.deepEqual(projectRefs({ projectId: "P-NOK-1", projectUuid: P_UUID, projectUrl: "https://linear.app/x/project/forge-1f09f9a031ff" }),
    [P_UUID, "forge-1f09f9a031ff", "P-NOK-1"]);
  assert.deepEqual(projectRefs({ projectId: "P-NOK-1" }), ["P-NOK-1"]);
  assert.equal(isLinked({ projectId: "P-NOK-1" }), true);
  assert.equal(isLinked({}), false);
});

test("the Board reads Linear live, moves write to Linear, and changes made in Linear show up", { skip: process.platform === "win32" }, async () => {
  const fake = fakeLinear("lin_api_test");
  await new Promise((r) => fake.server.listen(0, "127.0.0.1", r));
  const { env } = setup("lin_api_test");
  env.FORGE_LINEAR_API = `http://127.0.0.1:${fake.server.address().port}/graphql`;
  for (const k of ["HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy"]) delete env[k];
  const c = await startConsole(env);
  try {
    const b = await c.get("/api/console/board?project=forge");
    assert.equal(b.boardSource, "linear");
    assert.equal(b.linearError, null);
    assert.equal(b.project.id, "forge", "the page keeps its own project id");
    assert.deepEqual(b.issues.map((i) => i.id + " " + i.status), ["NOK-370 Done", "NOK-316 In Progress", "NOK-378 Backlog"]);
    assert.ok(!b.issues.some((i) => /^LOC-/.test(i.id)));
    assert.deepEqual(b.statuses.map((s) => s.name), ["Backlog", "Todo", "In Progress", "Done"], "every column, even empty ones");
    assert.ok(b.linearAt > 0);
    assert.ok(!fake.calls.some((x) => x.variables && x.variables.id === "P-NOK-1"), "the UUID worked, so P-NOK-1 was never sent");

    // Move a card from the Console: Linear changes, and the next read shows it.
    const move = await c.post("/api/console/issue", { id: fake.issues[2].id, stateId: S.prog });
    assert.equal(move.status, 200);
    assert.equal(fake.issues[2].state, S.prog);
    let again = await c.get("/api/console/board?project=forge");
    assert.equal(again.issues.find((i) => i.id === "NOK-378").status, "In Progress");

    // Someone moves a card in Linear itself: the Console picks it up without a rebuild.
    fake.issues[1].state = S.done;
    again = await c.get("/api/console/board?project=forge&fresh=1");
    assert.equal(again.issues.find((i) => i.id === "NOK-316").status, "Done");

    // New cards and change cards go to Linear too.
    const made = await (await c.post("/api/console/issue", { project: "forge", title: "A new card", stateId: S.todo })).json();
    assert.match(made.id, /^NOK-/);
    const ch = await (await c.post("/api/console/change", { project: "forge", target: "Board", summary: "Rename it" })).json();
    assert.match(ch.id, /^NOK-/);

    // A project with no Linear link shows its local notes, labeled as such.
    const notes = await c.get("/api/console/board?project=notes");
    assert.equal(notes.boardSource, "local");
    assert.ok(notes.issues.every((i) => /^LOC-/.test(i.id)));
    assert.equal((await c.post("/api/console/issue", { id: notes.issues[0].uuid, stateId: "local-done" })).status, 403);
  } finally {
    c.child.kill(); fake.server.close();
  }
});

test("with no key or a refused key, the Board says so and shows the last Linear copy, never backlog.md", { skip: process.platform === "win32" }, async () => {
  const fake = fakeLinear("lin_api_test");
  await new Promise((r) => fake.server.listen(0, "127.0.0.1", r));
  const { env } = setup("lin_api_test");
  env.FORGE_LINEAR_API = `http://127.0.0.1:${fake.server.address().port}/graphql`;
  for (const k of ["HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy"]) delete env[k];

  // No Linear copy saved yet, and no key: an empty Board with the reason. No LOC cards.
  const noKey = { ...env }; delete noKey.LINEAR_API_KEY;
  let c = await startConsole(noKey);
  try {
    const b = await c.get("/api/console/board?project=forge");
    assert.equal(b.boardSource, "linear");
    assert.equal(b.linearError.reason, "no-key");
    assert.match(b.linearError.message, /No Linear key/);
    assert.deepEqual(b.issues, []);
    const move = await c.post("/api/console/issue", { id: fake.issues[0].id, stateId: S.todo });
    assert.equal(move.status, 503);
  } finally { c.child.kill(); }

  // With the key: a good read is saved as the last copy.
  c = await startConsole(env);
  try { assert.equal((await c.get("/api/console/board?project=forge")).issues.length, 3); } finally { c.child.kill(); }

  // Key turned off on purpose: the banner data and the old Linear copy, with its time.
  c = await startConsole(noKey);
  try {
    const b = await c.get("/api/console/board?project=forge");
    assert.equal(b.linearError.reason, "no-key");
    assert.equal(b.stale, true);
    assert.deepEqual(b.issues.map((i) => i.id), ["NOK-370", "NOK-316", "NOK-378"]);
    assert.ok(b.linearAt > 0, "says when the copy is from");
  } finally { c.child.kill(); }

  // A wrong key: Linear refuses it, and the Board says that.
  c = await startConsole({ ...env, LINEAR_API_KEY: "lin_api_wrong" });
  try {
    const b = await c.get("/api/console/board?project=forge");
    assert.equal(b.linearError.reason, "auth");
    assert.equal(b.issues.length, 3);
  } finally { c.child.kill(); fake.server.close(); }
});

test("projects that only name their Linear board in backlog.md still read Linear", { skip: process.platform === "win32" }, async () => {
  const fake = fakeLinear("lin_api_test");
  await new Promise((r) => fake.server.listen(0, "127.0.0.1", r));
  const { base, env } = setup("lin_api_test");
  // How real Forge projects say it: no "linear" in project.json, just a line in the backlog.
  const atelier = makeProject(base, "Atelier", null);
  fs.writeFileSync(path.join(atelier, "memory", "backlog.md"), "# Backlog\n\n- Workspace: nathanokh\n- Team: Portfolio (NOK)\n- Project: Atelier\n- Board: https://linear.app/nathanokh/project/atelier\n");
  const forge2 = makeProject(base, "forge2", null);
  fs.writeFileSync(path.join(forge2, "memory", "backlog.md"), "# Backlog\n\nThe board is Linear: [Forge project](https://linear.app/nathanokh/project/forge-1f09f9a031ff) (team NOK).\n");
  const cfg = JSON.parse(fs.readFileSync(env.FORGE_CONFIG, "utf8"));
  cfg.projects.push({ id: "atelier", name: "Atelier", path: atelier }, { id: "forge2", name: "forge2", path: forge2 });
  fs.writeFileSync(env.FORGE_CONFIG, JSON.stringify(cfg));
  env.FORGE_LINEAR_API = `http://127.0.0.1:${fake.server.address().port}/graphql`;
  for (const k of ["HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy"]) delete env[k];
  const c = await startConsole(env);
  try {
    const a = await c.get("/api/console/board?project=atelier");
    assert.equal(a.boardSource, "linear", JSON.stringify(a.linearError));
    assert.equal(a.linearError, null);
    assert.equal(a.project.linearId, "77777777-7777-4777-8777-777777777777");
    assert.ok(!a.issues.some((i) => /^LOC-/.test(i.id)));
    fake.noFilter = true;
    const again = await c.get("/api/console/board?project=atelier&fresh=1");
    assert.equal(again.linearError, null, "found by listing projects when the search filter is refused");
    const f = await c.get("/api/console/board?project=forge2&fresh=1");
    assert.equal(f.boardSource, "linear", JSON.stringify(f.linearError));
    assert.equal(f.project.linearId, P_UUID);
  } finally {
    c.child.kill(); fake.server.close();
  }
});

test("an old saved project list (snapshot.json from an earlier version) doesn't hide the backlog link", { skip: process.platform === "win32" }, async () => {
  const fake = fakeLinear("lin_api_test");
  await new Promise((r) => fake.server.listen(0, "127.0.0.1", r));
  const { base, env } = setup("lin_api_test");
  const atelier = makeProject(base, "Atelier", null);
  fs.writeFileSync(path.join(atelier, "memory", "backlog.md"), "# Backlog\n\n- Project: Atelier\n- Board: https://linear.app/nathanokh/project/atelier\n");
  const cfg = JSON.parse(fs.readFileSync(env.FORGE_CONFIG, "utf8"));
  cfg.projects.push({ id: "atelier", name: "Atelier", path: atelier });
  fs.writeFileSync(env.FORGE_CONFIG, JSON.stringify(cfg));
  // What v0.1.16 saved: Atelier marked as not linked, with its backlog lines as LOC cards.
  fs.writeFileSync(env.FORGE_CONSOLE_SNAPSHOT, JSON.stringify({ generatedAt: "2026-12-16T00:00:00Z", projects: [
    { id: "atelier", name: "Atelier", path: atelier, url: "", linear: {}, boardSource: "local",
      statuses: [{ id: "backlog", name: "Backlog", type: "backlog" }], issues: [{ id: "LOC-1", title: "Board: https://linear.app/nathanokh/project/atelier", status: "Backlog" }] },
  ] }));
  env.FORGE_LINEAR_API = `http://127.0.0.1:${fake.server.address().port}/graphql`;
  for (const k of ["HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy"]) delete env[k];
  const c = await startConsole(env);
  try {
    const a = await c.get("/api/console/board?project=atelier");
    assert.equal(a.boardSource, "linear", JSON.stringify(a.linearError));
    assert.equal(a.linearError, null);
    assert.equal(a.project.linearId, "77777777-7777-4777-8777-777777777777");
    assert.ok(!a.issues.some((i) => /^LOC-/.test(i.id)));
  } finally {
    c.child.kill(); fake.server.close();
  }
});

test("the Board screen has the honest banners", () => {
  const js = fs.readFileSync(path.join(GLOBAL, "console", "console.js"), "utf8");
  assert.ok(js.includes("Can\\'t reach Linear. These are not your live cards."));
  assert.ok(js.includes("Local notes, not Linear."));
  assert.ok(js.includes("Updated from Linear at "));
  assert.ok(js.includes('data-act="refresh">Retry'));
});

test("switching projects never sticks on Loading, and Security keeps sharing in a window at the top", () => {
  const js = fs.readFileSync(path.join(GLOBAL, "console", "console.js"), "utf8");
  // The status line copes with no board yet (it used to crash right after a switch).
  assert.match(js, /if \(!S\.board\) msg = /);
  // A switch during a load starts the new project's load instead of being ignored.
  assert.match(js, /S\.loading && S\.loadingFor === S\.projectId/);
  assert.ok(!/if \(!S\.projectId \|\| S\.loading\) return;/.test(js));
  // Security: groups, list and card views, and Site sharing as a window, not a bottom panel.
  for (const s of ["SEC_CATS", "data-act=\"sec-view\"", "data-act=\"hr-open\"", "function hrSheet("]) assert.ok(js.includes(s), s);
  assert.ok(!js.includes("hostedRatingsPanel"));
  const css = fs.readFileSync(path.join(GLOBAL, "console", "console.css"), "utf8");
  assert.match(css, /prefers-reduced-motion: no-preference[\s\S]*translateY\(-2px\)/);
});

test("a project with no Linear link uses the Linear project with its name; Project settings can link, turn off and turn on", { skip: process.platform === "win32" }, async () => {
  const fake = fakeLinear("lin_api_test");
  await new Promise((r) => fake.server.listen(0, "127.0.0.1", r));
  const { base, env } = setup("lin_api_test");
  // Like Bap: a Linear project with the same name exists, but nothing in the files links it.
  const atelier = makeProject(base, "atelier", null);
  const cfg = JSON.parse(fs.readFileSync(env.FORGE_CONFIG, "utf8"));
  cfg.projects.push({ id: "atelier", name: "atelier", path: atelier });
  fs.writeFileSync(env.FORGE_CONFIG, JSON.stringify(cfg));
  env.FORGE_LINEAR_API = `http://127.0.0.1:${fake.server.address().port}/graphql`;
  for (const k of ["HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy"]) delete env[k];
  const c = await startConsole(env);
  try {
    const a = await c.get("/api/console/board?project=atelier");
    assert.equal(a.boardSource, "linear", JSON.stringify(a.linearError));
    assert.equal(a.project.linearId, "77777777-7777-4777-8777-777777777777");
    const n = await c.get("/api/console/board?project=notes");
    assert.equal(n.boardSource, "local", "no Linear project is named notes");

    const st = await c.get("/api/console/project-status?project=atelier");
    assert.equal(st.linear.state, "ok");
    assert.match(st.linear.text, /found by its name/);
    assert.ok(st.linear.choices.length >= 2);
    assert.equal(st.folder.state, "warn", "not a git repo");

    assert.equal((await c.post("/api/console/project-link", { project: "atelier", off: true })).status, 200);
    assert.equal((await c.get("/api/console/board?project=atelier&fresh=1")).boardSource, "local");
    assert.equal((await c.get("/api/console/project-status?project=atelier")).linear.state, "off");

    assert.equal((await c.post("/api/console/project-link", { project: "notes", url: "https://linear.app/x/project/forge-1f09f9a031ff", name: "Forge", id: P_UUID })).status, 200);
    const linked = await c.get("/api/console/board?project=notes&fresh=1");
    assert.equal(linked.boardSource, "linear");
    assert.equal(linked.project.linearId, P_UUID);
    assert.equal((await c.post("/api/console/project-link", { project: "notes", url: "https://evil.example/x" })).status, 400);

    assert.equal((await c.post("/api/console/project-link", { project: "atelier" })).status, 200);
    assert.equal((await c.get("/api/console/board?project=atelier&fresh=1")).boardSource, "linear", "turned on again: found by name");
  } finally {
    c.child.kill(); fake.server.close();
  }
});

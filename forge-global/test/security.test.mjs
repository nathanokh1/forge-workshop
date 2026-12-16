/**
 * Security: threat library and per-project ratings. Run: node --test forge-global/test/
 * Fixtures here are test data only; nothing is seeded into a real library.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SecurityError, ensureSecurityIgnored, libraryPath, readLibrary, readRatings, setRating, setRoadmap } from "../console/lib/security.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "forge-sec-"));
const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

function fixtureLibrary() {
  const dir = tmp(), file = libraryPath(path.join(dir, "config.json"));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ version: 1, syncedAt: "2026-12-14T00:00:00Z", entries: [
    { id: "t1", name: "Test threat", type: "threat", source: "TEST-1", short: "s", long: "l", vectors: ["v1"], roadmap: ["Step one", "Step two"] },
    { id: "t2", name: "Test vector", type: "vector", source: "TEST-2", roadmap: [{ id: "a", text: "A" }] },
    { id: "bad", name: "No type" },
    { id: "t1", name: "Duplicate", type: "audit" },
  ] }));
  return readLibrary(file);
}
function project() {
  const root = tmp();
  git(root, "init", "-q");
  return root;
}
function writeAudits(root, audits) {
  fs.mkdirSync(path.join(root, ".forge", "security"), { recursive: true });
  fs.writeFileSync(path.join(root, ".forge", "security", "audits.json"), JSON.stringify({ version: 1, audits }));
}

test("library: entries are checked, roadmap strings get ids, bad and duplicate ones are skipped", () => {
  const lib = fixtureLibrary();
  assert.deepEqual(lib.entries.map((e) => e.id), ["t1", "t2"]);
  assert.equal(lib.skipped, 2);
  assert.deepEqual(lib.entries[0].roadmap, [{ id: "r1", text: "Step one" }, { id: "r2", text: "Step two" }]);
  assert.deepEqual(readLibrary(path.join(tmp(), "none.json")), { syncedAt: null, entries: [], skipped: 0 });
});

test("safe is refused without a passing audit of that item", () => {
  const lib = fixtureLibrary(), root = project();
  assert.throws(() => setRating(root, lib, { id: "t1", status: "safe" }), SecurityError);
  writeAudits(root, [
    { id: "au-fail", entry: "t1", result: "fail", ranAt: "2026-12-15T00:00:00Z" },
    { id: "au-other", entry: "t2", result: "pass", ranAt: "2026-12-15T00:00:00Z" },
  ]);
  assert.throws(() => setRating(root, lib, { id: "t1", status: "safe" }), /passing audit/);
  assert.throws(() => setRating(root, lib, { id: "t1", status: "safe", auditId: "au-other" }), /isn't for this item/);
  assert.throws(() => setRating(root, lib, { id: "t1", status: "safe", auditId: "au-fail" }), SecurityError);
  assert.equal(readRatings(root).t1, undefined, "nothing saved by a refused change");

  writeAudits(root, [
    { id: "au-old", entry: "t1", result: "pass", ranAt: "2026-12-10T00:00:00Z" },
    { id: "au-new", entry: "t1", result: "pass", ranAt: "2026-12-15T00:00:00Z" },
  ]);
  const r = setRating(root, lib, { id: "t1", status: "safe", now: new Date("2026-12-16T00:00:00Z") });
  assert.equal(r.status, "safe");
  assert.equal(r.audit.id, "au-new", "links the newest passing audit");
  assert.equal(r.reviewedBy, "Console");
  assert.equal(r.reviewedAt, "2026-12-16T00:00:00.000Z");
});

test("a safe rating written by hand without a passing audit shows as consider", () => {
  const root = project();
  fs.mkdirSync(path.join(root, ".forge", "security"), { recursive: true });
  fs.writeFileSync(path.join(root, ".forge", "security", "ratings.json"), JSON.stringify({ version: 1, ratings: {
    t1: { status: "safe" }, t2: { status: "safe", audit: "gone" }, t3: { status: "high" }, t4: { status: "made-up" },
  } }));
  const r = readRatings(root);
  assert.equal(r.t1.status, "consider");
  assert.match(r.t1.note, /without a passing audit/);
  assert.equal(r.t2.status, "consider");
  assert.equal(r.t3.status, "high");
  assert.equal(r.t4.status, "none");
});

test("other ratings and roadmap ticks; unknown items and statuses are refused", () => {
  const lib = fixtureLibrary(), root = project();
  assert.equal(setRating(root, lib, { id: "t2", status: "high" }).status, "high");
  assert.equal(setRating(root, lib, { id: "t2", status: "consider" }).status, "consider");
  assert.throws(() => setRating(root, lib, { id: "nope", status: "high" }), /isn't in the threat library/);
  assert.throws(() => setRating(root, lib, { id: "t1", status: "green" }), /Status must be/);
  assert.deepEqual(setRoadmap(root, lib, { id: "t1", item: "r2", done: true }).roadmapDone, ["r2"]);
  assert.deepEqual(setRoadmap(root, lib, { id: "t1", item: "r1", done: true }).roadmapDone.sort(), ["r1", "r2"]);
  assert.deepEqual(setRoadmap(root, lib, { id: "t1", item: "r2", done: false }).roadmapDone, ["r1"]);
  assert.throws(() => setRoadmap(root, lib, { id: "t1", item: "zz", done: true }), /roadmap item/);
  assert.equal(readRatings(root).t1.status, "none");
});

test("ratings stay out of git: .gitignore gets the rule once, and tracked files block saving", () => {
  const lib = fixtureLibrary(), root = project();
  fs.writeFileSync(path.join(root, ".gitignore"), "node_modules/");
  setRating(root, lib, { id: "t1", status: "high" });
  setRating(root, lib, { id: "t2", status: "high" });
  const ignore = fs.readFileSync(path.join(root, ".gitignore"), "utf8");
  assert.equal(ignore.match(/^\.forge\/security\/$/gm).length, 1);
  assert.ok(ignore.startsWith("node_modules/\n"));
  git(root, "add", "-A");
  assert.doesNotMatch(git(root, "ls-files"), /\.forge\/security/);

  const leaky = project();
  fs.mkdirSync(path.join(leaky, ".forge", "security"), { recursive: true });
  fs.writeFileSync(path.join(leaky, ".forge", "security", "ratings.json"), "{}");
  git(leaky, "add", "-A");
  assert.throws(() => ensureSecurityIgnored(leaky), /already tracks/);
  assert.throws(() => setRating(leaky, lib, { id: "t1", status: "high" }), /already tracks/);
});

test("this repo and new projects ignore .forge/security/", () => {
  assert.match(fs.readFileSync(path.join(REPO, ".gitignore"), "utf8"), /^\.forge\/security\/$/m);
  assert.match(fs.readFileSync(path.join(REPO, "forge-global", "templates", "gitignore"), "utf8"), /^\.forge\/security\/$/m);
  assert.equal(git(REPO, "check-ignore", ".forge/security/ratings.json").trim(), ".forge/security/ratings.json");
});

test("server: rating needs the Console header, refuses safe without an audit, and lists the open project's ratings", { skip: process.platform === "win32" }, async () => {
  const { spawn } = await import("node:child_process");
  const base = fs.realpathSync(tmp()), cfgDir = path.join(base, "cfg"), proj = path.join(base, "Proj");
  fs.mkdirSync(path.join(proj, "memory", "ops"), { recursive: true });
  fs.writeFileSync(path.join(proj, "memory", "backlog.md"), "# Backlog\n");
  fs.writeFileSync(path.join(proj, "memory", "ops", "project.json"), JSON.stringify({ name: "Proj", path: proj }));
  git(proj, "init", "-q");
  fs.mkdirSync(path.join(cfgDir, "security"), { recursive: true });
  fs.writeFileSync(path.join(cfgDir, "config.json"), JSON.stringify({ projects: [{ id: "proj", name: "Proj", path: proj }] }));
  fs.writeFileSync(path.join(cfgDir, "security", "library.json"), JSON.stringify({ version: 1, syncedAt: null, entries: [{ id: "t1", name: "Test threat", type: "threat", roadmap: ["One"] }] }));
  const env = { ...process.env, HOME: base, FORGE_CONFIG: path.join(cfgDir, "config.json"), FORGE_CONSOLE_SNAPSHOT: path.join(base, "snap.json") };
  delete env.FORGE_DIR; delete env.LINEAR_API_KEY;
  const port = 19000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [path.join(REPO, "forge-global", "console", "server.mjs")], { env: { ...env, FORGE_CONSOLE_PORT: String(port) }, stdio: "ignore" });
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(`http://127.0.0.1:${port}/api/console/welcome`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    const json = { "Content-Type": "application/json" };
    const post = (p, b, h = { "X-Forge-Console": "1" }) => fetch(`http://127.0.0.1:${port}${p}`, { method: "POST", headers: { ...json, ...h }, body: JSON.stringify(b) });
    assert.equal((await post("/api/console/security/rate", { project: "proj", id: "t1", status: "high" }, {})).status, 403, "no Console header");
    const safe = await post("/api/console/security/rate", { project: "proj", id: "t1", status: "safe" });
    assert.equal(safe.status, 409);
    assert.match((await safe.json()).error, /passing audit/);
    assert.equal((await post("/api/console/security/rate", { project: "proj", id: "t1", status: "high" })).status, 200);
    assert.equal((await post("/api/console/security/roadmap", { project: "proj", id: "t1", item: "r1", done: true })).status, 200);
    const s = await (await fetch(`http://127.0.0.1:${port}/api/console/security?project=proj`)).json();
    assert.equal(s.library.entries[0].id, "t1");
    assert.equal(s.ratings.t1.status, "high");
    assert.deepEqual(s.ratings.t1.roadmapDone, ["r1"]);
    assert.equal(s.canRate, true);
    const g = await (await fetch(`http://127.0.0.1:${port}/api/console/security?project=forge-guide`)).json();
    assert.equal(g.canRate, false);
    assert.match(fs.readFileSync(path.join(proj, ".gitignore"), "utf8"), /^\.forge\/security\/$/m);
  } finally {
    child.kill();
  }
});

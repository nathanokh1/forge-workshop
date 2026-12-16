/**
 * Library sync: OWASP ships with Forge, CISA KEV is fetched. Tested against a fixture KEV
 * feed (the real one is at cisa.gov).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { kevEntries, owaspEntries, syncDue, syncLibrary } from "../console/lib/security-sync.mjs";
import { readLibrary } from "../console/lib/security.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "forge-sync-"));
const NOW = new Date("2026-12-16T12:00:00Z");
const FEED = { vulnerabilities: [
  { cveID: "CVE-2026-1111", vendorProject: "Acme", product: "Widget", vulnerabilityName: "Acme Widget RCE", dateAdded: "2026-12-10", shortDescription: "Remote code execution.", requiredAction: "Apply the vendor patch.", cwes: ["CWE-94"] },
  { cveID: "CVE-2026-2222", vendorProject: "Beta", product: "Gate", vulnerabilityName: "Beta Gate auth bypass", dateAdded: "2026-11-01", shortDescription: "Auth bypass.", requiredAction: "Upgrade.", cwes: [] },
  { cveID: "CVE-2020-0001", vendorProject: "Old", product: "Thing", vulnerabilityName: "Old one", dateAdded: "2020-01-01" },
  { cveID: "not-a-cve", dateAdded: "2026-12-12" },
] };
const okFetch = (feed = FEED) => async () => ({ ok: true, status: 200, json: async () => feed });

test("the shipped OWASP list has both top 10s and every entry is valid", () => {
  const e = owaspEntries();
  assert.equal(e.length, 20);
  assert.equal(e.filter((x) => x.source === "OWASP Top 10:2025").length, 10);
  assert.equal(e.filter((x) => x.source === "OWASP LLM Top 10:2025").length, 10);
  assert.ok(e.every((x) => x.type === "threat" && x.short && x.roadmap.length));
});

test("KEV: only recent, valid CVEs, newest first, as vectors", () => {
  const k = kevEntries(FEED, NOW);
  assert.deepEqual(k.map((x) => x.id), ["kev-CVE-2026-1111", "kev-CVE-2026-2222"]);
  assert.equal(k[0].type, "vector");
  assert.match(k[0].roadmap[1].text, /Apply the vendor patch/);
});

test("sync writes the library, never rates, keeps addedAt, and counts only new entries", async () => {
  const file = path.join(tmp(), "security", "library.json");
  assert.equal(syncDue(file, NOW), true);
  const r1 = await syncLibrary({ file, fetchImpl: okFetch(), now: NOW });
  assert.equal(r1.ok, true);
  assert.equal(r1.total, 22);
  assert.equal(r1.added, 22);
  const lib = readLibrary(file);
  assert.equal(lib.entries.length, 22);
  assert.equal(lib.syncedAt, NOW.toISOString());
  assert.ok(lib.entries.every((e) => e.addedAt === NOW.toISOString()));
  assert.equal(syncDue(file, NOW), false);
  assert.equal(syncDue(file, new Date(NOW.getTime() + 8 * 86400000)), true);

  const later = new Date(NOW.getTime() + 86400000);
  const feed2 = { vulnerabilities: [...FEED.vulnerabilities, { cveID: "CVE-2026-3333", vendorProject: "Gamma", product: "X", dateAdded: "2026-12-16" }] };
  const r2 = await syncLibrary({ file, fetchImpl: okFetch(feed2), now: later });
  assert.equal(r2.added, 1);
  const lib2 = readLibrary(file);
  assert.equal(lib2.entries.find((e) => e.id === "owasp-a01-2025").addedAt, NOW.toISOString(), "first-seen date kept");
  assert.equal(lib2.entries.find((e) => e.id === "kev-CVE-2026-3333").addedAt, later.toISOString());
});

test("when KEV fails, OWASP is still written and the error is reported", async () => {
  const file = path.join(tmp(), "security", "library.json");
  const r = await syncLibrary({ file, fetchImpl: async () => { throw new Error("offline"); }, now: NOW });
  assert.equal(r.ok, false);
  assert.equal(r.total, 20);
  assert.match(r.errors[0], /CISA KEV didn't download \(offline\)/);
  assert.equal(readLibrary(file).entries.length, 20);
});

test("server: Sync library needs the Console header, fills the library, and the Artifacts tab says where it looked", { skip: process.platform === "win32" }, async () => {
  const feed = http.createServer((req, res) => { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(FEED)); });
  await new Promise((r) => feed.listen(0, "127.0.0.1", r));
  const base = fs.realpathSync(tmp()), cfgDir = path.join(base, "cfg"), proj = path.join(base, "Proj");
  fs.mkdirSync(path.join(proj, "memory", "ops"), { recursive: true });
  fs.writeFileSync(path.join(proj, "memory", "backlog.md"), "# Backlog\n");
  fs.writeFileSync(path.join(proj, "memory", "ops", "project.json"), JSON.stringify({ name: "Proj", path: proj }));
  execFileSync("git", ["init", "-q"], { cwd: proj });
  fs.mkdirSync(cfgDir, { recursive: true });
  fs.writeFileSync(path.join(cfgDir, "config.json"), JSON.stringify({ projects: [{ id: "proj", name: "Proj", path: proj }] }));
  const env = { ...process.env, HOME: base, FORGE_CONFIG: path.join(cfgDir, "config.json"), FORGE_CONSOLE_SNAPSHOT: path.join(base, "snap.json"),
    FORGE_KEV_URL: `http://127.0.0.1:${feed.address().port}/kev.json`, FORGE_SECURITY_AUTOSYNC: "0" };
  delete env.FORGE_DIR; delete env.LINEAR_API_KEY; delete env.HTTPS_PROXY; delete env.HTTP_PROXY; delete env.https_proxy; delete env.http_proxy;
  const port = 20000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [path.join(REPO, "forge-global", "console", "server.mjs")], { env: { ...env, FORGE_CONSOLE_PORT: String(port) }, stdio: "ignore" });
  try {
    const url = (p) => `http://127.0.0.1:${port}${p}`;
    for (let i = 0; i < 50; i++) { try { await fetch(url("/api/console/welcome")); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    const before = await (await fetch(url("/api/console/security?project=proj"))).json();
    assert.equal(before.library.entries.length, 0);
    assert.equal(before.canSync, true);
    assert.equal((await fetch(url("/api/console/security/sync"), { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 403);
    const sync = await fetch(url("/api/console/security/sync"), { method: "POST", headers: { "Content-Type": "application/json", "X-Forge-Console": "1" }, body: "{}" });
    const r = await sync.json();
    assert.equal(sync.status, 200, JSON.stringify(r));
    assert.equal(r.total, 22);
    assert.deepEqual(r.errors, []);
    const after = await (await fetch(url("/api/console/security?project=proj"))).json();
    assert.equal(after.library.entries.length, 22);
    assert.deepEqual(after.ratings, {}, "nothing is rated by a sync");
    assert.ok(fs.existsSync(path.join(cfgDir, "security", "library.json")));
    const art = await (await fetch(url("/api/console/artifacts?project=proj"))).json();
    assert.equal(art.found, false);
    assert.equal(art.folder, path.join(proj, ".forge", "artifacts"));
  } finally {
    child.kill();
    feed.close();
  }
});

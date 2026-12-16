/**
 * Windows tray support: no flashing terminal windows, and the Console's status, pause and
 * stop routes that the tray icon uses.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const GLOBAL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("every child process the Console and its tools start is hidden on Windows", () => {
  const files = ["console/server.mjs", "bin/forge-release.mjs", "bin/forge-open.mjs", "orchestrator/lib/notify.js",
    ...fs.readdirSync(path.join(GLOBAL, "console/lib")).filter((f) => f.endsWith(".mjs")).map((f) => "console/lib/" + f)];
  const missing = [];
  for (const f of files) {
    const text = fs.readFileSync(path.join(GLOBAL, f), "utf8");
    // Each spawn/exec call, up to the end of its options object.
    for (const m of text.matchAll(/\b(spawn|spawnSync|execFileSync|execFile|execSync)\(([^;]*?)\)(?:\.unref\(\))?;/gs)) {
      const call = m[0];
      // Mac and Linux only launchers don't need it.
      if (/"(osascript|open|xdg-open|bash|cursor)"/.test(call)) continue;
      // The one window Forge opens on purpose: a terminal where you type a key.
      if (/windowsHide:\s*false/.test(call) && /"start"/.test(call)) continue;
      if (!/windowsHide:\s*true/.test(call)) missing.push(f + ": " + call.slice(0, 80).replace(/\s+/g, " "));
    }
  }
  assert.deepEqual(missing, []);
});

test("tray scripts exist and stay plain ASCII (Windows PowerShell 5.1 reads them as ANSI)", () => {
  for (const f of ["forge-tray.ps1", "forge-tray.vbs", "forge-console.ps1"]) {
    const text = fs.readFileSync(path.join(GLOBAL, "scripts/windows", f), "utf8");
    assert.ok(!/[^\x00-\x7F]/.test(text), f + " has a non-ASCII character");
  }
  const tray = fs.readFileSync(path.join(GLOBAL, "scripts/windows/forge-tray.ps1"), "utf8");
  for (const route of ["/api/console/status", "/api/console/pause", "/api/console/stop"]) assert.ok(tray.includes(route), route);
});

test("Mac menu bar and Linux tray use the same Console routes, and their scripts parse", () => {
  const swift = fs.readFileSync(path.join(GLOBAL, "scripts/mac/ForgeMenu.swift"), "utf8");
  const py = fs.readFileSync(path.join(GLOBAL, "scripts/linux/forge-tray.py"), "utf8");
  for (const route of ["/api/console/status", "/api/console/pause", "/api/console/stop"]) {
    assert.ok(swift.includes(route), "swift " + route);
    assert.ok(py.includes(route), "python " + route);
  }
  for (const f of ["scripts/forge-mac-app.sh", "scripts/linux/forge-tray.sh", "scripts/linux/forge-linux-app.sh"]) execFileSync("bash", ["-n", path.join(GLOBAL, f)]);
  try { execFileSync("python3", ["-c", "import ast,sys; ast.parse(open(sys.argv[1]).read())", path.join(GLOBAL, "scripts/linux/forge-tray.py")]); }
  catch (e) { if (e.code !== "ENOENT") throw e; }
});

test("server: status, pause and stop for the tray", { skip: process.platform === "win32" }, async () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "forge-tray-"))), cfgDir = path.join(base, "cfg");
  fs.mkdirSync(cfgDir, { recursive: true });
  fs.writeFileSync(path.join(cfgDir, "config.json"), JSON.stringify({ projects: [] }));
  const env = { ...process.env, HOME: base, FORGE_CONFIG: path.join(cfgDir, "config.json"), FORGE_CONSOLE_SNAPSHOT: path.join(base, "snap.json"), FORGE_SECURITY_AUTOSYNC: "0" };
  delete env.FORGE_DIR; delete env.LINEAR_API_KEY;
  const port = 21000 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, [path.join(GLOBAL, "console", "server.mjs")], { env: { ...env, FORGE_CONSOLE_PORT: String(port) }, stdio: "ignore" });
  const exited = new Promise((r) => child.on("exit", r));
  try {
    const url = (p) => `http://127.0.0.1:${port}${p}`;
    for (let i = 0; i < 50; i++) { try { await fetch(url("/api/console/status")); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    const post = (p, b, h = { "X-Forge-Console": "1" }) => fetch(url(p), { method: "POST", headers: { "Content-Type": "application/json", ...h }, body: JSON.stringify(b) });
    let s = await (await fetch(url("/api/console/status"))).json();
    assert.equal(s.ok, true);
    assert.equal(s.paused, false);
    assert.match(s.version, /^v\d/);

    assert.equal((await post("/api/console/pause", { paused: true }, {})).status, 403, "needs the Console header");
    assert.equal((await post("/api/console/pause", { paused: true })).status, 200);
    assert.ok(fs.existsSync(path.join(cfgDir, "console-paused")));
    s = await (await fetch(url("/api/console/status"))).json();
    assert.equal(s.paused, true);
    const upd = await (await fetch(url("/api/console/update"))).json();
    assert.equal(upd.reason, "paused", "no update check while paused");

    assert.equal((await post("/api/console/pause", { paused: false })).status, 200);
    assert.equal(fs.existsSync(path.join(cfgDir, "console-paused")), false);

    assert.equal((await post("/api/console/stop", {}, {})).status, 403);
    assert.equal((await post("/api/console/stop", {})).status, 200);
    const code = await Promise.race([exited, new Promise((r) => setTimeout(() => r("still running"), 3000))]);
    assert.equal(code, 0);
  } finally {
    child.kill();
  }
});

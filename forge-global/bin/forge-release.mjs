#!/usr/bin/env node
/**
 * Forge releases: Forge moves only to tagged versions (v0.1.0, v0.2.0, ...).
 *   node forge-release.mjs --version   print the installed version
 *   node forge-release.mjs check       quiet: say so if a newer release is out
 *   node forge-release.mjs update      show what's new, ask, then move to the newest release
 *   node forge-release.mjs update --yes
 *   node forge-release.mjs pin         move a fresh clone to the newest release (installer)
 * Set "updateChannel": "main" in config.json to follow main instead (for Forge developers).
 */
import fs from "fs";
import path from "path";
import readline from "readline";
import { spawnSync } from "child_process";
import { fileURLToPath } from "url";
import { configPath } from "./forge-config.mjs";
import { writeGlobalMcp } from "./forge-mcp.mjs";

const FORGE_GLOBAL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FORGE_DIR = path.dirname(FORGE_GLOBAL);

function git(args, opts = {}) {
  // windowsHide: without it, every git call flashes a terminal window on Windows.
  const r = spawnSync("git", args, { cwd: FORGE_DIR, encoding: "utf8", timeout: opts.timeout || 60000, windowsHide: true });
  return { ok: r.status === 0, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() };
}

export function installedVersion() {
  try {
    const v = fs.readFileSync(path.join(FORGE_DIR, "VERSION"), "utf8").trim();
    return v.startsWith("v") ? v : "v" + v;
  } catch { return "dev"; }
}

function channel() {
  try { return JSON.parse(fs.readFileSync(configPath(), "utf8").replace(/^﻿/, "")).updateChannel === "main" ? "main" : "releases"; }
  catch { return "releases"; }
}

/** Newest v* tag by version order, or "". */
export function newestTag(tags) {
  const parse = (t) => t.replace(/^v/, "").split(/[.-]/).map((n) => (/^\d+$/.test(n) ? Number(n) : n));
  const clean = tags.filter((t) => /^v\d+\.\d+\.\d+$/.test(t));
  clean.sort((a, b) => {
    const x = parse(a), y = parse(b);
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return y[i] - x[i];
    return 0;
  });
  return clean[0] || "";
}

function latestTag() {
  return newestTag(git(["tag", "-l", "v*"]).out.split("\n").filter(Boolean));
}

function sameCommit(a, b) {
  const x = git(["rev-parse", `${a}^{commit}`]).out;
  return x && x === git(["rev-parse", `${b}^{commit}`]).out;
}

function dirty() {
  return git(["status", "--porcelain", "--untracked-files=no"]).out;
}

async function ask(q) {
  if (!process.stdin.isTTY) return false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const a = await new Promise((r) => rl.question(q, r));
  rl.close();
  return /^y/i.test(a.trim());
}

/* ---------- for the Console's Update button ---------- */

const vnum = (v) => String(v || "").replace(/^v/, "").split(".").map((n) => Number(n) || 0);
const newer = (a, b) => { const x = vnum(a), y = vnum(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

/** Plain-words notes for every release after `fromVersion`, up to and including `toTag`, newest first.
 *  Reads CHANGELOG.md as it is in `toTag`. Uses each release's "### In plain words" list. */
export function releaseNotes(fromVersion, toTag) {
  return parseReleaseNotes(git(["show", `${toTag}:CHANGELOG.md`]).out || "", fromVersion, toTag);
}

export function parseReleaseNotes(text, fromVersion, toTag) {
  const out = [];
  for (const block of text.split(/^## /m).slice(1)) {
    const m = block.match(/^(v\d+\.\d+\.\d+)\s*(?:\(([^)]*)\))?/);
    if (!m) continue;
    const [, ver, date] = m;
    if (!newer(ver, fromVersion) || newer(ver, toTag)) continue;
    const plain = block.split(/^### In plain words\s*$/m)[1];
    const lines = (plain || "").split(/^### /m)[0].split("\n")
      .filter((l) => /^\s*[-*] /.test(l)).map((l) => l.replace(/^\s*[-*] /, "").replace(/\*\*/g, "").replace(/`/g, "").trim());
    out.push({ version: ver, date: date || "", notes: lines });
  }
  return out;
}

/** Is a newer release out? fetch=true asks GitHub first. */
export function releaseStatus({ fetch = true } = {}) {
  const current = installedVersion();
  if (!fs.existsSync(path.join(FORGE_DIR, ".git"))) return { current, latest: "", available: false, reason: "not-git" };
  if (channel() === "main") return { current, latest: "", available: false, reason: "main-channel" };
  if (fetch && !git(["fetch", "--tags", "--quiet", "origin"], { timeout: 15000 }).ok) {
    return { current, latest: "", available: false, reason: "offline" };
  }
  const latest = latestTag();
  const available = !!latest && !sameCommit("HEAD", latest) && !git(["merge-base", "--is-ancestor", latest, "HEAD"]).ok;
  return { current, latest, available, notes: available ? releaseNotes(current, latest) : [] };
}

/** Move to the newest release without asking. Returns { ok, from, to } or { ok: false, error }. */
export function applyUpdate() {
  const from = installedVersion();
  if (!fs.existsSync(path.join(FORGE_DIR, ".git"))) return { ok: false, error: "This copy of Forge wasn't installed with git, so it can't update itself." };
  if (dirty()) return { ok: false, error: "Some of Forge's own files were changed on this computer, so updating would overwrite them. Ask your agent to look at the changes in " + FORGE_DIR + ", or reinstall Forge." };
  if (!git(["fetch", "--tags", "--quiet", "origin"], { timeout: 30000 }).ok) return { ok: false, error: "Couldn't reach GitHub. Check your internet and try again." };
  const tag = latestTag();
  if (!tag || sameCommit("HEAD", tag)) return { ok: true, from, to: from, unchanged: true };
  const r = git(["checkout", "-q", tag]);
  if (!r.ok) return { ok: false, error: "The update didn't apply: " + (r.err.split("\n").pop() || "unknown error") };
  try { writeGlobalMcp(); } catch {}
  ensureLaunchers();
  return { ok: true, from, to: installedVersion() };
}

/** Every update puts back the way to open the Console: the Mac app, or the Windows icons. */
function ensureLaunchers() {
  ensureMacApp();
  ensureLinuxTray();
  ensureWindowsShortcuts();
}

/**
 * Windows: rewrite the Desktop and Start Menu icons on every update. That brings back an
 * icon that went missing and points an old one at this install if Forge moved folders.
 */
function ensureWindowsShortcuts() {
  if (process.platform !== "win32") return;
  const script = path.join(FORGE_GLOBAL, "scripts", "windows", "forge-console.ps1");
  if (!fs.existsSync(script)) return;
  spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-InstallShortcut", "-NoBrowser"], { stdio: "ignore", timeout: 30000, windowsHide: true });
}

/**
 * Mac: rebuild Forge Console.app on every update (it only recompiles the menu bar item
 * when its source changed) and put the menu bar item up.
 */
function ensureMacApp() {
  if (process.platform !== "darwin") return;
  const script = path.join(FORGE_GLOBAL, "scripts", "forge-mac-app.sh");
  if (fs.existsSync(script)) spawnSync("bash", [script, "--start"], { stdio: "ignore", timeout: 180000, env: { ...process.env, FORGE_DIR } });
}

/** Linux desktops: refresh the app-menu entry and put the tray icon up. Servers are skipped. */
function ensureLinuxTray() {
  if (process.platform !== "linux") return;
  if (!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY) return;
  const script = path.join(FORGE_GLOBAL, "scripts", "linux", "forge-linux-app.sh");
  if (fs.existsSync(script)) spawnSync("bash", [script, "--start"], { stdio: "ignore", timeout: 30000, env: { ...process.env, FORGE_DIR } });
}

/** A running Console keeps its old code until it restarts, so ask it to. */
async function restartConsole(say = console.log) {
  const port = process.env.FORGE_CONSOLE_PORT || "8771";
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/console/restart`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Forge-Console": "1" }, body: "{}",
      signal: AbortSignal.timeout(3000),
    });
    if (r.ok) say("The Console restarted with the new version.");
    else if (r.status === 404) say("Close the Console and open it again (forge-console) to see the new version.");
  } catch { /* Console isn't running: nothing to do */ }
}

async function update({ yes = false, quiet = false } = {}) {
  const say = (s) => { if (!quiet) console.log(s); };
  if (!fs.existsSync(path.join(FORGE_DIR, ".git"))) { say("Forge isn't a git install here; nothing to update."); return 0; }
  if (dirty()) {
    console.log("Forge has local changes, so it won't update over them:");
    console.log(dirty());
    console.log(`Undo or commit them in ${FORGE_DIR}, then run forge-update again.`);
    return 1;
  }
  const fetched = git(["fetch", "--tags", "--quiet", "origin"]);
  if (!fetched.ok) { console.log("Couldn't reach GitHub. Try again when you're online."); return 1; }

  if (channel() === "main") {
    const behind = git(["rev-list", "--count", "HEAD..origin/main"]).out || "0";
    if (behind === "0") { ensureLaunchers(); say("Forge is up to date with main."); return 0; }
    say(git(["log", "--oneline", "HEAD..origin/main"]).out);
    if (!yes && !(await ask(`Move to the newest main (${behind} change(s))? [y/N] `))) { say("Skipped."); return 0; }
    git(["checkout", "-q", "main"]);
    const r = git(["merge", "--ff-only", "-q", "origin/main"]);
    if (r.ok) { try { writeGlobalMcp(); } catch {} }
    console.log(r.ok ? "Forge updated to the newest main." : r.err);
    if (r.ok) { ensureLaunchers(); await restartConsole(say); }
    return r.ok ? 0 : 1;
  }

  const tag = latestTag();
  if (!tag) { say("No Forge release yet. You're on " + installedVersion() + "."); return 0; }
  if (sameCommit("HEAD", tag)) { ensureLaunchers(); say(`Forge ${tag} is the newest release. You're up to date.`); return 0; }
  const log = git(["log", "--oneline", `HEAD..${tag}`]).out;
  say(`Forge ${tag} is out. You have ${installedVersion()}.`);
  if (log) say(log);
  say("Release notes: CHANGELOG.md");
  if (!yes && !(await ask(`Update to ${tag}? [y/N] `))) { say("Skipped."); return 0; }
  const r = git(["checkout", "-q", tag]);
  if (!r.ok) { console.log(r.err); return 1; }
  try { writeGlobalMcp(); } catch {}
  console.log(`Forge updated to ${tag}. Every project picks it up right away.`);
  ensureLaunchers();
  await restartConsole(say);
  return 0;
}

function check() {
  if (!fs.existsSync(path.join(FORGE_DIR, ".git")) || channel() === "main") return 0;
  if (!git(["fetch", "--tags", "--quiet", "origin"], { timeout: 8000 }).ok) return 0;
  const tag = latestTag();
  if (tag && !sameCommit("HEAD", tag) && !git(["merge-base", "--is-ancestor", tag, "HEAD"]).ok) {
    console.log(`Forge ${tag} is out (you have ${installedVersion()}). Run forge-update to get it.`);
  }
  return 0;
}

function pin() {
  if (channel() === "main") return 0;
  const tag = latestTag();
  if (!tag || dirty()) return 0;
  const r = git(["checkout", "-q", tag]);
  if (r.ok) { try { writeGlobalMcp(); } catch {} console.log(`Forge ${tag}`); }
  return r.ok ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const cmd = args.find((a) => !a.startsWith("-")) || (args.includes("--version") ? "version" : "update");
  let code = 0;
  if (cmd === "version" || args.includes("--version")) console.log(`Forge ${installedVersion()}`);
  else if (cmd === "check") code = check();
  else if (cmd === "pin") code = pin();
  else if (cmd === "update") code = await update({ yes: args.includes("--yes") || args.includes("-y") });
  else { console.error("Usage: forge-release.mjs [--version | check | update [--yes] | pin]"); code = 2; }
  process.exit(code);
}

/**
 * Send a project's artifacts library to GitHub, so a website copy of the Console (which
 * reads the repo's main branch, not this computer) can show it.
 *
 * How a send works, without touching the branch you're on or your other work:
 *   1. fetch the repo's main branch (origin/<default>),
 *   2. in a throwaway git index, start from that branch and swap in this computer's
 *      .forge/artifacts/ folder (and nothing else),
 *   3. make one commit on top of main and push it straight to main.
 * Your own branch can be behind, ahead or mid-work: it isn't used. Private items stay
 * out through the library's managed .gitignore, and .forge/security/ is never staged.
 */

import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DIR = ".forge/artifacts";
// The project's Console content (Flows, Features). Sent with the library, so the website
// shows the same flows, unless GitHub has a newer copy than this computer started from.
export const FLOWS = "docs/console/console.json";
// Agent instructions go too (Connect your AI writes them), so agents working from GitHub
// in the cloud read the same rules. Same guard: never over a newer copy on GitHub.
const SHARED = [FLOWS, "AGENTS.md", "CLAUDE.md"];
// A .gitignore line that hides all of .forge/ also hides the library. Forge only needs
// .forge/security/ kept out, so such a line is narrowed to that.
const WIDE_IGNORE = /^\/?\.forge\/?\s*$/;
const MESSAGE = "Forge: save artifacts library";

function git(root, args, { timeout = 15000, env = {}, input, binary = false } = {}) {
  return new Promise((resolve) => {
    const child = execFile("git", args, { cwd: root, encoding: binary ? "buffer" : "utf8", timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", ...env } },
      (err, stdout, stderr) => resolve({ ok: !err, out: binary ? stdout : String(stdout || "").trim(), err: String(stderr || (err && err.message) || "").trim() }));
    if (input !== undefined) { child.stdin.end(input); }
  });
}

async function defaultBranch(root) {
  const head = await git(root, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  if (head.ok && head.out) return head.out.replace(/^origin\//, "");
  for (const b of ["main", "master"]) if ((await git(root, ["rev-parse", "--verify", "--quiet", "refs/remotes/origin/" + b])).ok) return b;
  const remote = await git(root, ["ls-remote", "--symref", "origin", "HEAD"], { timeout: 30000 });
  const m = remote.out.match(/ref:\s+refs\/heads\/(\S+)\s+HEAD/);
  return m ? m[1] : "";
}

const narrow = (text) => text.split(/\r?\n/).map((l) => (WIDE_IGNORE.test(l) ? ".forge/security/" : l)).join(text.includes("\r\n") ? "\r\n" : "\n");
const hasWide = (text) => text.split(/\r?\n/).some((l) => WIDE_IGNORE.test(l));
function localIgnore(root) { try { return fs.readFileSync(path.join(root, ".gitignore"), "utf8"); } catch { return null; } }

/**
 * Build, in a throwaway index, main's tree with this computer's library swapped in.
 * Returns { tree, base, files } where files are the library paths that differ from main.
 */
async function libraryTree(root, main, fix = false) {
  const base = (await git(root, ["rev-parse", "--verify", "--quiet", "refs/remotes/origin/" + main])).out;
  if (!base) throw new Error("Couldn't find " + main + " from GitHub. Check the project's internet connection and try again.");
  // The working .gitignore decides what git add skips. Narrow a wide .forge/ line first.
  const ignore = localIgnore(root);
  if (fix && ignore !== null && hasWide(ignore)) fs.writeFileSync(path.join(root, ".gitignore"), narrow(ignore));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "forge-index-"));
  const env = { GIT_INDEX_FILE: path.join(tmp, "index") };
  try {
    if (!(await git(root, ["read-tree", base], { env })).ok) throw new Error("git couldn't read " + main + ".");
    const paths = fs.existsSync(path.join(root, DIR)) ? [DIR] : [];
    for (const f of SHARED) {
      if (!fs.existsSync(path.join(root, ...f.split("/")))) continue;
      const atHead = (await git(root, ["rev-parse", "--verify", "--quiet", "HEAD:" + f])).out;
      const onMain = (await git(root, ["rev-parse", "--verify", "--quiet", base + ":" + f])).out;
      if (!onMain || onMain === atHead) paths.push(f);
    }
    if (paths.length) {
      const add = await git(root, ["add", "-A", "--", ...paths], { env, timeout: 60000 });
      if (!add.ok) throw new Error("git add failed: " + add.err);
    }
    // main's own .gitignore, narrowed if it hides all of .forge/ (so the library stays visible there too).
    const mainIgnore = await git(root, ["show", base + ":.gitignore"]);
    if (mainIgnore.ok && hasWide(mainIgnore.out)) {
      const blob = await git(root, ["hash-object", "-w", "--stdin"], { input: narrow(mainIgnore.out) + "\n" });
      await git(root, ["update-index", "--add", "--cacheinfo", "100644," + blob.out + ",.gitignore"], { env });
    }
    const staged = await git(root, ["diff", "--cached", "--name-only", base], { env });
    const changed = staged.out.split("\n").filter(Boolean);
    if (changed.some((f) => f.startsWith(".forge/security"))) throw new Error("Stopped: security ratings were about to be sent. Nothing was sent.");
    if (changed.some((f) => !f.startsWith(DIR + "/") && f !== ".gitignore" && !SHARED.includes(f))) throw new Error("Stopped: something outside .forge/artifacts/ was about to be sent. Nothing was sent.");
    const tree = (await git(root, ["write-tree"], { env })).out;
    return { tree, base, files: changed.filter((f) => f.startsWith(DIR + "/")), flows: changed.includes(FLOWS), changed };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function precheck(root, remoteOk = false) {
  if (!root || (!remoteOk && !fs.existsSync(path.join(root, DIR, "manifest.json")))) return { state: "none", text: "" };
  if (!(await git(root, ["rev-parse", "--is-inside-work-tree"])).ok) return { state: "blocked", text: "This project isn't a git repo, so its artifacts can't go to GitHub." };
  if (!(await git(root, ["remote", "get-url", "origin"])).ok) return { state: "blocked", text: "This project has no GitHub remote (origin) to send to." };
  const ignore = localIgnore(root);
  const ignored = (await git(root, ["check-ignore", "-q", DIR + "/manifest.json"])).ok;
  if (ignored && !(ignore !== null && hasWide(ignore))) return { state: "blocked", text: "The project's .gitignore keeps .forge/artifacts/ out of git. Remove that line so the library can go to GitHub." };
  const main = await defaultBranch(root);
  if (!main) return { state: "blocked", text: "Couldn't tell which branch GitHub shows for this project." };
  return { state: "ok", main };
}

/**
 * Where the library stands against GitHub's main branch, as last fetched. Never throws.
 * state: sent | unsent | blocked | none
 */
export async function artifactsGitState(root) {
  const pre = await precheck(root, true);
  if (pre.state !== "ok") return fs.existsSync(path.join(root || "", DIR, "manifest.json")) ? pre : { state: "none", text: "" };
  const behind = (await remoteOnly(root, pre.main)).length;
  if (!behind && !fs.existsSync(path.join(root, DIR, "manifest.json"))) return { state: "none", main: pre.main, text: "" };
  if (behind) return { state: "behind", main: pre.main, remoteOnly: behind, text: behind + (behind === 1 ? " item is" : " items are") + " on GitHub but not on this computer yet." };
  const ignore = localIgnore(root);
  if (ignore !== null && hasWide(ignore)) return { state: "unsent", main: pre.main, text: "The library isn't on GitHub yet: this project's .gitignore hides all of .forge/. Send fixes that (security ratings stay hidden)." };
  try {
    const onGitHub = (await git(root, ["cat-file", "-e", "refs/remotes/origin/" + pre.main + ":" + DIR + "/manifest.json"])).ok;
    const { files, changed, flows } = await libraryTree(root, pre.main);
    const n = files.length;
    if (!n && changed.length && changed.every((f) => SHARED.includes(f))) return { state: "unsent", main: pre.main, unsent: 0, flows: true, onGitHub, text: "Your flows or agent instructions changed on this computer and aren't on GitHub yet." };
    if (n || changed.length) return { state: "unsent", main: pre.main, unsent: n, onGitHub, text: (n || 1) + (n === 1 || !n ? " file isn't" : " files aren't") + " on GitHub's " + pre.main + " branch yet, so the website copy can't show " + (n === 1 || !n ? "it." : "them.") };
    return { state: "sent", main: pre.main, unsent: 0, text: "On GitHub (" + pre.main + "). The website copy shows the same library." };
  } catch (e) {
    return { state: "unsent", main: pre.main, text: e.message };
  }
}

/** Items in GitHub main's manifest that this computer's manifest doesn't have. */
async function remoteOnly(root, main) {
  const r = await git(root, ["show", "refs/remotes/origin/" + main + ":" + DIR + "/manifest.json"]);
  if (!r.ok) return [];
  let remote;
  try { remote = JSON.parse(r.out.replace(/^\uFEFF/, "")); } catch { return []; }
  let local = { items: [] };
  try { local = JSON.parse(fs.readFileSync(path.join(root, DIR, "manifest.json"), "utf8").replace(/^\uFEFF/, "")); } catch {}
  const have = new Set((local.items || []).map((e) => e && e.id));
  return (remote.items || []).filter((e) => e && e.id && !have.has(e.id));
}

const safe = (p) => typeof p === "string" && p && !p.includes("..") && !p.includes("\\") && !p.startsWith("/") && !/^[a-z]:/i.test(p);

/**
 * Bring items that are on GitHub's main but not on this computer into the local library:
 * their files and their manifest entries. Nothing local is changed or removed.
 */
export async function getFromGitHub(root, { fetch = true } = {}) {
  const pre = await precheck(root, true);
  if (pre.state !== "ok") return { got: 0 };
  const main = pre.main;
  if (fetch) {
    const f = await git(root, ["fetch", "--quiet", "origin", "+refs/heads/" + main + ":refs/remotes/origin/" + main], { timeout: 120000 });
    if (!f.ok) throw new Error("Couldn't reach GitHub: " + lastLines(f.err));
  }
  const items = await remoteOnly(root, main);
  if (!items.length) return { got: 0 };
  const dir = path.join(root, DIR);
  const added = [];
  for (const e of items) {
    const files = [e.file, e.preview, e.source_file].filter(Boolean);
    if (!files.every(safe)) continue;
    let ok = true;
    for (const f of files) {
      const dest = path.join(dir, ...f.split("/"));
      if (fs.existsSync(dest)) continue;
      // --filters runs Git LFS, so a big file comes down as itself, not as a pointer.
      const blob = await git(root, ["cat-file", "--filters", "refs/remotes/origin/" + main + ":" + DIR + "/" + f], { binary: true, timeout: 120000 });
      if (!blob.ok) { if (!e.private) ok = false; continue; }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, blob.out);
    }
    if (ok) added.push(e);
  }
  const file = path.join(dir, "manifest.json");
  if (added.length && added.length === items.length && !fs.existsSync(file)) {
    // Nothing here yet: take GitHub's library files as they are, so both sides match.
    for (const f of ["manifest.json", ".gitignore", ".gitattributes"]) {
      const blob = await git(root, ["show", "refs/remotes/origin/" + main + ":" + DIR + "/" + f], { binary: true });
      if (blob.ok) { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, f), blob.out); }
    }
  } else if (added.length) {
    let local = { version: 1, project: "", items: [] };
    try { local = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")); } catch {}
    local.items = (local.items || []).concat(added);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(local, null, 2) + "\n");
  }
  return { got: added.length };
}

/** Send this computer's .forge/artifacts/ to GitHub's main branch. Your own branch is left alone. */
export async function sendArtifacts(root) {
  const pre = await precheck(root, true);
  if (pre.state !== "ok") throw new Error(pre.text || "Nothing to send.");
  const main = pre.main;
  for (let attempt = 0; attempt < 3; attempt++) {
    const fetched = await git(root, ["fetch", "--quiet", "origin", "+refs/heads/" + main + ":refs/remotes/origin/" + main], { timeout: 120000 });
    if (!fetched.ok) throw new Error("Couldn't reach GitHub: " + lastLines(fetched.err));
    // Items only on GitHub come down first, so this send never removes them there.
    await getFromGitHub(root, { fetch: false });
    const { tree, base, changed } = await libraryTree(root, main, true);
    if (!changed.length) return artifactsGitState(root);
    const commit = await git(root, ["commit-tree", tree, "-p", base, "-m", MESSAGE]);
    if (!commit.ok) throw new Error("git couldn't make the commit: " + lastLines(commit.err));
    const push = await git(root, ["push", "--quiet", "origin", commit.out + ":refs/heads/" + main], { timeout: 120000 });
    if (push.ok) {
      await git(root, ["update-ref", "refs/remotes/origin/" + main, commit.out]);
      return artifactsGitState(root);
    }
    // Someone pushed to main a moment ago: fetch again and rebuild on top of it.
    if (!/fetch first|non-fast-forward|rejected/i.test(push.err)) throw new Error("GitHub refused the push: " + lastLines(push.err));
  }
  throw new Error("GitHub's " + main + " kept changing while sending. Try again in a minute.");
}

function lastLines(text) { return String(text || "").split("\n").filter((l) => l && !/^hint:/.test(l)).slice(-2).join(" ") || "no details from git."; }

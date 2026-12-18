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
      // --ignore-removal: files only on GitHub stay there, even if this folder hasn't got them.
      const add = await git(root, ["add", "--ignore-removal", "--", ...paths], { env, timeout: 60000 });
      if (!add.ok) throw new Error("git add failed: " + add.err);
    }
    // Same for the manifest: GitHub's entries this folder lacks are kept.
    const theirs = await manifestAt(root, base);
    if (theirs && fs.existsSync(path.join(root, DIR, "manifest.json"))) {
      const mine = localManifest(root);
      const ids = new Set(mine.items.map((e) => e && e.id));
      const extra = theirs.items.filter((e) => e && e.id && !ids.has(e.id));
      if (extra.length) {
        const blob = await git(root, ["hash-object", "-w", "--stdin"], { input: JSON.stringify({ ...mine, items: mine.items.concat(extra) }, null, 2) + "\n" });
        await git(root, ["update-index", "--add", "--cacheinfo", "100644," + blob.out + "," + DIR + "/manifest.json"], { env });
      }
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
  let pre = await fetchMain(root);
  if (pre.state === "offline") pre = { state: "ok", main: pre.main };
  if (pre.state !== "ok") return fs.existsSync(path.join(root || "", DIR, "manifest.json")) ? pre : { state: "none", text: "" };
  const behind = (await remoteOnly(root, pre.main)).length;
  const flowsBehind = await newerFlowsOnGitHub(root, pre.main);
  if (!behind && !flowsBehind && !fs.existsSync(path.join(root, DIR, "manifest.json"))) return { state: "none", main: pre.main, text: "" };
  if (behind || flowsBehind) {
    const what = [behind ? behind + (behind === 1 ? " artifact" : " artifacts") : "", flowsBehind ? "newer flows" : ""].filter(Boolean).join(" and ");
    const why = lastCatchUp.get(root);
    return { state: "behind", main: pre.main, remoteOnly: behind, flows: flowsBehind, stuck: why || "", text: "GitHub has " + what + " this folder doesn't have yet." + (why ? " " + why : " Catching up…") };
  }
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
  const remote = await manifestAt(root, "refs/remotes/origin/" + main);
  if (!remote) return [];
  const have = new Set(localManifest(root).items.map((e) => e && e.id));
  return (remote.items || []).filter((e) => e && e.id && !have.has(e.id));
}
async function manifestAt(root, ref) {
  const r = await git(root, ["show", ref + ":" + DIR + "/manifest.json"]);
  if (!r.ok) return null;
  try { const m = JSON.parse(r.out.replace(/^\uFEFF/, "")); return { ...m, items: Array.isArray(m.items) ? m.items : [] }; } catch { return null; }
}
function localManifest(root) {
  try { const m = JSON.parse(fs.readFileSync(path.join(root, DIR, "manifest.json"), "utf8").replace(/^\uFEFF/, "")); return { ...m, items: Array.isArray(m.items) ? m.items : [] }; } catch { return { version: 1, items: [] }; }
}

/** Flows changed on GitHub since this folder's last commit, and not changed here. */
async function newerFlowsOnGitHub(root, main) {
  const remote = (await git(root, ["rev-parse", "--verify", "--quiet", "refs/remotes/origin/" + main + ":" + FLOWS])).out;
  if (!remote) return false;
  const atHead = (await git(root, ["rev-parse", "--verify", "--quiet", "HEAD:" + FLOWS])).out;
  const here = fs.existsSync(path.join(root, ...FLOWS.split("/"))) ? (await git(root, ["hash-object", FLOWS])).out : "";
  return remote !== here && remote !== atHead && (here === atHead || !here);
}

// One look at GitHub per project every 2 minutes, so tabs stay current without a press.
const fetchedAt = new Map();
export async function fetchMain(root, { force = false } = {}) {
  const pre = await precheck(root, true);
  if (pre.state !== "ok") return pre;
  const last = fetchedAt.get(root) || 0;
  if (force || Date.now() - last > 120000) {
    fetchedAt.set(root, Date.now());
    const f = await git(root, ["fetch", "--quiet", "origin", "+refs/heads/" + pre.main + ":refs/remotes/origin/" + pre.main], { timeout: 120000 });
    if (!f.ok) { fetchedAt.set(root, last); return { state: "offline", main: pre.main, text: "Couldn't reach GitHub: " + lastLines(f.err) }; }
  }
  return pre;
}

const lastCatchUp = new Map();
const catchUpAt = new Map();
/**
 * Bring this folder up to GitHub's main, the way git pull would, but only when that is
 * safe: the folder is on main, has no commits GitHub lacks, and none of its unsaved
 * changes touch a file that changed on GitHub. Files that only differ because an earlier
 * Console copied or sent them (same content as GitHub) are set aside first, so git
 * doesn't refuse over them. Nothing else is ever changed; when it can't, it says why.
 */
export async function catchUp(root, { force = true, target = "" } = {}) {
  const pre = await fetchMain(root, { force });
  if (pre.state !== "ok") return remember(root, { updated: false, text: pre.text || "" });
  const main = pre.main;
  const to = target || (await git(root, ["rev-parse", "--verify", "--quiet", "refs/remotes/origin/" + main])).out;
  if (!to) return remember(root, { updated: false, text: "Couldn't find " + main + " from GitHub." });
  const incoming = Number((await git(root, ["rev-list", "--count", "HEAD.." + to])).out) || 0;
  if (!incoming) return remember(root, { updated: false, upToDate: true });
  const branch = (await git(root, ["symbolic-ref", "--short", "-q", "HEAD"])).out;
  if (branch !== main) return remember(root, { updated: false, text: "This folder is on the " + (branch || "detached") + " branch. GitHub's newer work is on " + main + ". Switch to " + main + " to see it here." });
  const ahead = Number((await git(root, ["rev-list", "--count", to + "..HEAD"])).out) || 0;
  if (ahead) return remember(root, { updated: false, text: "This folder has " + ahead + " commit" + (ahead === 1 ? "" : "s") + " GitHub doesn't have, so it can't just catch up. Push or pull it in GitHub Desktop (or run git pull)." });
  const changedThere = (await git(root, ["-c", "core.quotePath=false", "diff", "--name-only", "HEAD", to])).out.split("\n").filter(Boolean);
  // Filtered here, not by pathspec: a big pull can name more files than a command line holds.
  const there = new Set(changedThere);
  const list = async (args) => (await git(root, args, { timeout: 60000 })).out.split("\n").filter((f) => there.has(f));
  const dirty = [...new Set([...(await list(["-c", "core.quotePath=false", "diff", "--name-only", "HEAD"])), ...(await list(["-c", "core.quotePath=false", "ls-files", "--others", "--exclude-standard"]))])];
  const setAside = [], blocking = [];
  const target_ = await manifestAt(root, to);
  for (const f of dirty) {
    const theirs = (await git(root, ["rev-parse", "--verify", "--quiet", to + ":" + f])).out;
    const here = fs.existsSync(path.join(root, ...f.split("/"))) ? (await git(root, ["hash-object", "--", f])).out : "";
    const covered = f === DIR + "/manifest.json" && target_ && localManifest(root).items.every((e) => !e || !e.id || target_.items.some((t) => t && t.id === e.id));
    if ((here && here === theirs) || covered) setAside.push(f); else blocking.push(f);
  }
  if (blocking.length) return remember(root, { updated: false, files: blocking, text: "Can't catch up with GitHub yet: " + blocking.slice(0, 4).join(", ") + (blocking.length > 4 ? " and " + (blocking.length - 4) + " more" : "") + (blocking.length === 1 ? " is" : " are") + " changed both here and on GitHub. Save (commit) or undo " + (blocking.length === 1 ? "it" : "them") + ", then it catches up by itself." });
  // Set the look-alikes aside, keeping a copy in case git still says no.
  const saved = [];
  for (const f of setAside) {
    const abs = path.join(root, ...f.split("/"));
    const tracked = (await git(root, ["cat-file", "-e", "HEAD:" + f])).ok;
    saved.push({ abs, data: fs.existsSync(abs) ? fs.readFileSync(abs) : null });
    if (tracked) await git(root, ["checkout", "-q", "HEAD", "--", f]); else fs.rmSync(abs, { force: true });
  }
  const m = await git(root, ["merge", "--ff-only", "--quiet", to], { timeout: 120000 });
  if (!m.ok) {
    for (const s of saved) if (s.data) { fs.mkdirSync(path.dirname(s.abs), { recursive: true }); fs.writeFileSync(s.abs, s.data); }
    return remember(root, { updated: false, text: "git wouldn't catch up: " + lastLines(m.err) });
  }
  return remember(root, { updated: true, commits: incoming });
}
function remember(root, r) { if (r.text) lastCatchUp.set(root, r.text); else lastCatchUp.delete(root); return r; }

/** At most every 2 minutes per project: look at GitHub, catch up if that's safe. Never throws. */
export async function autoCatchUp(root) {
  try {
    if (!root || Date.now() - (catchUpAt.get(root) || 0) < 120000) return { updated: false };
    catchUpAt.set(root, Date.now());
    return await catchUp(root, { force: false });
  } catch (e) { return { updated: false, text: e.message }; }
}

/** Send this computer's .forge/artifacts/ to GitHub's main branch. Your own branch is left alone. */
export async function sendArtifacts(root) {
  const pre = await precheck(root, true);
  if (pre.state !== "ok") throw new Error(pre.text || "Nothing to send.");
  const main = pre.main;
  for (let attempt = 0; attempt < 3; attempt++) {
    const fetched = await git(root, ["fetch", "--quiet", "origin", "+refs/heads/" + main + ":refs/remotes/origin/" + main], { timeout: 120000 });
    if (!fetched.ok) throw new Error("Couldn't reach GitHub: " + lastLines(fetched.err));
    fetchedAt.set(root, Date.now());
    const { tree, base, changed } = await libraryTree(root, main, true);
    if (!changed.length) return artifactsGitState(root);
    const commit = await git(root, ["commit-tree", tree, "-p", base, "-m", MESSAGE]);
    if (!commit.ok) throw new Error("git couldn't make the commit: " + lastLines(commit.err));
    const push = await git(root, ["push", "--quiet", "origin", commit.out + ":refs/heads/" + main], { timeout: 120000 });
    if (push.ok) {
      await git(root, ["update-ref", "refs/remotes/origin/" + main, commit.out]);
      // On main with nothing of its own? Move this folder onto the new commit too, so a later git pull is clean.
      await catchUp(root, { force: false, target: commit.out }).catch(() => {});
      return artifactsGitState(root);
    }
    // Someone pushed to main a moment ago: fetch again and rebuild on top of it.
    if (!/fetch first|non-fast-forward|rejected/i.test(push.err)) throw new Error("GitHub refused the push: " + lastLines(push.err));
  }
  throw new Error("GitHub's " + main + " kept changing while sending. Try again in a minute.");
}

function lastLines(text) { return String(text || "").split("\n").filter((l) => l && !/^hint:/.test(l)).slice(-2).join(" ") || "no details from git."; }

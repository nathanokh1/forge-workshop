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
// A .gitignore line that hides all of .forge/ also hides the library. Forge only needs
// .forge/security/ kept out, so such a line is narrowed to that.
const WIDE_IGNORE = /^\/?\.forge\/?\s*$/;
const MESSAGE = "Forge: save artifacts library";

function git(root, args, { timeout = 15000, env = {}, input } = {}) {
  return new Promise((resolve) => {
    const child = execFile("git", args, { cwd: root, encoding: "utf8", timeout, windowsHide: true, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never", ...env } },
      (err, stdout, stderr) => resolve({ ok: !err, out: String(stdout || "").trim(), err: String(stderr || (err && err.message) || "").trim() }));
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
    const add = await git(root, ["add", "-A", "--", DIR], { env, timeout: 60000 });
    if (!add.ok) throw new Error("git add failed: " + add.err);
    // main's own .gitignore, narrowed if it hides all of .forge/ (so the library stays visible there too).
    const mainIgnore = await git(root, ["show", base + ":.gitignore"]);
    if (mainIgnore.ok && hasWide(mainIgnore.out)) {
      const blob = await git(root, ["hash-object", "-w", "--stdin"], { input: narrow(mainIgnore.out) + "\n" });
      await git(root, ["update-index", "--add", "--cacheinfo", "100644," + blob.out + ",.gitignore"], { env });
    }
    const staged = await git(root, ["diff", "--cached", "--name-only", base], { env });
    const changed = staged.out.split("\n").filter(Boolean);
    if (changed.some((f) => f.startsWith(".forge/security"))) throw new Error("Stopped: security ratings were about to be sent. Nothing was sent.");
    if (changed.some((f) => !f.startsWith(DIR + "/") && f !== ".gitignore")) throw new Error("Stopped: something outside .forge/artifacts/ was about to be sent. Nothing was sent.");
    const tree = (await git(root, ["write-tree"], { env })).out;
    return { tree, base, files: changed.filter((f) => f.startsWith(DIR + "/")), changed };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function precheck(root) {
  if (!root || !fs.existsSync(path.join(root, DIR, "manifest.json"))) return { state: "none", text: "" };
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
  const pre = await precheck(root);
  if (pre.state !== "ok") return pre;
  const ignore = localIgnore(root);
  if (ignore !== null && hasWide(ignore)) return { state: "unsent", main: pre.main, text: "The library isn't on GitHub yet: this project's .gitignore hides all of .forge/. Send fixes that (security ratings stay hidden)." };
  try {
    const { files, changed } = await libraryTree(root, pre.main);
    const n = files.length;
    if (n || changed.length) return { state: "unsent", main: pre.main, unsent: n, text: (n || 1) + (n === 1 || !n ? " file isn't" : " files aren't") + " on GitHub's " + pre.main + " branch yet, so the website copy can't show " + (n === 1 || !n ? "it." : "them.") };
    return { state: "sent", main: pre.main, unsent: 0, text: "On GitHub (" + pre.main + "). The website copy shows the same library." };
  } catch (e) {
    return { state: "unsent", main: pre.main, text: e.message };
  }
}

/** Send this computer's .forge/artifacts/ to GitHub's main branch. Your own branch is left alone. */
export async function sendArtifacts(root) {
  const pre = await precheck(root);
  if (pre.state !== "ok") throw new Error(pre.text || "Nothing to send.");
  const main = pre.main;
  for (let attempt = 0; attempt < 3; attempt++) {
    const fetched = await git(root, ["fetch", "--quiet", "origin", "+refs/heads/" + main + ":refs/remotes/origin/" + main], { timeout: 120000 });
    if (!fetched.ok) throw new Error("Couldn't reach GitHub: " + lastLines(fetched.err));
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

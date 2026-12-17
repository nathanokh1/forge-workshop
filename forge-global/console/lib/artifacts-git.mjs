/**
 * Send a project's artifacts library to GitHub, so a website copy of the Console (which
 * reads the repo, not this computer) can show it.
 *
 * Only .forge/artifacts/ is ever staged or committed: a commit made here names that
 * folder as its only path, so nothing else in the project (and never .forge/security/)
 * goes with it. Private items stay out through the library's managed .gitignore.
 */

import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const DIR = ".forge/artifacts";
// A .gitignore line that hides all of .forge/ also hides the library. Forge only needs
// .forge/security/ kept out, so such a line is narrowed to that.
const WIDE_IGNORE = /^\/?\.forge\/?\s*$/;

function git(root, args, timeout = 15000) {
  return new Promise((resolve) => {
    execFile("git", args, { cwd: root, encoding: "utf8", timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" } },
      (err, stdout, stderr) => resolve({ ok: !err, out: String(stdout || "").trim(), err: String(stderr || (err && err.message) || "").trim() }));
  });
}

async function defaultBranch(root) {
  const head = await git(root, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]);
  if (head.ok && head.out) return head.out.replace(/^origin\//, "");
  for (const b of ["main", "master"]) if ((await git(root, ["rev-parse", "--verify", "--quiet", "refs/remotes/origin/" + b])).ok) return b;
  return "";
}

/** Lines in the project's .gitignore that hide all of .forge/. */
function wideIgnoreLines(root) {
  try { return fs.readFileSync(path.join(root, ".gitignore"), "utf8").split(/\r?\n/).filter((l) => WIDE_IGNORE.test(l)); } catch { return []; }
}

/**
 * Where the library stands against GitHub. Never throws.
 * state: sent | unsent | branch | blocked | none
 */
export async function artifactsGitState(root) {
  if (!root || !fs.existsSync(path.join(root, DIR, "manifest.json"))) return { state: "none", text: "" };
  if (!(await git(root, ["rev-parse", "--is-inside-work-tree"])).ok) return { state: "blocked", text: "This project isn't a git repo, so its artifacts can't go to GitHub." };
  if (!(await git(root, ["remote", "get-url", "origin"])).ok) return { state: "blocked", text: "This project has no GitHub remote (origin) to send to." };
  const ignored = (await git(root, ["check-ignore", "-q", DIR + "/manifest.json"])).ok;
  const fixable = ignored && wideIgnoreLines(root).length > 0;
  if (ignored && !fixable) return { state: "blocked", text: "The project's .gitignore keeps .forge/artifacts/ out of git. Remove that line so the library can go to GitHub." };
  const branch = (await git(root, ["rev-parse", "--abbrev-ref", "HEAD"])).out;
  const main = await defaultBranch(root);
  const status = await git(root, ["status", "--porcelain", "--untracked-files=all", "--", DIR]);
  let unsaved = status.ok ? status.out.split("\n").filter(Boolean).length : 0;
  if (fixable) {
    // Everything in the folder is new to git once the wide line goes.
    unsaved = Math.max(unsaved, (await git(root, ["ls-files", "--others", "--ignored", "--exclude-standard", "--", DIR])).out.split("\n").filter(Boolean).length);
  }
  const ahead = main ? await git(root, ["rev-list", "--count", "refs/remotes/origin/" + main + "..HEAD", "--", DIR]) : { ok: false };
  const unpushed = ahead.ok ? Number(ahead.out) || 0 : 0;
  const base = { branch, main, unsaved, unpushed };
  if (unsaved) return { ...base, state: "unsent", text: unsaved + (unsaved === 1 ? " file isn't" : " files aren't") + " on GitHub yet, so the website copy can't show " + (unsaved === 1 ? "it." : "them.") };
  if (unpushed && branch !== main) {
    const up = await git(root, ["rev-list", "--count", "@{u}..HEAD", "--", DIR]);
    if (up.ok && Number(up.out) === 0) return { ...base, state: "branch", text: "Sent to the " + branch + " branch. The website copy reads " + main + ", so it shows them once " + branch + " is merged." };
  }
  if (unpushed) return { ...base, state: "unsent", text: "Saved on this computer but not pushed to GitHub yet." };
  return { ...base, state: "sent", text: "On GitHub. The website copy shows the same library." };
}

/** Commit .forge/artifacts/ (and only that) and push the current branch. */
export async function sendArtifacts(root) {
  const before = await artifactsGitState(root);
  if (before.state === "blocked" || before.state === "none") throw new Error(before.text || "Nothing to send.");
  const paths = [DIR];
  const wide = wideIgnoreLines(root);
  if (wide.length) {
    const file = path.join(root, ".gitignore");
    const text = fs.readFileSync(file, "utf8");
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    fs.writeFileSync(file, text.split(/\r?\n/).map((l) => (WIDE_IGNORE.test(l) ? ".forge/security/" : l)).join(eol));
    paths.push(".gitignore");
  }
  const add = await git(root, ["add", "-A", "--", ...paths]);
  if (!add.ok) throw new Error("git add failed: " + add.err);
  const staged = await git(root, ["diff", "--cached", "--name-only", "--", ...paths]);
  if (staged.out.split("\n").some((f) => f.startsWith(".forge/security"))) {
    await git(root, ["reset", "-q", "--", ".forge/security"]);
    throw new Error("Stopped: security ratings were about to be committed. Nothing was sent.");
  }
  if (staged.out) {
    const commit = await git(root, ["commit", "-m", "Forge: save artifacts library", "--", ...paths], 60000);
    if (!commit.ok) throw new Error("git commit failed: " + (commit.err || commit.out).split("\n").slice(-3).join(" "));
  }
  const branch = (await git(root, ["rev-parse", "--abbrev-ref", "HEAD"])).out;
  if (!branch || branch === "HEAD") throw new Error("Saved in git, but the project isn't on a branch, so it wasn't pushed.");
  const push = await git(root, ["push", "-u", "origin", "HEAD:refs/heads/" + branch], 120000);
  if (!push.ok) throw new Error("Saved in git, but the push to GitHub failed: " + push.err.split("\n").filter(Boolean).slice(-2).join(" "));
  return artifactsGitState(root);
}

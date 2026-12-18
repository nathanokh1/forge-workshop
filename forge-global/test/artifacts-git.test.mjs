/**
 * Send to GitHub: the website copy of the Console reads the repo, so the library must
 * be pushed. Only .forge/artifacts/ ever goes, never .forge/security/ or other work.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { addArtifact } from "../console/lib/artifacts.mjs";
import { artifactsGitState, catchUp, sendArtifacts } from "../console/lib/artifacts-git.mjs";

const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

function repo(ignore = ".forge/security/\n") {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "forge-art-git-"));
  const remote = path.join(base, "remote.git"), root = path.join(base, "work");
  execFileSync("git", ["init", "-q", "--bare", "-b", "main", remote]);
  fs.mkdirSync(root);
  git(root, "init", "-q", "-b", "main");
  git(root, "config", "user.email", "t@example.com"); git(root, "config", "user.name", "T");
  fs.writeFileSync(path.join(root, ".gitignore"), ignore);
  fs.writeFileSync(path.join(root, "app.txt"), "v1\n");
  git(root, "add", "."); git(root, "commit", "-q", "-m", "init");
  git(root, "remote", "add", "origin", remote); git(root, "push", "-q", "-u", "origin", "main");
  git(root, "remote", "set-head", "origin", "main");
  const src = path.join(base, "mock.md"); fs.writeFileSync(src, "# Mock\n");
  addArtifact(root, { srcPath: src, title: "Mock", category: "doc", source: "console-upload", project: "demo" });
  return { root, remote };
}

test("an unsent library says so, and Send pushes only .forge/artifacts/", async () => {
  const { root, remote } = repo();
  fs.mkdirSync(path.join(root, ".forge", "security"), { recursive: true });
  fs.writeFileSync(path.join(root, ".forge", "security", "ratings.json"), "{}");
  fs.writeFileSync(path.join(root, "app.txt"), "half-done work\n");
  const before = await artifactsGitState(root);
  assert.equal(before.state, "unsent");
  const after = await sendArtifacts(root);
  assert.equal(after.state, "sent", after.text);
  const files = git(remote, "ls-tree", "-r", "--name-only", "main").split("\n");
  assert.ok(files.includes(".forge/artifacts/manifest.json"));
  assert.ok(!files.some((f) => f.startsWith(".forge/security")));
  assert.equal(git(remote, "show", "main:app.txt"), "v1", "other work stays uncommitted");
  assert.match(git(root, "status", "--porcelain"), /app\.txt/);
});

test("a .gitignore that hides all of .forge/ is narrowed to .forge/security/", async () => {
  const { root, remote } = repo(".forge/\nnode_modules/\n");
  fs.mkdirSync(path.join(root, ".forge", "security"), { recursive: true });
  fs.writeFileSync(path.join(root, ".forge", "security", "ratings.json"), "{}");
  assert.equal((await artifactsGitState(root)).state, "unsent");
  assert.equal((await sendArtifacts(root)).state, "sent");
  assert.equal(git(remote, "show", "main:.gitignore"), ".forge/security/\nnode_modules/");
  assert.ok(!git(remote, "ls-tree", "-r", "--name-only", "main").includes(".forge/security"));
});

test("works when this computer's branch is behind GitHub, or on another branch", async () => {
  const { root, remote } = repo();
  // Someone else pushes to main, so this computer is behind (a plain push would be refused).
  const other = fs.mkdtempSync(path.join(os.tmpdir(), "forge-art-other-"));
  execFileSync("git", ["clone", "-q", remote, other]);
  git(other, "config", "user.email", "o@example.com"); git(other, "config", "user.name", "O");
  fs.writeFileSync(path.join(other, "new.txt"), "from elsewhere\n");
  git(other, "add", "."); git(other, "commit", "-q", "-m", "elsewhere"); git(other, "push", "-q", "origin", "main");
  git(root, "checkout", "-q", "-b", "feature");
  const headBefore = git(root, "rev-parse", "HEAD");
  const s = await sendArtifacts(root);
  assert.equal(s.state, "sent", s.text);
  const files = git(remote, "ls-tree", "-r", "--name-only", "main").split("\n");
  assert.ok(files.includes("new.txt") && files.includes(".forge/artifacts/manifest.json"), "built on top of GitHub's main");
  assert.equal(git(root, "rev-parse", "HEAD"), headBefore, "your own branch is left alone");
  assert.equal(git(root, "rev-parse", "--abbrev-ref", "HEAD"), "feature");
  // A second send has nothing to do.
  assert.equal((await artifactsGitState(root)).state, "sent");
});

test("no git repo: blocked, not a crash", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "forge-art-nogit-"));
  const src = path.join(root, "x.md"); fs.writeFileSync(src, "x");
  addArtifact(root, { srcPath: src, title: "X", category: "doc", source: "console-upload", project: "demo" });
  assert.equal((await artifactsGitState(root)).state, "blocked");
  await assert.rejects(sendArtifacts(root));
});

test("items only on GitHub come down to this computer, and a send never removes them", async () => {
  const { root, remote } = repo();
  // A cloud agent saves an artifact straight to GitHub.
  const other = fs.mkdtempSync(path.join(os.tmpdir(), "forge-art-cloud-"));
  execFileSync("git", ["clone", "-q", remote, other]);
  git(other, "config", "user.email", "c@example.com"); git(other, "config", "user.name", "C");
  await sendArtifacts(root);
  git(other, "pull", "-q");
  const src = path.join(other, "..", "cloud-" + path.basename(other) + ".md"); fs.writeFileSync(src, "# Cloud\n");
  addArtifact(other, { srcPath: src, title: "From the cloud", category: "doc", source: "claude-code", project: "demo" });
  git(other, "add", "."); git(other, "commit", "-q", "-m", "cloud"); git(other, "push", "-q", "origin", "main");
  // This computer adds its own before it knows.
  const mine = path.join(root, "..", "mine.md"); fs.writeFileSync(mine, "# Mine\n");
  addArtifact(root, { srcPath: mine, title: "Mine", category: "doc", source: "console-upload", project: "demo" });
  await sendArtifacts(root);
  const onMain = JSON.parse(git(remote, "show", "main:.forge/artifacts/manifest.json")).items.map((e) => e.id);
  assert.ok(onMain.includes("from-the-cloud") && onMain.includes("mine"), onMain.join(","));
  const local = JSON.parse(fs.readFileSync(path.join(root, ".forge/artifacts/manifest.json"), "utf8")).items.map((e) => e.id);
  assert.ok(local.includes("from-the-cloud"));
  assert.ok(fs.existsSync(path.join(root, ".forge/artifacts/from-the-cloud")));
  assert.equal((await artifactsGitState(root)).state, "sent");
});

function cloudPush(remote, fn) {
  const other = fs.mkdtempSync(path.join(os.tmpdir(), "forge-art-cloud-"));
  execFileSync("git", ["clone", "-q", remote, other]);
  git(other, "config", "user.email", "c@example.com"); git(other, "config", "user.name", "C");
  fn(other);
  git(other, "add", "-A"); git(other, "commit", "-q", "-m", "from the cloud"); git(other, "push", "-q", "origin", "main");
}
function cloudWork(remote) {
  cloudPush(remote, (other) => {
    const src = path.join(other, "..", "cloud-" + path.basename(other) + ".md"); fs.writeFileSync(src, "# Cloud\n");
    addArtifact(other, { srcPath: src, title: "From the cloud", category: "doc", source: "claude-code", project: "demo" });
    fs.mkdirSync(path.join(other, "docs", "console"), { recursive: true });
    fs.writeFileSync(path.join(other, "docs", "console", "console.json"), JSON.stringify({ flows: { items: [{ id: "launch" }] } }));
  });
}
function plainRepo() {
  const { root, remote } = repo();
  fs.rmSync(path.join(root, ".forge"), { recursive: true, force: true });
  return { root, remote };
}

test("work an AI pushed to GitHub comes down by itself, keeping unsaved work here, and git pull still works", async () => {
  const { root, remote } = plainRepo();
  cloudWork(remote);
  fs.writeFileSync(path.join(root, "app.txt"), "half-done work\n");
  const s = await artifactsGitState(root);
  assert.equal(s.state, "behind", s.text);
  const r = await catchUp(root);
  assert.equal(r.updated, true, r.text);
  assert.ok(fs.existsSync(path.join(root, ".forge/artifacts/from-the-cloud")));
  assert.match(fs.readFileSync(path.join(root, "docs/console/console.json"), "utf8"), /launch/);
  assert.equal(fs.readFileSync(path.join(root, "app.txt"), "utf8"), "half-done work\n", "unsaved work kept");
  assert.equal((await artifactsGitState(root)).state, "sent");
  git(root, "pull", "-q", "--ff-only");
});

test("copies an older Console left behind don't block catching up", async () => {
  const { root, remote } = plainRepo();
  cloudWork(remote);
  git(root, "fetch", "-q");
  // An older Console copied GitHub's files in by hand, which made git pull refuse.
  for (const f of git(root, "ls-tree", "-r", "--name-only", "origin/main", ".forge/artifacts").split("\n")) {
    fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true });
    fs.writeFileSync(path.join(root, f), execFileSync("git", ["show", "origin/main:" + f], { cwd: root }));
  }
  const r = await catchUp(root);
  assert.equal(r.updated, true, r.text);
  assert.equal(git(root, "status", "--porcelain"), "");
});

test("never overwrites a file changed both here and on GitHub, and says which", async () => {
  const { root, remote } = plainRepo();
  fs.mkdirSync(path.join(root, "docs", "console"), { recursive: true });
  fs.writeFileSync(path.join(root, "docs", "console", "console.json"), "{}");
  git(root, "add", "."); git(root, "commit", "-q", "-m", "flows"); git(root, "push", "-q");
  cloudWork(remote);
  fs.writeFileSync(path.join(root, "docs", "console", "console.json"), '{"mine":1}');
  const r = await catchUp(root);
  assert.equal(r.updated, false);
  assert.match(r.text, /docs\/console\/console\.json/);
  assert.equal(fs.readFileSync(path.join(root, "docs/console/console.json"), "utf8"), '{"mine":1}');
  assert.match((await artifactsGitState(root)).text, /changed both here and on GitHub/);
});

test("on another branch it doesn't switch for you; it says so", async () => {
  const { root, remote } = plainRepo();
  git(root, "checkout", "-q", "-b", "feature");
  cloudWork(remote);
  const r = await catchUp(root);
  assert.equal(r.updated, false);
  assert.match(r.text, /feature branch/);
  assert.equal(git(root, "rev-parse", "--abbrev-ref", "HEAD"), "feature");
});

test("flows changed on this computer go with a send, but never over newer flows on GitHub", async () => {
  const { root, remote } = repo();
  fs.mkdirSync(path.join(root, "docs", "console"), { recursive: true });
  fs.writeFileSync(path.join(root, "docs", "console", "console.json"), JSON.stringify({ flows: { items: [{ id: "a", title: "A", mermaid: "flowchart LR\n A-->B" }] } }));
  await sendArtifacts(root);
  assert.match(git(remote, "show", "main:docs/console/console.json"), /"id":"a"/);
  // Someone changes the flows on GitHub; this computer's older copy must not win.
  const other = fs.mkdtempSync(path.join(os.tmpdir(), "forge-art-flows-"));
  execFileSync("git", ["clone", "-q", remote, other]);
  git(other, "config", "user.email", "c@example.com"); git(other, "config", "user.name", "C");
  fs.writeFileSync(path.join(other, "docs", "console", "console.json"), JSON.stringify({ flows: { items: [{ id: "b" }] } }));
  git(other, "commit", "-qam", "flows"); git(other, "push", "-q", "origin", "main");
  fs.writeFileSync(path.join(root, "docs", "console", "console.json"), JSON.stringify({ flows: { items: [{ id: "stale" }] } }));
  await sendArtifacts(root);
  assert.match(git(remote, "show", "main:docs/console/console.json"), /"id":"b"/);
});

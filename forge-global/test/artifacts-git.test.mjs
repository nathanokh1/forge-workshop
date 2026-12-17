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
import { artifactsGitState, sendArtifacts } from "../console/lib/artifacts-git.mjs";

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

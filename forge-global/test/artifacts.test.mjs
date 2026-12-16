/**
 * Artifacts library (.forge/artifacts/ + manifest.json). Run: node --test forge-global/test/
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { CATEGORIES, addArtifact, readArtifacts, safeRel, setPrivate, validateEntry } from "../console/lib/artifacts.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4c90000000049454e44ae426082", "hex");
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "forge-art-"));
const git = (cwd, ...a) => execFileSync("git", a, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

function entry(over = {}) {
  return { id: "a-mockup", title: "A mockup", category: "mockup", default: "png", exports: ["png", "pdf"], file: "a/a.png", preview: "a/a.png",
    source: "claude-chat", project: "demo", tags: [], description: "", private: false, lfs: false, added: "2026-12-15", ...over };
}

test("category defaults match the Claude export formats", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, [v.default, ...v.exports.filter((f) => f !== v.default)]])), {
    mockup: ["png", "pdf"], doc: ["md", "pdf", "docx"], whiteboard: ["png"], slides: ["pdf", "pptx"], report: ["md", "pdf"], page: ["html"],
  });
});

test("this repo's own manifest reads without errors", () => {
  const r = readArtifacts(REPO);
  assert.equal(r.found, true);
  assert.deepEqual(r.errors, []);
  assert.equal(r.items.length, 4);
});

test("entries with unsafe paths or bad fields are refused", () => {
  assert.equal(safeRel("console-tabs/a.png"), true);
  for (const p of ["../x", "/etc/passwd", "a/../../b", "C:/x", "a\\b", ".git/config", "a/.hidden", ""]) assert.equal(safeRel(p), false, p);
  assert.ok(validateEntry(entry({ file: "../../secrets.env" })).errors.length);
  assert.ok(validateEntry(entry({ category: "video" })).errors.length);
  assert.ok(validateEntry(entry({ private: "yes" })).errors.length);
  assert.deepEqual(validateEntry(entry()).errors, []);
  assert.match(validateEntry(entry({ category: "whiteboard", default: "md", exports: ["png"] })).warnings.join(" "), /not in its exports/);
});

test("a broken manifest comes back as errors, not a crash", () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, ".forge", "artifacts"), { recursive: true });
  fs.writeFileSync(path.join(root, ".forge", "artifacts", "manifest.json"), "{ nope");
  const r = readArtifacts(root);
  assert.equal(r.found, true);
  assert.match(r.errors[0], /not valid JSON/);
  assert.deepEqual(readArtifacts(tmp()), { found: false, project: "", items: [], errors: [] });
});

test("add: copies the file, image is its own preview, private stays out of git, big binaries use LFS", () => {
  const root = tmp(), src = tmp();
  git(root, "init", "-q");
  fs.writeFileSync(path.join(src, "shot.png"), PNG);
  fs.writeFileSync(path.join(src, "deck.pdf"), "%PDF-1.4 fake");
  fs.writeFileSync(path.join(src, "deck-preview.png"), PNG);
  fs.writeFileSync(path.join(src, "notes.md"), "# Notes");

  const a = addArtifact(root, { srcPath: path.join(src, "shot.png"), title: "Home screen", category: "mockup", source: "claude-chat", project: "demo" }, new Date("2026-12-16T00:00:00Z"));
  assert.equal(a.id, "home-screen");
  assert.equal(a.file, "home-screen/shot.png");
  assert.equal(a.preview, "home-screen/shot.png");
  assert.equal(a.added, "2026-12-16");
  assert.deepEqual([a.default, a.exports], ["png", ["png", "pdf"]]);

  const d = addArtifact(root, { srcPath: path.join(src, "deck.pdf"), previewPath: path.join(src, "deck-preview.png"), title: "Launch deck", category: "slides", source: "claude-chat", project: "demo", private: true });
  assert.equal(d.preview, "launch-deck/preview.png");
  assert.equal(d.lfs, true);
  assert.throws(() => addArtifact(root, { srcPath: path.join(src, "notes.md"), previewPath: path.join(src, "notes.md"), title: "x", category: "doc", project: "demo" }), /must be a PNG/);
  const n = addArtifact(root, { srcPath: path.join(src, "notes.md"), title: "Home screen", category: "doc", project: "demo" });
  assert.equal(n.id, "home-screen-2");
  assert.equal(n.lfs, false);

  const dir = path.join(root, ".forge", "artifacts");
  const ignore = fs.readFileSync(path.join(dir, ".gitignore"), "utf8");
  assert.match(ignore, /^\/launch-deck\/deck\.pdf$/m);
  assert.match(ignore, /^\/launch-deck\/preview\.png$/m);
  assert.doesNotMatch(ignore, /home-screen/);
  git(root, "add", "-A");
  const tracked = git(root, "ls-files");
  assert.doesNotMatch(tracked, /launch-deck/);
  assert.match(tracked, /home-screen\/shot\.png/);

  // Public again: the item leaves .gitignore and goes through LFS (it's a PDF).
  setPrivate(root, "launch-deck", false);
  assert.doesNotMatch(fs.readFileSync(path.join(dir, ".gitignore"), "utf8"), /launch-deck/);
  assert.match(fs.readFileSync(path.join(dir, ".gitattributes"), "utf8"), /^\/launch-deck\/deck\.pdf filter=lfs diff=lfs merge=lfs -text$/m);

  // Running the sync again changes nothing (managed block, no duplicates).
  const before = fs.readFileSync(path.join(dir, ".gitattributes"), "utf8");
  setPrivate(root, "launch-deck", false);
  assert.equal(fs.readFileSync(path.join(dir, ".gitattributes"), "utf8"), before);

  const r = readArtifacts(root);
  assert.deepEqual(r.errors, []);
  assert.equal(r.items.length, 3);
});

test("a private item git already tracks is flagged", () => {
  const root = tmp(), src = tmp();
  git(root, "init", "-q");
  fs.writeFileSync(path.join(src, "s.png"), PNG);
  addArtifact(root, { srcPath: path.join(src, "s.png"), title: "Shot", category: "mockup", project: "demo" });
  git(root, "add", "-A");
  setPrivate(root, "shot", true);
  const w = readArtifacts(root).items[0].warnings.join(" ");
  assert.match(w, /git already tracks shot\/s\.png/);
});

test("checkManifest runs with no file access, the same checks a website copy uses", async () => {
  const schema = await import("../console/lib/artifacts-schema.mjs");
  const text = fs.readFileSync(path.join(REPO, ".forge", "artifacts", "manifest.json"), "utf8");
  const r = schema.checkManifest(text);
  assert.equal(r.project, "forge");
  assert.deepEqual(r.errors, []);
  assert.equal(r.items.length, 4);
  assert.ok(r.items.every((i) => Array.isArray(i.warnings) && !("present" in i)));
  const dup = JSON.parse(text); dup.items.push(dup.items[0]);
  assert.match(schema.checkManifest(JSON.stringify(dup)).errors.join(" "), /used twice/);
  assert.match(schema.checkManifest("{").errors[0], /not valid JSON/);
  assert.match(schema.checkManifest("[]").errors[0], /not an object/);
});

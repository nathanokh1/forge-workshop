import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import { addArtifact, artifactFile, artifactReaders, guessCategory, setPrivate } from "../console/lib/artifacts.mjs";

function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "forge-art-ui-"));
  fs.writeFileSync(path.join(root, "CLAUDE.md"), "x");
  const src = path.join(root, "notes.md");
  fs.writeFileSync(src, "# Notes\n");
  addArtifact(root, { srcPath: src, title: "Notes", category: "doc", source: "console-upload", project: "demo" });
  fs.writeFileSync(path.join(root, ".forge", "artifacts", "stray.txt"), "not listed");
  return root;
}

test("the library serves only files its manifest lists", () => {
  const root = project();
  assert.ok(artifactFile(root, "notes/notes.md"));
  assert.equal(artifactFile(root, "stray.txt"), null);
  assert.equal(artifactFile(root, "manifest.json"), null);
  assert.equal(artifactFile(root, "../CLAUDE.md"), null);
  assert.equal(artifactFile(root, "notes/../../CLAUDE.md"), null);
});

test("Mark private keeps the file out of git", () => {
  const root = project();
  setPrivate(root, "notes", true);
  assert.match(fs.readFileSync(path.join(root, ".forge", "artifacts", ".gitignore"), "utf8"), /\/notes\/notes\.md/);
  setPrivate(root, "notes", false);
  assert.doesNotMatch(fs.readFileSync(path.join(root, ".forge", "artifacts", ".gitignore"), "utf8"), /notes\.md/);
});

test("readers and dropped-file categories", () => {
  assert.deepEqual(artifactReaders(project()), ["Claude Code"]);
  assert.equal(guessCategory("a.PNG"), "mockup");
  assert.equal(guessCategory("deck.pptx"), "slides");
  assert.equal(guessCategory("budget.xlsx"), "report");
  assert.equal(guessCategory("plan.md"), "doc");
});

test("the Artifacts screen has the grid, record page, drop zone and export menu", () => {
  const js = fs.readFileSync(new URL("../console/console.js", import.meta.url), "utf8");
  for (const s of ["fc-art-grid", "#artifacts/", "Drop files here", "Choose files", "Export ▾", "Mark private", "Open record", "Save as PDF"]) assert.ok(js.includes(s), s);
});

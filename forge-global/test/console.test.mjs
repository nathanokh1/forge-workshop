/**
 * Console tests. Run: node --test forge-global/test/
 * No network, no spend, no secrets.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { assertBindAllowed, isLoopbackHost } from "../console/lib/bind.mjs";
import { resolveListenHosts } from "../console/server.mjs";
import {
  buildSnapshot,
  parseBacklogMarkdown,
  writeSnapshot,
} from "../console/lib/snapshot.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONSOLE = path.join(ROOT, "console");

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeProject(root, { name, backlog, consoleJson }) {
  fs.mkdirSync(path.join(root, "memory", "ops"), { recursive: true });
  fs.mkdirSync(path.join(root, "docs", "console"), { recursive: true });
  fs.writeFileSync(
    path.join(root, "memory", "ops", "project.json"),
    JSON.stringify({ name, path: root, linear: { projectId: null, projectUrl: null } }, null, 2),
  );
  fs.writeFileSync(path.join(root, "memory", "backlog.md"), backlog);
  fs.writeFileSync(
    path.join(root, "docs", "console", "console.json"),
    JSON.stringify(consoleJson, null, 2),
  );
}

test("non-local bind requires FORGE_CONSOLE_TOKEN", () => {
  assert.equal(isLoopbackHost("127.0.0.1"), true);
  assert.equal(isLoopbackHost("localhost"), true);
  assert.equal(isLoopbackHost("::1"), true);
  assert.equal(isLoopbackHost("0.0.0.0"), false);
  assert.equal(isLoopbackHost("100.64.1.2"), false);

  assert.equal(assertBindAllowed("127.0.0.1", "").ok, true);
  assert.equal(assertBindAllowed("localhost", "").ok, true);
  assert.equal(assertBindAllowed("0.0.0.0", "").ok, false);
  assert.match(assertBindAllowed("0.0.0.0", "").message, /FORGE_CONSOLE_TOKEN/);
  assert.equal(assertBindAllowed("0.0.0.0", "secret-token").ok, true);
});

test("default loopback bind includes IPv4 and IPv6", () => {
  assert.deepEqual(resolveListenHosts("127.0.0.1"), ["127.0.0.1", "::1"]);
  assert.deepEqual(resolveListenHosts("localhost"), ["127.0.0.1", "::1"]);
  assert.deepEqual(resolveListenHosts("::1"), ["::1", "127.0.0.1"]);
  assert.deepEqual(resolveListenHosts("100.64.1.2"), ["100.64.1.2"]);
});

test("snapshot builds from every project in config with rooms from console.json", async () => {
  const home = tmpDir("forge-console-home-");
  const projectsRoot = tmpDir("forge-console-projects-");
  const a = path.join(projectsRoot, "Alpha");
  const b = path.join(projectsRoot, "Beta");
  writeProject(a, {
    name: "Alpha",
    backlog: "# Backlog\n\n- Ship the local Console\n- Write hosting docs\n",
    consoleJson: {
      version: 1,
      title: "Alpha",
      flows: { label: "Flows", items: [{ id: "one", title: "One", mermaid: "flowchart LR\n  A-->B" }] },
      tabs: [{ id: "features", label: "Features", kind: "catalog", items: [] }],
    },
  });
  writeProject(b, {
    name: "Beta",
    backlog: "| Priority | Feature / Task | Status |\n|---|---|---|\n| P1 | Beta card | in-progress |\n",
    consoleJson: {
      version: 1,
      title: "Beta",
      flows: { label: "Flows", items: [] },
      tabs: [{ id: "glossary", label: "Glossary", kind: "glossary", terms: [] }],
    },
  });

  const config = {
    projects: [
      { id: "alpha", name: "Alpha", path: a },
      { id: "beta", name: "Beta", path: b },
    ],
  };

  const prevKey = process.env.LINEAR_API_KEY;
  delete process.env.LINEAR_API_KEY;
  try {
    const snap = await buildSnapshot({ config, env: {} });
    assert.equal(snap.projects.length, 2);
    assert.equal(snap.host.runningOn, "This computer");

    const alpha = snap.projects.find((p) => p.name === "Alpha");
    const beta = snap.projects.find((p) => p.name === "Beta");
    assert.ok(alpha);
    assert.ok(beta);
    assert.equal(alpha.boardSource, "local");
    assert.equal(beta.boardSource, "local");
    assert.equal(alpha.content.title, "Alpha");
    assert.equal(beta.content.tabs[0].id, "glossary");
    assert.ok(alpha.issues.some((i) => /local Console/i.test(i.title)));
    assert.ok(beta.issues.some((i) => i.title === "Beta card" && i.status === "In Progress"));

    const out = path.join(home, "snapshot.json");
    writeSnapshot(snap, out);
    assert.ok(fs.existsSync(out));
    const raw = fs.readFileSync(out, "utf8");
    assert.doesNotMatch(raw, /Railway/);
    assert.doesNotMatch(raw, /nathanokh\.com/i);
  } finally {
    if (prevKey !== undefined) process.env.LINEAR_API_KEY = prevKey;
  }
});

test("backlog parser maps bullets and table status", () => {
  const issues = parseBacklogMarkdown(
    "## Active\n- First idea\n\n| Feature / Task | Status |\n|---|---|\n| Done thing | done |\n",
    "demo",
  );
  assert.ok(issues.some((i) => i.title === "First idea" && i.status === "Backlog"));
  assert.ok(issues.some((i) => i.title === "Done thing" && i.statusType === "completed"));
});

test("generic console has no Nathan brand strings", () => {
  const brand = [
    /nathan\s*okh/i,
    /nathanokh\.com/i,
    /Mission Control · Nathan/i,
    /Pheonix/i,
    /Railway secret rotation/i,
    /Railway variable values are treated as burned/i,
  ];
  const files = [
    "index.html",
    "console.js",
    "console.css",
    "server.mjs",
    "lib/bind.mjs",
    "lib/snapshot.mjs",
    "export-hosted.mjs",
  ];
  for (const rel of files) {
    const text = fs.readFileSync(path.join(CONSOLE, rel), "utf8");
    for (const re of brand) {
      assert.doesNotMatch(text, re, `${rel} matched ${re}`);
    }
  }
  // Generated caches must stay untracked
  const tracked = execFileSync(
    "git",
    ["ls-files", "forge-global/console/snapshot.json", "forge-global/console/linear-cache.json"],
    { cwd: path.resolve(ROOT, ".."), encoding: "utf8" },
  ).trim();
  assert.equal(tracked, "", "snapshot.json / linear-cache.json must not be tracked");
  const ignore = fs.readFileSync(path.resolve(ROOT, "..", ".gitignore"), "utf8");
  assert.match(ignore, /console\/snapshot\.json/);
  assert.match(ignore, /console\/linear-cache\.json/);
});

test("Security and Artifacts are Console rooms, right after Changes, for every project", () => {
  const js = fs.readFileSync(path.join(CONSOLE, "console.js"), "utf8");
  // Fixed order at the end of the nav, whatever tabs a project adds.
  assert.match(js, /\["changes", "security", "artifacts", "projects"\]/);
  assert.match(js, /\["changes", "Changes"\], \["security", "Security"\], \["artifacts", "Artifacts"\], \["projects", "Projects"\]/);
  // A project's console.json can't take over these rooms.
  const shell = js.match(/const SHELL_VIEWS = (\[[^\]]+\])/);
  assert.ok(shell, "SHELL_VIEWS is defined");
  const ids = JSON.parse(shell[1]);
  for (const id of ["security", "artifacts", "changes", "projects"]) assert.ok(ids.includes(id), id + " is reserved");
});

test("hosted export ships the browser files and the Guide, nothing local", async () => {
  const { exportHosted, HOSTED_FILES } = await import("../console/export-hosted.mjs");
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "forge-hosted-"));
  try {
    const r = exportHosted(out);
    assert.deepEqual(fs.readdirSync(out).sort(), HOSTED_FILES.concat("artifacts-schema.mjs", "hosted.json").sort());
    assert.equal(fs.readFileSync(path.join(out, "artifacts-schema.mjs"), "utf8"), fs.readFileSync(path.join(CONSOLE, "lib", "artifacts-schema.mjs"), "utf8"));
    assert.doesNotMatch(fs.readFileSync(path.join(out, "artifacts-schema.mjs"), "utf8"), /^import /m);
    for (const f of HOSTED_FILES) assert.equal(fs.readFileSync(path.join(out, f), "utf8"), fs.readFileSync(path.join(CONSOLE, f), "utf8"));
    const hosted = JSON.parse(fs.readFileSync(path.join(out, "hosted.json"), "utf8"));
    assert.equal(hosted.version, fs.readFileSync(path.join(CONSOLE, "..", "..", "VERSION"), "utf8").trim());
    assert.equal(r.version, hosted.version);
    assert.ok(hosted.articles.length > 0 && hosted.articles.every((a) => a.id && a.title && a.body));
    assert.ok(hosted.guide && hosted.guide.title);
    assert.deepEqual(Object.keys(hosted).sort(), ["articles", "guide", "securityStatuses", "version"]);
    assert.deepEqual(hosted.securityStatuses, ["none", "high", "consider", "safe"]);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
  // The shared stylesheet carries no page-level rules, so a website can import it as-is.
  const css = fs.readFileSync(path.join(CONSOLE, "console.css"), "utf8");
  assert.doesNotMatch(css, /^\s*(html|body)\b/m);
  assert.doesNotMatch(css, /\.fc-deck \{ top: 0/);
  assert.match(css, /--ui: var\(--font-ui, 'DM Sans'\)/);
  // The client reads the hosted flag from the projects answer.
  assert.match(fs.readFileSync(path.join(CONSOLE, "console.js"), "utf8"), /S\.hosted = hosted === true/);
});

test("console.json written by Windows PowerShell (with a byte-order mark) still loads", async () => {
  const { loadContent } = await import("../console/lib/snapshot.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "forge-bom-"));
  try {
    fs.mkdirSync(path.join(dir, "docs", "console"), { recursive: true });
    fs.writeFileSync(path.join(dir, "docs", "console", "console.json"), "﻿" + JSON.stringify({ title: "StoriesByJamie" }));
    const r = loadContent(dir);
    assert.equal(r.contentNote, "");
    assert.equal(r.content.title, "StoriesByJamie");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

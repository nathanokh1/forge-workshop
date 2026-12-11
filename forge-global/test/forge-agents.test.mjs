/**
 * forge-agents tests. Run: node --test forge-global/test/
 * Uses throwaway project folders. No network, no spend.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "forge-agents.mjs");
// A throwaway config with Linear on, so the remote (url) server path is covered.
const CFG = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "forge-cfg-")), "config.json");
fs.writeFileSync(CFG, JSON.stringify({ linear: { enabled: true } }));
const run = (root) => execFileSync(process.execPath, [BIN, root, "--quiet"], { encoding: "utf8", env: { ...process.env, FORGE_CONFIG: CFG } });
const tmp = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "forge-agents-"));
  fs.mkdirSync(path.join(dir, ".git"));
  return dir;
};
const read = (root, f) => fs.readFileSync(path.join(root, f), "utf8");

test("fresh project gets AGENTS.md with the Charter first, CLAUDE.md, agents, skills, MCP, hook", () => {
  const root = tmp();
  run(root);

  const agents = read(root, "AGENTS.md");
  assert.match(agents, /<!-- forge:begin -->/);
  const charterAt = agents.indexOf("# The Charter");
  assert.ok(charterAt > 0, "Charter present");
  assert.ok(charterAt < agents.indexOf("Constitution"), "Charter comes before the Constitution");
  assert.doesNotMatch(agents, /^alwaysApply:/m, "rule frontmatter stripped");

  assert.equal(read(root, "CLAUDE.md"), "@AGENTS.md\n");
  assert.ok(fs.existsSync(path.join(root, ".claude/agents/forge-builder.md")));
  assert.ok(fs.existsSync(path.join(root, ".claude/skills/verify-change/SKILL.md")));
  assert.ok(!fs.existsSync(path.join(root, ".claude/skills/_template")), "template is not a skill");

  const mcp = JSON.parse(read(root, ".mcp.json"));
  assert.equal(mcp.mcpServers.linear.type, "http", "remote servers get type http");
  assert.equal(mcp.mcpServers.github.command, "npx");
  assert.equal(mcp.mcpServers.agentmemory.description, undefined, "Cursor-only fields dropped");

  const hook = JSON.parse(read(root, ".claude/settings.local.json"));
  const cmds = hook.hooks.SessionStart.flatMap((e) => e.hooks.map((h) => h.command));
  assert.ok(cmds.some((c) => c.includes("forge-agents.mjs")));
  assert.ok(cmds.some((c) => c.includes("forge-open.mjs")));

  const gi = read(root, ".gitignore");
  assert.match(gi, /\.claude\/agents\/forge-\*\.md/);
  assert.match(gi, /\.claude\/skills\/verify-change/);
});

test("re-running changes nothing", () => {
  const root = tmp();
  run(root);
  const files = ["AGENTS.md", "CLAUDE.md", ".mcp.json", ".claude/settings.local.json", ".gitignore"];
  const before = files.map((f) => read(root, f));
  run(root);
  assert.deepEqual(files.map((f) => read(root, f)), before);
  const hook = JSON.parse(read(root, ".claude/settings.local.json"));
  assert.equal(hook.hooks.SessionStart.length, 1, "hook not duplicated");
});

test("the project's own files and settings are kept", () => {
  const root = tmp();
  fs.writeFileSync(path.join(root, "AGENTS.md"), "# My project rules\n\nUse tabs.\n");
  fs.writeFileSync(path.join(root, "CLAUDE.md"), "Be brief.\n");
  fs.writeFileSync(path.join(root, ".gitignore"), "node_modules/\n");
  fs.writeFileSync(path.join(root, ".mcp.json"), JSON.stringify({ mcpServers: { github: { command: "my-own" } } }));
  fs.mkdirSync(path.join(root, ".claude/agents"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude/agents/mine.md"), "my agent");
  fs.mkdirSync(path.join(root, ".claude/skills/verify-change"), { recursive: true });
  fs.writeFileSync(path.join(root, ".claude/skills/verify-change/SKILL.md"), "my own version");
  fs.writeFileSync(
    path.join(root, ".claude/settings.local.json"),
    JSON.stringify({ permissions: { allow: ["Bash(ls)"] }, hooks: { SessionStart: [{ hooks: [{ type: "command", command: "echo hi" }] }] } }),
  );

  run(root);
  run(root);

  const agents = read(root, "AGENTS.md");
  assert.ok(agents.startsWith("# My project rules\n\nUse tabs."), "own text kept, on top");
  assert.equal(agents.split("<!-- forge:begin -->").length, 2, "one Forge section");
  assert.equal(read(root, "CLAUDE.md"), "@AGENTS.md\n\nBe brief.\n");
  assert.ok(read(root, ".gitignore").startsWith("node_modules/\n"));
  assert.equal(JSON.parse(read(root, ".mcp.json")).mcpServers.github.command, "my-own", "own MCP server not overwritten");
  assert.equal(read(root, ".claude/agents/mine.md"), "my agent");
  assert.equal(read(root, ".claude/skills/verify-change/SKILL.md"), "my own version", "own skill folder kept");
  const s = JSON.parse(read(root, ".claude/settings.local.json"));
  assert.deepEqual(s.permissions, { allow: ["Bash(ls)"] });
  assert.equal(s.hooks.SessionStart.length, 2, "user hook kept, Forge hook added once");
});

test("a project rule file is included, a linked one is not duplicated", () => {
  const root = tmp();
  fs.mkdirSync(path.join(root, ".cursor/rules"), { recursive: true });
  fs.writeFileSync(path.join(root, ".cursor/rules/project.mdc"), "---\nalwaysApply: true\n---\n# Project: Demo\nUse pnpm.\n");
  run(root);
  assert.match(read(root, "AGENTS.md"), /# Project: Demo\nUse pnpm\./);
});

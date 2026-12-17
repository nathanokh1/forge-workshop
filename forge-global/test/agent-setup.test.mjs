import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { agentPrompts, agentSetupState, writeAgentSetup } from "../console/lib/agent-setup.mjs";

test("Connect your AI writes one managed block, again and again, and reads back as set up", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "forge-ai-"));
  fs.writeFileSync(path.join(root, "AGENTS.md"), "# Rules\n\nKeep it simple.\n");
  fs.writeFileSync(path.join(root, "CLAUDE.md"), "@AGENTS.md\n");
  assert.equal(agentSetupState(root).state, "warn");
  assert.deepEqual(writeAgentSetup(root), ["AGENTS.md"], "CLAUDE.md already loads AGENTS.md");
  writeAgentSetup(root);
  const text = fs.readFileSync(path.join(root, "AGENTS.md"), "utf8");
  assert.equal(text.split("forge:console-agents >>>").length, 2, "one block, not two");
  assert.ok(text.startsWith("# Rules\n\nKeep it simple.\n"));
  assert.equal(fs.readFileSync(path.join(root, "CLAUDE.md"), "utf8"), "@AGENTS.md\n");
  assert.equal(agentSetupState(root).state, "ok");
});

test("a CLAUDE.md that doesn't load AGENTS.md gets the block too; prompts name the project", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "forge-ai-"));
  fs.writeFileSync(path.join(root, "CLAUDE.md"), "# Claude rules\n");
  assert.deepEqual(writeAgentSetup(root), ["AGENTS.md", "CLAUDE.md"]);
  assert.ok(fs.readFileSync(path.join(root, "CLAUDE.md"), "utf8").includes(".forge/artifacts/"));
  const p = agentPrompts("Bap");
  assert.ok(p.every((x) => x.text.includes("Bap") || x.id === "flows"));
});

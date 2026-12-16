#!/usr/bin/env node
/**
 * forge open — open this project's Linear page + the Forge Console.
 * Console URL comes from ~/.forge/config.json (forgeConsole.url), or
 * http://127.0.0.1:8771 when unset. Does not open the local Hub.
 * Safe for Cursor sessionStart hooks: always exits 0 within ~2s when --from-hook.
 *
 * Usage:
 *   node forge-open.mjs [--force] [--from-hook] [--dry-run]
 *   (hook) stdin JSON with workspace_roots[0] (Cursor) or cwd (Claude Code)
 */

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FROM_HOOK = process.argv.includes("--from-hook");
const FORCE = process.argv.includes("--force");
const DRY = process.argv.includes("--dry-run");
const LOCAL_CONSOLE = "http://127.0.0.1:8771";

function normalizeRoot(root) {
  if (!root) return process.cwd();
  // Cursor on Windows sometimes sends "/c:/Users/..."
  if (/^\/[a-zA-Z]:/.test(root)) return root.slice(1);
  return root;
}

function readJson(file) {
  try {
    // PowerShell 5.1 Set-Content -Encoding UTF8 writes a BOM; strip it.
    const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJson(file, obj) {
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + "\n", "utf8");
}

function findConfig() {
  const candidates = [
    path.join(os.homedir(), ".forge", "config.json"),
    process.env.FORGE_DIR && path.join(process.env.FORGE_DIR, "config.json"),
    path.join(__dirname, "..", "..", "config.json"),
    path.join(__dirname, "..", "templates", "config.json"),
  ].filter(Boolean);
  for (const c of candidates) {
    if (fs.existsSync(c)) return { path: c, data: readJson(c) || {} };
  }
  return { path: candidates[0], data: {} };
}

function findProjectJson(startDir) {
  let dir = path.resolve(startDir);
  for (let i = 0; i < 24; i++) {
    const ops = path.join(dir, "memory", "ops", "project.json");
    if (fs.existsSync(ops)) return ops;
    const dotForge = path.join(dir, ".forge", "project.json");
    if (fs.existsSync(dotForge)) return dotForge;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

function toDesktopUrl(httpsUrl) {
  if (!httpsUrl || typeof httpsUrl !== "string") return null;
  if (httpsUrl.startsWith("linear://")) return httpsUrl;
  // https://linear.app/<workspace>/project/<slug> → linear://<workspace>/project/<slug>
  const m = httpsUrl.match(/^https?:\/\/linear\.app\/([^/]+)\/(project|issue)\/([^/?#]+)/i);
  if (!m) return null;
  return `linear://${m[1]}/${m[2]}/${m[3]}`;
}

function consoleTarget(configUrl) {
  const url = typeof configUrl === "string" ? configUrl.trim() : "";
  if (url) return url;
  return LOCAL_CONSOLE;
}

function openUrl(url) {
  if (!url) return;
  if (DRY) {
    console.log(`[forge open] would open ${url}`);
    return;
  }
  const plat = process.platform;
  try {
    if (plat === "win32") {
      spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore", windowsHide: true }).unref();
    } else if (plat === "darwin") {
      spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {
    // never fail the chat
  }
}

function hookOk(extra = {}) {
  if (FROM_HOOK) {
    process.stdout.write(JSON.stringify(extra));
  }
  process.exit(0);
}

async function readStdinJson() {
  if (!FROM_HOOK) return null;
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function main() {
  const stdin = await readStdinJson();
  const startDir = normalizeRoot(
    (stdin && Array.isArray(stdin.workspace_roots) && stdin.workspace_roots[0]) || // Cursor
      (stdin && stdin.cwd) || // Claude Code
      process.cwd()
  );

  const { data: config } = findConfig();
  const cooldownHours =
    typeof config?.open?.cooldownHours === "number" ? config.open.cooldownHours : 4;
  const preferDesktop = config?.linear?.preferDesktopApp !== false;
  const consoleUrl = consoleTarget(config?.forgeConsole?.url);

  // cooldownHours === -1 disables all opens
  if (cooldownHours === -1 && !FORCE) {
    return hookOk({});
  }

  const projectPath = findProjectJson(startDir);
  let project = projectPath ? readJson(projectPath) : null;
  const linearUrl =
    project?.linear?.projectUrl ||
    project?.linear_project_url ||
    null;

  if (projectPath && project) {
    const last = project.linear?.lastOpenedAt || project.lastOpenedAt;
    if (!FORCE && last && cooldownHours > 0) {
      const elapsedMs = Date.now() - new Date(last).getTime();
      const coolMs = cooldownHours * 60 * 60 * 1000;
      if (!Number.isNaN(elapsedMs) && elapsedMs < coolMs) {
        if (!FROM_HOOK) {
          console.log(`[forge open] cooldown active (${cooldownHours}h). Use --force to open.`);
        }
        return hookOk({});
      }
    }
  }

  if (linearUrl) {
    const desktop = preferDesktop ? toDesktopUrl(linearUrl) : null;
    openUrl(desktop || linearUrl);
  } else if (!FROM_HOOK) {
    console.log("[forge open] No linear.projectUrl in memory/ops/project.json — run forge-linear-link (or ask the agent to link Linear).");
  }

  if (consoleUrl) openUrl(consoleUrl);

  if (!DRY && projectPath && project) {
    if (!project.linear || typeof project.linear !== "object") project.linear = {};
    project.linear.lastOpenedAt = new Date().toISOString();
    try {
      writeJson(projectPath, project);
    } catch (err) {
      if (!FROM_HOOK) {
        console.error(`[forge open] could not update lastOpenedAt: ${err.message}`);
      }
    }
  }

  if (!FROM_HOOK) {
    console.log(`[forge open] Linear: ${linearUrl || "(none)"} | Console: ${consoleUrl}`);
  }
  return hookOk({});
}

main().catch(() => hookOk({}));

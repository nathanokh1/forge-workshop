/**
 * Projects folder helpers for the Console's Welcome screen:
 * list folders that are not Forge projects yet, and add one (runs forge-init).
 * Only ever touches direct children of the configured projects folder.
 */
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { fileURLToPath } from "url";

const FORGE_GLOBAL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const FORGE_DIR = path.dirname(FORGE_GLOBAL);

function realDir(p) {
  try {
    const r = fs.realpathSync(path.resolve(String(p)));
    return fs.statSync(r).isDirectory() ? r : null;
  } catch {
    return null;
  }
}

export function projectsRoot(config = {}, env = process.env) {
  return realDir(config.projectsPath) || realDir(env.YOUR_PROJECTS_PATH) || null;
}

const isForgeProject = (dir) => fs.existsSync(path.join(dir, "memory", "ops", "project.json"));

/** Folders registered in config.json, as real paths. */
function registered(config) {
  return new Set((config.projects || []).map((p) => realDir(p.path)).filter(Boolean));
}

/** Folders in the projects folder that aren't in this Forge yet. A folder that already has
 *  Forge's files (say, after a reinstall) is listed with reconnect: true. */
export function listCandidates(config = {}, env = process.env) {
  const root = projectsRoot(config, env);
  if (!root) return { root: null, folders: [] };
  let kids = [];
  try {
    kids = fs.readdirSync(root, { withFileTypes: true });
  } catch {
    return { root, folders: [] };
  }
  const mine = registered(config);
  const folders = kids
    .filter((d) => d.isDirectory() && !d.name.startsWith(".") && d.name !== "node_modules")
    .map((d) => path.join(root, d.name))
    .filter((dir) => !mine.has(realDir(dir) || dir) && path.resolve(dir) !== FORGE_DIR)
    .map((dir) => ({ name: path.basename(dir), path: dir, git: fs.existsSync(path.join(dir, ".git")), reconnect: isForgeProject(dir) }))
    .sort((a, b) => Number(b.git) - Number(a.git) || a.name.localeCompare(b.name))
    .slice(0, 200);
  return { root, folders };
}

/** Accept only an existing, not-yet-added folder directly inside the projects folder. */
export function checkCandidate(target, config = {}, env = process.env) {
  const root = projectsRoot(config, env);
  if (!root) return { ok: false, error: "Set your projects folder first (projectsPath in Forge's config.json)." };
  const dir = realDir(target);
  if (!dir || path.dirname(dir) !== root) return { ok: false, error: "That folder is not inside your projects folder." };
  if (registered(config).has(dir)) return { ok: false, error: "That project is already in Forge." };
  return { ok: true, dir };
}

/** Run forge-init in a folder. Resolves with { ok, output }. */
export function runForgeInit(dir, env = process.env) {
  const win = process.platform === "win32";
  const cmd = win ? "powershell.exe" : "bash";
  const args = win
    ? ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", path.join(FORGE_GLOBAL, "scripts", "windows", "forge-init.ps1"), "-Existing"]
    : [path.join(FORGE_GLOBAL, "scripts", "forge-init.sh"), "--existing"];
  return new Promise((resolve) => {
    let output = "";
    const child = spawn(cmd, args, { cwd: dir, env: { ...env, FORGE_DIR }, windowsHide: true });
    const timer = setTimeout(() => child.kill(), 120000);
    child.stdout.on("data", (b) => (output += b));
    child.stderr.on("data", (b) => (output += b));
    child.on("error", (err) => { clearTimeout(timer); resolve({ ok: false, output: err.message }); });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0 && isForgeProject(dir), output: output.slice(-4000) });
    });
  });
}

/** Open a project folder in Cursor if it's installed. Never runs anything else. */
export function openInCursor(dir) {
  return new Promise((resolve) => {
    // Windows installs Cursor as cursor.cmd, which needs cmd.exe. Folder names can't contain
    // a double quote on Windows, so quoting the path keeps & and spaces literal.
    const child = process.platform === "win32"
      ? spawn("cmd.exe", ["/d", "/s", "/c", `cursor "${dir}"`], { detached: true, stdio: "ignore", windowsHide: true, windowsVerbatimArguments: true })
      : spawn("cursor", [dir], { detached: true, stdio: "ignore" });
    child.on("error", () => resolve(false));
    child.unref();
    setTimeout(() => resolve(true), 400);
  });
}

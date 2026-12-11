/**
 * Behind the Console's Add project and Connections screens: GitHub (through the gh
 * command line tool), the Linear switch and the agent tool switches. Every action
 * here only runs when the Console is on this computer (server.mjs checks that).
 */
import fs from "fs";
import path from "path";
import { spawn, spawnSync } from "child_process";
import { listCandidates, projectsRoot, runForgeInit } from "./projects.mjs";
import { listServers, setServer, writeGlobalMcp } from "../../bin/forge-mcp.mjs";
import { configPath, setValue } from "../../bin/forge-config.mjs";

const WIN = process.platform === "win32";
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

function gh(args, timeout = 15000) {
  const r = spawnSync("gh", args, { encoding: "utf8", timeout, windowsHide: true, shell: false });
  if (r.error) return { ok: false, missing: r.error.code === "ENOENT", out: "", err: String(r.error.message || "") };
  return { ok: r.status === 0, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() };
}

export function githubStatus() {
  const s = gh(["auth", "status"], 8000);
  if (s.missing) return { installed: false, signedIn: false, user: "" };
  if (!s.ok) return { installed: true, signedIn: false, user: "" };
  const u = gh(["api", "user", "--jq", ".login"], 8000);
  return { installed: true, signedIn: true, user: u.ok ? u.out : "" };
}

function ago(iso) {
  const d = (Date.now() - Date.parse(iso)) / 86400000;
  if (!isFinite(d)) return "";
  if (d < 1) return "today";
  if (d < 2) return "yesterday";
  if (d < 30) return Math.floor(d) + " days ago";
  if (d < 365) return Math.floor(d / 30) + " months ago";
  return "over a year ago";
}

/** Your repos, newest first, marked if they're already here. */
export function githubRepos(config, env = process.env) {
  const r = gh(["repo", "list", "--limit", "200", "--json", "nameWithOwner,name,isPrivate,updatedAt"], 30000);
  if (r.missing) throw new Error("The GitHub tool (gh) isn't installed.");
  if (!r.ok) throw new Error("Couldn't list your repos. Sign in to GitHub first.");
  const root = projectsRoot(config, env);
  const mine = new Set((config.projects || []).map((p) => path.resolve(p.path)));
  return JSON.parse(r.out || "[]")
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .map((x) => {
      const dir = root ? path.join(root, x.name) : "";
      const here = dir && fs.existsSync(dir);
      return { nameWithOwner: x.nameWithOwner, private: !!x.isPrivate, updated: ago(x.updatedAt),
        inForge: !!(here && mine.has(path.resolve(dir))), exists: !!(here && !mine.has(path.resolve(dir))) };
    });
}

/** Copy one of your repos into the projects folder and add Forge to it. */
export async function cloneRepo(repo, config, env = process.env) {
  if (typeof repo !== "string" || !REPO_RE.test(repo)) throw new Error("That isn't a repo name.");
  const root = projectsRoot(config, env);
  if (!root) throw new Error("No projects folder set yet. Run forge-first-run to choose one.");
  // Only repos from your own list, so a web page can't make Forge copy something else.
  const mine = githubRepos(config, env);
  if (!mine.some((r) => r.nameWithOwner === repo)) throw new Error("That repo isn't in your GitHub list.");
  const name = repo.split("/")[1];
  const dir = path.join(root, name);
  if (fs.existsSync(dir)) throw new Error("A folder called " + name + " is already in your projects folder. Add it from On this computer.");
  const c = await new Promise((resolve) => {
    const p = spawn("gh", ["repo", "clone", repo, dir], { windowsHide: true, shell: false });
    let err = "";
    p.stderr.on("data", (d) => { err += d; });
    p.on("error", (e) => resolve({ ok: false, err: e.message }));
    p.on("close", (code) => resolve({ ok: code === 0, err }));
  });
  if (!c.ok) throw new Error("Couldn't copy the repo: " + (c.err.trim().split("\n").pop() || "unknown error"));
  const init = await runForgeInit(dir, env);
  if (!init.ok) throw new Error("Copied, but forge-init didn't finish. Open the folder and say \"add this to Forge\".");
  return { ok: true, dir };
}

/** Open a terminal window that signs in to GitHub through the browser. */
export function githubLogin() {
  const cmd = "gh auth login --web --git-protocol https";
  try {
    if (WIN) {
      spawn("cmd.exe", ["/d", "/c", "start", "\"Forge: GitHub sign-in\"", "powershell.exe", "-NoExit", "-Command", cmd],
        { detached: true, stdio: "ignore", windowsHide: false, windowsVerbatimArguments: true }).unref();
    } else if (process.platform === "darwin") {
      spawn("osascript", ["-e", 'tell application "Terminal" to do script "' + cmd + '"', "-e", 'tell application "Terminal" to activate'],
        { detached: true, stdio: "ignore" }).unref();
    } else {
      return { ok: false, message: "Open a terminal and run: " + cmd + ". Then press I signed in." };
    }
  } catch {
    return { ok: false, message: "Open a terminal and run: " + cmd + ". Then press I signed in." };
  }
  return { ok: true, message: "A terminal window opened. Finish signing in there, then press I signed in." };
}

export function setLinear(on) {
  setValue(configPath(), "linear.enabled", on ? "true" : "false");
  writeGlobalMcp();
}

export function setTool(name, on) {
  const t = listServers().find((x) => x.name === name);
  if (!t || t.locked || name === "linear") throw new Error("That tool can't be changed here.");
  setServer(name, !!on);
}

/** Everything the Add project and Connections screens show. */
export function setupState(config, env = process.env, local = true) {
  const { root, folders } = local ? listCandidates(config, env) : { root: null, folders: [] };
  return {
    local,
    projectsPath: root,
    folders,
    github: local ? githubStatus() : { installed: false, signedIn: false, user: "" },
    linear: { enabled: !!(config.linear && config.linear.enabled) },
    tools: listServers(config).filter((t) => t.name !== "linear"),
    keysCommand: WIN ? "forge-first-run -Reconfigure" : "bash ~/.forge/forge-global/scripts/forge-first-run.sh --reconfigure",
  };
}

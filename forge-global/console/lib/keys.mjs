/**
 * API keys for the Console's Connections > Keys. Reports only whether each key is set,
 * never its value. Adding a key opens a terminal window with a hidden prompt
 * (scripts/forge-key.sh, scripts/windows/forge-key.ps1), so keys never pass through the page.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { spawn, spawnSync } from "child_process";
import { fileURLToPath } from "url";

const WIN = process.platform === "win32";
const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts");

export const KEYS = [
  { name: "ANTHROPIC_API_KEY", label: "Anthropic (Claude)", getUrl: "https://platform.claude.com/settings/keys",
    tool: "computer-use", toolLabel: "Computer control", alsoFor: "Forge starting Claude agents on its own" },
  { name: "CURSOR_API_KEY", label: "Cursor", getUrl: "https://cursor.com/dashboard?tab=integrations",
    alsoFor: "Forge starting Cursor agents on its own" },
  { name: "BRAVE_API_KEY", label: "Brave Search", getUrl: "https://api-dashboard.search.brave.com/app/keys",
    tool: "brave-search", toolLabel: "Web search (Brave)", note: "Needs a Brave Search API plan." },
];
const NAMES = new Set(KEYS.map((k) => k.name));

let profileCache = null;
function windowsProfiles() {
  if (profileCache) return profileCache;
  const r = spawnSync("powershell.exe", ["-NoProfile", "-Command", "$PROFILE"], { encoding: "utf8", windowsHide: true, timeout: 8000 });
  const p = (r.stdout || "").trim();
  profileCache = p ? [p, p.replace(/\\WindowsPowerShell\\/i, "\\PowerShell\\")] : [];
  return profileCache;
}

function readText(f) { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } }

/** True when the key is set anywhere Forge would put it. Never returns the value. */
export function isKeySet(name, env = process.env) {
  if (env[name]) return true;
  if (WIN) {
    const r = spawnSync("reg", ["query", "HKCU\\Environment", "/v", name], { encoding: "utf8", windowsHide: true, timeout: 5000 });
    if (r.status === 0 && new RegExp(name + "\\s+REG_\\w+\\s+\\S").test(r.stdout || "")) return true;
    return windowsProfiles().some((f) => new RegExp("^\\s*\\$env:" + name + "\\s*=\\s*['\"][^'\"\\s]", "m").test(readText(f)));
  }
  const home = os.homedir();
  return [".zshrc", ".bashrc", ".bash_profile", ".profile"].some((f) =>
    new RegExp("^\\s*export\\s+" + name + "=['\"]?[^'\"\\s]", "m").test(readText(path.join(home, f))));
}

/** Keys for the Console: what each is for, whether it's set, and whether a switched-on tool needs it. */
export function keyStatus(toolsOn, env = process.env) {
  const on = new Set(toolsOn);
  return KEYS.map((k) => {
    const set = isKeySet(k.name, env);
    const uses = [];
    if (k.tool) uses.push(k.toolLabel + (on.has(k.tool) ? " (on)" : ""));
    if (k.alsoFor) uses.push(k.alsoFor);
    return { name: k.name, label: k.label, getUrl: k.getUrl, note: k.note || "", set,
      neededFor: uses.join("; "), needed: !!(k.tool && on.has(k.tool) && !set) };
  });
}

/** Open a terminal window that runs a command. Returns { ok, message }. */
export function openTerminal(winArgs, unixCommand, title) {
  try {
    if (WIN) {
      spawn("cmd.exe", ["/d", "/c", "start", '"' + title + '"', ...winArgs],
        { detached: true, stdio: "ignore", windowsHide: false, windowsVerbatimArguments: true }).unref();
      return { ok: true };
    }
    if (process.platform === "darwin") {
      const as = unixCommand.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      spawn("osascript", ["-e", 'tell application "Terminal" to do script "' + as + '"', "-e", 'tell application "Terminal" to activate'],
        { detached: true, stdio: "ignore" }).unref();
      return { ok: true };
    }
  } catch { /* fall through */ }
  return { ok: false, message: "Open a terminal and run: " + unixCommand };
}

const shq = (s) => "'" + String(s).replace(/'/g, "'\\''") + "'";

/** Open the hidden-input prompt for one key. */
export function openKeyPrompt(name) {
  if (!NAMES.has(name)) throw new Error("Unknown key.");
  const ps1 = path.join(SCRIPTS, "windows", "forge-key.ps1");
  const sh = path.join(SCRIPTS, "forge-key.sh");
  const r = openTerminal(
    ["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", '"' + ps1 + '"', "-Name", name],
    "bash " + shq(sh) + " " + name + "; exit",
    "Forge: add key");
  return r.ok
    ? { ok: true, message: "A window opened. Paste your key there (it stays hidden), then press Refresh here." }
    : r;
}

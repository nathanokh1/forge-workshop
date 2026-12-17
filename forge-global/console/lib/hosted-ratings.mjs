/**
 * "Show my security ratings on my hosted Console": an opt-in copy of each project's
 * ratings and audits, sent to the user's own website so it can show them behind its
 * login. Off by default. With it off, nothing here touches the network.
 *
 * The setting and its secret live in this computer's app settings folder, never in a
 * project and never in the Forge folder (which is a git clone):
 *   Windows %APPDATA%\Forge\hosted-ratings.json, Mac ~/Library/Application Support/Forge,
 *   Linux ~/.config/forge. FORGE_HOSTED_RATINGS_FILE overrides (tests).
 *   { enabled, url, secret, sentAt, error }
 *
 * The site gets: POST <url>/api/console/ratings with "Authorization: Bearer <secret>" and
 *   { version: 1, sentAt, library: { syncedAt, entries }, projects: [{ name, linearId, ratings, audits }] }
 * DELETE on the same address removes everything the site stored.
 */
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { readAudits, readRatings } from "./security.mjs";

export function settingsFile(env = process.env, platform = process.platform, home = os.homedir()) {
  if (env.FORGE_HOSTED_RATINGS_FILE) return env.FORGE_HOSTED_RATINGS_FILE;
  if (platform === "win32") return path.join(env.APPDATA || path.join(home, "AppData", "Roaming"), "Forge", "hosted-ratings.json");
  if (platform === "darwin") return path.join(home, "Library", "Application Support", "Forge", "hosted-ratings.json");
  return path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "forge", "hosted-ratings.json");
}

const OFF = { enabled: false, url: "", secret: "", sentAt: "", error: "" };

export function readSettings(file = settingsFile()) {
  try { return { ...OFF, ...JSON.parse(fs.readFileSync(file, "utf8")) }; } catch { return { ...OFF }; }
}

function writeSettings(file, s) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2) + "\n", { mode: 0o600 });
  fs.renameSync(tmp, file);
}

/** What the Console shows: never the secret itself. */
export function publicSettings(s) {
  return { enabled: !!s.enabled, url: s.url || "", hasSecret: !!s.secret, sentAt: s.sentAt || "", error: s.error || "" };
}

/** The site's address, cleaned. Only HTTPS, except this computer for testing. */
export function siteUrl(input) {
  let u;
  try { u = new URL(String(input || "").trim()); } catch { throw new Error("Enter your site's address, like https://example.com."); }
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) throw new Error("The address must start with https://.");
  if (u.username || u.password) throw new Error("Leave the user name and password out of the address.");
  return u.origin;
}

/** Turn it on for a site. A new secret is made each time; the site must be given it. */
export function turnOn(url, file = settingsFile()) {
  const s = { ...readSettings(file), enabled: true, url: siteUrl(url), secret: crypto.randomBytes(32).toString("hex"), error: "", sentAt: "" };
  writeSettings(file, s);
  return s;
}

export function turnOff(file = settingsFile()) {
  const s = { ...readSettings(file), enabled: false };
  writeSettings(file, s);
  return s;
}

/** Everything that would be sent, built from this computer's files. */
export function buildPayload(projects, library, now = new Date()) {
  return {
    version: 1,
    sentAt: now.toISOString(),
    library: { syncedAt: library.syncedAt || null, entries: library.entries || [] },
    projects: projects.filter((p) => p.path).map((p) => ({
      name: p.name || p.id,
      linearId: (p.linear && p.linear.projectUuid) || p.linearId || "",
      ratings: readRatings(p.path),
      audits: readAudits(p.path),
    })),
  };
}

async function call(s, method, body, fetchImpl) {
  const res = await fetchImpl(s.url + "/api/console/ratings", {
    method,
    headers: { Authorization: "Bearer " + s.secret, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error || (res.status === 401 ? "Your site refused the secret. Add it to the site as FORGE_RATINGS_SECRET." : "Your site answered " + res.status + "."));
  }
}

/**
 * Send the ratings if the setting is on. Returns { sent, reason }. With the setting off
 * it returns at once and makes no request.
 */
export async function pushRatings({ projects, library, file = settingsFile(), fetchImpl = fetch, now = new Date() }) {
  const s = readSettings(file);
  if (!s.enabled || !s.url || !s.secret) return { sent: false, reason: "off" };
  try {
    await call(s, "POST", buildPayload(projects, library, now), fetchImpl);
    writeSettings(file, { ...readSettings(file), sentAt: now.toISOString(), error: "" });
    return { sent: true, sentAt: now.toISOString() };
  } catch (err) {
    const msg = err.name === "TimeoutError" ? "Your site did not answer." : err instanceof TypeError ? "Couldn't reach " + s.url + ". Check the address and your internet connection." : err.message || "Not sent.";
    writeSettings(file, { ...readSettings(file), error: msg });
    return { sent: false, reason: "error", error: msg };
  }
}

/** Ask the site to delete everything it stored, then turn the setting off. */
export async function deleteFromSite({ file = settingsFile(), fetchImpl = fetch } = {}) {
  const s = readSettings(file);
  if (!s.url || !s.secret) { turnOff(file); return { deleted: false, reason: "nothing sent" }; }
  await call(s, "DELETE", null, fetchImpl);
  writeSettings(file, { ...s, enabled: false, sentAt: "", error: "" });
  return { deleted: true };
}

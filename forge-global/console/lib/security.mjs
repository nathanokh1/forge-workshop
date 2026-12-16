/**
 * Security: a shared threat library, plus each project's own ratings of it.
 *
 * Library (one per computer, shared by every project): <config dir>/security/library.json
 *   { version: 1, syncedAt, entries: [{ id, name, type, source, short, long, vectors, roadmap }] }
 *   type: threat | vector | audit. roadmap: [{ id, text }] (plain strings are accepted).
 *   lib/security-sync.mjs fills it: OWASP Top 10 and OWASP LLM Top 10 (shipped with Forge)
 *   plus recent CISA KEV entries. Each entry keeps addedAt, the first time it was synced.
 *
 * Per project, in <project>/.forge/security/ (gitignored, never committed):
 *   ratings.json  { version: 1, ratings: { [entryId]: { status, roadmapDone, reviewedBy, reviewedAt, audit } } }
 *   audits.json   { version: 1, audits: [{ id, entry, result: "pass" | "fail", ranAt, by, summary }] }
 *   status: none | high | consider | safe.
 *
 * Safe needs a passing audit of that same entry linked to the rating. setRating refuses
 * otherwise, and a safe rating whose audit is missing or failed reads back as consider.
 */
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

export const STATUSES = ["none", "high", "consider", "safe"];
export const TYPES = ["threat", "vector", "audit"];
export const SECURITY_DIR = path.join(".forge", "security");
export const IGNORE_LINE = ".forge/security/";

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

export class SecurityError extends Error {}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); } catch { return fallback; }
}
function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
  fs.renameSync(tmp, file);
}
const str = (v) => (typeof v === "string" ? v : "");
const strList = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()) : []);

/* ---------- library ---------- */

/** The library lives beside config.json, so every project on this computer shares it. */
export function libraryPath(configFile) {
  return path.join(path.dirname(configFile), "security", "library.json");
}

/** One library entry, cleaned up; null when it can't be used. */
export function normalizeEntry(e) {
  if (!e || typeof e !== "object" || !ID_RE.test(String(e.id || "")) || !str(e.name).trim() || !TYPES.includes(e.type)) return null;
  const roadmap = (Array.isArray(e.roadmap) ? e.roadmap : []).map((r, n) =>
    typeof r === "string" ? { id: "r" + (n + 1), text: r } : r && ID_RE.test(String(r.id || "")) && str(r.text) ? { id: r.id, text: r.text } : null).filter(Boolean);
  const out = { id: e.id, name: e.name.trim(), type: e.type, source: str(e.source), short: str(e.short), long: str(e.long), vectors: strList(e.vectors), roadmap };
  if (str(e.addedAt)) out.addedAt = e.addedAt;
  return out;
}

export function readLibrary(file) {
  const data = readJson(file, null);
  if (!data || !Array.isArray(data.entries)) return { syncedAt: null, entries: [], skipped: 0 };
  const seen = new Set(), entries = [];
  let skipped = 0;
  for (const raw of data.entries) {
    const e = normalizeEntry(raw);
    if (!e || seen.has(e.id)) { skipped++; continue; }
    seen.add(e.id); entries.push(e);
  }
  return { syncedAt: str(data.syncedAt) || null, entries, skipped };
}

/* ---------- per-project records ---------- */

const ratingsFile = (root) => path.join(root, SECURITY_DIR, "ratings.json");
const auditsFile = (root) => path.join(root, SECURITY_DIR, "audits.json");

export function readAudits(root) {
  const data = readJson(auditsFile(root), null);
  return (data && Array.isArray(data.audits) ? data.audits : [])
    .filter((a) => a && ID_RE.test(String(a.id || "")) && typeof a.entry === "string" && (a.result === "pass" || a.result === "fail"))
    .map((a) => ({ id: a.id, entry: a.entry, result: a.result, ranAt: str(a.ranAt), by: str(a.by), summary: str(a.summary) }));
}

function readRatingsRaw(root) {
  const data = readJson(ratingsFile(root), null);
  return data && data.ratings && typeof data.ratings === "object" && !Array.isArray(data.ratings) ? data.ratings : {};
}

/** A passing audit of this entry, by id, or the newest one when no id is given. */
function passingAudit(audits, entryId, auditId) {
  const ok = audits.filter((a) => a.entry === entryId && a.result === "pass");
  if (auditId) return ok.find((a) => a.id === auditId) || null;
  return ok.sort((a, b) => b.ranAt.localeCompare(a.ranAt))[0] || null;
}

/**
 * Every rating for a project, checked. Each comes back with the status to show:
 * a safe rating with no passing audit behind it shows as consider, with a note.
 */
export function readRatings(root) {
  const raw = readRatingsRaw(root), audits = readAudits(root), out = {};
  for (const [id, r] of Object.entries(raw)) {
    if (!ID_RE.test(id) || !r || typeof r !== "object") continue;
    const status = STATUSES.includes(r.status) ? r.status : "none";
    const audit = r.audit ? audits.find((a) => a.id === r.audit) || null : null;
    let shown = status, note = "";
    if (status === "safe" && !(audit && audit.entry === id && audit.result === "pass")) {
      shown = "consider";
      note = audit ? "Marked safe, but its linked audit didn't pass." : "Marked safe without a passing audit, so it shows as a consideration.";
    }
    out[id] = { status: shown, saved: status, note, roadmapDone: strList(r.roadmapDone), reviewedBy: str(r.reviewedBy), reviewedAt: str(r.reviewedAt), audit };
  }
  return out;
}

/* ---------- keeping it out of git ---------- */

/**
 * Make sure the project's .gitignore keeps .forge/security/ out of git, and refuse
 * to write anything there if git already tracks a file in it.
 */
export function ensureSecurityIgnored(root) {
  const file = path.join(root, ".gitignore");
  const text = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const has = text.split(/\r?\n/).some((l) => ["/.forge/security/", ".forge/security/", "/.forge/security", ".forge/security", ".forge/"].includes(l.trim()));
  if (!has) {
    const nl = text.includes("\r\n") ? "\r\n" : "\n";
    fs.writeFileSync(file, text + (text && !text.endsWith("\n") ? nl : "") + "# Forge security ratings and findings stay on this computer" + nl + IGNORE_LINE + nl);
  }
  let tracked = "";
  try { tracked = execFileSync("git", ["ls-files", "--", ".forge/security"], { cwd: root, encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"], windowsHide: true }).trim(); } catch {}
  if (tracked) throw new SecurityError("Git already tracks " + tracked.split("\n")[0] + ". Remove .forge/security/ from git (git rm -r --cached .forge/security) before saving ratings.");
}

/* ---------- changes ---------- */

function requireEntry(library, id) {
  const e = library.entries.find((x) => x.id === id);
  if (!e) throw new SecurityError("That item isn't in the threat library.");
  return e;
}

function save(root, id, change) {
  ensureSecurityIgnored(root);
  const raw = readRatingsRaw(root);
  raw[id] = { status: "none", roadmapDone: [], ...(raw[id] || {}), ...change };
  writeAtomic(ratingsFile(root), { version: 1, ratings: raw });
  return readRatings(root)[id];
}

/**
 * Rate one library item for a project. Safe needs a passing audit of that item: pass its
 * id as auditId, or leave it out to link the newest passing one. Without one it's refused.
 */
export function setRating(root, library, { id, status, by = "Console", auditId = "", now = new Date() }) {
  requireEntry(library, id);
  if (!STATUSES.includes(status)) throw new SecurityError("Status must be one of " + STATUSES.join(", ") + ".");
  const change = { status, reviewedBy: String(by).slice(0, 80), reviewedAt: now.toISOString() };
  if (status === "safe") {
    const audit = passingAudit(readAudits(root), id, auditId);
    if (!audit) throw new SecurityError(auditId ? "That audit didn't pass, or isn't for this item." : "Safe needs a passing audit. Run an audit for this item first.");
    change.audit = audit.id;
  }
  return save(root, id, change);
}

/** Tick or untick one success-roadmap item. */
export function setRoadmap(root, library, { id, item, done }) {
  const e = requireEntry(library, id);
  if (!e.roadmap.some((r) => r.id === item)) throw new SecurityError("That roadmap item isn't on this entry.");
  const cur = new Set(strList((readRatingsRaw(root)[id] || {}).roadmapDone));
  if (done) cur.add(item); else cur.delete(item);
  return save(root, id, { roadmapDone: [...cur] });
}

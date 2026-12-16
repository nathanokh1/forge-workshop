/**
 * Library sync: fills <config dir>/security/library.json.
 *
 * Sources:
 *   - OWASP Top 10:2025 and OWASP Top 10 for LLM Applications 2025. These ship with Forge
 *     (forge-global/security/owasp.json), so they load even with no internet.
 *   - CISA Known Exploited Vulnerabilities (KEV): recent entries, fetched from cisa.gov.
 *
 * Entries already in the library are kept, with the date they were first added.
 * Nothing is ever rated by the sync. If the KEV download fails, OWASP is still written
 * and the error comes back so the Console can show it.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { normalizeEntry } from "./security.mjs";

export const KEV_URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";
export const OWASP_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "security", "owasp.json");
export const KEV_DAYS = 90;
export const KEV_MAX = 50;
export const SYNC_EVERY_DAYS = 7;

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); } catch { return fallback; }
}
function writeAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
  fs.renameSync(tmp, file);
}

export function owaspEntries(file = OWASP_FILE) {
  const data = readJson(file, null);
  return (data && Array.isArray(data.entries) ? data.entries : []).map(normalizeEntry).filter(Boolean);
}

/** Recent KEV records turned into library entries (type "vector"), newest first. */
export function kevEntries(feed, now = new Date(), days = KEV_DAYS, max = KEV_MAX) {
  const list = feed && Array.isArray(feed.vulnerabilities) ? feed.vulnerabilities : [];
  const since = new Date(now.getTime() - days * 86400000).toISOString().slice(0, 10);
  return list
    .filter((v) => v && /^CVE-\d{4}-\d{4,}$/.test(String(v.cveID || "")) && String(v.dateAdded || "") >= since)
    .sort((a, b) => String(b.dateAdded).localeCompare(String(a.dateAdded)))
    .slice(0, max)
    .map((v) => normalizeEntry({
      id: "kev-" + v.cveID,
      name: v.cveID + " " + (v.vulnerabilityName || [v.vendorProject, v.product].filter(Boolean).join(" ")),
      type: "vector",
      source: "CISA KEV, added " + v.dateAdded,
      short: [v.vendorProject, v.product].filter(Boolean).join(" ") + ": exploited in the wild.",
      long: String(v.shortDescription || ""),
      vectors: Array.isArray(v.cwes) ? v.cwes.filter((c) => typeof c === "string") : [],
      roadmap: [
        "Check whether this project uses " + ([v.vendorProject, v.product].filter(Boolean).join(" ") || "the affected product"),
        v.requiredAction ? "If it does: " + v.requiredAction : "If it does: patch or remove it",
      ],
    }))
    .filter(Boolean);
}

/** True when the library has never synced, or last synced more than `days` ago. */
export function syncDue(file, now = new Date(), days = SYNC_EVERY_DAYS) {
  const data = readJson(file, null);
  const at = data && Date.parse(data.syncedAt || "");
  return !at || now.getTime() - at > days * 86400000;
}

/**
 * Run a sync and write the library. Returns
 * { ok, syncedAt, total, added, sources: { owasp, kev }, errors }.
 */
export async function syncLibrary({ file, fetchImpl = globalThis.fetch, now = new Date(), owaspFile = OWASP_FILE, kevUrl = process.env.FORGE_KEV_URL || KEV_URL } = {}) {
  const errors = [];
  const owasp = owaspEntries(owaspFile);
  if (!owasp.length) errors.push("The OWASP list that ships with Forge is missing or empty.");

  let kev = [];
  try {
    if (typeof fetchImpl !== "function") throw new Error("this Node has no fetch");
    const res = await fetchImpl(kevUrl, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error("cisa.gov answered " + res.status);
    kev = kevEntries(await res.json(), now);
  } catch (e) {
    errors.push("CISA KEV didn't download (" + (e && e.message ? e.message : e) + "). OWASP was still added.");
  }

  const old = readJson(file, null);
  const prev = new Map((old && Array.isArray(old.entries) ? old.entries : []).filter((e) => e && e.id).map((e) => [e.id, e]));
  const stamp = now.toISOString();
  const fresh = [...owasp, ...kev];
  const freshIds = new Set(fresh.map((e) => e.id));
  let added = 0;
  const entries = fresh.map((e) => {
    const before = prev.get(e.id);
    if (!before) added++;
    return { ...e, addedAt: (before && before.addedAt) || stamp };
  });
  // Keep anything already in the library that this sync didn't return (older KEV, hand-added entries).
  for (const [id, e] of prev) if (!freshIds.has(id)) entries.push(e);

  if (!fresh.length && prev.size) {
    return { ok: false, syncedAt: (old && old.syncedAt) || null, total: prev.size, added: 0, sources: { owasp: 0, kev: 0 }, errors };
  }
  writeAtomic(file, { version: 1, syncedAt: stamp, sources: { owasp: owasp.length, kev: kev.length }, entries });
  return { ok: errors.length === 0, syncedAt: stamp, total: entries.length, added, sources: { owasp: owasp.length, kev: kev.length }, errors };
}

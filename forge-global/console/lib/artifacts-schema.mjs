/**
 * The .forge/artifacts/manifest.json schema, with no file access, so the same checks
 * run in the local Console (lib/artifacts.mjs adds the file checks) and in a website
 * copy of the Console (export-hosted.mjs ships this file as artifacts-schema.mjs).
 *
 * Manifest: { version: 1, project, items: [entry] }
 * Entry: id, title, category, default, exports, file, preview, source, project, tags,
 *        description, private, lfs, added (and optional source_file).
 * Paths in an entry are relative to .forge/artifacts/.
 */

/** Default format and other exports per category, matching what Claude exports. */
export const CATEGORIES = {
  mockup: { label: "Mockups", default: "png", exports: ["png", "pdf"] },
  doc: { label: "Docs", default: "md", exports: ["md", "pdf", "docx"] },
  whiteboard: { label: "Whiteboards", default: "png", exports: ["png"] },
  slides: { label: "Slides", default: "pdf", exports: ["pdf", "pptx"] },
  report: { label: "Reports", default: "md", exports: ["md", "pdf"] },
  page: { label: "Pages", default: "html", exports: ["html"] },
};

export const FORMATS = ["png", "jpg", "webp", "svg", "pdf", "md", "docx", "pptx", "xlsx", "html", "csv", "txt", "json"];

const ID_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ext = (p) => { const m = /\.([^./]+)$/.exec(String(p || "")); return m ? m[1].toLowerCase() : ""; };
const isStrArray = (a) => Array.isArray(a) && a.every((x) => typeof x === "string");

/** A path inside .forge/artifacts/: relative, forward slashes, no "..", no leading dot folder. */
export function safeRel(p) {
  if (typeof p !== "string" || !p || p.length > 300) return false;
  if (p.includes("\\") || p.includes("\0") || p.startsWith("/") || /^[a-z]:/i.test(p)) return false;
  const parts = p.split("/");
  return parts.every((s) => s && s !== "." && s !== ".." && !s.startsWith("."));
}

/**
 * Check one manifest entry. errors: the entry can't be used. warnings: it can, but
 * something is off (shown in the Console so it gets fixed).
 */
export function validateEntry(e) {
  const errors = [], warnings = [];
  if (!e || typeof e !== "object" || Array.isArray(e)) return { errors: ["Entry is not an object."], warnings };
  if (!ID_RE.test(String(e.id || ""))) errors.push("id must be lowercase letters, digits and dashes.");
  if (typeof e.title !== "string" || !e.title.trim()) errors.push("title is missing.");
  const cat = CATEGORIES[e.category];
  if (!cat) errors.push("category must be one of " + Object.keys(CATEGORIES).join(", ") + ".");
  if (!FORMATS.includes(e.default)) errors.push("default must be a known format.");
  if (!isStrArray(e.exports) || !e.exports.every((f) => FORMATS.includes(f))) errors.push("exports must list known formats.");
  if (!safeRel(e.file)) errors.push("file must be a path inside .forge/artifacts/.");
  if (e.preview != null && !safeRel(e.preview)) errors.push("preview must be null or a path inside .forge/artifacts/.");
  if (e.source_file != null && !safeRel(e.source_file)) errors.push("source_file must be a path inside .forge/artifacts/.");
  if (typeof e.source !== "string" || !e.source) errors.push("source is missing (claude-chat or an agent name).");
  if (typeof e.project !== "string" || !e.project) errors.push("project is missing.");
  if (!isStrArray(e.tags)) errors.push("tags must be a list of words.");
  if (typeof e.description !== "string") errors.push("description must be text.");
  if (typeof e.private !== "boolean") errors.push("private must be true or false.");
  if (typeof e.lfs !== "boolean") errors.push("lfs must be true or false.");
  if (!DATE_RE.test(String(e.added || ""))) errors.push("added must be a date (YYYY-MM-DD).");
  if (errors.length) return { errors, warnings };

  if (isStrArray(e.exports) && !e.exports.includes(e.default)) warnings.push("default format " + e.default + " is not in its exports.");
  if (e.default !== cat.default) warnings.push(cat.label + " default to " + cat.default + "; this one is " + e.default + ".");
  if (e.preview == null) warnings.push("No preview picture yet.");
  else if (ext(e.preview) !== "png") warnings.push("Preview should be a PNG.");
  return { errors, warnings };
}

/**
 * Check a manifest's text. Returns { project, items (each entry plus its warnings),
 * errors }. Broken entries and repeated ids go to errors and are left out of items.
 */
export function checkManifest(text) {
  let data;
  try { data = JSON.parse(String(text).replace(/^﻿/, "")); }
  catch (e) { return { project: "", items: [], errors: ["manifest.json is not valid JSON: " + e.message] }; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return { project: "", items: [], errors: ["manifest.json is not an object."] };
  const errors = [], items = [], seen = new Set();
  if (data.version !== 1) errors.push("manifest.json version should be 1.");
  const project = String(data.project || "");
  if (!Array.isArray(data.items)) return { project, items, errors: errors.concat("manifest.json has no items list.") };
  data.items.forEach((e, n) => {
    const { errors: bad, warnings } = validateEntry(e);
    const label = (e && e.id) || "item " + (n + 1);
    if (bad.length) { errors.push(label + ": " + bad.join(" ")); return; }
    if (seen.has(e.id)) { errors.push(label + ": id is used twice."); return; }
    seen.add(e.id);
    items.push({ ...e, warnings });
  });
  return { project, items, errors };
}

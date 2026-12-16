/**
 * Artifacts library: each project keeps its own at .forge/artifacts/, indexed by
 * .forge/artifacts/manifest.json. Any agent can read the folder; the Console lists it.
 *
 * Manifest: { version: 1, project, items: [entry] }
 * Entry: id, title, category, default, exports, file, preview, source, project, tags,
 *        description, private, lfs, added (and optional source_file).
 * Paths in an entry are relative to .forge/artifacts/.
 *
 * private: true keeps the item's files out of git (a managed block in
 * .forge/artifacts/.gitignore). lfs: true sends them through Git LFS (a managed block
 * in .forge/artifacts/.gitattributes). Both blocks are rewritten from the manifest.
 */
import fs from "fs";
import path from "path";
import { execFileSync } from "child_process";

export const ARTIFACTS_DIR = path.join(".forge", "artifacts");
export const MANIFEST = "manifest.json";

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
const TEXT = ["md", "html", "csv", "txt", "json", "svg"];
/** Binary files at or over this size go through Git LFS. */
export const LFS_BYTES = 1024 * 1024;

const ID_RE = /^[a-z0-9][a-z0-9-]{0,79}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const BEGIN = "# >>> forge artifacts (managed from manifest.json, do not edit) >>>";
const END = "# <<< forge artifacts <<<";

export function artifactsDir(projectRoot) {
  return path.join(projectRoot, ARTIFACTS_DIR);
}

/** A path inside .forge/artifacts/: relative, forward slashes, no "..", no leading dot folder. */
export function safeRel(p) {
  if (typeof p !== "string" || !p || p.length > 300) return false;
  if (p.includes("\\") || p.includes("\0") || p.startsWith("/") || /^[a-z]:/i.test(p)) return false;
  const parts = p.split("/");
  return parts.every((s) => s && s !== "." && s !== ".." && !s.startsWith("."));
}

const ext = (p) => path.extname(String(p || "")).slice(1).toLowerCase();
const isStrArray = (a) => Array.isArray(a) && a.every((x) => typeof x === "string");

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

function fileKind(abs) {
  // Previews are named .png; check the bytes so a WebP or JPEG renamed .png is caught.
  try {
    const fd = fs.openSync(abs, "r"), buf = Buffer.alloc(12);
    fs.readSync(fd, buf, 0, 12, 0); fs.closeSync(fd);
    if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
    if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
    if (buf[0] === 0xff && buf[1] === 0xd8) return "jpg";
    return "other";
  } catch { return "missing"; }
}

/** Files git already tracks under .forge/artifacts/ (to catch private items that leaked in). */
function trackedFiles(projectRoot) {
  try {
    const out = execFileSync("git", ["ls-files", "-z", "--", ARTIFACTS_DIR.split(path.sep).join("/")], { cwd: projectRoot, encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] });
    return new Set(out.split("\0").filter(Boolean).map((f) => f.replace(/^\.forge\/artifacts\//, "")));
  } catch { return null; }
}

/**
 * Read a project's library. Never throws: a broken manifest comes back as errors.
 * { found, project, items: [entry + warnings], errors: [text] }
 */
export function readArtifacts(projectRoot) {
  const dir = artifactsDir(projectRoot), file = path.join(dir, MANIFEST);
  if (!projectRoot || !fs.existsSync(file)) return { found: false, project: "", items: [], errors: [] };
  let data;
  try { data = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); }
  catch (e) { return { found: true, project: "", items: [], errors: ["manifest.json is not valid JSON: " + e.message] }; }
  const errors = [], items = [], seen = new Set();
  if (data.version !== 1) errors.push("manifest.json version should be 1.");
  if (!Array.isArray(data.items)) return { found: true, project: String(data.project || ""), items, errors: errors.concat("manifest.json has no items list.") };
  const tracked = trackedFiles(projectRoot);
  data.items.forEach((e, n) => {
    const { errors: bad, warnings } = validateEntry(e);
    const label = (e && e.id) || "item " + (n + 1);
    if (bad.length) { errors.push(label + ": " + bad.join(" ")); return; }
    if (seen.has(e.id)) { errors.push(label + ": id is used twice."); return; }
    seen.add(e.id);
    const present = fs.existsSync(path.join(dir, e.file));
    if (!present) warnings.push(e.private ? "File is private and not on this computer." : "File is missing.");
    if (e.preview) {
      const kind = fileKind(path.join(dir, e.preview));
      if (kind === "missing") warnings.push("Preview file is missing.");
      else if (kind !== "png" && ext(e.preview) === "png") warnings.push("Preview is named .png but is a " + kind.toUpperCase() + " file.");
    }
    if (e.private && tracked) {
      const leaked = itemFiles(e).filter((f) => tracked.has(f));
      if (leaked.length) warnings.push("Marked private but git already tracks " + leaked.join(", ") + ". Remove it from git (git rm --cached) and rewrite history if it was pushed.");
    }
    items.push({ ...e, present, warnings });
  });
  return { found: true, project: String(data.project || ""), items, errors };
}

function itemFiles(e) {
  return [e.file, e.preview, e.source_file].filter(Boolean);
}

function managedBlock(text, lines) {
  const kept = String(text || "").replace(new RegExp("\\n?" + BEGIN.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\\s\\S]*?" + END.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\n?"), "\n").replace(/^\n+/, "").replace(/\n+$/, "");
  const block = lines.length ? [BEGIN, ...lines, END].join("\n") : "";
  return [kept, block].filter(Boolean).join("\n\n") + "\n";
}

function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + ".tmp-" + process.pid;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

/**
 * Rewrite the managed .gitignore (private items) and .gitattributes (LFS items)
 * in .forge/artifacts/ from the manifest. Safe to run again and again.
 */
export function syncGitRules(projectRoot, items) {
  const dir = artifactsDir(projectRoot);
  const ignore = [], lfs = [];
  for (const e of items) {
    if (e.private) itemFiles(e).forEach((f) => ignore.push("/" + f));
    if (e.lfs && !e.private) itemFiles(e).filter((f) => !TEXT.includes(ext(f))).forEach((f) => lfs.push("/" + f + " filter=lfs diff=lfs merge=lfs -text"));
  }
  for (const [name, lines] of [[".gitignore", ignore], [".gitattributes", lfs]]) {
    const file = path.join(dir, name);
    const before = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    const after = managedBlock(before, [...new Set(lines)]);
    if (after.trim() === "" && !before) continue;
    if (after !== before) writeAtomic(file, after);
  }
}

function readManifestRaw(projectRoot, project) {
  const file = path.join(artifactsDir(projectRoot), MANIFEST);
  if (!fs.existsSync(file)) return { version: 1, project, items: [] };
  const data = JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
  if (!Array.isArray(data.items)) throw new Error("manifest.json has no items list.");
  return data;
}

function writeManifest(projectRoot, data) {
  writeAtomic(path.join(artifactsDir(projectRoot), MANIFEST), JSON.stringify(data, null, 2) + "\n");
  syncGitRules(projectRoot, data.items.filter((e) => validateEntry(e).errors.length === 0));
}

function slug(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "item";
}

/**
 * Bring a file into the library: copy it to .forge/artifacts/<id>/, add its manifest
 * entry and update the git rules. An image is its own preview; for anything else pass
 * the PNG picture the export came with as previewPath.
 */
export function addArtifact(projectRoot, opts, now = new Date()) {
  const { srcPath, title, category, source, project, tags = [], description = "", previewPath = null, sourcePath = null } = opts;
  const cat = CATEGORIES[category];
  if (!cat) throw new Error("Pick a category: " + Object.keys(CATEGORIES).join(", ") + ".");
  if (!srcPath || !fs.statSync(srcPath).isFile()) throw new Error("No file to add.");
  const data = readManifestRaw(projectRoot, project);
  const taken = new Set(data.items.map((e) => e && e.id));
  let id = slug(opts.id || title || path.basename(srcPath, path.extname(srcPath)));
  for (let n = 2; taken.has(id); n++) id = slug(opts.id || title) + "-" + n;

  const dir = artifactsDir(projectRoot), folder = path.join(dir, id);
  fs.mkdirSync(folder, { recursive: true });
  const fileName = path.basename(srcPath).replace(/^\.+/, "") || "file";
  fs.copyFileSync(srcPath, path.join(folder, fileName));
  const rel = (n) => id + "/" + n;
  let preview = null;
  if (previewPath) {
    if (fileKind(previewPath) !== "png") throw new Error("The preview picture must be a PNG.");
    fs.copyFileSync(previewPath, path.join(folder, "preview.png"));
    preview = rel("preview.png");
  } else if (fileKind(srcPath) === "png") preview = rel(fileName);
  let sourceFile = null;
  if (sourcePath) {
    const n = path.basename(sourcePath).replace(/^\.+/, "") || "source";
    fs.copyFileSync(sourcePath, path.join(folder, n));
    sourceFile = rel(n);
  }
  const fmt = ext(fileName) === "jpeg" ? "jpg" : ext(fileName);
  const size = fs.statSync(srcPath).size;
  const entry = {
    id, title: String(title || fileName), category,
    default: FORMATS.includes(fmt) ? fmt : cat.default,
    exports: [...new Set([FORMATS.includes(fmt) ? fmt : cat.default, ...cat.exports])],
    file: rel(fileName),
    ...(sourceFile ? { source_file: sourceFile } : {}),
    preview, source: String(source || "claude-chat"), project: String(project || data.project || ""),
    tags: tags.map(String), description: String(description),
    private: opts.private === true,
    // Binary files go through LFS when large; office files and PDFs always do.
    lfs: !TEXT.includes(fmt) && (size >= LFS_BYTES || ["pdf", "pptx", "docx", "xlsx"].includes(fmt)),
    added: now.toISOString().slice(0, 10),
  };
  const { errors } = validateEntry(entry);
  if (errors.length) throw new Error(errors.join(" "));
  data.items.push(entry);
  writeManifest(projectRoot, data);
  return entry;
}

/** Mark an item private (or public again). Its files go in, or out of, the managed .gitignore. */
export function setPrivate(projectRoot, id, value) {
  const data = readManifestRaw(projectRoot, "");
  const e = data.items.find((x) => x && x.id === id);
  if (!e) throw new Error("No artifact with that id.");
  e.private = value === true;
  writeManifest(projectRoot, data);
  return e;
}

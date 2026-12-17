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
import { CATEGORIES, FORMATS, checkManifest, safeRel, validateEntry } from "./artifacts-schema.mjs";

export { CATEGORIES, FORMATS, checkManifest, safeRel, validateEntry };

export const ARTIFACTS_DIR = path.join(".forge", "artifacts");
export const MANIFEST = "manifest.json";

const TEXT = ["md", "html", "csv", "txt", "json", "svg"];
/** Binary files at or over this size go through Git LFS. */
export const LFS_BYTES = 1024 * 1024;

const BEGIN = "# >>> forge artifacts (managed from manifest.json, do not edit) >>>";
const END = "# <<< forge artifacts <<<";

export function artifactsDir(projectRoot) {
  return path.join(projectRoot, ARTIFACTS_DIR);
}

const ext = (p) => path.extname(String(p || "")).slice(1).toLowerCase();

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
    const out = execFileSync("git", ["ls-files", "-z", "--", ARTIFACTS_DIR.split(path.sep).join("/")], { cwd: projectRoot, encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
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
  let text = "";
  try { text = fs.readFileSync(file, "utf8"); } catch (e) { return { found: true, project: "", items: [], errors: ["manifest.json could not be read: " + e.message] }; }
  const checked = checkManifest(text);
  const tracked = checked.items.length ? trackedFiles(projectRoot) : null;
  const items = checked.items.map(({ warnings, ...e }) => {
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
    return { ...e, present, warnings };
  });
  return { found: true, project: checked.project, items, errors: checked.errors };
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

/** Content types for files served from the library. */
export const ARTIFACT_TYPES = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml",
  pdf: "application/pdf", md: "text/plain; charset=utf-8", txt: "text/plain; charset=utf-8",
  csv: "text/plain; charset=utf-8", json: "text/plain; charset=utf-8", html: "text/html; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/**
 * The absolute path of a file the manifest lists (an item's file, preview or
 * source_file), or null. Only listed files are served, never anything else in the folder.
 */
export function artifactFile(projectRoot, rel) {
  if (!projectRoot || !safeRel(rel)) return null;
  const { items } = readArtifacts(projectRoot);
  const item = items.find((e) => itemFiles(e).includes(rel));
  if (!item) return null;
  const dir = artifactsDir(projectRoot), abs = path.resolve(dir, rel);
  if (!abs.startsWith(path.resolve(dir) + path.sep) || !fs.existsSync(abs)) return null;
  return { abs, item, ext: ext(rel) };
}

/** Which agents read this project's library: the ones set up in the project. */
export function artifactReaders(projectRoot) {
  if (!projectRoot) return [];
  const has = (p) => fs.existsSync(path.join(projectRoot, p));
  const out = [];
  if (has("CLAUDE.md") || has(".claude")) out.push("Claude Code");
  if (has(".cursor") || has(".cursorrules")) out.push("Cursor");
  if (has("AGENTS.md")) out.push("Codex and AGENTS.md agents");
  if (has(path.join(".github", "copilot-instructions.md"))) out.push("Copilot");
  return out;
}

/** The category a dropped file goes in, from its extension. */
export function guessCategory(name) {
  const x = ext(name);
  if (["png", "jpg", "jpeg", "webp", "svg"].includes(x)) return "mockup";
  if (["pptx"].includes(x)) return "slides";
  if (["xlsx", "csv"].includes(x)) return "report";
  if (["html"].includes(x)) return "page";
  return "doc";
}

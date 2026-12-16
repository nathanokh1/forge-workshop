#!/usr/bin/env node
/**
 * Export the Console's browser files for a copy hosted on a website.
 *
 *   node forge-global/console/export-hosted.mjs <out-dir>
 *
 * Writes console.js, library.js, console.css, artifacts-schema.mjs (the manifest
 * checks) and hosted.json (Forge version, Guide articles, Guide content and security
 * statuses) into <out-dir>.
 * A website copies these files from a Forge release and serves its own
 * /api/console/* routes. Its /api/console/projects
 * answers { hosted: true, projects }, so the Console hides what only works on the
 * computer that runs Forge. Nothing local is exported: no config, ratings or keys.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { guideContent, loadArticles } from "./lib/guide.mjs";
import { STATUSES } from "./lib/security.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const HOSTED_FILES = ["console.js", "library.js", "console.css"];
// Copied under the same name with lib/ dropped: the manifest checks, with no file access.
const HOSTED_LIBS = ["artifacts-schema.mjs"];

export function exportHosted(outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of HOSTED_FILES) fs.copyFileSync(path.join(HERE, f), path.join(outDir, f));
  for (const f of HOSTED_LIBS) fs.copyFileSync(path.join(HERE, "lib", f), path.join(outDir, f));
  let version = "";
  try { version = fs.readFileSync(path.join(HERE, "..", "..", "VERSION"), "utf8").trim(); } catch {}
  const hosted = { version, articles: loadArticles(), guide: guideContent(), securityStatuses: STATUSES };
  fs.writeFileSync(path.join(outDir, "hosted.json"), JSON.stringify(hosted, null, 2) + "\n");
  return { version, files: HOSTED_FILES.concat(HOSTED_LIBS, "hosted.json") };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (!out) { console.error("Usage: node export-hosted.mjs <out-dir>"); process.exit(2); }
  const r = exportHosted(path.resolve(out));
  console.log(`Exported Forge Console ${r.version || "(no version)"}: ${r.files.join(", ")}`);
}

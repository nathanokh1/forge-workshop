#!/usr/bin/env node
/**
 * Build forge-global/console/snapshot.json from every project in the user's
 * Forge config / project registry. Each project's rooms come from
 * docs/console/console.json. Board is Linear when linked + keyed, else the
 * local backlog (read-only).
 *
 *   node forge-global/bin/forge-console-snapshot.mjs [out-file]
 */
import path from "path";
import { fileURLToPath } from "url";
import {
  buildSnapshot,
  defaultSnapshotPath,
  findForgeConfig,
  writeSnapshot,
} from "../console/lib/snapshot.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const consoleRoot = path.resolve(__dirname, "..", "console");
const outFile = path.resolve(process.argv[2] || defaultSnapshotPath(consoleRoot));

const { path: configPath, data: config } = findForgeConfig();
const snapshot = await buildSnapshot({ config });
writeSnapshot(snapshot, outFile);

const sources = snapshot.projects.map((p) => `${p.name}:${p.boardSource}`).join(", ") || "(none)";
console.log(
  `wrote ${outFile} projects=${snapshot.projects.length} config=${configPath || "(missing)"} [${sources}]`,
);

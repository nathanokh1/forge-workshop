#!/usr/bin/env node
/**
 * Read or set one value in your Forge config, keeping everything else as is.
 *   node forge-config.mjs get approver
 *   node forge-config.mjs set approver "Sam Lee"
 *   node forge-config.mjs set linear.enabled true
 * Config lives at $FORGE_DIR/config.json (default ~/.forge/config.json).
 * A missing file starts from templates/config.json.
 */
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";

const FORGE_GLOBAL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function configPath(env = process.env) {
  if (env.FORGE_CONFIG) return env.FORGE_CONFIG;
  // FORGE_DIR, then the install this file lives in, then ~/.forge. First one that exists wins.
  const own = path.dirname(FORGE_GLOBAL);
  const candidates = [env.FORGE_DIR, own, path.join(os.homedir(), ".forge")].filter(Boolean).map((d) => path.join(d, "config.json"));
  return candidates.find((f) => fs.existsSync(f)) || path.join(env.FORGE_DIR || own, "config.json");
}

function load(file) {
  for (const f of [file, path.join(FORGE_GLOBAL, "templates", "config.json")]) {
    try { return JSON.parse(fs.readFileSync(f, "utf8").replace(/^﻿/, "")); } catch {}
  }
  return {};
}

function parseValue(v) {
  if (v === "true") return true;
  if (v === "false") return false;
  return v;
}

export function setValue(file, key, value) {
  const data = load(file);
  const parts = key.split(".");
  let node = data;
  for (const p of parts.slice(0, -1)) {
    if (!node[p] || typeof node[p] !== "object") node[p] = {};
    node = node[p];
  }
  node[parts[parts.length - 1]] = parseValue(value);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
  return data;
}

export function getValue(file, key) {
  let node = load(file);
  for (const p of key.split(".")) node = node == null ? undefined : node[p];
  return node;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, key, value] = process.argv.slice(2);
  const file = configPath();
  if (cmd === "get" && key) {
    const v = getValue(file, key);
    if (v !== undefined && v !== null) process.stdout.write(typeof v === "object" ? JSON.stringify(v) : String(v));
  } else if (cmd === "set" && key && value !== undefined) {
    setValue(file, key, value);
  } else {
    console.error("Usage: forge-config.mjs get <key> | set <key> <value>");
    process.exit(2);
  }
}

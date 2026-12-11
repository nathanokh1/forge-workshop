#!/usr/bin/env node
/**
 * Builds forge-global/.cursor/mcp.json (the MCP servers every Forge project gets)
 * from templates/mcp-servers.json and your config.json. The built file is yours,
 * not part of the repo.
 *   node forge-mcp.mjs                 rebuild
 *   node forge-mcp.mjs list            what's on and off
 *   node forge-mcp.mjs enable <name>   turn one on
 *   node forge-mcp.mjs disable <name>  turn one off
 * Config: "mcp": { "enable": ["filesystem"], "disable": ["playwright"] }.
 * Linear turns on by itself when linear.enabled is true.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { configPath } from "./forge-config.mjs";

const FORGE_GLOBAL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CATALOG = path.join(FORGE_GLOBAL, "templates", "mcp-servers.json");
export const MCP_FILE = path.join(FORGE_GLOBAL, ".cursor", "mcp.json");

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, "")); } catch { return fallback; }
}

export function enabledServers(catalog, config = {}) {
  const mcp = config.mcp || {};
  const on = new Set(mcp.enable || []);
  const off = new Set(mcp.disable || []);
  if (config.linear && config.linear.enabled) on.add("linear");
  return Object.keys(catalog.servers || {}).filter((name) =>
    !off.has(name) && (on.has(name) || catalog.servers[name].default === true));
}

export function buildMcp(catalog, config = {}) {
  const mcpServers = {};
  for (const name of enabledServers(catalog, config)) mcpServers[name] = catalog.servers[name].config;
  return { mcpServers };
}

/** Write the global mcp.json if it changed. Returns true when written. */
export function writeGlobalMcp(file = configPath()) {
  const catalog = readJson(CATALOG, null);
  if (!catalog) return false;
  const text = JSON.stringify(buildMcp(catalog, readJson(file, {})), null, 2) + "\n";
  let current = null;
  try { current = fs.readFileSync(MCP_FILE, "utf8"); } catch {}
  if (current === text) return false;
  fs.mkdirSync(path.dirname(MCP_FILE), { recursive: true });
  // Write through any existing link so projects that copied or linked it see the change.
  fs.writeFileSync(MCP_FILE, text);
  return true;
}

/** Turn one server on or off in config.json and rebuild mcp.json. */
export function setServer(name, turnOn) {
  setList(name, turnOn);
  writeGlobalMcp();
}

/** Every known server with its label and whether it's on, for the Console. */
export function listServers(config = readJson(configPath(), {})) {
  const catalog = readJson(CATALOG, { servers: {} });
  const on = new Set(enabledServers(catalog, config));
  return Object.entries(catalog.servers).map(([name, s]) => ({
    name, label: s.label || name, about: s.about || "", on: on.has(name), power: !!s.power, locked: !!s.locked,
  }));
}

function setList(name, turnOn) {
  const file = configPath();
  const config = readJson(file, {});
  const mcp = (config.mcp = config.mcp || {});
  const enable = new Set(mcp.enable || []);
  const disable = new Set(mcp.disable || []);
  if (turnOn) { enable.add(name); disable.delete(name); } else { disable.add(name); enable.delete(name); }
  mcp.enable = [...enable];
  mcp.disable = [...disable];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, name] = process.argv.slice(2);
  const catalog = readJson(CATALOG, { servers: {} });
  if (cmd === "enable" || cmd === "disable") {
    if (!catalog.servers[name]) {
      console.error(`No MCP server called "${name}". Known: ${Object.keys(catalog.servers).join(", ")}`);
      process.exit(2);
    }
    setList(name, cmd === "enable");
    writeGlobalMcp();
    console.log(`${name} ${cmd === "enable" ? "on" : "off"}. Restart Cursor or Claude Code to pick it up.`);
  } else if (cmd === "list") {
    const on = new Set(enabledServers(catalog, readJson(configPath(), {})));
    for (const [n, s] of Object.entries(catalog.servers)) console.log(`${on.has(n) ? "on " : "off"}  ${n.padEnd(13)} ${s.about}`);
  } else if (!cmd) {
    writeGlobalMcp();
  } else {
    console.error("Usage: forge-mcp.mjs [list | enable <name> | disable <name>]");
    process.exit(2);
  }
}

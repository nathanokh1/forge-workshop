/**
 * Project settings: one place that says, for one project, whether each connection works
 * and is in step: its folder, its GitHub repo, its Linear project, its artifacts and its
 * security sharing. Each row is { state: ok | warn | bad | off, text, ...details }.
 * Read live from the project's files and git each time; nothing per project is built in.
 */

import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { FLOWS, artifactsGitState, fetchMain } from "./artifacts-git.mjs";
import { agentSetupState } from "./agent-setup.mjs";
import { isLinked, linearKey, listLinearProjects, nameMatches } from "./linear.mjs";

function git(root, args, timeout = 15000) {
  return new Promise((resolve) => {
    execFile("git", args, { cwd: root, encoding: "utf8", timeout, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" } },
      (err, stdout, stderr) => resolve({ ok: !err, out: String(stdout || "").trim(), err: String(stderr || (err && err.message) || "").trim() }));
  });
}

/** github.com/owner/repo from a remote address, or "". */
export function githubWeb(remote) {
  const m = /github\.com[:/]+([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(String(remote || ""));
  return m ? "https://github.com/" + m[1] + "/" + m[2] : "";
}

async function folderAndGithub(root, fresh) {
  if (!root || !fs.existsSync(root)) {
    const bad = { state: "bad", text: "The project folder isn't on this computer any more." };
    return { folder: bad, github: { state: "off", text: "No folder, so no repo to check." } };
  }
  if (!(await git(root, ["rev-parse", "--is-inside-work-tree"])).ok) {
    return { folder: { state: "warn", path: root, text: "On this computer, but not a git repo, so nothing here goes to GitHub." }, github: { state: "off", text: "Not a git repo." } };
  }
  const remote = (await git(root, ["remote", "get-url", "origin"])).out;
  const branch = (await git(root, ["rev-parse", "--abbrev-ref", "HEAD"])).out;
  const dirty = (await git(root, ["status", "--porcelain"])).out.split("\n").filter(Boolean).length;
  let reach = { ok: true };
  if (remote && fresh) reach = await git(root, ["fetch", "--quiet", "origin"], 60000);
  const counts = remote ? (await git(root, ["rev-list", "--left-right", "--count", "HEAD...@{u}"])).out.split(/\s+/).map(Number) : [];
  const [ahead = 0, behind = 0] = counts.length === 2 ? counts : [];
  const parts = ["On branch " + branch + "."];
  if (dirty) parts.push(dirty + " changed file" + (dirty === 1 ? "" : "s") + " not saved in git yet.");
  if (behind) parts.push(behind + " commit" + (behind === 1 ? "" : "s") + " behind GitHub.");
  if (ahead) parts.push(ahead + " commit" + (ahead === 1 ? "" : "s") + " not pushed.");
  if (!dirty && !behind && !ahead && remote) parts.push("In step with GitHub.");
  const folder = { state: behind || ahead ? "warn" : "ok", path: root, branch, dirty, ahead, behind, text: parts.join(" ") };
  const web = githubWeb(remote);
  const github = !remote ? { state: "warn", text: "No GitHub repo is connected (no origin remote)." }
    : !reach.ok ? { state: "bad", url: web, text: "Couldn't reach the repo: " + (reach.err.split("\n").filter((l) => l && !/^hint:/.test(l)).pop() || "no details") + ". Sign in to GitHub in Connections." }
    : { state: "ok", url: web, text: (web ? web.replace("https://github.com/", "") : remote) + (fresh ? ", checked just now." : ".") };
  return { folder, github };
}

async function linearRow(entry) {
  const linear = entry.linear || {};
  const hasKey = !!linearKey().key;
  let list = [];
  let listError = "";
  if (hasKey) { try { list = await listLinearProjects(); } catch (e) { listError = e.message || "Couldn't reach Linear."; } }
  const choices = list.map((p) => ({ id: p.id, name: p.name, url: p.url }));
  if (!hasKey) return { state: "bad", text: "No Linear key on this computer. Add it in Connections, then press Check again.", needsKey: true, choices };
  if (linear.off) return { state: "off", text: "Turned off for this project. Its Board shows the notes in memory/backlog.md.", choices };
  if (isLinked(linear)) {
    const how = linear.linkedFrom === "name" ? "found by its name" : linear.linkedFrom === "settings" ? "set here" : linear.linkedFrom ? "from " + linear.linkedFrom : "set in memory/ops/project.json";
    return { state: listError ? "warn" : "ok", name: linear.name || "", url: linear.projectUrl || "", how, text: (listError ? listError + " " : "") + "Linked to " + (linear.name || linear.projectUrl) + " (" + how + ").", choices };
  }
  const near = nameMatches(list, entry.name, path.basename(entry.path || ""));
  return { state: "warn", text: listError || (near.length > 1 ? "More than one Linear project has this name. Pick one." : "No Linear project has this name. Pick one, or make one in Linear and press Check again."), choices };
}

async function flowsRow(root) {
  const file = path.join(root || "", ...FLOWS.split("/"));
  let items = [];
  try { items = (JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "")).flows || {}).items || []; } catch {}
  const real = items.filter((f) => f && f.id !== "start");
  if (!real.length) {
    const main = (await git(root, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"])).out || "origin/main";
    if ((await git(root, ["cat-file", "-e", "refs/remotes/" + main + ":" + FLOWS])).ok && !(await git(root, ["diff", "--quiet", "HEAD", "refs/remotes/" + main, "--", FLOWS])).ok) return { state: "warn", text: "GitHub has flows this folder doesn't have yet.", canGet: true };
    return { state: "warn", text: "No flows yet. Ask your agent to draw them.", needsAi: true };
  }
  const local = (await git(root, ["hash-object", FLOWS])).out;
  const main = (await git(root, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"])).out || "origin/main";
  const remote = (await git(root, ["rev-parse", "--verify", "--quiet", "refs/remotes/" + main + ":" + FLOWS])).out;
  const n = real.length + " flow" + (real.length === 1 ? "" : "s");
  const atHead = (await git(root, ["rev-parse", "--verify", "--quiet", "HEAD:" + FLOWS])).out;
  if (remote && remote !== local && remote !== atHead && local === atHead) return { state: "warn", text: n + " here. GitHub has newer ones; this folder catches up by itself when it safely can.", canGet: true };
  if (!local || local === remote) return { state: "ok", text: n + ". The website copy shows the same ones." };
  return { state: "warn", text: n + ". The newest ones aren't on GitHub yet, so the website copy shows older ones.", canSend: true };
}

/** Everything the Project settings window shows. Never throws. */
export async function projectStatus(entry, { fresh = false, sharing = null } = {}) {
  if (entry.path) await fetchMain(entry.path, { force: fresh }).catch(() => {});
  const [{ folder, github }, linear, artifacts, flows] = await Promise.all([
    folderAndGithub(entry.path, fresh),
    linearRow(entry),
    artifactsGitState(entry.path).catch((e) => ({ state: "blocked", text: e.message })),
    flowsRow(entry.path).catch(() => ({ state: "off", text: "" })),
  ]);
  const art = artifacts.state === "sent" ? { state: "ok", text: artifacts.text }
    : artifacts.state === "none" ? { state: "warn", text: "No artifacts yet. Connect your AI so new work lands here by itself.", needsAi: true }
    : artifacts.state === "behind" ? { state: "warn", text: artifacts.text, canGet: true, stuck: artifacts.stuck || "" }
    : { state: artifacts.state === "blocked" ? "bad" : "warn", text: artifacts.text, canSend: artifacts.state === "unsent" };
  const ai = agentSetupState(entry.path);
  const sec = !sharing ? { state: "off", text: "" }
    : !sharing.enabled ? { state: "off", text: "Site sharing is off. Ratings stay on this computer." }
    : sharing.error ? { state: "bad", text: "Site sharing failed: " + sharing.error }
    : sharing.sentAt ? { state: "ok", text: "Shared with " + sharing.url + "." }
    : { state: "warn", text: "Site sharing is on, but nothing has been sent yet." };
  return { checkedAt: new Date().toISOString(), folder, github, linear, ai: { ...ai, needsAi: ai.state !== "ok" }, artifacts: art, flows, security: sec };
}

/** Set, clear or turn off a project's Linear link in memory/ops/project.json. */
export function setProjectLink(root, { url = "", name = "", id = "", off = false } = {}) {
  const file = path.join(root, "memory", "ops", "project.json");
  let pj = {};
  try { pj = JSON.parse(fs.readFileSync(file, "utf8")) || {}; } catch {}
  if (off) pj.linear = { off: true };
  else if (url) {
    if (!/^https:\/\/linear\.app\/[A-Za-z0-9_-]+\/project\/[A-Za-z0-9_%.-]+$/.test(url)) throw new Error("That isn't a Linear project address.");
    pj.linear = { projectUrl: url, ...(id ? { projectUuid: id } : {}), ...(name ? { name } : {}), linkedFrom: "settings" };
  } else delete pj.linear;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(pj, null, 2) + "\n");
  return pj.linear || null;
}

import fs from "fs";
import path from "path";

export function ensureOpsDir(opsDir) {
  fs.mkdirSync(opsDir, { recursive: true });
}

export function appendEvent(opsDir, event) {
  const line = JSON.stringify({ ...event, ts: event.ts || new Date().toISOString() });
  fs.appendFileSync(path.join(opsDir, "events.jsonl"), line + "\n");
}

export function appendFeed(opsDir, timeLabel, role, body) {
  const feedPath = path.join(opsDir, "feed.md");
  const block = `\n### ${timeLabel} — ${role}\n${body}\n`;
  if (!fs.existsSync(feedPath)) {
    fs.writeFileSync(feedPath, "# Forge Ops Feed\n\nLive team activity.\n\n---" + block);
  } else {
    fs.appendFileSync(feedPath, block);
  }
}

export function readPendingJob(opsDir) {
  const queuePath = path.join(opsDir, "queue.json");
  if (!fs.existsSync(queuePath)) return null;
  try {
    const queue = JSON.parse(fs.readFileSync(queuePath, "utf8"));
    return queue.pending?.[0] || null;
  } catch {
    return null;
  }
}

export function writeQueue(opsDir, job) {
  const queuePath = path.join(opsDir, "queue.json");
  const payload = job
    ? {
        pending: [job],
        updated_at: new Date().toISOString(),
      }
    : { pending: [], updated_at: new Date().toISOString() };
  fs.writeFileSync(queuePath, JSON.stringify(payload, null, 2) + "\n");
}

export function writeNextPrompt(opsDir, job) {
  const promptPath = path.join(opsDir, "next-prompt.md");
  if (!job) {
    if (fs.existsSync(promptPath)) fs.unlinkSync(promptPath);
    return;
  }
  fs.writeFileSync(promptPath, job.prompt + "\n");
}

export function updateOrchestratorState(statePath, patch) {
  let state = {};
  if (fs.existsSync(statePath)) {
    try {
      state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    } catch {
      state = {};
    }
  }
  state.orchestrator = { ...(state.orchestrator || {}), ...patch };
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");
}

export function setAgentStatus(statePath, role, status, task) {
  let state = {};
  if (fs.existsSync(statePath)) {
    try {
      state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    } catch {
      state = {};
    }
  }
  const agents = state.agents || [];
  const idx = agents.findIndex((a) => a.role === role);
  if (idx >= 0) {
    agents[idx] = {
      ...agents[idx],
      status,
      task: task || null,
      since: new Date().toISOString(),
    };
  }
  state.agents = agents;
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");
}

export function setLastCompleted(statePath, role, info) {
  let state = {};
  if (fs.existsSync(statePath)) {
    try {
      state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    } catch {
      state = {};
    }
  }
  state.last_completed = {
    ...(state.last_completed || {}),
    [role]: { ...info, at: new Date().toISOString() },
  };
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");
}

export function formatFeedTime() {
  const d = new Date();
  return d.toISOString().slice(0, 16).replace("T", " ");
}

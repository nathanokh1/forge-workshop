import fs from "fs";
import path from "path";

export function readProject(root) {
  const docs = path.join(root, "docs");
  const memory = path.join(root, "memory");
  const ops = path.join(memory, "ops");

  const artifacts = {
    brief: path.join(docs, "brief.md"),
    research: path.join(docs, "research.md"),
    plan: path.join(docs, "plan.md"),
    handoff: path.join(docs, "handoff.md"),
    review: path.join(docs, "review.md"),
  };

  const exists = {};
  const mtime = {};
  for (const [key, filePath] of Object.entries(artifacts)) {
    exists[key] = fs.existsSync(filePath);
    mtime[key] = exists[key] ? fs.statSync(filePath).mtimeMs : 0;
  }

  let backlogP1Todo = false;
  const backlogPath = path.join(memory, "backlog.md");
  if (fs.existsSync(backlogPath)) {
    const text = fs.readFileSync(backlogPath, "utf8");
    backlogP1Todo = /\|\s*P0\s*\|[^|\n]*\|\s*(?:todo|TODO)\s*\|/i.test(text) ||
      /\|\s*P1\s*\|[^|\n]*\|\s*(?:todo|TODO)\s*\|/i.test(text);
  }

  // Phase 4 — promotion candidates flagged by agents during real work.
  let promotionsPending = 0;
  const promotionsPath = path.join(ops, "promotions.json");
  if (fs.existsSync(promotionsPath)) {
    try {
      const promos = JSON.parse(fs.readFileSync(promotionsPath, "utf8"));
      promotionsPending = (promos.candidates || []).filter(
        (c) => c.status === "pending"
      ).length;
    } catch {
      promotionsPending = 0;
    }
  }

  let state = null;
  const statePath = path.join(ops, "state.json");
  if (fs.existsSync(statePath)) {
    try {
      state = JSON.parse(fs.readFileSync(statePath, "utf8"));
    } catch {
      state = null;
    }
  }

  let config = defaultConfig();
  const configPath = path.join(ops, "config.json");
  if (fs.existsSync(configPath)) {
    try {
      config = { ...config, ...JSON.parse(fs.readFileSync(configPath, "utf8").replace(/^\uFEFF/, "")) };
    } catch {
      /* keep defaults */
    }
  }

  return {
    root,
    docs,
    memory,
    ops,
    artifacts,
    exists,
    mtime,
    backlogP1Todo,
    promotionsPending,
    promotionsPath,
    state,
    config,
    statePath,
    configPath,
  };
}

function defaultConfig() {
  return {
    poll_interval_seconds: 60,
    max_runs_per_hour: 6,
    max_concurrent: 1,
    night_mode: { enabled: true, start: "22:00", end: "07:00" },
    spawn_mode: "prompt_file",
    roles_enabled: [
      "ideation",
      "researcher",
      "architect",
      "builder",
      "code-reviewer",
      "skill-smith",
    ],
  };
}

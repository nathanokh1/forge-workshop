import path from "path";
import { fileURLToPath } from "url";
import { readProject } from "./lib/sense.js";
import { evaluate } from "./lib/rules.js";
import {
  assertCharter,
  checkSafety,
  isNightMode,
  spawnsThisHour,
} from "./lib/safety.js";
import {
  ensureOpsDir,
  appendEvent,
  appendFeed,
  readPendingJob,
  writeQueue,
  writeNextPrompt,
  updateOrchestratorState,
  setAgentStatus,
  setLastCompleted,
  formatFeedTime,
} from "./lib/ops.js";
import {
  verifyArtifact,
  reconcileStaleAgents,
  countActiveAgents,
} from "./lib/observe.js";
import { notifyBlocked } from "./lib/notify.js";

const FORGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

function resolveProjectRoot(arg) {
  if (arg) return path.resolve(arg);
  if (process.env.FORGE_PROJECT_ROOT) return path.resolve(process.env.FORGE_PROJECT_ROOT);
  return process.cwd();
}

function parseArgs(argv) {
  const args = { once: false, project: null };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--once") args.once = true;
    else if (argv[i] === "--project" && argv[i + 1]) {
      args.project = argv[++i];
    }
  }
  return args;
}

function block(sense, role, reason) {
  updateOrchestratorState(sense.statePath, {
    status: "blocked",
    last_poll: new Date().toISOString(),
  });
  if (role) setAgentStatus(sense.statePath, role, "blocked", reason);
  appendEvent(sense.ops, { type: "blocked", role, message: reason });
  appendFeed(
    sense.ops,
    formatFeedTime(),
    "Orchestrator ⛔",
    `**Blocked** — ${reason}. Needs Approver.`
  );
  notifyBlocked(sense.root, reason);
  return { action: "blocked", reason };
}

async function poll(projectRoot) {
  const sense = readProject(projectRoot);
  ensureOpsDir(sense.ops);

  const now = new Date().toISOString();
  updateOrchestratorState(sense.statePath, { status: "working", last_poll: now });
  appendEvent(sense.ops, { type: "poll", message: "orchestrator poll cycle" });

  if (isNightMode(sense.config)) {
    const alreadySleeping = sense.state?.orchestrator?.status === "sleeping";
    updateOrchestratorState(sense.statePath, { status: "sleeping", last_poll: now });
    if (!alreadySleeping) {
      appendFeed(
        sense.ops,
        formatFeedTime(),
        "Orchestrator 💤",
        "**Resting** — night mode active. No jobs queued."
      );
    }
    writeQueue(sense.ops, null);
    writeNextPrompt(sense.ops, null);
    return { action: "night_mode" };
  }

  const job = evaluate(sense);

  if (!job) {
    updateOrchestratorState(sense.statePath, { status: "idle", last_poll: now });
    writeQueue(sense.ops, null);
    writeNextPrompt(sense.ops, null);
    return { action: "idle" };
  }

  const safety = checkSafety(job);
  if (!safety.ok) {
    return block(sense, job.role, safety.reason);
  }

  const spawnMode = sense.config.spawn_mode || "prompt_file";
  const wantsSpawn = spawnMode === "sdk_local" && !!process.env.CURSOR_API_KEY;

  // ---- Prompt-file mode (Phase 1 behavior, and the fallback) ---------------
  if (!wantsSpawn) {
    const pending = readPendingJob(sense.ops);
    const unchanged =
      pending &&
      pending.rule_id === job.rule_id &&
      pending.role === job.role &&
      pending.task === job.task;

    writeQueue(sense.ops, job);
    writeNextPrompt(sense.ops, job);

    if (unchanged) {
      updateOrchestratorState(sense.statePath, { status: "idle", last_poll: now });
      return { action: "queued_unchanged", job };
    }

    // Nothing is running. Don't claim the agent is actively working.
    setAgentStatus(
      sense.statePath,
      job.role,
      "handoff",
      `Queued — paste memory/ops/next-prompt.md (${job.task})`
    );
    appendEvent(sense.ops, {
      type: "handoff",
      role: job.role,
      rule_id: job.rule_id,
      task: job.task,
      to: "handoff",
    });
    appendFeed(
      sense.ops,
      formatFeedTime(),
      "Orchestrator ↔",
      `Queued **${job.role}** (${job.rule_id}): ${job.task}. Prompt written to ` +
        "`memory/ops/next-prompt.md`."
    );
    updateOrchestratorState(sense.statePath, {
      status: "idle",
      last_poll: now,
      runs_this_hour: spawnsThisHour(sense.ops),
    });
    return { action: "queued", job };
  }

  // ---- SDK spawn mode (Phase 2) -------------------------------------------

  // The Charter gates autonomy. No charter, no unattended work.
  const charter = assertCharter(sense.root);
  if (!charter.ok) {
    return block(sense, null, charter.reason);
  }

  // Charter VIII — do not waste the Approver's money.
  const spawned = spawnsThisHour(sense.ops);
  const cap = sense.config.max_runs_per_hour || 6;
  if (spawned >= cap) {
    updateOrchestratorState(sense.statePath, {
      status: "sleeping",
      last_poll: now,
      runs_this_hour: spawned,
    });
    writeQueue(sense.ops, job);
    writeNextPrompt(sense.ops, job);
    return { action: "rate_capped", spawned, cap };
  }

  // Phase 4 — respect max_concurrent.
  const active = countActiveAgents(sense.state);
  const maxConcurrent = sense.config.max_concurrent || 1;
  if (active >= maxConcurrent) {
    updateOrchestratorState(sense.statePath, { status: "working", last_poll: now });
    writeQueue(sense.ops, job);
    writeNextPrompt(sense.ops, job);
    return { action: "at_capacity", active, maxConcurrent };
  }

  writeQueue(sense.ops, job);
  writeNextPrompt(sense.ops, job);
  setAgentStatus(sense.statePath, job.role, job.status, job.task);
  appendFeed(
    sense.ops,
    formatFeedTime(),
    `${job.role} ▶`,
    `**Started** — ${job.task} (${job.rule_id}). Target: \`${job.artifact}\`.`
  );

  const { spawnAgent } = await import("./lib/act.js");
  const result = await spawnAgent({
    job,
    projectRoot: sense.root,
    config: sense.config,
    onEvent: (ev) => appendEvent(sense.ops, ev),
  });

  if (!result.ok) {
    setAgentStatus(sense.statePath, job.role, "idle", null);
    appendEvent(sense.ops, {
      type: "error",
      role: job.role,
      run_id: result.run_id,
      message: result.reason,
      startup: !!result.startup,
    });
    appendFeed(
      sense.ops,
      formatFeedTime(),
      `${job.role} ⚠`,
      `**Failed** — ${result.reason}. Prompt left in \`memory/ops/next-prompt.md\` to run by hand.`
    );
    updateOrchestratorState(sense.statePath, { status: "idle", last_poll: now });
    return { action: "spawn_failed", reason: result.reason };
  }

  // Charter V — verify the artifact instead of trusting "finished".
  const check = verifyArtifact(sense.root, job.artifact);
  if (!check.ok) {
    setAgentStatus(sense.statePath, job.role, "idle", null);
    appendEvent(sense.ops, {
      type: "error",
      role: job.role,
      run_id: result.run_id,
      message: `run finished but ${check.reason}`,
    });
    appendFeed(
      sense.ops,
      formatFeedTime(),
      `${job.role} ⚠`,
      `**Incomplete** — run finished but ${check.reason}. Not marking done.`
    );
    updateOrchestratorState(sense.statePath, { status: "idle", last_poll: now });
    return { action: "artifact_missing", reason: check.reason };
  }

  setAgentStatus(sense.statePath, job.role, "idle", null);
  setLastCompleted(sense.statePath, job.role, {
    rule_id: job.rule_id,
    artifact: job.artifact,
    run_id: result.run_id,
  });
  appendEvent(sense.ops, {
    type: "complete",
    role: job.role,
    rule_id: job.rule_id,
    run_id: result.run_id,
    artifact: job.artifact,
    duration_ms: result.duration_ms,
  });
  appendFeed(
    sense.ops,
    formatFeedTime(),
    `${job.role} ✓`,
    `**Done** — wrote \`${job.artifact}\`${
      result.duration_ms ? ` in ${Math.round(result.duration_ms / 1000)}s` : ""
    }.`
  );
  writeQueue(sense.ops, null);
  writeNextPrompt(sense.ops, null);
  updateOrchestratorState(sense.statePath, {
    status: "idle",
    last_poll: now,
    runs_this_hour: spawnsThisHour(sense.ops),
  });

  return { action: "completed", role: job.role, artifact: job.artifact };
}

async function main() {
  const args = parseArgs(process.argv);
  const projectRoot = resolveProjectRoot(args.project);

  console.log(`[forge-orchestrator] project: ${projectRoot}`);
  console.log(`[forge-orchestrator] forge: ${FORGE_ROOT}`);

  // A crash leaves agents marked "working" forever. Clear that on startup.
  const sense = readProject(projectRoot);
  ensureOpsDir(sense.ops);
  const reset = reconcileStaleAgents(sense.statePath);
  if (reset.length) {
    for (const r of reset) {
      appendEvent(sense.ops, {
        type: "status_change",
        role: r.role,
        from: r.was,
        to: "idle",
        message: "stale status reset on orchestrator start",
      });
    }
    console.log(`[forge-orchestrator] reset ${reset.length} stale agent(s)`);
  }

  const mode = sense.config.spawn_mode || "prompt_file";
  const keyed = !!process.env.CURSOR_API_KEY;
  console.log(
    `[forge-orchestrator] spawn_mode=${mode} api_key=${keyed ? "set" : "missing"}`
  );

  if (args.once) {
    const result = await poll(projectRoot);
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const interval = (sense.config.poll_interval_seconds || 60) * 1000;
  console.log(`[forge-orchestrator] polling every ${interval / 1000}s`);

  while (true) {
    try {
      const result = await poll(projectRoot);
      console.log(`[poll] ${result.action}`);
    } catch (err) {
      console.error("[forge-orchestrator] error:", err.message);
    }
    await new Promise((r) => setTimeout(r, interval));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

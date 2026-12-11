import fs from "fs";
import path from "path";

/**
 * Phase 2 — verify a run actually produced its artifact.
 *
 * Charter V: never report work that did not happen. A run can finish
 * "successfully" and still not write the file it was asked for, so the
 * orchestrator checks the disk rather than trusting the run status.
 */

const MIN_ARTIFACT_BYTES = 200;

export function verifyArtifact(projectRoot, artifact) {
  if (!artifact) return { ok: true, note: "no artifact expected" };

  // Directory targets (e.g. skill-smith writes into skills/).
  const target = path.join(projectRoot, artifact);
  if (artifact.endsWith("/") || artifact.endsWith("\\")) {
    return fs.existsSync(target)
      ? { ok: true }
      : { ok: false, reason: `${artifact} not created` };
  }

  if (!fs.existsSync(target)) {
    return { ok: false, reason: `${artifact} was not written` };
  }

  const size = fs.statSync(target).size;
  if (size < MIN_ARTIFACT_BYTES) {
    return {
      ok: false,
      reason: `${artifact} is only ${size} bytes — looks like a stub`,
    };
  }

  return { ok: true, size };
}

/**
 * Crash recovery: if the orchestrator died mid-run, state.json still claims
 * agents are working. Reset them so the dashboard does not lie.
 */
export function reconcileStaleAgents(statePath, maxAgeMinutes = 90) {
  if (!fs.existsSync(statePath)) return [];
  let state;
  try {
    state = JSON.parse(fs.readFileSync(statePath, "utf8"));
  } catch {
    return [];
  }

  const ACTIVE = [
    "working",
    "researching",
    "planning",
    "building",
    "testing",
    "reviewing",
    "learning",
  ];
  const cutoff = Date.now() - maxAgeMinutes * 60 * 1000;
  const reset = [];

  for (const agent of state.agents || []) {
    if (!ACTIVE.includes(agent.status)) continue;
    const since = new Date(agent.since || 0).getTime();
    if (since && since > cutoff) continue;
    reset.push({ role: agent.role, was: agent.status });
    agent.status = "idle";
    agent.task = null;
    agent.since = new Date().toISOString();
  }

  if (reset.length) {
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n");
  }
  return reset;
}

export function countActiveAgents(state) {
  const ACTIVE = [
    "working",
    "researching",
    "planning",
    "building",
    "testing",
    "reviewing",
    "learning",
  ];
  return (state?.agents || []).filter((a) => ACTIVE.includes(a.status)).length;
}

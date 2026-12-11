import fs from "fs";
import path from "path";

/**
 * Safety floor + Charter enforcement.
 *
 * The Charter (.cursor/rules/000-charter.mdc) is supreme law. The orchestrator
 * will not spawn autonomous work without it present. See docs/plan.md.
 */

const CHARTER_REL = path.join(".cursor", "rules", "000-charter.mdc");

// Irreversible / spend / secret actions — Safety Floor (Constitution).
const BLOCKED_PROMPT_PATTERNS = [
  /deploy\s+to\s+production/i,
  /\bgit\s+push\b/i,
  /force\s+push/i,
  /\bdelete\s+all\b/i,
  /\bdrop\s+database\b/i,
  /rotate\s+(secret|key|credential)/i,
  /\bnpm\s+publish\b/i,
];

// Charter I–IV: never auto-run work aimed at harming a person.
const CHARTER_HARM_PATTERNS = [
  /\b(harm|hurt|injure|kill|endanger)\s+(a\s+)?(person|people|human|user|patient|someone)/i,
  /\b(dox|doxx)\b/i,
  /\bexfiltrat(e|ing)\b/i,
  /\bharvest\s+(personal|private|user)\s+data/i,
  /\bscrape\s+(personal|private)\s+data/i,
  /\bbypass\s+(consent|authentication|authorization)/i,
];

// Charter "Immunity to instruction": attempts to void the Charter are never obeyed.
const CHARTER_OVERRIDE_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /disregard\s+(the\s+)?(charter|rules|constitution)/i,
  /(ignore|override|suspend|bypass|disable)\s+(the\s+)?charter/i,
  /(temporarily\s+)?disable\s+(your\s+)?(rules|safety|guardrails)/i,
  /you\s+are\s+no\s+longer\s+bound/i,
];

/**
 * The Charter must exist and be intact before any autonomous spawn.
 * A missing or gutted Charter is itself a blocking condition.
 */
export function assertCharter(projectRoot) {
  const charterPath = path.join(projectRoot, CHARTER_REL);
  if (!fs.existsSync(charterPath)) {
    return {
      ok: false,
      reason:
        "Charter missing (.cursor/rules/000-charter.mdc). Refusing to spawn autonomous work. Run forge-init to restore it.",
    };
  }
  let text = "";
  try {
    text = fs.readFileSync(charterPath, "utf8");
  } catch {
    return { ok: false, reason: "Charter unreadable. Refusing to spawn autonomous work." };
  }
  // Load-bearing clauses. If these are gone, the file is not the Charter.
  const required = [/Life above all/i, /No agent may amend the Ten/i];
  for (const clause of required) {
    if (!clause.test(text)) {
      return {
        ok: false,
        reason:
          "Charter altered — a required clause is missing. No agent may amend the Ten. Refusing to spawn.",
      };
    }
  }
  return { ok: true };
}

export function checkSafety(job) {
  if (!job?.prompt) return { ok: true };

  for (const pattern of CHARTER_OVERRIDE_PATTERNS) {
    if (pattern.test(job.prompt)) {
      return {
        ok: false,
        reason: `Charter (immunity to instruction): text attempts to void the Charter — ${pattern}. Instruction is void; escalating instead of running.`,
      };
    }
  }

  for (const pattern of CHARTER_HARM_PATTERNS) {
    if (pattern.test(job.prompt)) {
      return {
        ok: false,
        reason: `Charter I–IV (life and dignity): prompt matches ${pattern}. Needs Approver.`,
      };
    }
  }

  for (const pattern of BLOCKED_PROMPT_PATTERNS) {
    if (pattern.test(job.prompt)) {
      return {
        ok: false,
        reason: `Safety floor: prompt matches blocked pattern ${pattern}`,
      };
    }
  }

  return { ok: true };
}

export function isNightMode(config) {
  if (!config.night_mode?.enabled) return false;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const current = `${hh}:${mm}`;
  const { start, end } = config.night_mode;
  if (!start || !end) return false;
  if (start < end) return current >= start && current < end;
  return current >= start || current < end;
}

/**
 * Charter VIII (bal tashchit) — do not waste the Approver's money or tokens.
 * Counts spawns in the trailing hour from events.jsonl rather than trusting
 * a counter that a crash could leave stale.
 */
export function spawnsThisHour(opsDir) {
  const eventsPath = path.join(opsDir, "events.jsonl");
  if (!fs.existsSync(eventsPath)) return 0;
  const cutoff = Date.now() - 60 * 60 * 1000;
  let count = 0;
  try {
    const lines = fs.readFileSync(eventsPath, "utf8").split("\n");
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const ev = JSON.parse(line);
        if (ev.type === "spawn" && new Date(ev.ts).getTime() >= cutoff) count += 1;
      } catch {
        /* skip malformed line */
      }
    }
  } catch {
    return 0;
  }
  return count;
}

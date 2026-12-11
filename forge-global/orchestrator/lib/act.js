import { Agent, CursorAgentError } from "@cursor/sdk";

/**
 * Phase 2 — spawn a real agent run via the Cursor SDK (local runtime).
 *
 * Charter note: `settingSources: ["project"]` is load-bearing, not cosmetic.
 * The SDK default is inline-config-only, which would run the agent without
 * `.cursor/rules/` — meaning without the Charter. Never drop it.
 */

const DEFAULT_MODEL = "composer-2.5";

export async function spawnAgent({ job, projectRoot, config, onEvent }) {
  const apiKey = process.env.CURSOR_API_KEY;
  if (!apiKey) {
    return { ok: false, startup: false, reason: "CURSOR_API_KEY not set" };
  }

  const modelId = config.model || DEFAULT_MODEL;
  let agent;

  try {
    agent = await Agent.create({
      apiKey,
      model: { id: modelId },
      name: `forge-${job.role}`,
      local: {
        cwd: projectRoot,
        // Loads .cursor/rules — the Charter must reach the spawned agent.
        settingSources: ["project"],
      },
    });
  } catch (err) {
    // Thrown error means the run never executed: auth, config, network.
    const retryable = err instanceof CursorAgentError ? err.isRetryable : false;
    return {
      ok: false,
      startup: true,
      retryable,
      reason: `Agent.create failed: ${err.message}`,
    };
  }

  try {
    const run = await agent.send(job.prompt);

    // Log ids before streaming — if the stream hangs, these are the handles.
    onEvent?.({
      type: "spawn",
      role: job.role,
      rule_id: job.rule_id,
      task: job.task,
      run_id: run.id,
      agent_id: run.agentId,
      model: modelId,
    });

    let chars = 0;
    let lastText = "";
    try {
      for await (const message of run.stream()) {
        if (message.type === "assistant") {
          for (const block of message.message?.content || []) {
            if (block.type === "text" && block.text) {
              chars += block.text.length;
              lastText = block.text;
            }
          }
        } else if (message.type === "tool_use") {
          onEvent?.({
            type: "log",
            role: job.role,
            run_id: run.id,
            message: `tool: ${message.name || "unknown"}`,
          });
        }
      }
    } catch (streamErr) {
      // A broken stream is not a failed run. Fall through to wait().
      onEvent?.({
        type: "log",
        role: job.role,
        run_id: run.id,
        message: `stream interrupted: ${streamErr.message}`,
      });
    }

    const result = await run.wait();

    return {
      ok: result.status === "finished",
      startup: false,
      status: result.status,
      run_id: result.id,
      agent_id: run.agentId,
      duration_ms: result.durationMs,
      chars,
      summary: (result.result || lastText || "").slice(0, 400),
      reason:
        result.status === "finished"
          ? undefined
          : `run ${result.status}`,
    };
  } catch (err) {
    return {
      ok: false,
      startup: false,
      reason: `run failed: ${err.message}`,
    };
  } finally {
    // Skipping disposal leaks child processes and open databases.
    try {
      await agent[Symbol.asyncDispose]?.();
    } catch {
      /* already disposed */
    }
  }
}

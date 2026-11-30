/**
 * The workflow-run task (docs/WORKER.md, docs/RECIPES.md). One task per workflow run row — a batch parent and each of
 * its children are their own. The task's work is src/lib/recipes/runtime.ts runTask: a batch's items admitted and its
 * status derived, a recipe's run moved step by step (its waits are `wait.for`, free and checkpointed), and a run of
 * the old engine (no params.recipe) ended as cancelled with WORKFLOW_WORDS.oldEngine. Triggered by wakeRun
 * (src/lib/workflows/worker.ts — the run route, continue, the settle hook, a batch's admission, the minute tick's stuck
 * query) with `idempotencyKey` `${runId}:${minute}` and `concurrencyKey` userId.
 *
 * The runtime is imported from src/lib/** exactly as the app runs it. It reaches ffmpeg (the llm node's video frames,
 * the measure node, the poster a Wan settle cuts) and sharp (the llm node's pictures): the deploy needs both in the
 * image — docs/WORKER.md "Deploy" (trigger.config.ts: `external: ["sharp"]` + the ffmpeg extension, FFMPEG_BIN).
 *
 * Trigger.dev's golden rules, kept in every file under src/trigger/:
 * - import from "@trigger.dev/sdk" only, never "@trigger.dev/sdk/v3";
 * - export every task (an unexported task is not registered);
 * - use the built-in fetch;
 * - never wrap `wait.*` or `triggerAndWait` in `Promise.all`.
 */
import { logger, task, wait } from "@trigger.dev/sdk";
import { runTask, type RecipeOutcome } from "@/lib/recipes/runtime";
import { createAdminClient } from "@/lib/supabase/server";
import type { WakePayload } from "@/lib/workflows/worker";

export const workflowRun = task({
  id: "workflow-run",
  queue: { name: "runs" },
  // 20 at once in all (the free plan's environment limit), at most 10 for one account (a batch's 8 items + its parent
  // + one more run) — `concurrencyKey: userId` on every trigger (worker.ts wakeRun). A queue's `concurrencyLimit` is
  // per key when a key is passed: one account could take all 20.
  concurrency: { perKey: 10, total: 20 },
  // the compute between waits is short; the waits are not compute
  maxDuration: 3600,
  // RL1 (2026-11-30): the config's default retries, and a run whose task ran out of memory (an ffmpeg encode on the
  // small-1x default) tries again on a bigger machine; a recipe that needs more from the start says so (Recipe.machine)
  retry: { maxAttempts: 3, minTimeoutInMs: 1000, maxTimeoutInMs: 10000, factor: 2, randomize: true, outOfMemory: { machine: "medium-1x" } },
  run: async (payload: WakePayload, { ctx }): Promise<{ runId: string; recipe: string | null; outcome: RecipeOutcome | "old-engine" }> => {
    const out = await runTask(payload.runId, payload.userId, {
      admin: createAdminClient(),
      taskId: ctx.run.id,
      // one wait at a time, never inside a Promise.all
      wait: async (ms) => {
        await wait.for({ seconds: Math.max(1, Math.round(ms / 1000)) });
      },
      log: (line) => logger.info("recipe", { line }),
    });
    logger.info("workflow-run done", { runId: payload.runId, ...out });
    return { runId: payload.runId, ...out };
  },
});

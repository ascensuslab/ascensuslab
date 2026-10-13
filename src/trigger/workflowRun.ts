/**
 * The workflow-run worker (slice E5, docs/HAIRLINE_PLAN.md; docs/WORKER.md). One task per workflow run row — a batch
 * parent and each of its children are their own — that advances the run with no clock: the loop is
 * `runWorker` (src/lib/workflows/worker.ts) — advance (tick.serviceRun with NO_CLOCK_MS: the run's in-flight rows polled,
 * missed settles, expired claims, then advanceRun) → terminal / paused: return the summary; a provider at work
 * (next_wake_at ahead): `wait.until` it (free, checkpointed); the lease held by another caller: 15 s; capped at 6 h of
 * the task's life. Triggered by wakeRun (the run route, the settle hook, advanceRun's release and a batch's admission,
 * the minute tick's stuck query) with `idempotencyKey` `${runId}:${minute}` and `concurrencyKey` userId.
 *
 * The engine is imported from src/lib/** exactly as the app runs it. It reaches ffmpeg (the llm node's video frames,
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
import { createAdminClient } from "@/lib/supabase/server";
import { readRun } from "@/lib/workflows/runner";
import { serviceRun } from "@/lib/workflows/tick";
import { runningStepKeys, runWorker, type WakePayload, type WorkerSummary } from "@/lib/workflows/worker";

export const workflowRun = task({
  id: "workflow-run",
  queue: { name: "runs" },
  // 20 at once in all (the free plan's environment limit), at most 10 for one account (a batch's 8 items + its parent
  // + one more run) — `concurrencyKey: userId` on every trigger (worker.ts wakeRun). The queue form the brief named
  // (`concurrencyLimit: 20`) is per key when a key is passed: one account could take all 20.
  concurrency: { perKey: 10, total: 20 },
  // a pass's compute is bounded by NO_CLOCK_MS (15 min); the waits between passes are not compute
  maxDuration: 3600,
  run: async (payload: WakePayload, { ctx }): Promise<WorkerSummary> => {
    const admin = createAdminClient();
    const summary = await runWorker(payload, {
      admin,
      taskId: ctx.run.id,
      // one wait at a time, never inside a Promise.all
      waitUntil: async (date) => {
        await wait.until({ date });
      },
      service: (a, run, budgetMs) => serviceRun(a, run, { budgetMs, source: "worker" }),
      readRun,
      runningSteps: runningStepKeys,
      log: (line) => logger.info("workflow-run", line),
      now: () => Date.now(),
    });
    logger.info("workflow-run done", summary);
    return summary;
  },
});

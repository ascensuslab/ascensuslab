/**
 * The trending store's walk (slice T1, 2026-10-14 — docs/TRENDING.md "Stored (T1)"; docs/WORKER.md). The work is
 * `reconcile` (src/lib/trending/reconcile.ts): the agency's trends since the newest stored, the profiles, each
 * library until a page is already known (20 pages at most), the highlights, then every pending copy queued on
 * trending-copy and one trending_sync row.
 *   trending-reconcile        payload { full?: boolean, maxItems?: number } — `{ full: true }` is the backfill
 *                             (npm run trending:backfill): every library to the end, a count of what it no longer
 *                             sees (KP1: kept visible), resumable from trending_sync.cursor. One walk at a time.
 *   trending-reconcile-daily  the schedule, 05:00 UTC (the agency checks its profiles once a day; its webhook is sent
 *                             once with no retry — this walk completes the store). A scheduled task's payload is the
 *                             schedule's own, so it triggers the walk task (no wait) instead of being it.
 *
 * Trigger.dev's golden rules, kept in every file under src/trigger/:
 * - import from "@trigger.dev/sdk" only, never "@trigger.dev/sdk/v3";
 * - export every task (an unexported task is not registered);
 * - use the built-in fetch;
 * - never wrap `wait.*` or `triggerAndWait` in `Promise.all`.
 */
import { logger, schedules, task, tasks } from "@trigger.dev/sdk";
import { createAdminClient } from "@/lib/supabase/server";
import { agencyGet } from "@/lib/trending/agency";
import { reconcile, type WalkOptions, type WalkResult } from "@/lib/trending/reconcile";
import { enqueueCopies } from "@/lib/trending/store";

export const trendingReconcile = task({
  id: "trending-reconcile",
  queue: { name: "trending-reconcile" },
  // one walk at a time: a backfill and the daily walk never write the same pages side by side
  concurrency: { total: 1 },
  // a backfill reads ≈ 17 000 items (≈ 170 pages + 102 libraries) — minutes; the copies run in their own tasks
  maxDuration: 3600,
  run: async (payload: WalkOptions): Promise<WalkResult> => {
    const admin = createAdminClient();
    const opts: WalkOptions = {
      full: payload?.full === true,
      ...(Number.isInteger(payload?.maxItems) && payload.maxItems! > 0 ? { maxItems: payload.maxItems } : {}),
    };
    const result = await reconcile(admin, opts, {
      get: agencyGet,
      enqueue: (a, ids, kind) => enqueueCopies(a, ids, kind),
      log: (line) => logger.info(line),
      now: () => Date.now(),
    });
    logger.info("trending-reconcile done", { ...result, errors: result.errors.slice(0, 20) });
    return result;
  },
});

export const trendingReconcileDaily = schedules.task({
  id: "trending-reconcile-daily",
  cron: "0 5 * * *",
  maxDuration: 60,
  run: async (payload) => {
    const day = payload.timestamp.toISOString().slice(0, 10);
    const h = await tasks.trigger<typeof trendingReconcile>("trending-reconcile", { full: false }, { idempotencyKey: `trending-reconcile:${day}`, idempotencyKeyTTL: "1d" });
    logger.info("trending-reconcile-daily", { day, run: h.id });
    return { day, run: h.id };
  },
});

/**
 * CL1 (2026-12-31, docs/TRENDING.md "Old files get small (CL1)"; docs/WORKER.md): trend files older than 30 days become
 * their small version, every day (src/lib/trending/shrinkRun.ts). Off until TREND_SHRINK=on in the worker's environment:
 * until then the daily run counts and changes nothing.
 *   trending-shrink        payload { dryRun?, maxFiles?, profiles?, keep? } — one run at a time
 *   trending-shrink-daily  the schedule, 06:30 UTC (after the 05:00 walk)
 */
import { logger, schedules, task, tasks } from "@trigger.dev/sdk";
import { createAdminClient } from "@/lib/supabase/server";
import { shrinkOldTrends, type ShrinkOptions, type ShrinkResult } from "@/lib/trending/shrinkRun";

export const trendingShrink = task({
  id: "trending-shrink",
  queue: { name: "trending-shrink" },
  concurrency: { total: 1 },
  machine: "small-2x",
  maxDuration: 3600,
  run: async (payload: Pick<ShrinkOptions, "dryRun" | "maxFiles" | "profiles"> & { keep?: string[] }): Promise<ShrinkResult> => {
    const dryRun = process.env.TREND_SHRINK !== "on" || payload?.dryRun === true;
    const r = await shrinkOldTrends(createAdminClient(), { dryRun, maxFiles: payload?.maxFiles, profiles: payload?.profiles, keep: payload?.keep, log: (line) => logger.info(line) });
    const result = { ...r, errors: r.errors.slice(0, 20) };
    logger.info("trending-shrink done", result);
    return result;
  },
});

export const trendingShrinkDaily = schedules.task({
  id: "trending-shrink-daily",
  cron: "30 6 * * *",
  maxDuration: 60,
  run: async (payload) => {
    const day = payload.timestamp.toISOString().slice(0, 10);
    const h = await tasks.trigger<typeof trendingShrink>("trending-shrink", {}, { idempotencyKey: `trending-shrink:${day}`, idempotencyKeyTTL: "1d" });
    return { day, run: h.id };
  },
});

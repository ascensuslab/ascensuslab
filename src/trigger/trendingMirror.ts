/**
 * The trending MIRROR (slice SY1, 2026-10-31 — docs/TRENDING.md "The mirror (SY1)"; docs/WORKER.md). The work is `mirror`
 * (src/lib/trending/mirror.ts): the agency's GET /api/v1/sync (everything that exists, an etag per object) → the trends
 * refetched by etag, the ones no longer listed KEPT visible (KP1); the profiles (a changed etag marks the library dirty;
 * an unlisted one kept); ≤ 10 dirty libraries refreshed (what they no longer list kept); the account types; the model
 * briefs — their removals soft and under the 50 % guard; one
 * trending_sync row (kind mirror). Read-only toward the agency (GETs only).
 *   trending-mirror         payload { dryRun?: boolean, full?: boolean } — `dryRun`: plan and log, write nothing; `full`:
 *                           every listed trend refetched whatever its etag (a repair run). One run at a time, on small-2x,
 *                           900 s at most (the libraries stop starting after 10 minutes — the rest waits for the hour).
 *   trending-mirror-hourly  the schedule, at :17 every hour (clear of the daily walk's 05:00 start). A scheduled task's
 *                           payload is the schedule's own, so it triggers trending-mirror (idempotencyKey per hour), as
 *                           trending-reconcile-daily does.
 * The 10-minute `trending-account-types` schedule is retired with this slice (the agency now pushes account_type.* and
 * this run reconciles them every hour; the section's own refresh — accountTypes.ts accountTypesFresh — stays).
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
import { mirror, type MirrorOptions, type MirrorResult } from "@/lib/trending/mirror";
import { enqueueCopies } from "@/lib/trending/store";
import { ringTrendingLive } from "@/lib/trending/live";

export const trendingMirror = task({
  id: "trending-mirror",
  queue: { name: "trending-mirror" },
  // one mirror at a time: the hourly run and a manual one never write the same rows side by side
  concurrency: { total: 1 },
  machine: "small-2x",
  // the trends come from the paged list (≈ 1.4 s; per-id ≤ 8, a 6-min budget — the first run, all per-id, timed out here);
  // the library refreshes stop starting at 10 min
  maxDuration: 900,
  run: async (payload: MirrorOptions): Promise<MirrorResult> => {
    const log = (line: string) => logger.info(line);
    const result = await mirror(
      createAdminClient(),
      { dryRun: payload?.dryRun === true, full: payload?.full === true },
      {
        get: agencyGet,
        now: () => Date.now(),
        log,
        ring: (admin) => ringTrendingLive(admin, "walk", log),
        enqueue: (admin, ids, kind) => enqueueCopies(admin, ids, kind),
      },
    );
    logger.info("trending-mirror done", { ...result, errors: result.errors.slice(0, 20), libraries: result.libraries && { ...result.libraries, picked: result.libraries.picked.slice(0, 10) } });
    return result;
  },
});

export const trendingMirrorHourly = schedules.task({
  id: "trending-mirror-hourly",
  cron: "17 * * * *",
  maxDuration: 60,
  run: async (payload) => {
    const hour = payload.timestamp.toISOString().slice(0, 13);
    const h = await tasks.trigger<typeof trendingMirror>("trending-mirror", {}, { idempotencyKey: `trending-mirror:${hour}`, idempotencyKeyTTL: "1h" });
    logger.info("trending-mirror-hourly", { hour, run: h.id });
    return { hour, run: h.id };
  },
});

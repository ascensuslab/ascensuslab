/**
 * The trending store's copier (slice T1, 2026-10-14 — docs/TRENDING.md "Stored (T1)"; docs/WORKER.md). One task per
 * chunk of ≤ 25 ids (store.ts enqueueCopies, idempotencyKey = the chunk's hash + the hour): every media file of each
 * item — and each highlight's stories + cover, each profile's avatar — copied byte for byte through copy.ts to the
 * shared keys (trending/{network}/{id}/{n}.{ext}, …), then the row's `files` and copy_status. The work is
 * `copyStored` (src/lib/trending/storeCopy.ts); one item's failure is written to its row and never fails the task.
 * Concurrency: 4 at once in all (the workflow runs keep 16 of the environment's 20).
 *
 * Trigger.dev's golden rules, kept in every file under src/trigger/:
 * - import from "@trigger.dev/sdk" only, never "@trigger.dev/sdk/v3";
 * - export every task (an unexported task is not registered);
 * - use the built-in fetch;
 * - never wrap `wait.*` or `triggerAndWait` in `Promise.all`.
 */
import { logger, task } from "@trigger.dev/sdk";
import { createAdminClient } from "@/lib/supabase/server";
import type { CopyPayload } from "@/lib/trending/store";
import { copyStored, type CopySummary } from "@/lib/trending/storeCopy";

export const trendingCopy = task({
  id: "trending-copy",
  queue: { name: "trending-copy" },
  concurrency: { total: 4 },
  // 25 items of up to TRENDING_MAX_COPY_BYTES each, streamed through the worker
  maxDuration: 1800,
  run: async (payload: CopyPayload): Promise<Omit<CopySummary, "outcomes">> => {
    const admin = createAdminClient();
    const { outcomes, ...summary } = await copyStored(admin, payload, (line) => logger.info(line));
    logger.info("trending-copy done", { ...summary, failed_ids: outcomes.filter((o) => o.result === "failed").map((o) => o.id) });
    return summary;
  },
});

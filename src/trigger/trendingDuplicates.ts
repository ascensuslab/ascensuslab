/**
 * TD1 (2027-01-02, docs/TRENDING.md "One storage"; docs/WORKER.md): the second copies under `trending/` of files that are
 * also under `trends/` (src/lib/trending/duplicates.ts). Started by hand, never on a schedule:
 *   payload {}                 reads and lists only, changes nothing
 *   payload { apply: true }    re-points the stored items to the files that stay, then lists
 * It deletes nothing: the list goes to the private bucket and is removed by hand, on the owner's word.
 */
import { logger, task } from "@trigger.dev/sdk";
import { createAdminClient } from "@/lib/supabase/server";
import { findDuplicates, type DuplicatesResult } from "@/lib/trending/duplicates";

export const trendingDuplicates = task({
  id: "trending-duplicates",
  queue: { name: "trending-duplicates" },
  concurrency: { total: 1 },
  // about 850,000 files listed in memory
  machine: "medium-1x",
  maxDuration: 3600,
  retry: { maxAttempts: 1 },
  run: async (payload: { apply?: boolean }): Promise<DuplicatesResult> => {
    const r = await findDuplicates(createAdminClient(), { apply: payload?.apply === true });
    logger.info("trending-duplicates done", r);
    return r;
  },
});

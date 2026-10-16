/**
 * The agency's account types, kept in step (slice AT1, 2026-10-16 — docs/agency/ACCOUNT_TYPES_SPEC_2026-10-16.md;
 * docs/TRENDING.md "Account types (AT1)"). The spec: there is no webhook for account types — poll the FULL list (no
 * `since`) every 10 minutes and replace the local copy (upsert by id, delete the ids that are absent). The work is
 * `syncAccountTypes` (src/lib/trending/accountTypes.ts): one GET of /api/v1/account-types (read-only), the table written,
 * one trending_sync row (kind account_types).
 *   trending-account-types   the schedule, every 10 minutes. One sync is a single small GET (≈ 20 types) — it runs inside
 *                            the scheduled task itself (no payload to pass, unlike trending-reconcile-daily). One at a time.
 *
 * Trigger.dev's golden rules, kept in every file under src/trigger/:
 * - import from "@trigger.dev/sdk" only, never "@trigger.dev/sdk/v3";
 * - export every task (an unexported task is not registered);
 * - use the built-in fetch;
 * - never wrap `wait.*` or `triggerAndWait` in `Promise.all`.
 */
import { logger, schedules } from "@trigger.dev/sdk";
import { createAdminClient } from "@/lib/supabase/server";
import { syncAccountTypes, type AccountTypesSync } from "@/lib/trending/accountTypes";

export const trendingAccountTypes = schedules.task({
  id: "trending-account-types",
  cron: "*/10 * * * *",
  queue: { name: "trending-account-types", concurrencyLimit: 1 },
  // the agency answers within 15 s or the call fails (agency.ts); the writes are ≈ 20 rows
  maxDuration: 120,
  run: async (): Promise<AccountTypesSync> => {
    const result = await syncAccountTypes(createAdminClient(), { log: (line) => logger.info(line) });
    logger.info("trending-account-types done", { ...result });
    return result;
  },
});

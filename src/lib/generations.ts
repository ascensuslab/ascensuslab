import type { SupabaseClient } from "@supabase/supabase-js";
import { isSwapRow, settleSwapGeneration } from "@/lib/swapSettle";
import { isWanRow, settleWanGeneration } from "@/lib/wanSettle";

// The generations sweep behind /api/reconcile (the UIs' mount + fallback poll) and /api/cron/reconcile: a user's
// non-terminal rows, settled against their provider. Atlas rows (Wan 3.0, upscales, carousel slides — isWanRow, a slide
// still waiting for its reading included) settle through wanSettle, the same path the Atlas webhook takes; swap rows
// (params.swap: Qwen 2.1 BFS on RunPod, docs/SWAP_QWEN21.md) through swapSettle, the same path the RunPod webhook and
// /api/swap/status take — which also refreshes a running swap's params.progress. Every write there is conditional on
// pending/processing, so racing the webhook is harmless. Any other row still pending is left as it is.

/** How long one sweep may keep asking providers before it stops (reconcileUserGenerations). */
const RECONCILE_BUDGET_MS = 20_000;
/** the least a row's video copy is given, however late in the sweep it starts */
const MIN_MIRROR_MS = 5_000;

// Sweep a user's non-terminal rows. Reads the job refs from the DB — no dependence on any browser remembering them — so
// it rescues rows stuck from closed tabs and missed webhooks. Time-boxed (opts.budgetMs, default 20 s): a Wan row can
// take seconds to settle (Atlas, then the video mirrored to R2), so a big batch in flight could otherwise run the sweep
// past its function's time limit. Once over the budget the sweep stops; the rows it did not reach count as skipped and
// wait for the next sweep (the UI's poll, the cron).
export async function reconcileUserGenerations(
  admin: SupabaseClient,
  userId: string,
  opts: { budgetMs?: number; endsAt?: number } = {},
): Promise<{ checked: number; completed: number; failed: number; skipped: number }> {
  const sweepStarted = Date.now();
  const budgetMs = opts.budgetMs ?? RECONCILE_BUDGET_MS;
  // `endsAt`: when a row's video copy must have stopped (the route's own end, less its answer); absent → the Atlas
  // settle's smallest default. A row started late gets what is left, never under MIN_MIRROR_MS.
  const mirrorBudget = () => (opts.endsAt ? Math.max(MIN_MIRROR_MS, opts.endsAt - Date.now()) : undefined);
  // Oldest first, so a big batch's finished head is never starved by its still-running tail.
  const { data: rows } = await admin
    .from("generations")
    .select("id, provider_job_id, status, created_at, r2_prefix, params")
    .eq("user_id", userId)
    .in("status", ["pending", "processing"])
    .order("created_at", { ascending: true })
    .limit(40);

  let completed = 0;
  let failed = 0;
  let skipped = 0;
  const list = rows ?? [];
  const keyCache = new Map<string, Promise<string | null>>();
  const CONCURRENCY = 4;
  for (let i = 0; i < list.length; i += CONCURRENCY) {
    if (Date.now() - sweepStarted > budgetMs) {
      skipped += list.length - i; // out of time: the rest waits for the next sweep
      break;
    }
    const batch = list.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (row) => {
        const swap = isSwapRow(row);
        if (!swap && !isWanRow(row)) return;
        try {
          const own = { ...row, user_id: userId };
          const r = swap
            ? await settleSwapGeneration(admin, own, undefined, { source: "reconcile", keyCache })
            : await settleWanGeneration(admin, own, undefined, { source: "reconcile", mirrorBudgetMs: mirrorBudget() });
          if (r === "completed") completed++;
          if (r === "failed") failed++;
        } catch (e) {
          console.error(`reconcile: ${swap ? "swap" : "wan"} settle failed for ${row.id}:`, e instanceof Error ? e.message : e);
          skipped++;
        }
      }),
    );
  }
  return { checked: rows?.length ?? 0, completed, failed, skipped };
}

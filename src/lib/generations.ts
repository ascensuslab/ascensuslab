import type { SupabaseClient } from "@supabase/supabase-js";
import { isSwapRow, settleSwapGeneration } from "@/lib/swapSettle";
import { isWanRow, settleWanGeneration } from "@/lib/wanSettle";

// The generations sweep behind /api/reconcile (the UIs' mount + fallback poll) and
// /api/cron/reconcile: a user's non-terminal rows, settled against their provider. Since
// 2026-09-26 that is Atlas only — Wan 3.0 rows settle through wanSettle (the same path the Atlas
// webhook takes; every write there is conditional on pending/processing, so racing the webhook
// is harmless). The RunPod half (fetchStatus, applyTerminalStatus with its refunds, the R2
// artifact rescue, the orphan failure) went with the image pipeline — see
// archive/image-pipeline/README.md, and the tag image-pipeline-final for the code. A non-Wan row
// still pending (an image job in flight at the removal — none were) is left as it is.
// Since 2026-09-29 swap rows (params.swap: Qwen 2.1 BFS on RunPod, docs/SWAP_QWEN21.md) settle
// here too, through swapSettle (the same path the RunPod webhook and /api/swap/status take;
// conditional writes, no credits) — which also refreshes a running swap's params.progress.
// Since 2026-10-04 carousel slides (mode "carousel", params.carousel, Nano Banana on Atlas) settle
// through settleWanGeneration too: isWanRow takes them, a slide still waiting for its reading included.

/** How long one sweep may keep asking providers before it stops (reconcileUserGenerations). */
const RECONCILE_BUDGET_MS = 20_000;

// Sweep a user's non-terminal rows. Reads the job refs from the DB — no dependence on any
// browser remembering them — so it rescues rows stuck from closed tabs and missed webhooks.
// Time-boxed (opts.budgetMs, default 20 s): a Wan row can take seconds to settle (Atlas, then
// the video mirrored to R2), so a Bulk Wan batch in flight could otherwise run the sweep past its
// function's time limit. Once over the budget the sweep stops; the rows it did not reach count
// as skipped and wait for the next sweep (the UI's poll, the cron).
export async function reconcileUserGenerations(
  admin: SupabaseClient,
  userId: string,
  opts: { budgetMs?: number } = {},
): Promise<{ checked: number; completed: number; failed: number; skipped: number }> {
  const sweepStarted = Date.now();
  const budgetMs = opts.budgetMs ?? RECONCILE_BUDGET_MS;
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
  for (const [i, row] of list.entries()) {
    if (Date.now() - sweepStarted > budgetMs) {
      skipped += list.length - i; // out of time: the rest waits for the next sweep
      break;
    }
    // Swap rows (RunPod, params.swap) and Wan 3.0 rows (Atlas, BYOK: "atlas:<prediction>", or
    // params.wan while the submit is still uploading). Anything else has no provider left to ask.
    const swap = isSwapRow(row);
    if (!swap && !isWanRow(row)) continue;
    try {
      const own = { ...row, user_id: userId };
      const r = swap
        ? await settleSwapGeneration(admin, own, undefined, { source: "reconcile" })
        : await settleWanGeneration(admin, own, undefined, { source: "reconcile" });
      if (r === "completed") completed++;
      if (r === "failed") failed++;
    } catch (e) {
      console.error(`reconcile: ${swap ? "swap" : "wan"} settle failed for ${row.id}:`, e instanceof Error ? e.message : e);
      skipped++;
    }
  }
  return { checked: rows?.length ?? 0, completed, failed, skipped };
}

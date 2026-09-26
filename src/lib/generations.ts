import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchStatus, PoolConfigError, type JobStatus } from "@/lib/runpod";
import { DEFAULT_GENERATION_COST } from "@/lib/credits";
import { isWanRow, settleWanGeneration } from "@/lib/wanSettle";

// The ONE place a RunPod result becomes a DB update (+ refund on failure).
// Callers: reconcile (the DB sweep behind /api/reconcile + the cron, and what
// the studio/bulk UIs actually poll), and /api/webhooks/runpod (RunPod push)
// (the /api/status passthrough was removed 2026-09-26). All can fire for the same
// job in any order —
// the conditional `.in("status", ["pending","processing"])` transition makes
// every path idempotent: only the first caller changes the row, only a real
// processing→failed transition refunds, and the refund amount/target come
// from the row itself (params.creditCost / user_id), not the caller.

type TerminalFilters = {
  userId?: string; // scope to a user (session callers)
  generationId?: string; // scope to one row (webhook)
};

export type TerminalResult = "completed" | "failed" | "noop";

export async function applyTerminalStatus(
  admin: SupabaseClient,
  jobRef: string,
  status: JobStatus,
  filters: TerminalFilters = {},
): Promise<TerminalResult> {
  if (status.status !== "done" && status.status !== "error") return "noop";

  let query = admin
    .from("generations")
    .update(
      status.status === "done"
        ? {
            status: "completed",
            image_urls: status.images,
            completed_at: new Date().toISOString(),
          }
        : {
            status: "failed",
            error: status.error,
            completed_at: new Date().toISOString(),
          },
    )
    .eq("provider_job_id", jobRef)
    .in("status", ["pending", "processing"]);
  if (filters.userId) query = query.eq("user_id", filters.userId);
  if (filters.generationId) query = query.eq("id", filters.generationId);

  const { data: transitioned, error } = await query.select("id, user_id, params");
  if (error) throw new Error(`terminal update: ${error.message}`);
  if (!transitioned || transitioned.length === 0) return "noop";

  // $-transparency (2026-08-03): the handler reports real GPU seconds on
  // completion — stash them into params so costs can be computed at RunPod
  // list price. Best-effort follow-up write; only the first terminal caller
  // gets here (the transition above is the gate), so no clobber race.
  if (status.status === "done" && Number.isFinite(status.seconds) && status.seconds! > 0) {
    const row = transitioned[0];
    const prev = (row.params as Record<string, unknown> | null) ?? {};
    const { error: gpuErr } = await admin
      .from("generations")
      .update({ params: { ...prev, gpuSeconds: status.seconds } })
      .eq("id", row.id);
    if (gpuErr) console.error("gpuSeconds stash failed:", gpuErr.message);
  }

  if (status.status === "error") {
    const row = transitioned[0];
    const stored = Number(
      (row.params as { creditCost?: number } | null)?.creditCost,
    );
    const { error: refundErr } = await admin.rpc("refund_credits", {
      p_user: row.user_id,
      p_amount:
        Number.isFinite(stored) && stored > 0
          ? Math.round(stored)
          : DEFAULT_GENERATION_COST,
    });
    if (refundErr) console.error("refund failed:", refundErr.message);
    return "failed";
  }
  return "completed";
}

// Age gates for rescuing rows that can never resolve on their own.
const EXPIRED_JOB_MIN_AGE_MS = 2 * 60 * 60 * 1000; // RunPod forgot the job (results kept ~30min)
const ORPHAN_PENDING_MIN_AGE_MS = 60 * 60 * 1000; // insert succeeded, submit never did

// Evidence check for expired jobs: the handler uploads output_0.* to the row's
// r2_prefix, so an existing artifact proves success even after RunPod's job
// history is gone. Videos first (sky), then images (krea).
async function findR2Artifact(r2Prefix: string | null): Promise<string | null> {
  if (!r2Prefix) return null;
  const base = (process.env.CLOUDFLARE_R2_PUBLIC_URL ?? "https://storage.realstagram.ai").replace(
    /\/$/,
    "",
  );
  for (const name of ["output_0.mp4", "output_0.png"]) {
    const url = `${base}/${r2Prefix}/${name}`;
    try {
      const res = await fetch(url, { method: "HEAD", cache: "no-store" });
      if (res.ok) return url;
    } catch {
      // network hiccup — treat as not found; the next sweep retries
    }
  }
  return null;
}

/** How long one sweep may keep asking providers before it stops (reconcileUserGenerations). */
export const RECONCILE_BUDGET_MS = 20_000;

// Sweep a user's non-terminal rows: ask RunPod for each and apply the result.
// Reads jobRefs from the DB — no dependence on any browser remembering them —
// so it rescues rows stuck from closed tabs and missed webhooks.
// Time-boxed (opts.budgetMs, default 20 s): a Wan row can take seconds to
// settle (Atlas, then the video mirrored to R2), so a Bulk Wan batch in flight
// could otherwise run the sweep past its function's time limit. Once over the
// budget the sweep stops; the rows it did not reach count as skipped and wait
// for the next sweep (the UI's poll, the cron).
export async function reconcileUserGenerations(
  admin: SupabaseClient,
  userId: string,
  opts: { budgetMs?: number } = {},
): Promise<{ checked: number; completed: number; failed: number; skipped: number }> {
  const sweepStarted = Date.now();
  const budgetMs = opts.budgetMs ?? RECONCILE_BUDGET_MS;
  // OLDEST first: RunPod drains its queue roughly FIFO, so the oldest rows are
  // the ones most likely to be terminal. Newest-first starved big bulk batches
  // (>25 in flight): every sweep re-checked the still-running tail while the
  // finished head sat outside the window and the page looked stuck.
  // `params` carries the compute pool the job was submitted under — without it
  // every pooled job would be polled with the owner's key (silently, and on the
  // wrong account).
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
    // Wan 3.0 rows (Atlas, BYOK: "atlas:<prediction>", or params.wan while the submit is still
    // uploading) settle on their own path, and FIRST: RunPod's fetchStatus, the pool config, the
    // orphan/expiry failures and their refunds (which pay DEFAULT_GENERATION_COST when
    // creditCost is 0) must never touch them. Their own try/catch keeps a throw from falling
    // into the RunPod catch below.
    if (isWanRow(row)) {
      try {
        const r = await settleWanGeneration(admin, { ...row, user_id: userId });
        if (r === "completed") completed++;
        if (r === "failed") failed++;
      } catch (e) {
        console.error(`reconcile: wan settle failed for ${row.id}:`, e instanceof Error ? e.message : e);
        skipped++;
      }
      continue;
    }
    const age = Date.now() - new Date(row.created_at).getTime();
    try {
      if (!row.provider_job_id) {
        // crashed between insert and submit — nothing to poll, ever
        if (age > ORPHAN_PENDING_MIN_AGE_MS) {
          const r = await applyOrphanFailure(admin, row.id, "submit never completed");
          if (r === "failed") failed++;
        }
        continue;
      }
      const pool = (row.params as { pool?: string } | null)?.pool ?? null;
      const status = await fetchStatus(row.provider_job_id, pool);
      const r = await applyTerminalStatus(admin, row.provider_job_id, status, {
        userId,
        generationId: row.id,
      });
      if (r === "completed") completed++;
      if (r === "failed") failed++;
    } catch (e) {
      // A pool whose env vars are missing can't be polled at all. That is an
      // OPS problem, never the job's fault: the job may well be running fine on
      // the other account. Skipping must come before the expiry branch below —
      // otherwise a >2h row gets failed + refunded, and when its real result
      // lands the status gate returns "noop", so the user loses the image AND
      // keeps a failed row. Resolves itself once the env var is restored.
      if (e instanceof PoolConfigError) {
        console.error(`reconcile: pool misconfig, skipping ${row.id}:`, e.message);
        skipped++;
        continue;
      }
      // RunPod no longer knows the job (results expire ~30min after finish).
      // The artifact is ground truth: the worker uploads to r2_prefix before
      // the job completes, so if the output EXISTS the job succeeded and only
      // the notification was lost (closed tab in dev, dropped webhook in
      // prod) — complete the row instead of mislabeling it. Only when there
      // is no artifact after the grace period do we fail + refund.
      if (age > EXPIRED_JOB_MIN_AGE_MS) {
        const artifact = await findR2Artifact(row.r2_prefix);
        if (artifact && row.provider_job_id) {
          const r = await applyTerminalStatus(
            admin,
            row.provider_job_id,
            { status: "done", images: [artifact] },
            { userId, generationId: row.id },
          );
          if (r === "completed") completed++;
          continue;
        }
        const r = await applyOrphanFailure(admin, row.id, "job expired unresolved");
        if (r === "failed") failed++;
      }
    }
  }
  return { checked: rows?.length ?? 0, completed, failed, skipped };
}

// Same idempotent transition + refund for rows that have no pollable job.
async function applyOrphanFailure(
  admin: SupabaseClient,
  generationId: string,
  reason: string,
): Promise<TerminalResult> {
  const { data: transitioned } = await admin
    .from("generations")
    .update({
      status: "failed",
      error: reason,
      completed_at: new Date().toISOString(),
    })
    .eq("id", generationId)
    .in("status", ["pending", "processing"])
    .select("user_id, params");
  if (!transitioned || transitioned.length === 0) return "noop";
  const stored = Number(
    (transitioned[0].params as { creditCost?: number } | null)?.creditCost,
  );
  const { error: refundErr } = await admin.rpc("refund_credits", {
    p_user: transitioned[0].user_id,
    p_amount:
      Number.isFinite(stored) && stored > 0
        ? Math.round(stored)
        : DEFAULT_GENERATION_COST,
  });
  if (refundErr) console.error("refund failed:", refundErr.message);
  return "failed";
}

// Swap (Qwen 2.1 BFS on RunPod, docs/SWAP_QWEN21.md) — THE settle path for a swap row
// (params.swap; provider_job_id "{endpoint}:{jobId}" once submitted). Shared by the RunPod webhook
// (/api/webhooks/runpod, with the payload), the Studio's status poll (/api/swap/status) and
// reconcile (/api/reconcile and the cron, via reconcileUserGenerations) — the last two ask
// RunPod's /status.
//   done    → completed: image_urls = the worker's images as it orders them (graded output_<i>
//             first, then raw_<i>), params.swapOutputs = its outputs, params.gpuSeconds = its
//             seconds, params.progress dropped. The worker already wrote the files to OUR R2
//             (<r2_prefix>/output_<i>.png) — nothing to mirror; an image outside our storage (a
//             worker without R2 answers base64 data URLs) fails the row instead of being stored;
//   error   → failed with RunPod's / the worker's reason;
//   running → params.progress = the worker's live progress, written ONLY when it changed (pct,
//             phase or step) so a poll every 3 s is not a write every 3 s; "inflight";
//   no job id 15 min after the insert → failed (the function died before the submit answered);
//   still in flight 90 min after the insert → cancelled at RunPod (best-effort) and failed;
//   RunPod unable to answer for 2 h → failed.
// Every write is conditional on status pending/processing, so the webhook, a poll, a reconcile
// and the cron racing each other is a clean no-op; a progress write can never land on a settled
// row. The terminal write stamps params.settledBy ("webhook" | "reconcile" | "poll") +
// params.settledAt, as wanSettle does: only the write that wins the transition carries it. While
// in flight the only params change is .progress (every writer derives from the insert's params +
// a progress), so merging onto the row's params loses nothing.
// No credits, no refunds: swap runs on the app's RunPod account (params.creditCost 0). Keys and
// signed URLs are never logged.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwnStorageUrl } from "@/lib/media";
import { cancelJob, fetchStatus, mapRunPodStatus, splitJobRef, type JobStatus, type SwapProgress } from "@/lib/runpod";

export type SwapSettleRow = {
  id: string;
  user_id: string;
  provider_job_id: string | null;
  status: string;
  r2_prefix: string | null;
  created_at: string;
  params: unknown;
};
export type SwapSettleResult = "completed" | "failed" | "inflight";
/** Who settled a row — stamped as params.settledBy on the terminal write. */
export type SwapSettleSource = "webhook" | "reconcile" | "poll";

const ORPHAN_MS = 15 * 60 * 1000; // /api/swap lives ≤ 60 s: no job id by now means never
const TIMEOUT_MS = 90 * 60 * 1000; // a cold worker pulls the 40 GB image (~20 min) + ≤ 900 s of run
const GIVE_UP_MS = 2 * 60 * 60 * 1000; // RunPod cannot answer about the job for this long

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** A generations row for the RunPod swap path: params.swap is an object. */
export function isSwapRow(row: { params?: unknown }): boolean {
  return isObj(row.params) && isObj(row.params.swap);
}

const paramsOf = (row: SwapSettleRow): Obj => (isObj(row.params) ? row.params : {});

/** row.params without the in-flight progress, + the settle stamp and `extra` */
function settledParams(row: SwapSettleRow, source: SwapSettleSource, at: string, extra: Obj = {}): Obj {
  const { progress: _progress, ...rest } = paramsOf(row);
  void _progress;
  return { ...rest, ...extra, settledBy: source, settledAt: at };
}

async function fail(admin: SupabaseClient, row: SwapSettleRow, source: SwapSettleSource, reason: string): Promise<"failed"> {
  const at = new Date().toISOString();
  const { error } = await admin
    .from("generations")
    .update({ status: "failed", error: reason.slice(0, 600), completed_at: at, params: settledParams(row, source, at) })
    .eq("id", row.id)
    .in("status", ["pending", "processing"]);
  if (error) throw new Error(`swap settle update: ${error.message}`);
  return "failed";
}

/** Same live progress? (the fields the card shows move with these) */
function sameProgress(a: unknown, b: SwapProgress): boolean {
  if (!isObj(a)) return false;
  return a.pct === b.pct && a.phase === b.phase && a.step === b.step && a.stage === b.stage;
}

/** Settle one swap row (see the header). `payload` = what the webhook carries (RunPod's /status
 *  shape); without it RunPod's /status is asked. `opts.source` = who is settling
 *  (params.settledBy on the terminal write). Throws only when a database write fails (the
 *  webhook answers 5xx so RunPod retries; reconcile and the poll count it as skipped). */
export async function settleSwapGeneration(
  admin: SupabaseClient,
  row: SwapSettleRow,
  payload: unknown | undefined,
  opts: { source: SwapSettleSource },
): Promise<SwapSettleResult> {
  const { source } = opts;
  if (row.status === "completed" || row.status === "failed") return row.status;
  const age = Date.now() - Date.parse(row.created_at);
  const ref = row.provider_job_id ?? "";
  const job = splitJobRef(ref);
  if (!job) {
    // inserted, but the function died before RunPod gave a job id (or before it was stamped)
    if (age > ORPHAN_MS) return fail(admin, row, source, "The server stopped before the swap reached RunPod. Press Generate again.");
    return "inflight";
  }

  let st: JobStatus;
  if (payload !== undefined) {
    st = mapRunPodStatus(payload);
  } else {
    try {
      st = await fetchStatus(ref);
    } catch (e) {
      // RunPod could not answer (network, 5xx, a job it no longer knows): the next tick asks again
      const why = e instanceof Error ? e.message : String(e);
      console.error(`swap settle ${row.id}: RunPod status failed: ${why}`);
      if (age > GIVE_UP_MS) return fail(admin, row, source, `RunPod could not report on job ${job.jobId}: ${why}`);
      return "inflight";
    }
  }

  switch (st.status) {
    case "done": {
      if (!st.images.every((u) => isOwnStorageUrl(u))) {
        // a worker without R2 answers data URLs (MBs each) — never stored in a row
        return fail(admin, row, source, `The swap finished but its images are not in our storage (job ${job.jobId}); check the endpoint's R2 settings.`);
      }
      const at = new Date().toISOString();
      const extra: Obj = { swapOutputs: st.outputs };
      if (typeof st.seconds === "number" && st.seconds > 0) extra.gpuSeconds = st.seconds;
      const { error } = await admin
        .from("generations")
        .update({
          status: "completed",
          image_urls: st.images,
          completed_at: at,
          error: null,
          params: settledParams(row, source, at, extra),
        })
        .eq("id", row.id)
        .in("status", ["pending", "processing"]);
      if (error) throw new Error(`swap settle update: ${error.message}`);
      return "completed";
    }
    case "error":
      return fail(admin, row, source, st.error);
    case "queued":
    case "generating": {
      if (age > TIMEOUT_MS) {
        const cancelled = await cancelJob(ref);
        return fail(
          admin,
          row,
          source,
          `RunPod took more than 90 minutes (job ${job.jobId}${cancelled ? ", cancelled" : ""}). Press Generate again.`,
        );
      }
      const progress = st.progress;
      if (progress && !sameProgress(paramsOf(row).progress, progress)) {
        const { error } = await admin
          .from("generations")
          .update({ params: { ...paramsOf(row), progress } })
          .eq("id", row.id)
          .in("status", ["pending", "processing"]);
        // progress is best-effort: a failed write only means the card shows the last one
        if (error) console.error(`swap settle ${row.id}: progress write failed: ${error.message}`);
      }
      return "inflight";
    }
  }
}

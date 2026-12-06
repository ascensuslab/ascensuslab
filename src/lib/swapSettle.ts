// Swap (Qwen 2.1 BFS on RunPod, docs/SWAP_QWEN21.md) — THE settle path for a swap row (params.swap; provider_job_id
// "{endpoint}:{jobId}" once submitted). Shared by the RunPod webhook (with the payload), the Studio's status poll
// (/api/swap/status) and reconcile (/api/reconcile and the cron) — the last two ask RunPod's /status.
//   done    → completed: image_urls = the worker's images in its order (graded output_<i> first, then raw_<i>),
//             params.swapOutputs, params.gpuSeconds, progress dropped. The worker already wrote the files to OUR R2 —
//             nothing to mirror; an image outside our storage (a worker without R2 answers base64) fails the row;
//   error   → failed with RunPod's / the worker's reason;
//   running → params.progress = the worker's live progress, written ONLY when it changed (a poll every 3 s is not a
//             write every 3 s);
//   no job id 15 min after the insert → failed; still in flight after 90 min → cancelled at RunPod (best-effort) and
//   failed; RunPod unable to answer for 2 h → failed.
// Settle from R2: the worker's last progress POST ("done") can land at RunPod AFTER its result, leaving the job
// IN_PROGRESS (later 404) for good — no webhook. The worker uploads its files BEFORE it answers, so when the job looks
// delivered, RunPod cannot report, or a failure rule is about to fire, rescueFromR2 HEADs the expected files under the
// row's own folder: every graded file there → the same "completed" write (params.settledFrom "r2"). Never on a row
// younger than 60 s, never over a FAILED / CANCELLED / TIMED_OUT job.
// Every write is conditional on status pending/processing, so racing settlers are a clean no-op and a progress write
// never lands on a settled row. Only the write that wins the transition stamps params.settledBy / settledAt. While in
// flight the only params change is .progress, so merging onto the row's params loses nothing.
// No credits: swap runs on the user's own RunPod account (creditCost 0). /status and /cancel are asked on the key the job
// was SUBMITTED on (settleRunpodKey), else the user's active RunPod key; no key → the row stays in flight (the webhook
// settles from its payload and needs no key). Keys and signed URLs are never logged.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwnStorageUrl } from "@/lib/media";
import { R2_PUBLIC } from "@/lib/r2";
import { warmSettledThumbs } from "@/lib/faststart";
import {
  cancelJob,
  fetchStatus,
  mapRunPodStatus,
  readSwapProgress,
  splitJobRef,
  type JobStatus,
  type SwapOutput,
  type SwapProgress,
} from "@/lib/runpod";
import { getActiveProviderKey, getProviderKeyById } from "@/lib/providerKeyStore";
import { readWorkflowParams } from "@/lib/workflows/types";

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
export const TIMEOUT_MS = 90 * 60 * 1000; // a cold worker pulls the 40 GB image (~20 min) + ≤ 900 s of run
const GIVE_UP_MS = 2 * 60 * 60 * 1000; // RunPod cannot answer about the job for this long
const RESCUE_MIN_AGE_MS = 60 * 1000; // no R2 rescue on a younger row
const RESCUE_MIN_BYTES = 100_000; // a real graded PNG is MBs; less = not a delivered image
const HEAD_TIMEOUT_MS = 10_000;
const HEAD_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
/** The save nodes of the graph (src/lib/swap/qwen21_bfs.json, by filename_prefix), as the worker
 *  reports them in `outputs` — used when a row is completed from R2 (no worker answer to read). */
export const SWAP_SAVE_NODES = { output: "683", raw: "461" } as const;
export const KREA2_SAVE_NODES = { final: "31", raw: "13" } as const;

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

/** THE "completed" write (the worker's answer, or its files read back from R2): image_urls, the
 *  settle stamp + `extra`, progress dropped; conditional on the row still being in flight. */
async function complete(admin: SupabaseClient, row: SwapSettleRow, source: SwapSettleSource, images: string[], extra: Obj): Promise<"completed"> {
  const at = new Date().toISOString();
  const { error } = await admin
    .from("generations")
    .update({
      status: "completed",
      image_urls: images,
      completed_at: at,
      error: null,
      params: settledParams(row, source, at, extra),
    })
    .eq("id", row.id)
    .in("status", ["pending", "processing"]);
  if (error) throw new Error(`swap settle update: ${error.message}`);
  warmSettledThumbs(images);
  return "completed";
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

/** The worker has delivered: its final progress ("done" is sent after the upload). Only the phase —
 *  pct is already 100 from the last sampler step on, while decoding / grading / saving. */
const atDone = (p: SwapProgress | undefined): p is SwapProgress => p?.phase === "done";

/** One HEAD of an expected file on our storage (status 0 = no answer). */
export type SwapHead = { url: string; status: number; bytes: number; type: string; ok: boolean };

/** The files a swap row's worker writes, on OUR storage: graded output_0…n−1, raw raw_0…n−1 —
 *  only under the row's own folder (…/swaps/<row id>); null when the row has no such folder or
 *  no batch. */
export function swapR2Files(row: Pick<SwapSettleRow, "id" | "r2_prefix" | "params">): { graded: string[]; raw: string[]; krea2?: boolean } | null {
  const prefix = row.r2_prefix ?? "";
  const swap = isObj(row.params) && isObj(row.params.swap) ? row.params.swap : {};
  const isKrea2 = isObj(row.params) && isObj(row.params.krea2);
  const batch = swap.batch;
  const okFolder = isKrea2
    ? (prefix.endsWith(`/krea2/${row.id}`) || prefix.endsWith(`/${row.id}`))
    : (prefix.endsWith(`/swaps/${row.id}`) || prefix.endsWith(`/${row.id}`));
  if (!okFolder || prefix.includes("..") || prefix.startsWith("/")) return null;
  if (typeof batch !== "number" || !Number.isInteger(batch) || batch < 1 || batch > 16) return null;
  const base = `${R2_PUBLIC()}/${prefix}`;
  const at = (name: string) => Array.from({ length: batch }, (_, k) => `${base}/${name}_${k}.png`);
  const graded = at(isKrea2 ? "final" : "output");
  const raw = at("raw");
  return [...graded, ...raw].every((u) => isOwnStorageUrl(u)) ? { graded, raw, ...(isKrea2 ? { krea2: true } : {}) } : null;
}

async function headFile(url: string): Promise<SwapHead> {
  try {
    const res = await fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": HEAD_UA },
      cache: "no-store",
      signal: AbortSignal.timeout(HEAD_TIMEOUT_MS),
    });
    const bytes = Number(res.headers.get("content-length")) || 0;
    const type = (res.headers.get("content-type") ?? "").toLowerCase();
    return { url, status: res.status, bytes, type, ok: res.status === 200 && bytes > RESCUE_MIN_BYTES && type.startsWith("image/png") };
  } catch {
    return { url, status: 0, bytes: 0, type: "", ok: false };
  }
}

/** PURE: the HEAD answers → what a rescue stores, or null (a graded file is missing). Every graded
 *  file is required; the raw ones only all together (graded and raw stay paired), else none. The
 *  worker's order: graded 0…n−1, then raw 0…n−1. */
export function swapR2Plan(graded: SwapHead[], raw: SwapHead[], krea2 = false): { images: string[]; outputs: SwapOutput[] } | null {
  if (!graded.length || !graded.every((h) => h.ok)) return null;
  const withRaw = raw.length === graded.length && raw.every((h) => h.ok);
  const gradedNode = krea2 ? KREA2_SAVE_NODES.final : SWAP_SAVE_NODES.output;
  const gradedPrefix = krea2 ? "final" : "output";
  const rawNode = krea2 ? KREA2_SAVE_NODES.raw : SWAP_SAVE_NODES.raw;
  const outputs: SwapOutput[] = [
    ...graded.map((h) => ({ node: gradedNode, prefix: gradedPrefix, url: h.url })),
    ...(withRaw ? raw.map((h) => ({ node: rawNode, prefix: "raw", url: h.url })) : []),
  ];
  return { images: outputs.map((o) => o.url), outputs };
}

/** HEAD every expected file (all at once) → the plan (null = not all delivered) + the answers.
 *  No writes — the dry-run half of rescueFromR2. */
export async function checkSwapR2(row: Pick<SwapSettleRow, "id" | "r2_prefix" | "params">): Promise<{ plan: ReturnType<typeof swapR2Plan>; heads: SwapHead[] }> {
  const files = swapR2Files(row);
  if (!files) return { plan: null, heads: [] };
  const heads = await Promise.all([...files.graded, ...files.raw].map(headFile));
  const n = files.graded.length;
  return { plan: swapR2Plan(heads.slice(0, n), heads.slice(n), !!files.krea2), heads };
}

/** Settle from R2: the worker's files are all on our storage → the "completed" write (as done,
 *  + params.settledFrom "r2", gpuSeconds = the last known progress.elapsed). null = not (yet)
 *  delivered, or the row is too young: the caller's rules go on. */
async function rescueFromR2(
  admin: SupabaseClient,
  row: SwapSettleRow,
  source: SwapSettleSource,
  age: number,
  progress: SwapProgress | undefined,
): Promise<"completed" | null> {
  if (age < RESCUE_MIN_AGE_MS) return null;
  const { plan } = await checkSwapR2(row);
  if (!plan) return null;
  const extra: Obj = { swapOutputs: plan.outputs, settledFrom: "r2" };
  // the worker's own clock at "done" (≈ its `seconds`); an earlier progress would under-count
  if (atDone(progress) && progress.elapsed > 0) extra.gpuSeconds = progress.elapsed;
  console.info(`swap settle ${row.id}: completed from R2 (${plan.images.length} files)`);
  return complete(admin, row, source, plan.images, extra);
}

/** The key to ask RunPod about a row's job on: the key it was SUBMITTED on (params.providerKey.id) while that key still
 *  exists — another account cannot see the job; else the user's active RunPod key; else null (the row stays in flight).
 *  When `keyCache` is passed (status poll / reconcile sweeps), keys are looked up and decrypted once per (user, keyId). */
export async function settleRunpodKey(
  admin: SupabaseClient,
  row: Pick<SwapSettleRow, "user_id" | "params">,
  keyCache?: Map<string, Promise<string | null>>,
): Promise<string | null> {
  const snap = paramsOf(row as SwapSettleRow).providerKey;
  const id = isObj(snap) && snap.provider === "runpod" && typeof snap.id === "string" ? snap.id : null;
  const cacheKey = `${row.user_id}\0${id ?? ""}`;
  if (keyCache) {
    const hit = keyCache.get(cacheKey);
    if (hit) return hit;
  }
  const load = (async () => {
    if (id) {
      const own = await getProviderKeyById(admin, row.user_id, "runpod", id);
      if (own) return own;
    }
    return (await getActiveProviderKey(admin, row.user_id, "runpod"))?.key ?? null;
  })();
  if (keyCache) keyCache.set(cacheKey, load);
  return load;
}

/** Settle one swap row (see the header). `payload` = what the webhook carries (RunPod's /status
 *  shape); without it RunPod's /status is asked. `opts.source` = who is settling
 *  (params.settledBy on the terminal write). Throws only when a database write fails (the
 *  webhook answers 5xx so RunPod retries; reconcile and the poll count it as skipped). */
async function settleSwapRow(
  admin: SupabaseClient,
  row: SwapSettleRow,
  payload: unknown | undefined,
  opts: { source: SwapSettleSource; keyCache?: Map<string, Promise<string | null>> },
): Promise<SwapSettleResult> {
  const { source } = opts;
  if (row.status === "completed" || row.status === "failed") return row.status;
  const age = Date.now() - Date.parse(row.created_at);
  const ref = row.provider_job_id ?? "";
  const job = splitJobRef(ref);
  // the row's own last progress (a poll wrote it) — "done" there = the worker had delivered
  const stored = readSwapProgress(paramsOf(row).progress);
  if (!job) {
    // inserted, but the function died before RunPod gave a job id (or before it was stamped)
    if (age > ORPHAN_MS) {
      const rescued = await rescueFromR2(admin, row, source, age, stored);
      return rescued ?? fail(admin, row, source, "The server stopped before the swap reached RunPod. Press Generate again.");
    }
    return "inflight";
  }

  let st: JobStatus;
  // the key the job runs on — asked for only when RunPod must be asked (a webhook payload needs none)
  let key: string | null = null;
  if (payload !== undefined) {
    st = mapRunPodStatus(payload);
  } else {
    key = await settleRunpodKey(admin, row, opts.keyCache);
    if (!key) return "inflight"; // no key to ask with: a re-saved key resumes it, the webhook settles it meanwhile
    try {
      st = await fetchStatus(key, ref);
    } catch (e) {
      // RunPod could not answer (network, 5xx, a job it no longer knows): the next tick asks again
      const why = e instanceof Error ? e.message : String(e);
      console.error(`swap settle ${row.id}: RunPod status failed: ${why}`);
      // a job RunPod no longer knows (404) may have delivered: its files decide
      const rescued = await rescueFromR2(admin, row, source, age, stored);
      if (rescued) return rescued;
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
      const extra: Obj = { swapOutputs: st.outputs };
      if (typeof st.seconds === "number" && st.seconds > 0) extra.gpuSeconds = st.seconds;
      return complete(admin, row, source, st.images, extra);
    }
    case "error":
      return fail(admin, row, source, st.error);
    case "queued":
    case "generating": {
      // delivered but stuck in flight (the worker's late "done" POST), or about to time out: the
      // files on R2 decide first
      if (atDone(st.progress) || atDone(stored) || age > TIMEOUT_MS) {
        const rescued = await rescueFromR2(admin, row, source, age, atDone(st.progress) ? st.progress : stored);
        if (rescued) return rescued;
      }
      if (age > TIMEOUT_MS) {
        key ??= await settleRunpodKey(admin, row, opts.keyCache);
        const cancelled = key ? await cancelJob(key, ref) : false;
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

/** settleSwapRow + the workflow hook (docs/WORKFLOWS.md): a workflow step's row settled HERE → its step, its run. */
export async function settleSwapGeneration(
  admin: SupabaseClient,
  row: SwapSettleRow,
  payload: unknown | undefined,
  opts: { source: SwapSettleSource; keyCache?: Map<string, Promise<string | null>> },
): Promise<SwapSettleResult> {
  const out = await settleSwapRow(admin, row, payload, opts);
  if (out === "inflight" || row.status === out || !readWorkflowParams(row.params)) return out;
  await import("@/lib/workflows/settleHook").then((h) => h.afterSettle(admin, row, out, { kind: "swap", source: opts.source })).catch((e) => console.error(`swap settle ${row.id}: workflow hook:`, e));
  return out;
}

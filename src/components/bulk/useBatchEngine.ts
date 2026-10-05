"use client";

// React face of the batch engine: subscribes a screen to its EngineCore and
// owns everything with component lifecycle — the Realtime channel, the 6s
// reconcile fallback poll, the 3s swap status poll (photos batches, while a row
// runs), the 1s elapsed tick, the settle→done PATCH, and auto-resume (the legacy
// "Resume" button made automatic: once per mount, never on cancelled/done —
// after that, retries are the explicit chip). Upscale batches (docs/BULK_UPSCALE.md)
// settle through the same Realtime channel + 6s reconcile as Wan (their rows are
// Atlas rows) — no extra poll. So do Bulk › Carousels batches (docs/BULK_CAROUSELS.md: every slide row
// is an Atlas row carrying batch_id), whose photos are counted from their slide rows (itemState).

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";
import { useCredits } from "@/lib/useCredits";
import { isCarouselBatch, isSwapBatch, isUpscaleBatch, isVideoBatch, isWanBatch } from "@/lib/bulkKind";
import { readPlan, slideCount } from "@/lib/carousel/types";
import { UPSCALE_USD_PER_SECOND } from "@/lib/pricing";
import {
  FALLBACK_MS,
  SWAP_POLL_MS,
  getEngine,
  type EngineSnap,
  type GenRow,
} from "@/components/bulk/batchEngineCore";
import {
  batchCost,
  batchCounts,
  batchTiming,
  groupBySource,
  isSettled,
  itemState,
  type Counts,
  type CostInfo,
  type SourceGroup,
  type Timing,
} from "@/components/bulk/bulkDerive";

export type BatchEngine = EngineSnap & {
  batchId: string;
  groups: SourceGroup[];
  counts: Counts;
  timing: Timing;
  /** Wan batches: 0 credits, plus atlasUsd (the user's Atlas key) and analysisUsd (Gemini, app);
   *  photos batches: 0 credits, plus swapUsd = swapGpuUsd (RunPod) + swapPromptUsd (Gemini), app;
   *  upscale batches: 0 credits, plus upscaleUsd (Σ seconds × $0.003, the user's Atlas key);
   *  carousels batches: 0 credits, plus carouselUsd = carouselAtlasUsd (the key) + carouselReadUsd (app) */
  costInfo: CostInfo;
  settled: boolean;
  /** ticks once per second while the batch is active — drives elapsed clocks */
  now: number;
  /** the mount's hydrate has landed and auto-resume has made its call (started the loop or not) —
   *  before that an idle loop is not yet "paused" (WanMonitor's tab note, 2026-09-26) */
  hydrated: boolean;
  /** Resume (what auto-resume runs too): whatever is missing — a Wan batch's failed analyses
   *  included, never a Wan clip whose latest generation failed */
  runLoop: () => Promise<void>;
  /** "Retry n failed": runLoop + re-sends the Wan clips / photos / upscale clips whose latest
   *  generation failed (each a new paid job — for Wan and upscale on the user's Atlas key) */
  retryLoop: () => Promise<void>;
  cancel: () => Promise<void>;
  downloadZip: () => Promise<void>;
  /** Bulk › Carousels: ↺ Retry ONE declined / failed slide (POST /api/carousel/retry) */
  retrySlide: (generationId: string) => Promise<{ ok: true } | { ok: false; error: string }>;
};

export function useBatchEngine(batchId: string): BatchEngine {
  const core = useMemo(() => getEngine(batchId), [batchId]);
  const snap = useSyncExternalStore(core.subscribe, core.getSnapshot, core.getSnapshot);
  const { credits, cost } = useCredits();
  const autoStarted = useRef(false);
  // the batch whose hydrate + auto-resume decision has run in this mount (keyed: a new batchId is
  // not hydrated yet)
  const [hydratedId, setHydratedId] = useState<string | null>(null);

  // Hydrate + Realtime mirror (legacy shape: unique channel name, user filter,
  // batch guard, failed→credits-changed so the header balance follows refunds).
  // The channel plumbing lives in useUserRowsChannel (2026-09-26); batchId in
  // the name re-subscribes on a new batch, as the old [batchId, core] deps did
  // (core is memoised on batchId).
  useUserRowsChannel<GenRow>(
    "generations",
    `bulk-batch-${batchId}`,
    (row) => {
      if (row.batch_id !== batchId) return;
      core.mergeGen(row);
      if (row.status === "failed") window.dispatchEvent(new Event("credits-changed"));
    },
    async ({ cancelled }) => {
      const ok = await core.hydrate();
      if (cancelled() || !ok) return;
      try {
        localStorage.setItem("rs.lastBatchId", batchId);
      } catch {}

      // Auto-resume: reopening a mid-flight batch continues it without a
      // click. Guards mirror the legacy Resume conditions exactly. An image
      // batch never auto-resumes — it opens read-only (the image pipeline was
      // removed 2026-09-26; an old SKY batch's run only posts its notice). A
      // photos (swap) batch does, like a Wan one, and so does an upscale batch.
      const s = core.getSnapshot();
      if (
        !autoStarted.current &&
        s.batch &&
        (isVideoBatch(s.batch.params) || isSwapBatch(s.batch.params) || isUpscaleBatch(s.batch.params) || isCarouselBatch(s.batch.params)) &&
        (s.batch.status === "preparing" || s.batch.status === "running") &&
        s.items.length > 0 &&
        s.items.some((it) => !isSettled(itemState(it, s.gens, {}))) &&
        !s.running
      ) {
        autoStarted.current = true;
        core.runLoop();
      }
      setHydratedId(batchId);
    },
  );

  // Slow fallback while anything is non-terminal — the only resolver in local
  // dev (no reachable webhook) and the safety net for dropped Realtime.
  useEffect(() => {
    const t = setInterval(() => {
      if (!core.hasActive()) return;
      core.reconcile();
    }, FALLBACK_MS);
    return () => clearInterval(t);
  }, [core]);

  // Photos batches: GET /api/swap/status every 3 s while any of the batch's swap rows runs — it
  // settles them against RunPod and carries the worker's live progress (core.pollSwap).
  const swapBatch = isSwapBatch(snap.batch?.params);
  useEffect(() => {
    if (!swapBatch) return;
    const t = setInterval(() => {
      if (!core.hasLiveSwap()) return;
      core.pollSwap();
    }, SWAP_POLL_MS);
    return () => clearInterval(t);
  }, [core, swapBatch]);

  // Settle → flip the batch to done (core holds the once-guard).
  useEffect(() => {
    core.maybeMarkDone();
  }, [core, snap.items, snap.gens, snap.running, snap.batch]);

  // 1s tick while active so elapsed timers/ETA re-derive.
  const active = snap.items.length > 0 && core.hasActive();
  const now = useTick(active);

  // video batches (old SKY pairs, Wan clips), photos batches and upscale batches: one row per ITEM,
  // never merged by url (the same photo staged twice is two swaps)
  const upscaleBatch = isUpscaleBatch(snap.batch?.params);
  const carouselBatch = isCarouselBatch(snap.batch?.params);
  const perItem = isVideoBatch(snap.batch?.params) || swapBatch || upscaleBatch || carouselBatch;
  const wan = isWanBatch(snap.batch?.params);
  const swapSteps = snap.batch?.params?.steps;
  const swapImages = snap.batch?.params?.batch;
  const upscaleRate = snap.batch?.params?.usdPerSecond;
  const carouselPlan = readPlan(snap.batch?.params?.plan);
  const carouselSlides = carouselPlan ? slideCount(carouselPlan) : 8;
  const groups = useMemo(
    () => groupBySource(snap.items, snap.gens, snap.transient, perItem),
    [snap.items, snap.gens, snap.transient, perItem],
  );
  const counts = useMemo(
    () => batchCounts(snap.items, snap.gens, snap.transient),
    [snap.items, snap.gens, snap.transient],
  );
  const timing = useMemo(
    () => batchTiming(snap.batch, snap.items, snap.gens, counts, now),
    [snap.batch, snap.items, snap.gens, counts, now],
  );
  const costInfo = useMemo(
    () =>
      batchCost(
        snap.items,
        snap.gens,
        counts,
        // video batches snapshot their unit at create — never project them at
        // the 100-cr image unit before the first gen row lands
        snap.batch?.params?.costPerItem ?? cost,
        credits,
        snap.batch?.status === "cancelled",
        wan, // no credits: the Atlas estimate and Gemini's analysis in dollars
        // photos: no credits — RunPod's GPU seconds (else the estimate) and Gemini's prompts
        swapBatch ? { steps: swapSteps ?? 80, batch: swapImages ?? 1 } : null,
        // upscale: no credits — seconds × the batch's rate on the user's Atlas key
        upscaleBatch ? { usdPerSecond: upscaleRate ?? UPSCALE_USD_PER_SECOND } : null,
        // carousels: no credits — $0.028 a slide on the user's Atlas key + the readings (app)
        carouselBatch ? { slides: carouselSlides } : null,
      ),
    [snap.items, snap.gens, counts, cost, credits, snap.batch?.status, snap.batch?.params, wan, swapBatch, swapSteps, swapImages, upscaleBatch, upscaleRate, carouselBatch, carouselSlides],
  );

  // The user's intent, explicit: Resume = the plain run (what auto-resume above runs), Retry = the
  // paid path. Wrapped so a click event can never reach runLoop as its options.
  const runLoop = useCallback(() => core.runLoop(), [core]);
  const retryLoop = useCallback(() => core.runLoop({ retry: true }), [core]);

  return {
    ...snap,
    batchId,
    groups,
    counts,
    timing,
    costInfo,
    settled: counts.total > 0 && counts.done + counts.failed === counts.total,
    now,
    hydrated: hydratedId === batchId,
    runLoop,
    retryLoop,
    cancel: core.cancel,
    downloadZip: core.downloadZip,
    retrySlide: core.retrySlide,
  };
}

// re-render clock: a coarse "now" that only ticks while the batch is active
// (≤1s stale on activation; derivations clamp negatives)
function useTick(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

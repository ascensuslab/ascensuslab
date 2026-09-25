"use client";

// React face of the batch engine: subscribes a screen to its EngineCore and
// owns everything with component lifecycle — the Realtime channel, the 6s
// reconcile fallback poll, the 1s elapsed tick, the settle→done PATCH, and
// auto-resume (the legacy "Resume" button made automatic: once per mount,
// never on cancelled/done — after that, retries are the explicit chip).

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { useCredits } from "@/lib/useCredits";
import { useDevMode } from "@/lib/useDevMode";
import { isVideoBatch, isWanBatch } from "@/lib/bulkKind";
import {
  FALLBACK_MS,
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
  /** Wan batches: 0 credits, plus atlasUsd (the user's Atlas key) and analysisUsd (Gemini, app) */
  costInfo: CostInfo;
  settled: boolean;
  /** ticks once per second while the batch is active — drives elapsed clocks */
  now: number;
  /** Resume (what auto-resume runs too): whatever is missing — a Wan batch's failed analyses
   *  included, never a Wan clip whose latest generation failed */
  runLoop: () => Promise<void>;
  /** "Retry n failed": runLoop + re-sends the Wan clips whose latest generation failed (each a new
   *  paid prediction on the user's Atlas key); for image batches the same as runLoop */
  retryLoop: () => Promise<void>;
  cancel: () => Promise<void>;
  downloadZip: () => Promise<void>;
};

export function useBatchEngine(batchId: string): BatchEngine {
  const core = useMemo(() => getEngine(batchId), [batchId]);
  const snap = useSyncExternalStore(core.subscribe, core.getSnapshot, core.getSnapshot);
  const { credits, cost } = useCredits();
  const autoStarted = useRef(false);
  // Dev mode (2026-09-25c): an image batch never auto-resumes without it — it
  // opens read-only (the server refuses its caption / generate calls). A ref,
  // so the flag doesn't re-run the Realtime effect below.
  const { images } = useDevMode();
  const imagesRef = useRef(images);
  useEffect(() => {
    imagesRef.current = images;
  }, [images]);

  // Hydrate + Realtime mirror (legacy shape: unique channel name, user filter,
  // batch guard, failed→credits-changed so the header balance follows refunds).
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      channel = supabase
        .channel(`bulk-batch-${batchId}-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "generations", filter: `user_id=eq.${user.id}` },
          (payload) => {
            const row = payload.new as GenRow;
            if (!row?.id || row.batch_id !== batchId) return;
            core.mergeGen(row);
            if (row.status === "failed") window.dispatchEvent(new Event("credits-changed"));
          },
        )
        .subscribe();

      const ok = await core.hydrate();
      if (cancelled || !ok) return;
      try {
        localStorage.setItem("rs.lastBatchId", batchId);
      } catch {}

      // Auto-resume: reopening a mid-flight batch continues it without a
      // click. Guards mirror the legacy Resume conditions exactly.
      const s = core.getSnapshot();
      if (
        !autoStarted.current &&
        s.batch &&
        (imagesRef.current || isVideoBatch(s.batch.params)) &&
        (s.batch.status === "preparing" || s.batch.status === "running") &&
        s.items.length > 0 &&
        s.items.some((it) => !isSettled(itemState(it, s.gens, {}))) &&
        !s.running
      ) {
        autoStarted.current = true;
        core.runLoop();
      }
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
  }, [batchId, core]);

  // Slow fallback while anything is non-terminal — the only resolver in local
  // dev (no reachable webhook) and the safety net for dropped Realtime.
  useEffect(() => {
    const t = setInterval(() => {
      if (!core.hasActive()) return;
      core.reconcile();
    }, FALLBACK_MS);
    return () => clearInterval(t);
  }, [core]);

  // Settle → flip the batch to done (core holds the once-guard).
  useEffect(() => {
    core.maybeMarkDone();
  }, [core, snap.items, snap.gens, snap.running, snap.batch]);

  // 1s tick while active so elapsed timers/ETA re-derive.
  const active = snap.items.length > 0 && core.hasActive();
  const now = useTick(active);

  // video batches (old SKY pairs, Wan clips): one row per ITEM, never merged by url
  const perItem = isVideoBatch(snap.batch?.params);
  const wan = isWanBatch(snap.batch?.params);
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
      ),
    [snap.items, snap.gens, counts, cost, credits, snap.batch?.status, snap.batch?.params, wan],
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
    runLoop,
    retryLoop,
    cancel: core.cancel,
    downloadZip: core.downloadZip,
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

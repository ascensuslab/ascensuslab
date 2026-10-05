"use client";

// The live jobs feed — hydrate + Realtime + slow fallback poll, moved as-is
// from StudioWorkspace (the wiring is battle-tested; only the Job model moved
// to src/lib/jobs.ts). One generation = one card, whatever order the
// optimistic submit, Realtime INSERT and reconcile refetch land in.
// Swap cards (Studio › Image, 2026-09-29) also get a 3 s poll of GET /api/swap/status while one
// runs (SWAP_POLL_MS): the route settles / refreshes each row against RunPod and answers its
// status + live progress, merged onto the card (mergeSwapStatus); a row that reached a final
// status is then read again whole (images, params) and merged like a Realtime event — so the card
// is right even when Realtime is late or down. The poll stops when no swap is running.
// stuck-done (2026-09-29): whatever order the Realtime push, the poll, its refetch and the slow
// selects land in, a card its row settled never goes back into flight (mergeRows / isStaleRow), and a
// swap card stuck at the worker's "done" re-reads its row every 6 s (the self-heal, swapHealDue).

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";
import { postClearFailed } from "@/lib/clearFailed";
import {
  FALLBACK_MS,
  HYDRATE_LIMIT,
  ROW_COLUMNS,
  SWAP_POLL_MS,
  isSwapJob,
  mergeRows,
  type GenRow,
  type Job,
} from "@/lib/jobs";
import {
  mergeSwapStatus,
  swapAtDone,
  swapHealDue,
  type SwapHealState,
  type SwapStatusRow,
} from "@/components/studio/studioJobs";

const creditsChanged = () => window.dispatchEvent(new Event("credits-changed"));

/** The swap poll's call gives up after this (the route's maxDuration is 30 s: by then the platform
 *  has answered anyway) — a wait that never ends must not hold every later tick (stuck-done). */
const SWAP_STATUS_TIMEOUT_MS = 35_000;
/** A read of rows by id (the poll's refetch, the self-heal) gives up after this. */
const READ_ROWS_TIMEOUT_MS = 15_000;
/** How often the self-heal looks for cards due (swapHealDue decides; SWAP_HEAL_MS apart per card). */
const SWAP_HEAL_TICK_MS = 1_000;

/** Rows by id, whole (ROW_COLUMNS) — what the swap poll's refetch and the self-heal merge. */
const readRows = (ids: string[]) =>
  createClient()
    .from("generations")
    .select(ROW_COLUMNS)
    .in("id", ids)
    .abortSignal(AbortSignal.timeout(READ_ROWS_TIMEOUT_MS));

export function useJobsFeed() {
  const [jobs, setJobs] = useState<Job[]>([]);

  // Latest jobs, readable from the polling interval without stale closures.
  const jobsRef = useRef<Job[]>([]);
  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  const patch = (id: string, next: Partial<Job>) =>
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, ...next } : j)));

  // Hydrate from the DB + live-update via Realtime. A reload doesn't lose
  // generations, and status flips arrive without polling: the Atlas webhook
  // writes the row server-side and Realtime pushes it here. A reconcile pass
  // on mount rescues anything stuck from missed webhooks.
  // Hydrate first, reconcile after (2026-09-26): the gallery renders from the
  // first select instead of waiting on the sweep (225 ms median, up to 1.2 s);
  // the sweep runs beside it and, once it answers, the same select runs again
  // and merges — so stuck rows still land with their real status.
  // The channel plumbing lives in useUserRowsChannel (2026-09-26); the merge
  // and the mount reads below are this feed's own.
  // Archived rows stay out (phase-ag, 2026-09-26): every select below filters
  // archived_at is null, and a Realtime payload for an archived row is dropped
  // so a settle or edit on one never pops it back in. A payload without the
  // column counts as live.
  // Cleared failed rows stay out too (phase-ah "Clear failed", 2026-09-26): the same filter on
  // dismissed_at in every select, and a Realtime payload for a dismissed row takes the card OUT
  // (a clear from another tab or the character page lands here without a reload). History,
  // Costs and the batch monitor keep showing them — this feed is "recent work", not the record.
  useUserRowsChannel<GenRow>(
    "generations",
    "generations-feed",
    (row) => {
      if (row.archived_at) return;
      if (row.dismissed_at) {
        setJobs((prev) => (prev.some((j) => j.dbId === row.id) ? prev.filter((j) => j.dbId !== row.id) : prev));
        return;
      }
      setJobs((prev) => mergeRows(prev, [row]));
      if (row.status === "failed") creditsChanged(); // refund landed server-side
    },
    async ({ supabase, cancelled }) => {
      const hydrate = async () => {
        const { data: rows } = await supabase
          .from("generations")
          .select(ROW_COLUMNS)
          .is("archived_at", null)
          .is("dismissed_at", null)
          .order("created_at", { ascending: false })
          .limit(HYDRATE_LIMIT);
        if (!cancelled() && rows) setJobs((prev) => mergeRows(prev, rows as GenRow[]));
      };
      // The sweep starts now but nothing waits on it for the first render.
      const swept = fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      await hydrate();
      await swept;
      if (cancelled()) return;
      // Always re-select, even when the sweep reports nothing changed
      // (2026-09-26): this read stands where the old single select stood —
      // after the sweep, by which time the Realtime channel has usually joined —
      // so a webhook write landing before the join still shows. It runs after
      // the first select resolved, so an older snapshot never lands last.
      await hydrate();
    },
  );

  // Kind-aware backfill: the Video gallery must not depend on the kind mix of
  // the last HYDRATE_LIMIT rows — the first ask for a kind fetches the last
  // HYDRATE_LIMIT rows OF THAT KIND and merges them in. mode='video' is stamped
  // on every video row (studio + bulk); images = everything else, NULL-safe.
  // The Studio asks for "video" and "swap" (the Image tab's results, mode='swap',
  // 2026-09-29), "upscale", and "carousel" (the slides, mode='carousel', 2026-10-04 —
  // one row per slide); the "images" kind stays harmless.
  const hydratedKinds = useRef<Set<string>>(new Set());
  const hydrateFilter = useCallback((f: string) => {
    if (f !== "video" && f !== "images" && f !== "swap" && f !== "upscale" && f !== "carousel") return;
    if (hydratedKinds.current.has(f)) return;
    hydratedKinds.current.add(f);
    (async () => {
      const supabase = createClient();
      const base = supabase
        .from("generations")
        .select(ROW_COLUMNS)
        .is("archived_at", null)
        .is("dismissed_at", null)
        .order("created_at", { ascending: false })
        .limit(HYDRATE_LIMIT);
      const { data: rows } =
        f === "video" ? await base.in("mode", ["video", "upscale"]) : f === "swap" || f === "upscale" || f === "carousel" ? await base.eq("mode", f) : await base.or("mode.is.null,mode.neq.video");
      if (rows?.length) setJobs((prev) => mergeRows(prev, rows as GenRow[]));
    })();
  }, []);

  // Slow fallback while anything is active — covers local dev (no reachable
  // webhook) and dropped Realtime connections.
  useEffect(() => {
    const t = setInterval(async () => {
      const active = jobsRef.current.some(
        (j) => j.status === "submitting" || j.status === "queued" || j.status === "generating",
      );
      if (!active) return;
      await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      const supabase = createClient();
      const { data: rows } = await supabase
        .from("generations")
        .select(ROW_COLUMNS)
        .is("archived_at", null)
        .is("dismissed_at", null)
        .order("created_at", { ascending: false })
        .limit(HYDRATE_LIMIT);
      if (rows) setJobs((prev) => mergeRows(prev, rows as GenRow[]));
    }, FALLBACK_MS);
    return () => clearInterval(t);
  }, []);

  // Swap cards: GET /api/swap/status every 3 s while one runs (see the header). A card counts once
  // it has a row id (the optimistic card has one from the click: the row goes in under it within
  // a second, and an id the server does not know yet is simply left out of the answer). ≤ 20 ids a
  // call (the route's cap), the newest first. One call at a time; a failed call waits for the next.
  // stuck-done (2026-09-29): an answer that landed always merges, even after this effect was torn
  // down — a card already final ignores the poll (mergeSwapStatus) and a row read never moves a
  // settled card back (mergeRows / isStaleRow) — and neither wait can hold the next tick forever.
  const swapRunning = jobs.some(
    (j) => isSwapJob(j) && !!j.dbId && (j.status === "submitting" || j.status === "queued" || j.status === "generating"),
  );
  useEffect(() => {
    if (!swapRunning) return;
    let busy = false;
    const tick = async () => {
      if (busy) return;
      const ids = jobsRef.current
        .filter((j) => isSwapJob(j) && !!j.dbId && (j.status === "submitting" || j.status === "queued" || j.status === "generating"))
        .map((j) => j.dbId as string)
        .slice(0, 20);
      if (!ids.length) return;
      busy = true;
      try {
        const res = await fetch(`/api/swap/status?ids=${ids.join(",")}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(SWAP_STATUS_TIMEOUT_MS),
        });
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as { rows?: SwapStatusRow[] } | null;
        const rows = Array.isArray(body?.rows) ? body.rows : [];
        if (!rows.length) return;
        setJobs((prev) => mergeSwapStatus(prev, rows).jobs);
        const settled = rows.filter((r) => r.status === "completed" || r.status === "failed").map((r) => r.id);
        if (!settled.length) return;
        const { data } = await readRows(settled);
        if (data?.length) setJobs((prev) => mergeRows(prev, data as GenRow[]));
      } catch {
        // offline / a platform error page / a wait that ran out: the next tick asks again
      } finally {
        busy = false;
      }
    };
    const t = setInterval(tick, SWAP_POLL_MS);
    return () => clearInterval(t);
  }, [swapRunning]);

  // The self-heal (stuck-done, 2026-09-29): a swap card at the worker's "done" (or pct 100) for more
  // than 6 s reads its row again by id, every 6 s until the row settles (swapHealDue). The settle
  // normally comes within a second of "done" — Realtime, or the poll's refetch; this read needs
  // neither of them alive. A row still in flight simply lands as it is (the card stays), so a job
  // RunPod never finishes keeps its pending card, as its row says.
  const swapAtDoneSeen = jobs.some((j) => !!j.dbId && swapAtDone(j));
  useEffect(() => {
    if (!swapAtDoneSeen) return;
    let state: SwapHealState = { since: {}, asked: {} };
    let busy = false;
    const t = setInterval(async () => {
      if (busy) return;
      const r = swapHealDue(jobsRef.current, state, Date.now());
      state = r.state;
      if (!r.due.length) return;
      busy = true;
      try {
        const { data } = await readRows(r.due);
        if (data?.length) setJobs((prev) => mergeRows(prev, data as GenRow[]));
      } catch {
        // the next due read asks again
      } finally {
        busy = false;
      }
    }, SWAP_HEAL_TICK_MS);
    return () => clearInterval(t);
  }, [swapAtDoneSeen]);

  // "Clear failed" (phase-ah, 2026-09-26): the route stamps dismissed_at on every failed row of
  // the user and answers their ids; those cards leave the feed now, without a reload.
  const clearFailed = useCallback(async (): Promise<number> => {
    const { cleared, ids } = await postClearFailed();
    const gone = new Set(ids);
    setJobs((prev) => prev.filter((j) => !(j.dbId && gone.has(j.dbId))));
    return cleared;
  }, []);

  return { jobs, setJobs, patch, hydrateFilter, clearFailed };
}

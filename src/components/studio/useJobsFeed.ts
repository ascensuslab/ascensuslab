"use client";

// The live jobs feed — hydrate + Realtime + slow fallback poll, moved as-is
// from StudioWorkspace (the wiring is battle-tested; only the Job model moved
// to src/lib/jobs.ts). One generation = one card, whatever order the
// optimistic submit, Realtime INSERT and reconcile refetch land in.

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";
import { postClearFailed } from "@/lib/clearFailed";
import {
  FALLBACK_MS,
  HYDRATE_LIMIT,
  ROW_COLUMNS,
  mergeRows,
  type GenRow,
  type Job,
} from "@/lib/jobs";

const creditsChanged = () => window.dispatchEvent(new Event("credits-changed"));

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
  // The Studio asks for "video" only since the image tabs went (2026-09-26);
  // the "images" kind stays harmless.
  const hydratedKinds = useRef<Set<string>>(new Set());
  const hydrateFilter = useCallback((f: string) => {
    if (f !== "video" && f !== "images") return;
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
        f === "video" ? await base.eq("mode", "video") : await base.or("mode.is.null,mode.neq.video");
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

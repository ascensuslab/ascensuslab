"use client";

// The live jobs feed — hydrate + Realtime + slow fallback poll, moved as-is
// from StudioWorkspace (the wiring is battle-tested; only the Job model moved
// to src/lib/jobs.ts). One generation = one card, whatever order the
// optimistic submit, Realtime INSERT and reconcile refetch land in.

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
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
  // generations, and status flips arrive without polling: the RunPod webhook
  // writes the row server-side and Realtime pushes it here. A reconcile pass
  // on mount rescues anything stuck from missed webhooks.
  // Hydrate first, reconcile after (2026-09-26): the gallery renders from the
  // first select instead of waiting on the sweep (225 ms median, up to 1.2 s);
  // the sweep runs beside it and, once it answers, the same select runs again
  // and merges — so stuck rows still land with their real status.
  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      // Unique per mount — the singleton client would otherwise reuse a
      // subscribed channel across StrictMode remounts and throw.
      channel = supabase
        .channel(`generations-feed-${crypto.randomUUID()}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "generations",
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            const row = payload.new as GenRow;
            if (!row?.id) return;
            setJobs((prev) => mergeRows(prev, [row]));
            if (row.status === "failed") creditsChanged(); // refund landed server-side
          },
        )
        .subscribe();

      const hydrate = async () => {
        const { data: rows } = await supabase
          .from("generations")
          .select(ROW_COLUMNS)
          .order("created_at", { ascending: false })
          .limit(HYDRATE_LIMIT);
        if (!cancelled && rows) setJobs((prev) => mergeRows(prev, rows as GenRow[]));
      };
      // The sweep starts now but nothing waits on it for the first render.
      const swept = fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      await hydrate();
      await swept;
      if (cancelled) return;
      // Always re-select, even when the sweep reports nothing changed
      // (2026-09-26): this read stands where the old single select stood —
      // after the sweep, by which time the Realtime channel has usually joined —
      // so a webhook write landing before the join still shows. It runs after
      // the first select resolved, so an older snapshot never lands last.
      await hydrate();
    })();

    return () => {
      cancelled = true;
      if (channel) supabase.removeChannel(channel);
    };
     
  }, []);

  // Filter-aware backfill: the Video/Images tabs must not depend on the kind
  // mix of the last HYDRATE_LIMIT rows — the first switch to a kind fetches
  // the last HYDRATE_LIMIT rows OF THAT KIND and merges them in. mode='video'
  // is stamped on every video row (studio + bulk); images = everything else,
  // NULL-safe. matchesFilter still decides what renders, so query slop (e.g.
  // ancient prefix-era video rows in the images fetch) is harmless.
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
        .order("created_at", { ascending: false })
        .limit(HYDRATE_LIMIT);
      if (rows) setJobs((prev) => mergeRows(prev, rows as GenRow[]));
    }, FALLBACK_MS);
    return () => clearInterval(t);
  }, []);

  return { jobs, setJobs, patch, hydrateFilter };
}

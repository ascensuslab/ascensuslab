"use client";

// The Playground's runs (moved from components/models/ in slice U4, 2026-10-12; first built 2026-10-07, docs/MODELS.md §5
// "As built — F"): every model run of the user's (generations rows
// of mode "model" — the page's and the agent's alike), newest 60, live. The page filters them to the picked model.
// The feed's pattern (feed/useJobsFeed): one Realtime channel on the user's own rows (useUserRowsChannel), the rows
// merged as Jobs (jobs.ts mergeRows — a row heard without its params keeps the card's; a settled card never goes back
// into flight), archived rows dropped. The first select goes through the client cache (clientCache — a revisit paints
// the last answer at once and reads behind it); after it, the reconcile sweep runs beside the page (never before the
// first paint — docs/INSTANT.md rule 7) and the select runs again. While a run works, the slow fallback (FALLBACK_MS)
// sweeps and re-selects — local dev has no webhook, and a dropped Realtime connection heals.
// The page's own run: `addLocal` puts its card in at the click, `patch` moves it, `drop` takes a refused one out.
// `fetchRun(id)` reads one run (History's Reuse on a run older than the newest 60).
// PV1 (2026-10-30 — docs/MODELS.md "Providers (PV1)"): the page's Run is a one-step WORKFLOW run (POST
// /api/workflows/run-definition): its card's id is the RUN's id and the row the model step makes carries it as
// params.workflow.runId — jobs.ts adoptRunRows lets that row take the card's place (whichever comes first). A run that
// ends without a row (its model step refused before anything was sent) fails its card with the run's words: a second
// channel on the user's workflow_runs, read only for the cards still waiting for their row.

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { cachedFetch, invalidate, peek, subscribe } from "@/lib/clientCache";
import { FALLBACK_MS, ROW_COLUMNS, adoptRunRows, mergeRows, rowToJob, type GenRow, type Job } from "@/lib/jobs";
import { RUN_MODE } from "@/lib/models/types";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";

export const RUNS_LIMIT = 60;
const RUNS_KEY = "models:runs";

async function selectRuns(): Promise<GenRow[]> {
  const { data, error } = await createClient()
    .from("generations")
    .select(ROW_COLUMNS)
    .eq("mode", RUN_MODE)
    .is("archived_at", null)
    .order("created_at", { ascending: false })
    .limit(RUNS_LIMIT);
  if (error) throw new Error(error.message);
  return (data ?? []) as GenRow[];
}

/** one run of the user's by its row id (History's Reuse: /playground?run=<id> → /playground/<model>?run=<id>) — null when it is not theirs or not a run */
export async function fetchRun(id: string): Promise<Job | null> {
  const { data } = await createClient().from("generations").select(ROW_COLUMNS).eq("id", id).eq("mode", RUN_MODE).maybeSingle();
  return data ? rowToJob(data as GenRow) : null;
}

/** the runs, read through the cache (a stale answer comes at once and is read again behind it) */
const readRuns = () => cachedFetch(RUNS_KEY, selectRuns, { ttlMs: 0 });

const working = (j: Job) => j.status === "submitting" || j.status === "queued" || j.status === "generating";

export type ModelRunsApi = {
  /** every run, newest first */
  runs: Job[];
  /** the first select answered (or failed) */
  loaded: boolean;
  addLocal: (j: Job) => void;
  /** move a card; `when` = only while it still holds (the page's "sent" lands only on a card still sending) */
  patch: (id: string, p: Partial<Job>, when?: (j: Job) => boolean) => void;
  drop: (id: string) => void;
};

export function useModelRuns(): ModelRunsApi {
  const [jobs, setJobs] = useState<Job[]>(() => {
    const last = peek<GenRow[]>(RUNS_KEY);
    return last ? adoptRunRows(mergeRows([], last)) : [];
  });
  const [loaded, setLoaded] = useState(() => peek<GenRow[]>(RUNS_KEY) !== undefined);
  const jobsRef = useRef<Job[]>(jobs);
  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);

  const merge = useCallback((rows: GenRow[]) => setJobs((prev) => adoptRunRows(mergeRows(prev, rows))), []);

  // a background re-read of the cache lands here too
  useEffect(() => subscribe(RUNS_KEY, () => {
    const rows = peek<GenRow[]>(RUNS_KEY);
    if (rows) merge(rows);
  }), [merge]);

  useUserRowsChannel<GenRow>(
    "generations",
    "models-runs",
    (row) => {
      if (row.archived_at) {
        setJobs((prev) => (prev.some((j) => j.dbId === row.id) ? prev.filter((j) => j.dbId !== row.id) : prev));
        return;
      }
      // a model run, or an update of one we hold (an UPDATE always carries `mode`; kept for safety)
      if (row.mode !== RUN_MODE && !jobsRef.current.some((j) => j.dbId === row.id)) return;
      merge([row]);
    },
    async ({ cancelled }) => {
      try {
        const rows = await readRuns();
        if (!cancelled()) merge(rows);
      } catch {
        // the sweep's re-read below tries again
      } finally {
        if (!cancelled()) setLoaded(true);
      }
      await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      if (cancelled()) return;
      invalidate(RUNS_KEY);
      const rows = await readRuns().catch(() => null);
      if (rows && !cancelled()) merge(rows);
    },
  );

  // PV1: a run of the page's that ended without its row — the card waiting for it fails in the run's words
  useUserRowsChannel<{ id: string; status: string; error: string | null }>(
    "workflow_runs",
    "models-runs-wf",
    (run) => {
      if (run.status !== "failed" && run.status !== "cancelled") return;
      setJobs((prev) =>
        prev.some((j) => !j.dbId && j.id === run.id && working(j))
          ? prev.map((j) => (!j.dbId && j.id === run.id && working(j) ? { ...j, status: "error" as const, error: run.error ?? "The run failed." } : j))
          : prev,
      );
    },
    () => {},
  );

  // the slow fallback while a run works
  useEffect(() => {
    const t = setInterval(async () => {
      if (!jobsRef.current.some(working)) return;
      await fetch("/api/reconcile", { method: "POST" }).catch(() => {});
      invalidate(RUNS_KEY);
      const rows = await readRuns().catch(() => null);
      if (rows) merge(rows);
    }, FALLBACK_MS);
    return () => clearInterval(t);
  }, [merge]);

  const addLocal = useCallback((j: Job) => setJobs((prev) => adoptRunRows([j, ...prev.filter((x) => x.id !== j.id)])), []);
  const patch = useCallback(
    (id: string, p: Partial<Job>, when?: (j: Job) => boolean) =>
      setJobs((prev) => prev.map((j) => ((j.id === id || j.dbId === id) && (!when || when(j)) ? { ...j, ...p } : j))),
    [],
  );
  const drop = useCallback((id: string) => setJobs((prev) => prev.filter((j) => j.id !== id && j.dbId !== id)), []);

  const runs = [...jobs].sort((a, b) => b.startedAt - a.startedAt);
  return { runs, loaded, addLocal, patch, drop };
}

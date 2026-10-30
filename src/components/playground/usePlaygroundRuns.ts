"use client";

// The Playground's LLM runs (PV1, 2026-10-30 — docs/MODELS.md "Providers (PV1)"): a chat model's Run is a one-step
// WORKFLOW run (POST /api/workflows/run-definition, params { source: "playground", model, provider }), so its tries are the
// user's workflow_runs with params.source "playground" and params.model = this model's id (the newest 60, top-level), each
// with its one llm step (workflow_steps: the answer in outputs.text / json, the call's cost in usd). Live: one Realtime
// channel on each table (the editor's way — useUserRowsChannel); a step's event re-selects that step (a big outputs payload
// may arrive truncated), a run's event merges the run (a run of another model is ignored). While a run works, a slow
// re-read (FALLBACK_MS) heals a dropped connection. The page's own run: `addLocal` puts its card in at the click (id = the
// run's id — the row that lands later IS that run), `drop` takes a refused one out.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { FALLBACK_MS } from "@/lib/jobs";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";
import type { LlmRunRow, LlmStepRow } from "@/components/playground/llmPageView";

export const LLM_RUNS_LIMIT = 60;
const RUN_COLUMNS = "id, status, created_at, finished_at, inputs, error, params";
const STEP_COLUMNS = "run_id, key, status, outputs, usd, error, finished_at";
const live = (r: LlmRunRow) => r.status !== "done" && r.status !== "failed" && r.status !== "cancelled";

async function selectRuns(model: string): Promise<LlmRunRow[]> {
  const { data, error } = await createClient()
    .from("workflow_runs")
    .select(RUN_COLUMNS)
    .eq("params->>source", "playground")
    .eq("params->>model", model)
    .is("parent_run_id", null)
    .order("created_at", { ascending: false })
    .limit(LLM_RUNS_LIMIT);
  if (error) throw new Error(error.message);
  return (data ?? []) as LlmRunRow[];
}
async function selectSteps(runIds: readonly string[]): Promise<LlmStepRow[]> {
  if (!runIds.length) return [];
  const { data, error } = await createClient().from("workflow_steps").select(STEP_COLUMNS).in("run_id", [...runIds]);
  if (error) throw new Error(error.message);
  return (data ?? []) as LlmStepRow[];
}
/** one Playground run of the user's by id (Reuse: /playground/llm/<model>?run=<id>) and its step — null when it is none */
export async function fetchLlmRun(id: string): Promise<{ run: LlmRunRow; step: LlmStepRow | null } | null> {
  const { data } = await createClient().from("workflow_runs").select(RUN_COLUMNS).eq("id", id).maybeSingle();
  const run = data as LlmRunRow | null;
  if (!run || (run.params as { source?: unknown } | null)?.source !== "playground") return null;
  const steps = await selectSteps([run.id]).catch(() => []);
  return { run, step: steps[0] ?? null };
}

export type LlmTry = { run: LlmRunRow; step: LlmStepRow | null };
export type PlaygroundRunsApi = {
  /** this model's runs, newest first, each with its step */
  runs: LlmTry[];
  loaded: boolean;
  /** a run put in by the page (its card at the click; a Reuse's run with its step) */
  addLocal: (run: LlmRunRow, step?: LlmStepRow | null) => void;
  /** read every run and step again (after the POST's answer — a run the route finished has no event to wait for) */
  reread: () => void;
  /** a run's own fields (the POST's answer: its status, a failed step's words) */
  patch: (id: string, p: Partial<LlmRunRow>) => void;
  drop: (id: string) => void;
};

export function usePlaygroundRuns(model: string): PlaygroundRunsApi {
  const [runs, setRuns] = useState<Map<string, LlmRunRow>>(() => new Map());
  const [steps, setSteps] = useState<Map<string, LlmStepRow>>(() => new Map());
  const [loaded, setLoaded] = useState(false);
  const runsRef = useRef(runs);
  useEffect(() => {
    runsRef.current = runs;
  }, [runs]);

  const mergeRuns = useCallback((rows: LlmRunRow[]) => {
    if (!rows.length) return;
    setRuns((prev) => {
      const next = new Map(prev);
      for (const r of rows) next.set(r.id, { ...(prev.get(r.id) ?? {}), ...r, params: r.params ?? prev.get(r.id)?.params ?? null });
      return next;
    });
  }, []);
  const mergeSteps = useCallback((rows: LlmStepRow[]) => {
    if (!rows.length) return;
    setSteps((prev) => {
      const next = new Map(prev);
      for (const s of rows) next.set(s.run_id, s);
      return next;
    });
  }, []);
  const readAll = useCallback(async () => {
    const rows = await selectRuns(model);
    mergeRuns(rows);
    mergeSteps(await selectSteps(rows.map((r) => r.id)));
  }, [model, mergeRuns, mergeSteps]);

  const mine = (row: { id: string; params?: unknown }) => {
    const p = row.params as { source?: unknown; model?: unknown } | null | undefined;
    return p ? p.source === "playground" && p.model === model : runsRef.current.has(row.id);
  };
  useUserRowsChannel<LlmRunRow & { parent_run_id?: string | null }>(
    "workflow_runs",
    "pg-llm-runs",
    (row) => {
      if (row.parent_run_id || !mine(row)) return;
      mergeRuns([row]);
    },
    async ({ cancelled }) => {
      try {
        await readAll();
      } catch {
        // the fallback below reads again
      } finally {
        if (!cancelled()) setLoaded(true);
      }
    },
  );
  useUserRowsChannel<{ id: string; run_id: string }>(
    "workflow_steps",
    "pg-llm-steps",
    (row) => {
      if (!runsRef.current.has(row.run_id)) return;
      // re-select: a step's outputs may come truncated in the event
      void selectSteps([row.run_id]).then(mergeSteps).catch(() => {});
    },
    () => {},
  );

  // the slow fallback while a run works
  useEffect(() => {
    const t = setInterval(() => {
      const open = [...runsRef.current.values()].filter(live).map((r) => r.id);
      if (!open.length) return;
      void readAll().catch(() => {});
    }, FALLBACK_MS);
    return () => clearInterval(t);
  }, [readAll]);

  const addLocal = useCallback((run: LlmRunRow, step?: LlmStepRow | null) => {
    mergeRuns([run]);
    if (step) mergeSteps([step]);
  }, [mergeRuns, mergeSteps]);
  const reread = useCallback(() => void readAll().catch(() => {}), [readAll]);
  const patch = useCallback((id: string, p: Partial<LlmRunRow>) => setRuns((prev) => (prev.has(id) ? new Map(prev).set(id, { ...prev.get(id)!, ...p }) : prev)), []);
  const drop = useCallback((id: string) => setRuns((prev) => {
    if (!prev.has(id)) return prev;
    const next = new Map(prev);
    next.delete(id);
    return next;
  }), []);

  const list = useMemo(
    () => [...runs.values()].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0)).map((run) => ({ run, step: steps.get(run.id) ?? null })),
    [runs, steps],
  );
  return { runs: list, loaded, addLocal, reread, patch, drop };
}

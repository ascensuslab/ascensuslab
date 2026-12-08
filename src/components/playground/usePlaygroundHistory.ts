"use client";

// Every Playground run of the user's, newest first, for the Runs page /playground/runs (RunsPage.tsx). A Playground Run
// is a one-step WORKFLOW run (workflow_runs, params.source "playground", top-level), so the list is those runs — a
// chat model's (provider "openrouter", an answer in text) left out — each with the generation row its model step made
// (generations.params.workflow.runId = the run's id), turned into the model page's Try (modelPageView.tryOf). A run that
// failed before any row is a failed try of its own. Pages of PAGE runs; `more` reads the next one. Read on mount, not
// live: the page is a look back, the model page is where a run is watched.

import { useCallback, useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ROW_COLUMNS, rowToJob, type GenRow } from "@/lib/jobs";
import { readRunParams } from "@/lib/models/types";
import { runShortId } from "@/lib/displayIds";
import { outKindOf, shapeOf, tryOf, type Try } from "@/components/playground/modelPageView";

export const PAGE = 60;

type RunRow = { id: string; status: string; created_at: string; finished_at: string | null; error: string | null; inputs: unknown; params: unknown };
export type PlaygroundRun = {
  /** the workflow run's id — the model page opens it with ?run= */
  runId: string;
  /** the catalog id it ran */
  model: string;
  /** the model's name as the row carries it, else the id's last part */
  name: string;
  t: Try;
  error: string | null;
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** one run + the row its step made (or none) → the page's run. Pure. */
export function playgroundRunOf(run: RunRow, row: GenRow | null): PlaygroundRun | null {
  const p = isObj(run.params) ? run.params : {};
  const model = str(p.model);
  if (!model) return null;
  const job = row ? rowToJob(row) : null;
  const params = job ? readRunParams(job.params) : null;
  const name = params?.name || model.split("/").pop() || model;
  if (job) return { runId: run.id, model, name, t: { ...tryOf(job, "image"), runId: run.id }, error: job.error ?? null };
  // no row: the run is still before its step, or it failed before anything was sent
  const inputs = isObj(run.inputs) ? run.inputs : null;
  const state = run.status === "failed" || run.status === "cancelled" ? "failed" : run.status === "done" ? "done" : "running";
  const at = Date.parse(run.created_at);
  const kind = outKindOf(null);
  return {
    runId: run.id,
    model,
    name,
    t: { key: run.id, id: runShortId(run.id), dbId: null, state, url: null, preview: null, kind, ar: shapeOf(kind, inputs), startedAt: at, completedAt: run.finished_at ? Date.parse(run.finished_at) : null, inputs, runId: run.id },
    error: run.error,
  };
}

async function readPage(before: string | null): Promise<{ runs: PlaygroundRun[]; last: string | null; full: boolean }> {
  const db = createClient();
  let q = db
    .from("workflow_runs")
    .select("id, status, created_at, finished_at, error, inputs, params")
    .eq("params->>source", "playground")
    // only runs this page can draw (playgroundRunOf): a model named, not an LLM run. A run-definition call with no stamp
    // is labelled "playground" too (Adam's agent's outfit tests, 12-02..12-07: 232 runs) — a page of those drew nothing
    .not("params->>model", "is", null)
    .or("params->>provider.is.null,params->>provider.neq.openrouter")
    .is("parent_run_id", null)
    .order("created_at", { ascending: false })
    .limit(PAGE);
  if (before) q = q.lt("created_at", before);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const runs = (data ?? []) as RunRow[];
  const media = runs.filter((r) => (isObj(r.params) ? r.params.provider : null) !== "openrouter");
  const rows = new Map<string, GenRow>();
  if (media.length) {
    const { data: gens, error: gErr } = await db
      .from("generations")
      .select(`${ROW_COLUMNS}, archived_at`)
      .in("run_id", media.map((r) => r.id))
      .order("created_at", { ascending: true });
    if (gErr) throw new Error(gErr.message);
    // a run's first row (its output 0)
    for (const g of (gens ?? []) as GenRow[]) {
      const w = isObj(g.params) && isObj(g.params.workflow) ? str(g.params.workflow.runId) : "";
      if (w && !rows.has(w)) rows.set(w, g);
    }
  }
  const out = media.flatMap((r) => {
    const row = rows.get(r.id) ?? null;
    if (row?.archived_at) return [];
    const x = playgroundRunOf(r, row);
    return x ? [x] : [];
  });
  return { runs: out, last: runs.length ? runs[runs.length - 1].created_at : before, full: runs.length === PAGE };
}

export type PlaygroundHistory = {
  runs: PlaygroundRun[] | null;
  error: string | null;
  /** "more" · "loading" · "done" */
  older: "more" | "loading" | "done";
  more: () => void;
};

export function usePlaygroundHistory(): PlaygroundHistory {
  const [runs, setRuns] = useState<PlaygroundRun[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [older, setOlder] = useState<"more" | "loading" | "done">("loading");
  const cursor = useRef<string | null>(null);

  const read = useCallback(async (first: boolean) => {
    setOlder("loading");
    try {
      const page = await readPage(first ? null : cursor.current);
      cursor.current = page.last;
      setRuns((prev) => (first || !prev ? page.runs : [...prev, ...page.runs.filter((r) => !prev.some((x) => x.runId === r.runId))]));
      setOlder(page.full ? "more" : "done");
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setRuns((prev) => prev ?? []);
      setOlder("more");
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => void read(true));
  }, [read]);
  const more = useCallback(() => void read(false), [read]);
  return { runs, error, older, more };
}

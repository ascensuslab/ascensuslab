"use client";

// LS2 (2026-12-13): an engine try's run as it goes — its inputs once, then its step rows every 3 s while it runs (only
// the rows not settled yet: a done step never changes), from the person's own rows (RLS select-own, as calls.ts and
// useToolViews read them), and once more when it ends. A run read after its end is kept for the visit (it never changes),
// so going back to a try reads nothing. A hidden tab reads nothing until it shows again.
// RI1 (2026-12-14): the try is shown the moment Generate is pressed, before its request has saved the run — that first
// read finds no run; it looks again every second until the run is there (it used to stop there: grey bars until the
// try ended), then lists the planned steps at once, each filling in as its row moves.
// RI2 (2026-12-14, the owner: "still doesnt show the progress after its queued, it just shows grey on all"): a run waits
// for the worker before its first step (Try 44 waited 3 min 48 s behind 66 Krea 2 runs of the account: 10 run at once).
// While it waits, each round reads the run's status again and the account's runs going / made before it still waiting
// (one read of its open runs, the user_open index) — the list shows "Waiting in line" with those numbers and its time.

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { usdOfRow, type RunQueue, type RunRead, type StepRead } from "@/lib/studio/runSteps";

const POLL_MS = 3_000;
/** the run not saved yet (Generate's request still on its way): look again this soon */
const UNSAVED_MS = 1_000;
const COLS = "key, status, usd, error, started_at, finished_at, inputs, outputs";
const SETTLED = new Set(["done", "skipped", "failed"]);
type Row = { key: string; status: string; usd: number | string | null; error: string | null; started_at: string | null; finished_at: string | null; inputs: unknown; outputs: unknown };
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const stepOf = (r: Row): StepRead => {
  const outputs = isObj(r.outputs) ? r.outputs : null;
  return { key: r.key, status: r.status, usd: usdOfRow(r.usd, outputs), error: r.error, startedAt: r.started_at, finishedAt: r.finished_at, inputs: isObj(r.inputs) ? r.inputs : null, outputs };
};

/** runs read after they ended (they never change) */
const kept = new Map<string, RunRead>();
/** what was read of a run still going (its inputs, its rows by key, its wait): a re-render, the run's end or a try
 *  shown again goes on from there */
const going = new Map<string, { inputs: Obj | null; rows: Map<string, StepRead>; queue: RunQueue | null; waiting: boolean }>();

type RunRow = { inputs: unknown; status: string; created_at: string | null; started_at: string | null };
/** the run's inputs and its wait (null: not saved yet) */
async function readRun(runId: string): Promise<{ inputs: Obj; waiting: boolean; createdAt: string | null; startedAt: string | null } | null> {
  const { data, error } = await createClient().from("workflow_runs").select("inputs, status, created_at, started_at").eq("id", runId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const r = data as RunRow;
  const waiting = r.status === "queued";
  // a run past its queue with no start time (none should be) reads as started when it was made
  return { inputs: isObj(r.inputs) ? r.inputs : {}, waiting, createdAt: r.created_at, startedAt: r.started_at ?? (waiting ? null : r.created_at) };
}
/** the runs the account's worker line holds: going, and waiting since before `createdAt` (the last 6 hours); null when
 *  the read fails (the numbers stay as they were — the steps are still read) */
const LINE_HOURS = 6;
async function readLine(createdAt: string): Promise<{ going: number; ahead: number } | null> {
  const since = new Date(Date.now() - LINE_HOURS * 3600_000).toISOString();
  const { data, error } = await createClient().from("workflow_runs").select("status, created_at").in("status", ["queued", "running"]).gte("created_at", since).limit(500);
  if (error) return null;
  const rows = (data ?? []) as { status: string; created_at: string }[];
  const at = Date.parse(createdAt);
  return {
    going: rows.filter((r) => r.status === "running").length,
    ahead: rows.filter((r) => r.status === "queued" && Date.parse(r.created_at) < at).length,
  };
}
/** the run's step rows, leaving out the keys already settled */
async function readSteps(runId: string, settled: readonly string[]): Promise<StepRead[]> {
  let q = createClient().from("workflow_steps").select(COLS).eq("run_id", runId);
  if (settled.length) q = q.not("key", "in", `(${settled.join(",")})`);
  const { data, error } = await q;
  if (error) throw error;
  return ((data ?? []) as Row[]).map(stepOf);
}

/** the run of the try on show: null until its first read (or with no run) */
export function useRunSteps(runId: string | null, ended: boolean): RunRead | null {
  const [got, setGot] = useState<{ id: string; run: RunRead } | null>(null);
  useEffect(() => {
    if (!runId || (ended && kept.has(runId))) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const mine = going.get(runId) ?? { inputs: null, rows: new Map<string, StepRead>(), queue: null, waiting: true };
    going.set(runId, mine);
    const round = async () => {
      if (!live || (ended && kept.has(runId))) return;
      if (document.visibilityState === "hidden") return;
      let next = POLL_MS;
      try {
        // the run itself: once, and again each round while it waits for the worker
        if (!mine.inputs || mine.waiting) {
          const r = await readRun(runId);
          if (r) {
            mine.inputs = r.inputs;
            mine.waiting = r.waiting;
            mine.queue = { createdAt: r.createdAt, startedAt: r.startedAt, going: mine.queue?.going ?? 0, ahead: mine.queue?.ahead ?? 0 };
            const line = r.waiting && !ended && r.createdAt ? await readLine(r.createdAt) : null;
            if (line) mine.queue = { ...mine.queue, ...line };
          }
        }
        if (!live) return;
        if (!mine.inputs) next = UNSAVED_MS;
        else {
          const settled = [...mine.rows.values()].filter((s) => SETTLED.has(s.status)).map((s) => s.key);
          for (const s of await readSteps(runId, settled)) mine.rows.set(s.key, s);
          if (!live) return;
          const run: RunRead = { inputs: mine.inputs, steps: [...mine.rows.values()], ended, queue: mine.queue };
          if (ended) {
            kept.set(runId, run);
            going.delete(runId);
          }
          setGot({ id: runId, run });
        }
      } catch {
        // a failed read is tried again at the next round (or shows nothing new)
      }
      if (live && !ended) {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => void round(), next);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") void round();
    };
    document.addEventListener("visibilitychange", onVisible);
    void round();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [runId, ended]);
  if (!runId) return null;
  if (ended && kept.has(runId)) return kept.get(runId)!;
  return got?.id === runId ? got.run : null;
}

"use client";

// Each node's own count in a run (slice U3b, 2026-10-12; CHANGES §8.6 "In a run, each node shows its own count", §8.10).
// A batch (one run over the picked clips): the children's steps — `workflow_steps` read for the children's ids (RLS
// select-own; small columns only), again whenever the run on the board changes (the editor refreshes it on Realtime and
// every 5 s while it lives). A single run: its own steps. Per step: done / running / failed of the items; a failed item's
// output id ("c-005") links to the run view (/history/<run>/<item>); "Copy ids" copies "fde5/c-005 fde5/c-021". Inputs:
// done (the tick alone) once a run took them. Counts only — no spinner, no percentage.

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { OUTPUTS_NODE_KEY, type RunView } from "@/lib/workflows/types";
import { inId, stId } from "./graph";
import { itemId, stateOf, type Counts } from "./nodeView";
import type { NodeRun } from "./Node";

type StepRow = { run_id: string; key: string; status: string; error: string | null; map_index: number | null };
const isLive = (s: string) => s === "queued" || s === "running" || s === "paused";

export function useNodeCounts(run: RunView | null, def: { inputs: readonly { key: string }[]; steps: readonly { key: string }[] }, noun: "clip" | "picture" = "clip"): Map<string, NodeRun> {
  const kids = run?.children ?? [];
  const sig = run ? `${run.id}|${run.status}|${kids.map((k) => k.status).join("")}|${run.counts.itemsDone ?? 0}|${run.counts.done}` : "";
  const [rows, setRows] = useState<{ sig: string; rows: StepRow[] } | null>(null);
  useEffect(() => {
    if (!run || !kids.length) return;
    let on = true;
    const ids = kids.map((k) => k.id);
    void createClient()
      .from("workflow_steps")
      .select("run_id, key, status, error, map_index")
      .in("run_id", ids)
      .then(({ data }) => on && setRows({ sig, rows: (data ?? []) as StepRow[] }));
    return () => {
      on = false;
    };
    // the signature says when the run moved
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  return useMemo(() => {
    const out = new Map<string, NodeRun>();
    if (!run) return out;
    const short = run.id.replace(/-/g, "").slice(0, 4);
    const items = kids.length
      ? kids.map((k) => ({ runId: k.id, index: k.itemIndex, status: k.status }))
      : [{ runId: run.id, index: 0, status: run.status }];
    const total = items.length;
    // every step's rows by run
    const byRun = new Map<string, StepRow[]>();
    const src: StepRow[] = kids.length ? (rows?.rows ?? []) : run.steps.map((s) => ({ run_id: run.id, key: s.key, status: s.status, error: s.error, map_index: s.mapIndex }));
    for (const r of src) byRun.set(r.run_id, [...(byRun.get(r.run_id) ?? []), r]);
    const one = (key: string, id: string) => {
      const c: Counts = { done: 0, failed: 0, running: 0, total };
      const errors: NodeRun["errors"] = [];
      for (const it of items) {
        const rs = (byRun.get(it.runId) ?? []).filter((r) => r.key === key);
        if (!rs.length) continue;
        const top = rs.find((r) => r.map_index === null) ?? rs[0];
        const kidsOf = rs.filter((r) => r.map_index !== null);
        const st = kidsOf.length && top.status !== "failed" ? (kidsOf.every((r) => r.status === "done") ? "done" : kidsOf.some((r) => r.status === "failed") ? "failed" : "running") : top.status;
        if (st === "done" || st === "skipped") c.done++;
        else if (st === "failed") {
          c.failed++;
          const item = kids.length ? itemId(it.index, noun) : short;
          errors.push({ item, href: kids.length ? `/history/${run.id}/${item}` : `/history/${run.id}`, error: top.error ?? kidsOf.find((r) => r.error)?.error ?? "Failed." });
        } else if (st === "running" || st === "ready") c.running++;
      }
      const copyText = errors.map((e) => (kids.length ? `${short}/${e.item}` : e.item)).join(" ");
      out.set(id, { state: stateOf({ writing: false, counts: c, motion: null, missing: false }), counts: c, errors, copyText });
    };
    for (const s of def.steps) one(s.key, stId(s.key));
    // the inputs: taken by the run — the tick alone
    for (const i of def.inputs) out.set(inId(i.key), { state: "done", counts: null, errors: [], copyText: "" });
    // the outputs: the items that came out
    const oc: Counts = { done: items.filter((x) => x.status === "done").length, failed: items.filter((x) => x.status === "failed").length, running: items.filter((x) => isLive(x.status)).length, total };
    out.set(OUTPUTS_NODE_KEY, { state: stateOf({ writing: false, counts: oc, motion: null, missing: false }), counts: oc, errors: [], copyText: "" });
    return out;
    // rows / kids follow the run
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, rows, def, noun]);
}

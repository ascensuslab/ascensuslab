"use client";

// AM2 (2026-12-14 — Adam: "a 4 opens a page with 2 pictures, or with none"): the ✦ badges' numbers — how many finished
// outputs each run has, as the page the click opens shows them (lib/madeOutputs.ts: the one rule). One store per page load:
//   - a badge on screen WANTS its runs (useOutputCount); every badge of a grid asks together, after WAIT_MS, in ONE
//     request (POST /api/originals, ≤ COUNT_MAX_RUNS runs; never one per tile). Runs nobody looks at are never read.
//   - a number is kept FRESH_MS: a badge that comes on screen later, or a return to the tab, asks again behind the number
//     shown. Not read yet = no number (null); the read failed = "failed" (the badge shows its spark alone).
//   - heard live, without a reload: a run that ends (noteRun, the runs' channel useOriginalUses keeps open) and, on All
//     generations, an output that finishes, goes to Trash or comes back (noteGeneration, the Feed's own channel).
//   - the page itself is the last word: what it read is written back (noteOutputs), so a badge never says otherwise.

import { useEffect, useMemo, useSyncExternalStore } from "react";
import { COUNT_MAX_RUNS, MAX_SHOWN } from "@/lib/madeOutputs";

/** a grid's badges come on screen together: asked once they are all there */
const WAIT_MS = 120;
const FRESH_MS = 60_000;

/** a run's count: n null = its read failed */
type Count = { n: number | null; at: number };
const counts = new Map<string, Count>();
/** runs on screen → how many badges want each */
const wanted = new Map<string, number>();
/** a batch's child → the batch (its outputs are the batch's) */
const kids = new Map<string, string>();
const toAsk = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let asking = false;
const listeners = new Set<() => void>();
/** moves with every change of `counts` (useOutputCounts' snapshot) */
let version = 0;
const emit = () => {
  version++;
  for (const l of listeners) l();
};

/** what a badge says of its runs: their outputs; null = not read yet; "failed" = could not be read. Pure. */
export function countOf(known: ReadonlyMap<string, { n: number | null }>, runs: readonly string[]): number | null | "failed" {
  let sum = 0;
  let failed = false;
  for (const r of runs) {
    const c = known.get(r);
    if (!c) return null;
    if (c.n === null) failed = true;
    else sum += c.n;
  }
  return failed ? "failed" : Math.min(sum, MAX_SHOWN);
}

async function flush(): Promise<void> {
  timer = null;
  if (asking || !toAsk.size) return;
  asking = true;
  const runs = [...toAsk].slice(0, COUNT_MAX_RUNS);
  for (const r of runs) toAsk.delete(r);
  try {
    const res = await fetch("/api/originals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ runs }) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const b = (await res.json()) as { outputs: Record<string, number>; kids: Record<string, string> };
    for (const [kid, run] of Object.entries(b.kids)) kids.set(kid, run);
    for (const r of runs) counts.set(r, { n: b.outputs[r] ?? 0, at: Date.now() });
  } catch (e) {
    console.warn("originals: the outputs could not be counted", e instanceof Error ? e.message : e);
    // a number already shown stays; a run never read says so, and is asked again like a stale one
    for (const r of runs) counts.set(r, { n: counts.get(r)?.n ?? null, at: Date.now() });
  } finally {
    asking = false;
    emit();
    if (toAsk.size) ask([]);
  }
}
function ask(runs: Iterable<string>): void {
  for (const r of runs) toAsk.add(r);
  if (toAsk.size && !timer && !asking) timer = setTimeout(() => void flush(), WAIT_MS);
}
const isStale = (r: string) => Date.now() - (counts.get(r)?.at ?? 0) > FRESH_MS;

/** a return to the tab (useOriginalUses): the runs on screen whose count is old */
export const refreshCounts = (): void => ask([...wanted.keys()].filter(isStale));

/** these runs (joined with ",") are looked at: asked when old or never read, and again on a return to the tab */
function useWanted(key: string): void {
  useEffect(() => {
    if (!key) return;
    const ids = key.split(",");
    for (const r of ids) wanted.set(r, (wanted.get(r) ?? 0) + 1);
    ask(ids.filter(isStale));
    return () => {
      for (const r of ids) {
        const n = (wanted.get(r) ?? 1) - 1;
        if (n > 0) wanted.set(r, n);
        else wanted.delete(r);
      }
    };
  }, [key]);
}
/** the outputs of these runs, kept right while the badge is on screen */
export function useOutputCount(runs: readonly string[]): number | null | "failed" {
  useWanted(runs.join(","));
  return useSyncExternalStore(subscribe, () => countOf(counts, runs), () => null);
}
/** FL1 (Saved's Remade filter): the same numbers for a whole list at once, whatever is on screen — `runs` = every run the
 *  list asks about (one request, ≤ COUNT_MAX_RUNS runs each; [] = nothing asked). → a tile's runs → its badge's number */
export function useOutputCounts(runs: readonly string[]): (of: readonly string[]) => number | null | "failed" {
  useWanted(runs.join(","));
  const v = useSyncExternalStore(subscribe, () => version, () => 0);
  // a new function with every change of the counts (the list's filter is memoized on it)
  return useMemo(() => (of: readonly string[]) => (v >= 0 ? countOf(counts, of) : null), [v]);
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

// ── heard live ──
const going = (status: string | undefined) => status === "queued" || status === "running";
const runStatus = new Map<string, string>();
/** a run heard on the runs' channel (a batch's child too): once it is over or paused, its count is read again. `fresh` =
 *  first heard now, queued: it has made nothing yet */
export function noteRun(r: { id: string; parent_run_id?: string | null; status?: string }, fresh = false): void {
  if (r.parent_run_id) kids.set(r.id, r.parent_run_id);
  if (fresh && r.status === "queued" && !counts.has(r.id)) {
    counts.set(r.id, { n: 0, at: Date.now() });
    emit();
  }
  if (!r.status || runStatus.get(r.id) === r.status) return;
  runStatus.set(r.id, r.status);
  const run = r.parent_run_id ?? r.id;
  if (!going(r.status) && counts.has(run)) ask([run]);
}

const genShown = new Map<string, boolean>();
/** an output heard on the Feed's channel: one that starts or stops counting (finished, in Trash, back from it, cleared) */
export function noteGeneration(g: { id: string; run_id?: string | null; status?: string; archived_at?: string | null; dismissed_at?: string | null; trashed_at?: string | null }): void {
  if (!g.run_id) return;
  const shown = g.status === "completed" && !g.archived_at && !g.dismissed_at && !g.trashed_at;
  const was = genShown.get(g.id);
  genShown.set(g.id, shown);
  if (was === shown || (was === undefined && !shown && g.status !== "completed")) return;
  const run = kids.get(g.run_id) ?? g.run_id;
  if (counts.has(run)) ask([run]);
}

/** what the page read of these runs (all of it): the badges take its numbers */
export function noteOutputs(outputs: ReadonlyMap<string, number>): void {
  let moved = false;
  for (const [r, n] of outputs) {
    moved ||= counts.get(r)?.n !== n;
    counts.set(r, { n, at: Date.now() });
  }
  if (moved) emit();
}

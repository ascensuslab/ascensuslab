"use client";

// The Feed's runs read (moved out of FeedNext.tsx, SB2 — All generations, a character's Made with and Saved share it):
// every workflow run the rows name (params.workflow.runId) is read once — workflow_runs (RLS select-own; ≤ 100 ids a
// read): its batch (parent_run_id), its workflow's id / slug and name, who started it and when (started_by, created_at —
// a database without the column answers 42703: read again without it) and, SB2 (2026-12-03), what its outputs were made
// from (its `place`, `photo` or `reel` input: FeedRunInfo.from) — then the batches the children named; kept for the
// page's life and in sessionStorage (a run's batch, definition and inputs never change), so a batch paints as one group
// from the snapshot on.
// SP-W5 2 (2026-12-12): the columns and the row → info rule are lib/feedRunRows.ts (the server reads the same);
// noteRuns(rows, asked) lays runs a server route already read (GET /api/characters/made-with hands its page's runs over)
// into the store, so the hook asks the database for none of them.

import { useEffect, useSyncExternalStore } from "react";
import { feedRunOf } from "@/components/feed/jobsView";
import type { FeedRunInfo, FeedRuns } from "@/components/feed/feedItems";
import { RUN_COLS_BASE, RUN_COLS_BY, RUNS_READ_MAX, runInfoOf, type FeedRunRow } from "@/lib/feedRunRows";
import { createClient } from "@/lib/supabase/client";
import type { Job } from "@/lib/jobs";
import { missingColumn } from "@/lib/team";

const RUNS_KEY = "rs.feed.runs";
const RUNS_KEEP = 500;
export { RUNS_READ_MAX };
const known = new Map<string, FeedRunInfo>();
/** runs already asked about (answered or not — a run the read did not return stays unnamed) */
const asked = new Set<string>();
const EMPTY: FeedRuns = new Map();
let snapshot: FeedRuns = EMPTY;
let seeded = false;
const listeners = new Set<() => void>();
const changed = () => {
  snapshot = new Map(known);
  listeners.forEach((l) => l());
};
const listen = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};
// an entry stored without a `startedBy` key is not seeded — the read asks for it again, with who started it; SB2: nor
// one without `from` (stored before the read took it)
const isInfo = (v: unknown): v is FeedRunInfo => {
  const o = v as Partial<FeedRunInfo> | null;
  return !!o && typeof o === "object" && typeof o.name === "string" && "startedBy" in o && "from" in o;
};
function seed(): void {
  if (seeded) return;
  seeded = true;
  try {
    const raw = JSON.parse(sessionStorage.getItem(RUNS_KEY) ?? "[]") as unknown;
    if (!Array.isArray(raw)) return;
    for (const pair of raw) {
      if (Array.isArray(pair) && typeof pair[0] === "string" && isInfo(pair[1])) {
        known.set(pair[0], pair[1]);
        asked.add(pair[0]);
      }
    }
    if (known.size) changed();
  } catch {
    // storage refused or unparseable: the reads fill it
  }
}
function keep(): void {
  try {
    sessionStorage.setItem(RUNS_KEY, JSON.stringify([...known].slice(-RUNS_KEEP)));
  } catch {
    // storage refused: kept for the page's life only
  }
}
/** false once the database answered that started_by is not there (the page's life) */
let runsByCol = true;
async function readRuns(ids: string[]): Promise<void> {
  let todo = ids.filter((id) => !asked.has(id));
  // two rounds at most: the rows' runs, then the batches their children named
  for (let round = 0; round < 2 && todo.length; round++) {
    todo.forEach((id) => asked.add(id));
    const next: string[] = [];
    try {
      for (let i = 0; i < todo.length; i += RUNS_READ_MAX) {
        const part = todo.slice(i, i + RUNS_READ_MAX);
        const read = (cols: string) => createClient().from("workflow_runs").select(cols).in("id", part);
        let { data, error } = await read(runsByCol ? RUN_COLS_BY : RUN_COLS_BASE);
        if (error && runsByCol && missingColumn(error, "started_by")) {
          runsByCol = false; // no started_by on this database — the runs without it
          ({ data, error } = await read(RUN_COLS_BASE));
        }
        for (const r of (data ?? []) as unknown as FeedRunRow[]) {
          const [id, info] = runInfoOf(r);
          known.set(id, info);
          if (info.parent && !asked.has(info.parent)) next.push(info.parent);
        }
      }
    } catch {
      // a failed read: the rows stay their own runs, unnamed, until the next page
    }
    todo = [...new Set(next)];
  }
  keep();
  changed();
}

/** Runs a server route already read, both rounds, for rows it answered (see the header): kept as if this store had read
 *  them. `were` (the ids the route looked up: lib/feedRunRows namedRunIdsOf of its rows) and every batch the runs name
 *  count as asked; a run it did not find stays unnamed, as after this store's own read. */
export function noteRuns(rows: readonly FeedRunRow[], were: readonly string[]): void {
  seed();
  for (const id of were) asked.add(id.toLowerCase());
  for (const r of rows) {
    const [id, info] = runInfoOf(r);
    known.set(id, info);
    asked.add(id);
    if (info.parent) asked.add(info.parent);
  }
  keep();
  changed();
}

/** Every workflow run the rows name, read once (see the header). */
export function useFeedRuns(jobs: readonly Job[]): FeedRuns {
  const current = useSyncExternalStore(listen, () => snapshot, () => EMPTY);
  useEffect(() => seed(), []);
  const want = [...new Set(jobs.map((j) => feedRunOf(j)?.runId).filter((id): id is string => !!id && !asked.has(id)))].sort().join(",");
  useEffect(() => {
    if (want) void readRuns(want.split(","));
  }, [want]);
  return current;
}

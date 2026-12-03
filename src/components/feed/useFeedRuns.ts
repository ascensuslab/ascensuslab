"use client";

// The Feed's runs read (moved out of FeedNext.tsx, SB2 — All generations, a character's Made with and Saved share it):
// every workflow run the rows name (params.workflow.runId) is read once — workflow_runs (RLS select-own; ≤ 100 ids a
// read): its batch (parent_run_id), its workflow's id / slug and name, who started it and when (started_by, created_at —
// a database without the column answers 42703: read again without it) and, SB2 (2026-12-03), what its outputs were made
// from (its `place`, `photo` or `reel` input: FeedRunInfo.from) — then the batches the children named; kept for the
// page's life and in sessionStorage (a run's batch, definition and inputs never change), so a batch paints as one group
// from the snapshot on.

import { useEffect, useSyncExternalStore } from "react";
import { feedRunOf } from "@/components/feed/jobsView";
import { runFromOf, type FeedRunInfo, type FeedRuns } from "@/components/feed/feedItems";
import { createClient } from "@/lib/supabase/client";
import type { Job } from "@/lib/jobs";
import { missingColumn } from "@/lib/team";

const RUNS_KEY = "rs.feed.runs";
const RUNS_KEEP = 500;
export const RUNS_READ_MAX = 100;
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
type RunRow = {
  id: string; parent_run_id: string | null; workflow_id: string | null; workflow_slug: string | null; name: string | null; started_by?: string | null; created_at?: string | null;
  place?: string | null; photo?: string | null; reel?: string | null;
};
/** SB2: + what its outputs were made from — three short strings of its inputs (runFromOf) */
const RUN_COLS_BASE = "id, parent_run_id, workflow_id, workflow_slug, name:definition->>name, place:inputs->>place, photo:inputs->>photo, reel:inputs->>reel";
/** + who started it and when (started_by) */
const RUN_COLS_BY = `${RUN_COLS_BASE}, started_by, created_at`;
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
        for (const r of (data ?? []) as unknown as RunRow[]) {
          const parent = r.parent_run_id ? r.parent_run_id.toLowerCase() : null;
          known.set(r.id.toLowerCase(), {
            parent, workflowId: r.workflow_id, slug: r.workflow_slug, name: typeof r.name === "string" ? r.name : "",
            startedBy: typeof r.started_by === "string" && r.started_by ? r.started_by : null,
            at: typeof r.created_at === "string" ? r.created_at : null,
            from: runFromOf(r),
          });
          if (parent && !asked.has(parent)) next.push(parent);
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

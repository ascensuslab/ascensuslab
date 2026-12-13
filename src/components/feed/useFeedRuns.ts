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
// SP-W5 15 (2026-12-13): ONE read instead of two in a row — each run comes with its batch embedded
// (lib/feedRunRows runColsWithBatch: PostgREST's many-to-one through parent_run_id, under the same RLS) and with a Clean
// outfit run's facts, which go to the Kept tag's store (useCleanKept noteCleanFacts) so its read waits for nothing. The
// store ends exactly as the two rounds left it: a batch named for the first time is asked and kept from the embed (null =
// one this account cannot see: asked, unnamed, as the empty second round left it); a batch already asked is not touched;
// a batch's own batch is not read (as before: two levels). A read with the embed that fails → that part again without it
// and the second round as before, for the page's life. Measured on www 12-13: the grid's names landed ~520 ms after its
// pictures (two ~230 ms trips), the Kept tags ~780 ms (a third).

import { useEffect, useSyncExternalStore } from "react";
import { feedRunOf } from "@/components/feed/jobsView";
import type { FeedRunInfo, FeedRuns } from "@/components/feed/feedItems";
import { RUN_COLS_BASE, RUN_COLS_BY, RUNS_READ_MAX, runColsWithBatch, runInfoOf, type FeedRunReadRow, type FeedRunRow } from "@/lib/feedRunRows";
import { noteCleanFacts } from "@/components/feed/useCleanKept";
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
/** SP-W5 15: false once a read with the batch embedded failed (the page's life) → the two rounds as before */
let runsEmbed = true;
/** the database client (a golden hands a fake one: feedRunsTest) */
let runsClient: () => Pick<ReturnType<typeof createClient>, "from"> = createClient;
/** one part of a round: its rows, and whether they carry their batch (`embedded`) */
async function readPart(part: readonly string[], withBatch: boolean): Promise<{ rows: FeedRunReadRow[]; embedded: boolean }> {
  const read = (cols: string) => runsClient().from("workflow_runs").select(cols).in("id", part);
  const colsOf = (embed: boolean) => {
    const cols = runsByCol ? RUN_COLS_BY : RUN_COLS_BASE;
    return embed ? runColsWithBatch(cols) : cols;
  };
  let embed = withBatch && runsEmbed;
  let { data, error } = await read(colsOf(embed));
  if (error && runsByCol && missingColumn(error, "started_by")) {
    runsByCol = false; // no started_by on this database — the runs without it
    ({ data, error } = await read(colsOf(embed)));
  }
  if (error && embed) {
    runsEmbed = false; // the embed refused — this part again without it, the batches in a second round
    embed = false;
    ({ data, error } = await read(colsOf(false)));
  }
  return { rows: (data ?? []) as unknown as FeedRunReadRow[], embedded: embed && !error };
}
async function readRuns(ids: string[]): Promise<void> {
  let todo = ids.filter((id) => !asked.has(id));
  // two rounds at most: the rows' runs (with their batches embedded), then the batches a part without the embed named
  for (let round = 0; round < 2 && todo.length; round++) {
    todo.forEach((id) => asked.add(id));
    const next: string[] = [];
    try {
      for (let i = 0; i < todo.length; i += RUNS_READ_MAX) {
        const { rows, embedded } = await readPart(todo.slice(i, i + RUNS_READ_MAX), round === 0);
        for (const r of rows) {
          const [id, info] = runInfoOf(r);
          known.set(id, info);
          if (!info.parent || asked.has(info.parent)) continue;
          if (!embedded) {
            next.push(info.parent);
            continue;
          }
          // the batch came with it: asked now, kept when visible (null = not visible: unnamed, as an empty round 2)
          asked.add(info.parent);
          if (r.parent && typeof r.parent.id === "string") {
            const [pid, pinfo] = runInfoOf(r.parent);
            if (pid === info.parent) known.set(pid, pinfo);
          }
        }
        noteCleanFacts(rows);
      }
    } catch {
      // a failed read: the rows stay their own runs, unnamed, until the next page
    }
    todo = [...new Set(next)];
  }
  keep();
  changed();
}

/** scripts/feed-ui-golden.mts (sp15) only: the store emptied and read with a fake client; never used by the app */
export const feedRunsTest = {
  reset(client: typeof runsClient): void {
    known.clear();
    asked.clear();
    runsByCol = true;
    runsEmbed = true;
    runsClient = client;
  },
  read: readRuns,
  state: () => ({ known: new Map(known), asked: new Set(asked), embed: runsEmbed, byCol: runsByCol }),
};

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

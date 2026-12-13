// The runs the Feed's tiles name (workflow_runs), read the same way in the browser and on the server. Moved out of
// components/feed/feedItems.ts + useFeedRuns.ts (2026-12-12, SP-W5 2) so GET /api/characters/made-with can hand a page's
// runs over with its rows: a character's page then needs no browser round trips for them (they were two, one after the
// other, after the rows). Pure; no imports (a server route and a client hook both import it).
//   - FeedRunInfo        what a run says about its rows: its batch, its workflow, who started it and when, what its
//                        outputs were made from
//   - RUN_COLS_BASE / RUN_COLS_BY   the columns read (RUN_COLS_BY + started_by / created_at; a database without the column
//                        answers 42703 and the reader asks again without it)
//   - runInfoOf(row)     a workflow_runs row → [its id (lower case), its FeedRunInfo]
//   - namedRunIdsOf(rows) the run ids generations rows name (params.workflow.runId, lower case) — a superset of what the
//                        Feed groups by (jobsView feedRunOf also wants the step's id and key): reading one more run is
//                        harmless, missing one is not
//   - runColsWithBatch   SP-W5 15: the browser's ONE read — the runs, their batch embedded, a Clean outfit's facts
//   - runColsWithOwnedParent  C5: the server's ONE read — the runs, their batch embedded with its owner (checked)

// ── the runs the Feed read (workflow_runs: the batch a child belongs to, the workflow's id / slug / name) ──
export type FeedRunInfo = {
  parent: string | null;
  workflowId: string | null;
  slug: string | null;
  name: string;
  /** the person who started it (workflow_runs.started_by; null = not recorded; absent = read without the column) */
  startedBy?: string | null;
  /** when it was started (workflow_runs.created_at) — the By row's day */
  at?: string | null;
  /** SB2: what its outputs were made from (runFromOf: its `place`, `photo` or `reel` input); null = nothing known (a
   *  model's own run: its row says what it was sent); absent = read without it */
  from?: string | null;
};
export type FeedRuns = ReadonlyMap<string, FeedRunInfo>;

/** SB2 (2026-12-03): what a run's outputs were made from — the picture a Character swap reproduces and Describe &
 *  generate describes (`place`), a Carousel's picture of her (`photo`), the reel a video swap remakes (`reel`) — as the
 *  runs read takes them (inputs->>place …); only a web address counts. Pure. */
export function runFromOf(r: { place?: unknown; photo?: unknown; reel?: unknown }): string | null {
  for (const v of [r.place, r.photo, r.reel]) if (typeof v === "string" && /^https?:\/\//.test(v) && v.length <= 2048) return v;
  return null;
}

/** one workflow_runs row as the runs read selects it */
export type FeedRunRow = {
  id: string; parent_run_id: string | null; workflow_id: string | null; workflow_slug: string | null; name: string | null; started_by?: string | null; created_at?: string | null;
  place?: string | null; photo?: string | null; reel?: string | null;
};
/** SB2: + what its outputs were made from — three short strings of its inputs (runFromOf) */
export const RUN_COLS_BASE = "id, parent_run_id, workflow_id, workflow_slug, name:definition->>name, place:inputs->>place, photo:inputs->>photo, reel:inputs->>reel";
/** + who started it and when (started_by) */
export const RUN_COLS_BY = `${RUN_COLS_BASE}, started_by, created_at`;
/** the most run ids one read asks for */
export const RUNS_READ_MAX = 100;

/** SP-W5 15 (2026-12-13), the browser's read (useFeedRuns): a Clean outfit run's two facts the Kept tag needs
 *  (useCleanKept; its own read adds outputs->>image for a run done before OC2) */
export const RUN_CLEAN_COLS = "status, kept:outputs->clean->kept";
/** SP-W5 15: the columns `cols` + the Clean outfit facts + the run's batch embedded in the same read: PostgREST's
 *  many-to-one through the foreign key COLUMN parent_run_id (`parent:parent_run_id(…)` → the parent row, or null —
 *  none, or one this account cannot see). NOT `workflow_runs!parent_run_id(…)`: on this self-reference that names the
 *  other direction, the children (an array; checked on the database 12-13). Pure. */
export const runColsWithBatch = (cols: string): string => `${cols}, ${RUN_CLEAN_COLS}, parent:parent_run_id(${cols})`;
/** C5 (2026-12-13), the SERVER's read (lib/characterRowsServer.ts readRowRuns — the service role, so no RLS): the columns
 *  `cols` + the run's batch embedded the same way, with its owner (`user_id`), which the reader checks against the
 *  account (as the second round's own user_id filter did) and leaves out of the answer. Pure. */
export const runColsWithOwnedParent = (cols: string): string => `${cols}, parent:parent_run_id(${cols}, user_id)`;
/** a row of that read: the row's own columns, its Clean outfit facts and its batch's row (null = none or not visible;
 *  absent = read without the embed) */
export type FeedRunReadRow = FeedRunRow & { status?: string | null; kept?: unknown; parent?: FeedRunRow | null };

/** a row read → its id (lower case) and what it says (see FeedRunInfo) */
export function runInfoOf(r: FeedRunRow): [string, FeedRunInfo] {
  const parent = r.parent_run_id ? r.parent_run_id.toLowerCase() : null;
  return [
    r.id.toLowerCase(),
    {
      parent, workflowId: r.workflow_id, slug: r.workflow_slug, name: typeof r.name === "string" ? r.name : "",
      startedBy: typeof r.started_by === "string" && r.started_by ? r.started_by : null,
      at: typeof r.created_at === "string" ? r.created_at : null,
      from: runFromOf(r),
    },
  ];
}

/** the run ids the rows name (params.workflow.runId), lower case, each once, in the rows' order (see the header) */
export function namedRunIdsOf(rows: readonly { params?: unknown }[]): string[] {
  const out = new Set<string>();
  for (const r of rows) {
    const p = r.params;
    const w = p && typeof p === "object" ? (p as { workflow?: unknown }).workflow : null;
    const id = w && typeof w === "object" ? (w as { runId?: unknown }).runId : null;
    if (typeof id === "string" && id) out.add(id.toLowerCase());
  }
  return [...out];
}

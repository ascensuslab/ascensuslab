// Which of the Feed's re-reads are worth running, and from where (OP2, audit PF-11, 2026-12-07) — pure, used by
// useJobsFeed.ts.

/** POST /api/reconcile's answer moved something: the sweep settled a row (`generations.completed + failed`,
 *  src/lib/generations.ts reconcileUserGenerations) or woke / ended a workflow run (`workflows.woken + ended`,
 *  src/lib/workflows/tick.ts). Any other answer — nothing moved, a failed call, a shape we do not know — is false. */
export function sweepMoved(answer: unknown): boolean {
  const a = answer as { generations?: { completed?: unknown; failed?: unknown }; workflows?: { woken?: unknown; ended?: unknown } } | null;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
  return n(a?.generations?.completed) + n(a?.generations?.failed) + n(a?.workflows?.woken) + n(a?.workflows?.ended) > 0;
}

/** The server read mark: the newest created_at (raw, as PostgREST answers it — one format, so text order is time
 *  order) up to which the Feed has read EVERYTHING from the server. Only a complete read moves it: the newest-100 select
 *  (`complete` — nothing newer than its newest row exists), or a newer-only read that came back short of `limit`. A full
 *  newer-only page may have left a gap below it, so it leaves the mark. Rows heard through Realtime never move it: the
 *  socket can drop while the tab is hidden and come back with only the rows after the gap. */
export function nextReadMark(mark: string | null, rows: readonly { created_at?: unknown }[], complete: boolean): string | null {
  if (!complete) return mark;
  let newest = mark;
  for (const r of rows) if (typeof r.created_at === "string" && (newest === null || r.created_at > newest)) newest = r.created_at;
  return newest;
}

/** One Feed's server read mark (nextReadMark), kept outside React state: it never draws anything. */
export type ReadMark = { since: () => string | null; note: (rows: readonly { created_at?: unknown }[], complete: boolean) => void };
export function createReadMark(): ReadMark {
  let mark: string | null = null;
  return { since: () => mark, note: (rows, complete) => void (mark = nextReadMark(mark, rows, complete)) };
}

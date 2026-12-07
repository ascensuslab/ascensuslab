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

/** ≤ one read per `windowMs` (useFeedJobs' newest-100 refresh): a call outside the window reads at once; a call inside
 *  it is DEFERRED to the window's end, not dropped, and then reads only if one of the deferred calls' `still` checks
 *  says the row is still not here. `mounted()` = the window starts now (the mount's reads count as the last). */
export type DeferredRefresh = { mounted: () => void; soon: (still: () => boolean, read: () => void) => void; stop: () => void };
export function createDeferredRefresh(
  windowMs: number,
  clock: { now: () => number; set: (fn: () => void, ms: number) => unknown; clear: (t: unknown) => void } = {
    now: () => Date.now(),
    set: (fn, ms) => setTimeout(fn, ms),
    clear: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  },
): DeferredRefresh {
  let last = 0;
  let pending: { timer: unknown; checks: (() => boolean)[]; read: () => void } | null = null;
  const fire = (read: () => void) => {
    last = clock.now();
    read();
  };
  return {
    mounted: () => void (last = clock.now()),
    soon: (still, read) => {
      const wait = last + windowMs - clock.now();
      if (wait <= 0) return fire(read);
      if (pending) {
        pending.checks.push(still);
        pending.read = read; // the newest caller's read runs
        return;
      }
      const p: { timer: unknown; checks: (() => boolean)[]; read: () => void } = { timer: null, checks: [still], read };
      p.timer = clock.set(() => {
        pending = null;
        if (p.checks.some((c) => c())) fire(p.read);
      }, wait);
      pending = p;
    },
    stop: () => {
      if (pending) clock.clear(pending.timer);
      pending = null;
    },
  };
}

/** Where a newer-only read starts: 5 s under the mark. created_at is taken when an insert starts and the row shows when
 *  it commits, so in a burst a row can commit after a newer one was read; the overlap reads it (mergeRows drops repeats). */
export const READ_OVERLAP_MS = 5_000;
export function readFromMark(mark: string): string {
  const t = Date.parse(mark);
  return Number.isFinite(t) ? new Date(t - READ_OVERLAP_MS).toISOString() : mark;
}

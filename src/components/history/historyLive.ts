// History's live updates without re-reading everything (audit 12-07, PF-5). Pure, client-safe, no React.
//   - patchRows(raw, row): a generations Realtime row laid over the row History already holds — a workflow run's output
//     (WfGenLite: status, image_urls, error, endpoint; archived → dropped) or an old bar row (BarGen: its columns).
//     Only the keys the payload carries are taken (Realtime may leave out an unchanged large value); its trashed_at
//     moves the row's "in Trash" mark. `null` = the row is not held (the caller then re-reads).
//   - settledRunIds(prev, runs): the runs whose status is the same as last read and no longer live, with no held child
//     or output still live — their children and outputs are kept from the last read instead of read again (the live
//     re-read reads only the runs still moving).
//   - runEventMovesNothing(raw, ev, images) (HB1, 2026-12-14): a workflow_runs Realtime event that moves nothing History
//     reads starts no live re-read. 78 % of the table's UPDATEs are the worker's heartbeat (next_wake_at only,
//     recipes/runtime.ts live() and a paid step's wait) and each started a re-read 1.5 s later. The event is compared
//     with the SAME ROW'S LAST EVENT (`images`), not with the held projection: History keeps derived fields (a reel's
//     handle, the character from inputs or params), so a held row cannot prove an inputs or params value unchanged. A
//     column the event leaves out is unchanged: with replica identity default, Realtime omits only an unchanged large
//     (TOAST) value (realtime.apply_rls; realtime-js keeps an absent key absent). Skipped only when ALL hold: an UPDATE;
//     no `errors` (Error 413: Realtime cut every value over 64 bytes); a run or batch child History holds; an image of
//     the row; and every column the event carries, except the background's bookkeeping (RUN_EVENT_QUIET), is in the
//     image and equal to it. Anything else re-reads, as before: an INSERT, a first event of a row, a column the image
//     lacks (a new one too), any status, outputs, params, cost, error, counts or started_at move. Every event updates
//     the image (an INSERT seeds it whole); `errors` drops it. The caller forgets the images on a (re)join of the
//     channel, since events may have been missed. Each skipped event equals the row version before it, and each event
//     that moved something asked for a re-read that starts after it, so what History shows converges as before.
//     The generations rows and the 10 s poll while a shown run is live are unchanged.

import { isLiveStatus, type BarGen, type KidLite, type WfGenLite, type WfRunLite } from "@/components/history/historyModel";

type Obj = Record<string, unknown>;

export type WfRaw = { runs: WfRunLite[]; kids: KidLite[]; gens: WfGenLite[]; more: boolean };
export type HeldRows = { wf: WfRaw; bar: { rows: BarGen[]; more: boolean }; trashed: Set<string> };

const GEN_KEYS = ["status", "image_urls", "error", "endpoint"] as const;
const BAR_KEYS = ["status", "mode", "model", "prompt", "params", "image_urls", "error", "created_at", "character_id", "endpoint", "started_by"] as const;

const pick = <T extends object>(held: T, row: Obj, keys: readonly string[]): T => {
  const next: Obj = { ...(held as Obj) };
  for (const k of keys) if (k in row) next[k] = row[k];
  return next as T;
};

/** the "in Trash" chip follows the row's trashed_at (moved to Trash or restored in another tab); absent = unchanged */
function withTrashMark<R extends HeldRows>(raw: R, id: string, row: Obj): R {
  if (!("trashed_at" in row)) return raw;
  const inTrash = !!row.trashed_at;
  if (inTrash === raw.trashed.has(id)) return raw;
  const trashed = new Set(raw.trashed);
  if (inTrash) trashed.add(id);
  else trashed.delete(id);
  return { ...raw, trashed };
}

/** `raw` with the Realtime row laid over the held copy; null when History does not hold that row */
export function patchRows<R extends HeldRows>(raw: R, row: Obj): R | null {
  const id = typeof row.id === "string" ? row.id : null;
  if (!id) return null;
  raw = withTrashMark(raw, id, row);
  const gone = !!row.archived_at;
  const gi = raw.wf.gens.findIndex((g) => g.id === id);
  if (gi >= 0) {
    const gens = gone ? raw.wf.gens.filter((g) => g.id !== id) : raw.wf.gens.map((g, i) => (i === gi ? pick(g, row, GEN_KEYS) : g));
    return { ...raw, wf: { ...raw.wf, gens } };
  }
  const bi = raw.bar.rows.findIndex((g) => g.id === id);
  if (bi >= 0) {
    const rows = gone ? raw.bar.rows.filter((g) => g.id !== id) : raw.bar.rows.map((g, i) => (i === bi ? pick(g, row, BAR_KEYS) : g));
    return { ...raw, bar: { ...raw.bar, rows } };
  }
  return null;
}

/** a status that moves on its own (OP11 12-12: "paused" is live for the views, but a paused run or item moves only when
 *  someone continues it, which changes its status — so a paused one with the same status as last time is settled) */
const moves = (status: string): boolean => status !== "paused" && isLiveStatus(status);

/** the ids of `runs` that were read before with the same status and are settled (see the header): not live, and none of
 *  its held children or outputs live either (a cancelled run's paid step can still be settling) */
export function settledRunIds(prev: WfRaw | null, runs: readonly Pick<WfRunLite, "id" | "status">[]): Set<string> {
  const out = new Set<string>();
  if (!prev) return out;
  const before = new Map(prev.runs.map((r) => [r.id, r.status]));
  const ownerOf = new Map<string, string>(prev.kids.map((k) => [k.id, k.parent_run_id]));
  const moving = new Set<string>();
  for (const k of prev.kids) if (moves(k.status)) moving.add(k.parent_run_id);
  for (const g of prev.gens) if (moves(g.status)) moving.add(ownerOf.get(g.run_id) ?? g.run_id);
  for (const r of runs) if (before.get(r.id) === r.status && !moves(r.status) && !moving.has(r.id)) out.add(r.id);
  return out;
}

// ── HB1: the workflow_runs events that move nothing History reads ──

/** the workflow_runs columns only the background's bookkeeping writes and History never reads: the heartbeat
 *  (next_wake_at), the lease (lease_until, lease_token, lease_by) and updated_at. history-run-event golden C2: none of
 *  them may be in History's selects (RUN_COLS_BY, KID_COLS) */
export const RUN_EVENT_QUIET = ["next_wake_at", "lease_until", "lease_token", "lease_by", "updated_at"] as const;
const QUIET = new Set<string>(RUN_EVENT_QUIET);
/** the rows whose last event is kept (the oldest goes first); a row past it re-reads on its next event */
export const RUN_IMAGES_MAX = 200;

/** a Realtime postgres_changes event as History reads it: the type, the new record, Realtime's errors */
export type RunEvent = { eventType?: string; new: Obj; errors?: readonly unknown[] | null };
/** row id → the row as its events showed it (the columns that came; a later event's are laid over) */
export type RunImages = Map<string, Obj>;

/** JSON equality, key order aside (pure) */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((x, i) => same(x, b[i]));
  }
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && same((a as Obj)[k], (b as Obj)[k]));
}

const holds = (raw: HeldRows | null, id: string): boolean => !!raw && (raw.wf.runs.some((r) => r.id === id) || raw.wf.kids.some((k) => k.id === id));

/** true = this workflow_runs event cannot move anything History shows, so no live re-read (see the header). Updates
 *  `images` (the row's last event) whatever it answers. */
export function runEventMovesNothing(raw: HeldRows | null, ev: RunEvent, images: RunImages): boolean {
  const row = ev.new;
  const id = row && typeof row.id === "string" ? row.id : null;
  if (!id) return false;
  const prev = images.get(id);
  images.delete(id); // set again below: the newest last, so the cap drops the oldest
  if ((ev.errors && ev.errors.length > 0) || (ev.eventType !== "INSERT" && ev.eventType !== "UPDATE")) return false;
  let moved = ev.eventType !== "UPDATE" || !prev;
  if (prev && !moved) {
    for (const k of Object.keys(row)) {
      if (QUIET.has(k)) continue;
      if (!Object.prototype.hasOwnProperty.call(prev, k) || !same(prev[k], row[k])) {
        moved = true;
        break;
      }
    }
  }
  images.set(id, ev.eventType === "UPDATE" && prev ? { ...prev, ...row } : { ...row });
  while (images.size > RUN_IMAGES_MAX) images.delete(images.keys().next().value as string);
  return !moved && holds(raw, id);
}

// History's live updates without re-reading everything (audit 12-07, PF-5). Pure, client-safe, no React.
//   - patchRows(raw, row): a generations Realtime row laid over the row History already holds — a workflow run's output
//     (WfGenLite: status, image_urls, error, endpoint; archived → dropped) or an old bar row (BarGen: its columns).
//     Only the keys the payload carries are taken (Realtime may leave out an unchanged large value). Returns the same
//     object when the row is not held (the caller then re-reads) — `null` = not held.
//   - settledRunIds(prev, runs): the runs whose status is the same as last read and no longer live, with no held child
//     or output still live — their children and outputs are kept from the last read instead of read again (the live
//     re-read reads only the runs still moving).

import { isLiveStatus, type BarGen, type KidLite, type WfGenLite, type WfRunLite } from "@/components/history/historyModel";

type Obj = Record<string, unknown>;

export type WfRaw = { runs: WfRunLite[]; kids: KidLite[]; gens: WfGenLite[]; more: boolean };
export type HeldRows = { wf: WfRaw; bar: { rows: BarGen[]; more: boolean } };

const GEN_KEYS = ["status", "image_urls", "error", "endpoint"] as const;
const BAR_KEYS = ["status", "mode", "model", "prompt", "params", "image_urls", "error", "created_at", "character_id", "endpoint", "started_by"] as const;

const pick = <T extends object>(held: T, row: Obj, keys: readonly string[]): T => {
  const next: Obj = { ...(held as Obj) };
  for (const k of keys) if (k in row) next[k] = row[k];
  return next as T;
};

/** `raw` with the Realtime row laid over the held copy; null when History does not hold that row */
export function patchRows<R extends HeldRows>(raw: R, row: Obj): R | null {
  const id = typeof row.id === "string" ? row.id : null;
  if (!id) return null;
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

/** the ids of `runs` that were read before with the same status and are settled (see the header): not live, and none of
 *  its held children or outputs live either (a cancelled run's paid step can still be settling) */
export function settledRunIds(prev: WfRaw | null, runs: readonly Pick<WfRunLite, "id" | "status">[]): Set<string> {
  const out = new Set<string>();
  if (!prev) return out;
  const before = new Map(prev.runs.map((r) => [r.id, r.status]));
  const ownerOf = new Map<string, string>(prev.kids.map((k) => [k.id, k.parent_run_id]));
  const moving = new Set<string>();
  for (const k of prev.kids) if (isLiveStatus(k.status)) moving.add(k.parent_run_id);
  for (const g of prev.gens) if (isLiveStatus(g.status)) moving.add(ownerOf.get(g.run_id) ?? g.run_id);
  for (const r of runs) if (before.get(r.id) === r.status && !isLiveStatus(r.status) && !moving.has(r.id)) out.add(r.id);
  return out;
}

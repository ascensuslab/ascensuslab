// HK1 (2026-12-13; his yes 05:56Z, lib/keptList.ts): History's list as it stood when the page was LEFT, kept in this
// tab so that coming back paints it at once while the full read (always made, always the one that counts) runs.
//   - What: the hook's state at page scale 1 (Show older not pressed) — the full read's answer (the workflow runs, the bar
//     rows, the old batches, the Trash ids) with Realtime patches and live re-reads laid over it, the character index and
//     the batch figures read so far — as plain JSON. Its key is the page's first read (historyReadUrl(1, true)).
//   - Its time is the last read pass's, not the leave's: a page left open for long is as old as its last read.
//   - useHistoryRuns takes it at mount (once, this keeper, this key, under 10 min) and paints it one task later unless a
//     fresh answer is already in; the full read then replaces it (never a merge). A failed read or none in 10 s → it is
//     taken down and the page says why, as without it.

import { keptList } from "@/lib/keptList";
import { isHistoryAnswer, type HistoryRead } from "@/lib/history/read";
import { historyReadUrl } from "@/lib/early/historyEarly";
import type { Agg } from "@/components/history/batchAggs";
import type { CharacterIndex } from "@/components/history/historyModel";

/** the sessionStorage key */
export const HISTORY_KEPT_KEY = "history-kept:v1";
/** the read a kept list stands for: the first page with the Trash ids (the page's first read, the boot's) */
export const HISTORY_KEPT_READ = historyReadUrl(1, true);

type CharRef = { name: string; avatar: string | null };
export type KeptHistory = {
  page: HistoryRead & { trashed: string[] };
  chars: { byId: [string, CharRef][]; byName: [string, CharRef & { id: string }][] };
  aggs: Record<string, Agg>;
};
/** the hook's state (useHistoryRuns Raw) */
export type HistoryRaw = HistoryRead & { chars: CharacterIndex; trashed: Set<string> };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isRef = (r: unknown): r is CharRef => isObj(r) && typeof r.name === "string" && (r.avatar === null || typeof r.avatar === "string");
const isPairs = (v: unknown, ok: (x: unknown) => boolean): boolean => Array.isArray(v) && v.every((p) => Array.isArray(p) && p.length === 2 && typeof p[0] === "string" && ok(p[1]));

/** the kept shape: the route's answer (with the Trash ids), the character pairs, the figures by batch id. Pure. */
export function isKeptHistory(v: unknown): v is KeptHistory {
  if (!isObj(v) || !isHistoryAnswer(v.page, true) || !isObj(v.chars) || !isObj(v.aggs)) return false;
  return isPairs(v.chars.byId, isRef) && isPairs(v.chars.byName, (r) => isRef(r) && typeof (r as { id?: unknown }).id === "string") && Object.values(v.aggs).every(isObj);
}

export const historyKept = keptList<KeptHistory>(HISTORY_KEPT_KEY, isKeptHistory);
/** sign-out (AccountMenu) */
export const clearHistoryKept = (): void => historyKept.clear();

/** the hook's state → what is kept (plain JSON). Pure. */
export function keptOfRaw(raw: HistoryRaw, aggs: Readonly<Record<string, Agg>>): KeptHistory {
  return {
    page: { wf: raw.wf, bar: raw.bar, batches: raw.batches, trashed: [...raw.trashed] },
    chars: { byId: [...raw.chars.byId], byName: [...raw.chars.byName] },
    aggs: { ...aggs },
  };
}
/** what was kept → the hook's state. Pure. */
export function rawOfKept(k: KeptHistory): HistoryRaw {
  const { trashed, ...page } = k.page;
  return { ...page, chars: { byId: new Map(k.chars.byId), byName: new Map(k.chars.byName) }, trashed: new Set(trashed) };
}

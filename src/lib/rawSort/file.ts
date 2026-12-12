// RS1 (2026-12-08, Adam) · Raw sort — the filing rules, PURE (they read the Library's path rules, src/lib/wardrobe.ts).
//   isSortTriggerPath  a link write that makes a picture a raw: on, at "raw" itself (never raw/done, never a raw folder)
//   firstRawIdsOf      of a link write's pictures, the ones becoming a raw for the FIRST time: before the write, no link of
//                      theirs sat anywhere but Raw (no Clean, no Done) — a picture the person moves back from Clean or
//                      Done to Raw is never sorted (and never moved back to Clean)
//   productMovesOf     a « product » picture's links to move: every link in Raw (raw or a folder under it, never raw/done)
//                      → "clean", grouped per model and path (the compare-and-set groups of wardrobeLinks.casRevertLinks:
//                      `to` = where it sits now, `from` = where it goes — a link moved by someone meanwhile stays put)
//   rawSortRunState    a run's filing stamp (params.rawSort) read defensively
import { isRawTodoPath, normalizeLinkPath } from "@/lib/wardrobe";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const lc = (s: string) => s.toLowerCase();

/** the Clean root a product picture is filed at */
export const SORT_CLEAN_PATH = "clean";
/** runs of the last days are filed (older ones are left as they are) */
export const RAW_SORT_DAYS = 3;
/** a filing is tried this many times at most */
export const RAW_SORT_FILE_TRIES = 5;

/** A link write that makes pictures raws: on, at "raw" exactly (absent path = "raw"). Pure. */
export function isSortTriggerPath(on: boolean, path: string | null | undefined): boolean {
  return on && normalizeLinkPath(path ?? "raw") === "raw";
}

/** Of a link write's pictures, those whose every link BEFORE the write sat in Raw (raw or a raw folder; none counts):
 *  never Clean, never Done. Pure. */
export function firstRawIdsOf(ids: readonly string[], before: ReadonlyMap<string, readonly { path: string }[]>): string[] {
  const out: string[] = [];
  for (const raw of ids) {
    const id = lc(raw);
    if (out.includes(id)) continue;
    if ((before.get(id) ?? before.get(raw) ?? []).every((l) => isRawTodoPath(l.path))) out.push(id);
  }
  return out;
}

/** one compare-and-set move: these pictures' links to `character`, at `to` now, go to `from` (casRevertLinks' words) */
export type SortMove = { character: string; to: string; from: string; ids: string[] };

/** A product picture's moves: every link in Raw (never raw/done) → "clean", one group per (model, path). Pure. */
export function productMovesOf(itemId: string, links: readonly { character: string; path: string }[]): SortMove[] {
  const groups = new Map<string, SortMove>();
  for (const l of links) {
    if (!isRawTodoPath(l.path)) continue;
    const character = lc(l.character);
    const k = `${character}|${l.path}`;
    if (!groups.has(k)) groups.set(k, { character, to: l.path, from: SORT_CLEAN_PATH, ids: [lc(itemId)] });
  }
  return [...groups.values()];
}

/** a run's filing stamp (params.rawSort) */
export type RawSortStamp = { item_id: string; tries: number; filed_at: string | null; product?: boolean; moved?: number; error?: string | null };
/** params.rawSort read defensively; null = not a Raw sort run (or no item). Pure. */
export function rawSortStampOf(v: unknown): RawSortStamp | null {
  if (!isObj(v) || typeof v.item_id !== "string" || !v.item_id) return null;
  return {
    item_id: lc(v.item_id),
    tries: typeof v.tries === "number" && Number.isFinite(v.tries) ? v.tries : 0,
    filed_at: typeof v.filed_at === "string" && v.filed_at ? v.filed_at : null,
    ...(typeof v.product === "boolean" ? { product: v.product } : {}),
    ...(typeof v.moved === "number" ? { moved: v.moved } : {}),
    ...(typeof v.error === "string" ? { error: v.error } : {}),
  };
}

// What was made from an original: ONE rule for what counts (AM2, 2026-12-14 — Adam: "a 4 opens a page with 2 pictures, or
// with none"). Four places say a number for the same runs and must agree, so all four read it here:
//   the ✦ badge and "Done by <her>"   components/originals/outputCounts.ts, through POST /api/originals
//   the page they open                components/originals/OriginalBox.tsx outputsOfRuns
//   AM1's line in the Studio's bar    lib/studio/alreadyMadeServer.ts
// An output = one finished picture or video a tile shows: its row is completed, not in Trash, archived or cleared
// (shownRows), not a step on the way, and holds a file a tile can draw (outputsOfRow). A batch's outputs are its
// children's. PURE and CLIENT-SAFE (goldens: scripts/originals-golden.mts, scripts/already-made-golden.mts).

import { feedFilter } from "@/components/feed/feedList";
import { isStepRow } from "@/components/feed/jobsView";
import { gradedSwapImages, isMediaFile, type GenRow } from "@/lib/jobs";
import { RUN_MODE } from "@/lib/models/types";
import { subtreeIds, type SavedFolderRow } from "@/lib/saved/model";

/** ids a read (they go in the query string) */
export const IDS_PER_READ = 100;
/** the page shows at most this many outputs of one original, so the badge says no more */
export const MAX_SHOWN = 600;
/** the runs one count asks for (POST /api/originals) */
export const COUNT_MAX_RUNS = 1000;

/** PostgREST's page */
const PAGE = 1000;
type Answer = PromiseLike<{ data: unknown; error: { message: string } | null }>;
/** a read's rows; an error throws (the route answers 500, the page then shows no number) */
export async function rowsOf<T>(read: Answer): Promise<T[]> {
  const { data, error } = await read;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}
/** every row of a read, page after page (`read(from, to)` orders by id) */
export async function allRowsOf<T>(read: (from: number, to: number) => Answer): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = await rowsOf<T>(read(from, from + PAGE - 1));
    out.push(...page);
    if (page.length < PAGE) return out;
  }
}

/** what the count reads of a generation */
export const OUT_COLS = "id, run_id, mode, image_urls, workflow:params->workflow, kind:params->run->>kind, swap:params->swap, swapOutputs:params->swapOutputs";
export type OutRow = { id: string; run_id: string; mode: string | null; image_urls: string[] | null; workflow: unknown; kind: string | null; swap: unknown; swapOutputs: unknown };

type Filterable = { eq: (c: string, v: string) => Filterable; is: (c: string, v: null) => Filterable };
/** the rows that count, as a select's filters: finished, not in Trash (`trash`: the column is there), archived or cleared */
export const shownRows = <Q,>(q: Q, trash: boolean): Q => (feedFilter(q, trash) as unknown as Filterable).eq("status", "completed").is("archived_at", null).is("dismissed_at", null) as unknown as Q;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** how many outputs a row stands for, as the tiles draw it (feedItems.ts: a swap's every picture, PN1 2026-12-17 a model
 *  run's every picture — GPT Image's N from one press —, one for anything else; a step on the way, a sound, a 3D file:
 *  none). Pure. */
export function outputsOfRow(r: Omit<OutRow, "id" | "run_id">): number {
  if (isStepRow({ params: { workflow: r.workflow } })) return 0;
  const run = r.mode === RUN_MODE || !!r.kind;
  if (run && r.kind !== "image" && r.kind !== "video") return 0;
  const files = (r.mode === "swap" || r.mode === "krea2" ? gradedSwapImages(r.image_urls, { swap: r.swap, swapOutputs: r.swapOutputs }) : (r.image_urls ?? [])).filter((u) => typeof u === "string" && !!u);
  if (!files.length || !isMediaFile(files[0])) return 0;
  return r.mode === "swap" || isObj(r.swap) || run ? files.length : 1;
}
/** a whole generations row (ROW_COLUMNS) by the same rule */
export function outputsOfGeneration(row: Pick<GenRow, "mode" | "image_urls" | "params">): number {
  const p = isObj(row.params) ? row.params : {};
  const run = isObj(p.run) ? p.run : {};
  return outputsOfRow({ mode: row.mode ?? null, image_urls: row.image_urls ?? null, workflow: p.workflow ?? null, kind: typeof run.kind === "string" ? run.kind : null, swap: p.swap ?? null, swapOutputs: p.swapOutputs ?? null });
}

/** each run asked for → its outputs (0 = none; a batch child's go to its batch). Each row once. Pure. */
export function tallyOf(runs: readonly string[], rows: readonly { id: string; run: string; n: number }[], parentOf: ReadonlyMap<string, string>): Map<string, number> {
  const out = new Map(runs.map((r) => [r, 0]));
  const seen = new Set<string>();
  for (const r of rows) {
    const run = parentOf.get(r.run) ?? r.run;
    const n = out.get(run);
    if (n === undefined || seen.has(r.id)) continue;
    seen.add(r.id);
    out.set(run, n + r.n);
  }
  return out;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** the count's body read back: { runs: [run id] }; anything malformed → null (400) */
export function readCountBody(v: unknown): string[] | null {
  const runs = isObj(v) ? v.runs : null;
  if (!Array.isArray(runs) || !runs.length || runs.length > COUNT_MAX_RUNS) return null;
  return runs.every((r): r is string => typeof r === "string" && UUID_RE.test(r)) ? [...new Set(runs.map((r) => r.toLowerCase()))] : null;
}

// ── saved: in a folder of a model's tree ──
export type FolderLite = Pick<SavedFolderRow, "id" | "parent_id" | "character_id">;
const treeOf = (rows: readonly FolderLite[], top: (f: FolderLite) => boolean): Set<string> => new Set(rows.filter((f) => !f.parent_id && top(f)).flatMap((f) => subtreeIds(rows as readonly SavedFolderRow[], f.id)));
/** her folders: the trees whose top folder is hers. Pure. */
export const herFolders = (rows: readonly FolderLite[], characterId: string): Set<string> => treeOf(rows, (f) => f.character_id?.toLowerCase() === characterId.toLowerCase());
/** the generations that are saved for a model: in HER tree when the generation has a character, in any model's when it has
 *  none. A free folder ("Fails") or another model's does not count. `marks` = a row → the folders that hold it. Pure. */
export function savedForHer(gens: readonly { id: string; character: string | null }[], marks: ReadonlyMap<string, readonly string[]>, folders: readonly FolderLite[]): Set<string> {
  const anyone = treeOf(folders, (f) => !!f.character_id);
  const hers = new Map<string, Set<string>>();
  const out = new Set<string>();
  for (const g of gens) {
    let tree = anyone;
    if (g.character) {
      tree = hers.get(g.character) ?? herFolders(folders, g.character);
      hers.set(g.character, tree);
    }
    if (marks.get(g.id)?.some((f) => tree.has(f))) out.add(g.id);
  }
  return out;
}

// History's reads (OP11, 2026-12-08), shared by the two paths that make them — both with a client that carries the
// signed-in person's session, so row security decides what is read (never the service role):
//   - GET /api/history/read (the page's full read and Show older: one same-origin request; the server sits next to the
//     database, so the dozens of reads below cost milliseconds there instead of a round trip each from the browser);
//   - the browser itself (useHistoryRuns: the live re-reads, an old batch's outputs, and the fallback when the route's
//     answer is not a clean one).
// What is read is described in useHistoryRuns' header. `readHistoryPage` = the three lists one full read asks for.
// The old bar rows' params lose the subtrees no History builder reads (SLIM_DROPPED, by name — the largest ten; the
// history-ui golden SL* pins that the builders never touch them and the saving).

import type { SupabaseClient } from "@supabase/supabase-js";
import { missingColumn } from "@/lib/team";
import { pageAll, readTopRows } from "@/lib/pageAll";
import { readInLanes } from "@/lib/parallel";
import { RAW_SORT_SLUG } from "@/lib/rawSort/definition";
import { fetchBatchList, type BatchRow } from "@/components/history/batchAggs";
import { settledRunIds, type WfRaw } from "@/components/history/historyLive";
import { reelIdOfClip, type BarGen, type BatchGenLite, type KidLite, type WfGenLite, type WfRunLite } from "@/components/history/historyModel";

type Sb = SupabaseClient;
type Obj = Record<string, unknown>;

/** the first page of each source; Show older doubles every page (k = 1, 2, 4 …) */
export const PAGE = { runs: 60, bar: 120, batches: 40 };
const CHUNK = 120;

// `item_count` is a computed field (a batch's item count; null = a single run) — never select `items` itself: the whole
// array is ~96 % of the list's bytes and only its length is needed
export const RUN_COLS =
  "id, status, workflow_id, workflow_slug, name:definition->>name, item_count, error, cost, characterId:inputs->>characterId, model:inputs->>model, characters:inputs->characters, clip:inputs->>clip, params, created_at, started_at";
/** + who started it — RUN_COLS itself stays the one literal the goldens read */
export const RUN_COLS_BY = `${RUN_COLS}, started_by`;
// OC3: + a Clean outfit child's kept try (its tile shows that one — historyModel runFromWorkflow)
export const KID_COLS = "id, parent_run_id, item_index, status, error, kept:outputs->clean->kept";
// + endpoint (the provider that served the row — the lightbox's "Provider"); OC3: + step (the step that made it)
const WF_GEN_COLS =
  "id, status, image_urls, error, created_at, endpoint, run_id, w:params->width, h:params->height, kind:params->run->>kind, ratio:params->run->inputs->>ratio, step:params->workflow->>key";
// prompt + character_id: Open in the Studio reads a swap row's prompt and her id; endpoint: the provider
const BAR_COLS = "id, status, mode, model, prompt, params, image_urls, error, created_at, character_id, endpoint";
/** + who started it (generations.started_by — a Studio carousel's slides, a Playground run carry it) */
const BAR_COLS_BY = `${BAR_COLS}, started_by`;
/** false once the database answered that started_by is not there (the page's life) */
let byCol = true;
const BATCH_GEN_COLS =
  "id, batch_id, status, image_urls, error, created_at, mode, w:params->width, h:params->height, swapOutputs:params->swapOutputs, swapBatch:params->swap->batch";

const chunks = <T,>(list: readonly T[], n = CHUNK): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
};
/** chunk reads at once (each is an index read of a few ms on the database: the wait is the round trip, ≈ 250-400 ms).
 *  OP11 (2026-12-08): one after the other, Show older's 4th press waited 12 × ≈ 330 ms for History's outputs. */
const CHUNK_LANES = 4;
const readChunks = <T, R>(parts: readonly T[][], read: (part: T[]) => PromiseLike<R[]>): Promise<R[]> => readInLanes(parts, CHUNK_LANES, read);
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** the character a run is about: its characterId input, else the first person picked, else the run's params */
function runCharacterId(r: Obj): string | null {
  if (typeof r.characterId === "string" && r.characterId) return r.characterId;
  const list = r.characters;
  if (Array.isArray(list) && isObj(list[0]) && typeof list[0].characterId === "string") return list[0].characterId as string;
  const p = isObj(r.params) ? r.params : {};
  return typeof p.characterId === "string" ? p.characterId : null;
}

/** reel id → its author's handle (trending_items is readable by every signed-in person); a failed read = no names */
async function readReelHandles(sb: Sb, ids: readonly (string | null)[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const want = [...new Set(ids.filter((x): x is string => !!x))];
  // as one chunk after the other: the chunks before the first failed one name their reels, none after it does
  const got = await readChunks(chunks(want), async (part) => {
    const { data, error } = await sb.from("trending_items").select("id, author_handle").in("id", part);
    return [error ? null : ((data ?? []) as { id: string; author_handle: string | null }[])];
  });
  for (const rows of got) {
    if (!rows) return out;
    for (const t of rows) if (t.author_handle) out.set(t.id, t.author_handle);
  }
  return out;
}

/** the top-level runs (a page) + their children + their outputs; `prev` = the last read: a run settled since then keeps
 *  its children and outputs from it (historyLive.settledRunIds) */
export async function readWorkflowRuns(sb: Sb, limit: number, prev: WfRaw | null = null): Promise<WfRaw> {
  // RS1 (2026-12-08): the Library's Raw sort runs (one reader call per new Raw picture — src/lib/rawSortServer.ts) are
  // not tries: left out of History (their cost still counts in Costs)
  // past PostgREST's 1,000-row clamp in pages (readTopRows): Show older at scale 32 asks 1,920 runs
  const read = (cols: string) =>
    readTopRows(limit, (from, to) =>
      sb.from("workflow_runs").select(cols).is("parent_run_id", null).or(`workflow_slug.is.null,workflow_slug.neq.${RAW_SORT_SLUG}`).order("created_at", { ascending: false }).range(from, to),
    );
  let { data, error, full } = await read(byCol ? RUN_COLS_BY : RUN_COLS);
  if (error && byCol && missingColumn(error, "started_by")) {
    byCol = false; // no started_by on this database — the runs without it
    ({ data, error, full } = await read(RUN_COLS));
  }
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Obj[];
  const runs: WfRunLite[] = rows.map((r) => ({
    id: String(r.id),
    status: String(r.status),
    workflow_id: (r.workflow_id as string | null) ?? null,
    workflow_slug: (r.workflow_slug as string | null) ?? null,
    name: (r.name as string | null) ?? null,
    itemCount: typeof r.item_count === "number" ? r.item_count : null,
    error: (r.error as string | null) ?? null,
    cost: isObj(r.cost) ? r.cost : null,
    characterId: runCharacterId(r),
    // BP9: a Blueprints try (its note) opens in Blueprints; the model its stamp names
    ...(isObj(r.params) && typeof r.params.note === "string" ? { note: r.params.note } : {}),
    ...(isObj(r.params) && typeof r.params.model === "string" ? { stampModel: r.params.model } : {}),
    created_at: String(r.created_at),
    started_at: (r.started_at as string | null) ?? null,
    ...(typeof r.started_by === "string" && r.started_by ? { startedBy: r.started_by } : {}),
  }));
  // the reels' handles are read alongside the children and outputs (nothing below needs them)
  const handlesP = readReelHandles(sb, rows.map((r) => reelIdOfClip(r.clip))).catch(() => new Map<string, string>());
  const settled = settledRunIds(prev, runs);
  const keptKids = (prev?.kids ?? []).filter((k) => settled.has(k.parent_run_id));
  const keptOwners = new Set([...settled, ...keptKids.map((k) => k.id)]);
  const batchIds = runs.filter((r) => r.itemCount !== null && !settled.has(r.id)).map((r) => r.id);
  const kids: KidLite[] = [
    ...keptKids,
    ...(await readChunks(chunks(batchIds, 60), (ids) =>
      pageAll<KidLite>((from, to) => sb.from("workflow_runs").select(KID_COLS).in("parent_run_id", ids).order("item_index", { ascending: true }).range(from, to).returns<KidLite[]>()),
    )),
  ];
  const owners = [...runs.filter((r) => r.itemCount === null).map((r) => r.id), ...kids.map((k) => k.id)].filter((id) => !keptOwners.has(id));
  const gens: WfGenLite[] = [
    ...(prev?.gens ?? []).filter((g) => keptOwners.has(g.run_id)),
    ...(await readChunks(chunks(owners), (ids) =>
      pageAll<WfGenLite>((from, to) =>
        sb.from("generations").select(WF_GEN_COLS).in("run_id", ids).is("archived_at", null).order("created_at", { ascending: true }).range(from, to).returns<WfGenLite[]>(),
      ),
    )),
  ];
  const handles = await handlesP;
  rows.forEach((r, i) => {
    const h = handles.get(reelIdOfClip(r.clip) ?? "");
    if (h) runs[i]!.reel = h;
  });
  // more: every page came back whole (readTopRows' full — a dropped duplicate leaves limit − 1 rows of a full read)
  return { runs, kids, gens, more: full };
}

export async function readBarRows(sb: Sb, limit: number): Promise<{ rows: BarGen[]; more: boolean }> {
  // the rows a workflow made belong to their run; a Bulk batch's to the batch
  const base = () => sb.from("generations").select(byCol ? BAR_COLS_BY : BAR_COLS).is("archived_at", null).is("batch_id", null);
  // past PostgREST's 1,000-row clamp in pages (readTopRows): Show older at scale 16 asks 1,920 rows — one read of them
  // answered 1,000, `more` read false and the older rows were never reached (12-08)
  const top = (q: () => ReturnType<typeof base>) => readTopRows(limit, (from, to) => q().order("created_at", { ascending: false }).range(from, to));
  let res = await top(() => base().is("params->workflow", null));
  if (res.error && byCol && missingColumn(res.error, "started_by")) {
    byCol = false; // no started_by on this database — the rows without it
    res = await top(() => base().is("params->workflow", null));
  }
  if (res.error) res = await top(base); // a PostgREST that refuses the JSON path
  if (res.error) throw new Error(res.error.message);
  const all = (res.data ?? []) as unknown as BarGen[];
  const rows = all.filter((g) => !(isObj(g.params) && isObj(g.params.workflow))).map(slimBarRow);
  return { rows, more: res.full }; // readTopRows' full, not the length (a dropped duplicate)
}

export async function readBatchGens(sb: Sb, ids: string[]): Promise<Record<string, BatchGenLite[]>> {
  const out: Record<string, BatchGenLite[]> = {};
  const got = await readChunks(chunks(ids, 30), (part) =>
    pageAll<BatchGenLite & { batch_id: string }>((from, to) =>
      sb.from("generations").select(BATCH_GEN_COLS).in("batch_id", part).order("created_at", { ascending: true }).range(from, to).returns<(BatchGenLite & { batch_id: string })[]>(),
    ),
  );
  for (const g of got) (out[g.batch_id] ??= []).push(g);
  return out;
}

/** The old bar rows' params subtrees no History builder reads (runFromBar, groupCarousels, the row's money), dropped by
 *  name before the rows are kept or sent: the ten largest by size on the team account's 1,118 rows (12-08) — params.prompt
 *  611 kB, run.sent 569, promptMeta 415, swap.refs 164, via 131, run.estimate 100, run.outputs 90, swap.task 86,
 *  analysis 78, atlasKey 66: 2.3 MB of 5.4 MB. A builder that starts reading one of them must take it off this list (the
 *  golden's guard throws on a dropped path). */
export const SLIM_DROPPED = ["prompt", "run.sent", "promptMeta", "swap.refs", "via", "run.estimate", "run.outputs", "swap.task", "analysis", "atlasKey"] as const;

/** params without the SLIM_DROPPED subtrees (a copy along the dropped paths only; the rest shared) */
export function slimParams(params: unknown): unknown {
  if (!isObj(params)) return params;
  const out: Obj = { ...params };
  for (const path of SLIM_DROPPED) {
    const keys = path.split(".");
    let t: Obj = out;
    for (const k of keys.slice(0, -1)) {
      const next = t[k];
      if (!isObj(next)) {
        t = {};
        break;
      }
      t = t[k] = { ...next };
    }
    delete t[keys[keys.length - 1]!];
  }
  return out;
}
const slimBarRow = (g: BarGen): BarGen => (isObj(g.params) ? { ...g, params: slimParams(g.params) as BarGen["params"] } : g);

/** the three lists of one full read (the characters and the Trash ids are read beside it) */
export type HistoryRead = {
  wf: WfRaw;
  bar: { rows: BarGen[]; more: boolean };
  batches: { list: BatchRow[]; more: boolean };
};

/** One full read at page scale k: the workflow runs (`prev` = the last read: its settled runs keep their children and
 *  outputs), the bar rows and — when `batches` — the old batches' own rows (null = not read). */
export async function readHistoryPage(sb: Sb, k: number, prev: WfRaw | null, batches = true): Promise<Omit<HistoryRead, "batches"> & { batches: HistoryRead["batches"] | null }> {
  const [wf, bar, list] = await Promise.all([
    readWorkflowRuns(sb, PAGE.runs * k, prev),
    readBarRows(sb, PAGE.bar * k),
    batches ? fetchBatchList(sb, PAGE.batches * k) : Promise.resolve(null),
  ]);
  return { wf, bar, batches: list };
}

/** The account's rows in Trash (History's "in Trash" chip), read with the session's client: ≤ 2,000 ids, as the Trash
 *  store's own read (src/lib/saved/trash.ts trashedIds). */
export async function readTrashedIdsOf(sb: Sb, accountId: string): Promise<string[]> {
  const { data, error } = await sb.from("generations").select("id").eq("user_id", accountId).not("trashed_at", "is", null).limit(2000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as { id: string }[]).map((r) => r.id);
}

/** the largest page scale the route reads (64 = 3,840 runs + 7,680 bar rows); a larger k is read by the browser */
export const HISTORY_K_MAX = 64;
/** k from the query: a power of two from 1 to HISTORY_K_MAX, else null */
export function readK(raw: string | null): number | null {
  if (raw === null || !/^[1-9][0-9]{0,2}$/.test(raw)) return null;
  const k = Number(raw);
  return k <= HISTORY_K_MAX && (k & (k - 1)) === 0 ? k : null;
}

const isArr = Array.isArray;
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
/** the route's answer has the right shape (`trash`: it carries the Trash ids) — anything else: the browser reads itself */
export function isHistoryAnswer(v: unknown, trash: boolean): v is HistoryRead & { trashed?: string[] } {
  if (!isObj(v) || !isObj(v.wf) || !isObj(v.bar) || !isObj(v.batches)) return false;
  const { wf, bar, batches } = v;
  if (!isArr(wf.runs) || !isArr(wf.kids) || !isArr(wf.gens) || !isBool(wf.more)) return false;
  if (!isArr(bar.rows) || !isBool(bar.more) || !isArr(batches.list) || !isBool(batches.more)) return false;
  return !trash || (isArr(v.trashed) && v.trashed.every((x) => typeof x === "string"));
}

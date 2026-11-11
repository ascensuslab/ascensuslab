// Search · ⌘K — the queries (Hairline A2, 2026-10-13 — round 7 CHANGES §2 "Data it needs"; the brief's "Build" 2).
// SERVER ONLY. One call = one typed query → the groups in their fixed order (src/lib/search/model.ts GROUP_ORDER), at
// most PER_GROUP rows each (+ `more` when there are others; "Show more" asks again for that group alone, MORE_LIMIT).
// Every read is the service role scoped to the caller (user_id = me — the System workflows are the code's own,
// builtins.ts); search only READS. What matches what:
//   Runs      workflow runs (top level): the id prefix (a range on the pk — phase-av), the workflow's name
//             (definition->>name, trigram), the character (its name / agency names → its runs), a state word ("failed",
//             "running", "finished"), a day ("yesterday", "monday", "8 october" in the viewer's time zone)
//   Outputs   the outputs of the runs an id prefix names ("fde5" → fde5/c-001 …, "fde5/c-008" → that one), a batch item's
//             label (params->>label, trigram) → its output
//   Reviews   the title / the agent's note (trigram), "rv_3c1a" / an id prefix, "Plan 3" / "plan", the runs an id names
//             (run_ids overlap — Results 2 and Plan 2 match "fde5")
//   Characters the name (trigram), the agency's names (character_agency_names, trigram), the 8-hex id
//   Workflows the user's (name, trigram) and the System ones (the code's), and the workflows the matched runs used
//             ("ran fde5")
//   Models    the catalog (name, id, family, tags — listCatalog's rule), curated first; never a host
//   Trending  the agency's followed profiles (handle, name) and its tags — the feed's own answer, cached 5 min, given
//             1.5 s (a slow feed leaves the group out; the rest of the answer never waits on it)
//   text      notes and prompts on generations (prompt, params->>prompt, params->run->inputs->>prompt, params->>note)
//             and run notes (params->>note) — the row's output, the matched words marked
// A row is built with History's own model (historyModel.runFromWorkflow / rowCells), so a run reads the same words here
// as in History ("26 finished · 2 failed · $19.84"; a zero spend never shows).
import type { SupabaseClient } from "@supabase/supabase-js";
import { runFromBar, runFromBatch, runFromWorkflow, rowCells, stillOf, type BarGen, type BatchGenLite, type BatchLite, type CharacterIndex, type HistRun, type HistTile, type KidLite, type WfGenLite, type WfRunLite } from "@/components/history/historyModel";
import { aggregateGens, type AggGen } from "@/components/history/batchAggs";
import { DEFAULT_IMAGE_GPU_SEC, DEFAULT_VIDEO_GPU_SEC, gpuUsd, rowGpuSeconds } from "@/lib/pricing";
import { KIND_LABEL, cardState, tilesOf } from "@/lib/reviews/logic";
import type { ReviewRow } from "@/lib/reviews/types";
import { chipLine, stepChips, type Names, type StepLike } from "@/components/workflows/libraryView";
import { capabilityOf, cheapestTier, displayIdOf, modelHref, modelNameOf, unitOf } from "@/components/playground/catalogView";
import { fmtRate } from "@/components/models/modelsView";
import type { CatalogEntry } from "@/lib/models/types";
import { runShortId } from "@/lib/displayIds";
import { avatarOf, slotFaces } from "@/lib/characterAvatarServer";
import {
  GROUP_LABEL,
  GROUP_ORDER,
  HREF,
  MORE_LIMIT,
  PER_GROUP,
  SEARCH_COPY,
  dayRange,
  idRange,
  ratioWord,
  rowChip,
  snippetOf,
  type GroupKey,
  type Parsed,
  type SearchAnswer,
  type SearchGroup,
  type SearchRow,
} from "@/lib/search/model";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** what the search reads besides the database — injected, so the golden runs it offline */
export type SystemWorkflow = { ref: string; name: string; steps: readonly StepLike[] };
export type TrendingIndex = { profiles: { handle: string; name: string; avatar_url: string | null; network: string; reel_count: number }[]; tags: { slug: string; name: string }[] };
export type SearchDeps = {
  /** the whole catalog (listCatalog({ all: true })) */
  catalog: () => readonly CatalogEntry[];
  /** the curated ids (listed first) */
  curated: () => ReadonlySet<string>;
  /** the System workflows (builtins.ts) */
  system: () => readonly SystemWorkflow[];
  /** the names the step chips read (the catalog, the LLMs, the GPU workers) */
  names: Names;
  /** the agency's profiles + tags for this user; null = none */
  trending: (userId: string) => Promise<TrendingIndex | null>;
  now: () => number;
};
export type SearchOptions = {
  /** the browser's getTimezoneOffset() (the day words) */
  tzo: number;
  /** "Show more": this group alone, up to MORE_LIMIT */
  group?: GroupKey | null;
};

// LT1 (2026-11-04): `item_count` = phase-bx's computed field (History's RUN_COLS — useHistoryRuns.ts — in step): a batch's
// item count, null = a single run; was `items`, the whole array
const RUN_COLS =
  "id, status, workflow_id, workflow_slug, name:definition->>name, item_count, error, cost, characterId:inputs->>characterId, params, created_at, started_at";
const KID_COLS = "id, parent_run_id, item_index, status, error";
const GEN_COLS =
  "id, status, image_urls, error, created_at, run_id:params->workflow->>runId, w:params->width, h:params->height, kind:params->run->>kind, ratio:params->run->inputs->>ratio";
const BAR_COLS = "id, status, mode, model, params, image_urls, error, created_at";
const BATCH_COLS = "id, name, total, status, params, created_at";
const BATCH_GEN_COLS =
  "id, batch_id, status, image_urls, error, created_at, mode, w:params->width, h:params->height, swapOutputs:params->swapOutputs, swapBatch:params->swap->batch";
const AGG_GEN_COLS =
  "batch_id, status, image_urls, atlasUsd:params->atlasUsd, analysisUsd:params->analysisUsd, swapBatch:params->swap->batch, swapOutputs:params->swapOutputs, gpuSeconds:params->gpuSeconds, promptUsd:params->promptMeta->usd, carouselId:params->carousel->>id, itemId:params->bulk->>itemId";
const REVIEW_COLS = "id, number, kind, title, status, run_ids, items, decisions, settings, note, locked_at, character_id, workflow_id, model, created_at, updated_at";

/** the rows a query answered (an error = none: search never fails the palette for one group) */
async function rows<T = Obj>(q: PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  try {
    const { data, error } = await q;
    if (error || !Array.isArray(data)) return [];
    return data as T[];
  } catch {
    return [];
  }
}
const uniqBy = <T,>(list: readonly T[], key: (t: T) => string): T[] => {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const x of list) {
    const k = key(x);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(x);
  }
  return out;
};
const newestFirst = (a: Obj, b: Obj) => Date.parse(str(b.created_at)) - Date.parse(str(a.created_at));
const chunks = <T,>(list: readonly T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
};
const pad3 = (n: number) => String(Math.max(1, Math.floor(n))).padStart(3, "0");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const join = (parts: readonly (string | null | undefined | false)[]) => parts.filter((p): p is string => !!p).join(" · ");

/** "X as any subject" (useCharacterData.characterRowsFilter — kept in step: character_id, params.characterIds, a model
 *  run's params.run.characterId; that module is a client one, so the words are repeated here) */
const characterRowsFilter = (id: string) => `character_id.eq.${id},params->characterIds.cs.["${id}"],params->run->>characterId.eq.${id}`;

// ── the characters (the run rows' names + avatars; the Characters group) ────────────────────────────────────────────
// UI4 (2026-11-11 — DECISIONS 6): an avatar is lib/characters characterAvatar's rule — slot 01's original, else her thumbnail
// (avatar_url), else none; an unslotted ★ face is no longer one. `faces` = each character's slot-01 picture, read by the one
// server read (src/lib/characterAvatarServer.ts, shared with the Reviews' names). Before phase-cf (no slot column) that read
// answers no faces, and every avatar is avatar_url. INT1: `gender` rides along — a woman with no avatar gets her 01 figure in
// the row (characterRow's lead `figure`), a man none.
type CharRow = { id: string; name: string; gender?: string | null; avatar_url: string | null; created_at: string; updated_at?: string | null };
async function readCharacters(admin: SupabaseClient, userId: string): Promise<{ list: CharRow[]; idx: CharacterIndex; faces: Map<string, string> }> {
  const list = await rows<CharRow>(admin.from("characters").select("id, name, gender, avatar_url, created_at, updated_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(500));
  const faces = await slotFaces(admin, userId, list.map((c) => c.id));
  const byId = new Map<string, { name: string; avatar: string | null }>();
  const byName = new Map<string, { id: string; name: string; avatar: string | null }>();
  for (const c of list) {
    const avatar = avatarOf(faces.get(c.id), c.avatar_url);
    byId.set(c.id, { name: c.name, avatar });
    byName.set(c.name.toLowerCase(), { id: c.id, name: c.name, avatar });
  }
  return { list, idx: { byId, byName }, faces };
}

// ── runs → HistRuns (History's builders) ─────────────────────────────────────────────────────────────────────────────
function wfRunOf(r: Obj): WfRunLite {
  const p = isObj(r.params) ? r.params : {};
  return {
    id: String(r.id),
    status: String(r.status),
    workflow_id: (r.workflow_id as string | null) ?? null,
    workflow_slug: (r.workflow_slug as string | null) ?? null,
    name: (r.name as string | null) ?? null,
    itemCount: typeof r.item_count === "number" ? r.item_count : null,
    error: (r.error as string | null) ?? null,
    cost: isObj(r.cost) ? r.cost : null,
    characterId: str(r.characterId) || str(p.characterId) || null,
    created_at: String(r.created_at),
    started_at: (r.started_at as string | null) ?? null,
  };
}
async function histRuns(admin: SupabaseClient, userId: string, runs: readonly WfRunLite[], idx: CharacterIndex): Promise<HistRun[]> {
  if (!runs.length) return [];
  const batchIds = runs.filter((r) => r.itemCount !== null).map((r) => r.id);
  const kids: KidLite[] = [];
  for (const ids of chunks(batchIds, 60)) {
    kids.push(...(await rows<KidLite>(admin.from("workflow_runs").select(KID_COLS).eq("user_id", userId).in("parent_run_id", ids).order("item_index", { ascending: true }).limit(5000))));
  }
  const owners = [...runs.filter((r) => r.itemCount === null).map((r) => r.id), ...kids.map((k) => k.id)];
  const gens: WfGenLite[] = [];
  for (const ids of chunks(owners, 120)) {
    gens.push(
      ...(await rows<WfGenLite>(
        admin.from("generations").select(GEN_COLS).eq("user_id", userId).in("params->workflow->>runId", ids).is("archived_at", null).order("created_at", { ascending: true }).limit(5000),
      )),
    );
  }
  // each generation filed under its top-level run (a batch child's under its parent)
  const ownerOf = new Map<string, string>(kids.map((k) => [k.id, k.parent_run_id]));
  const gensOf = new Map<string, WfGenLite[]>();
  for (const g of gens) {
    const top = ownerOf.get(g.run_id) ?? g.run_id;
    (gensOf.get(top) ?? gensOf.set(top, []).get(top)!).push(g);
  }
  return runs.map((r) => runFromWorkflow(r, kids.filter((k) => k.parent_run_id === r.id), gensOf.get(r.id) ?? [], idx));
}

/** an old bar row's money — History's barMoney (useHistoryRuns.ts) without its client modules: a BYOK row (Wan, an
 *  upscale, a carousel slide, a model run) = params.atlasUsd + params.analysisUsd; a GPU row (a swap, the removed image
 *  pipeline) = its GPU seconds at list price. (An upscale with no stamped atlasUsd reads 0 here, where History
 *  multiplies its source seconds — a zero is never shown, so it only leaves the figure out.) */
export function barMoney(g: Pick<BarGen, "mode" | "params">): number {
  const p = isObj(g.params) ? g.params : {};
  const pos = (v: unknown) => (Number(v) > 0 ? Number(v) : 0);
  const byok = !!p.wan || g.mode === "upscale" || isObj(p.upscale) || g.mode === "carousel" || isObj(p.carousel) || g.mode === "model" || isObj(p.run);
  if (byok) return pos(p.atlasUsd) + pos(p.analysisUsd);
  const sec = rowGpuSeconds(p);
  return gpuUsd(sec ?? ((g.mode ?? "").startsWith("video") ? DEFAULT_VIDEO_GPU_SEC : DEFAULT_IMAGE_GPU_SEC));
}

// ── the rows ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const VIDEO_RE = /\.(mp4|webm|mov|m4v)(\?|#|$)/i;
/** a run's row (CHANGES §2 "Row patterns": Runs) */
export function runRow(h: HistRun): SearchRow {
  const c = rowCells(h);
  const multi = h.items > 1;
  const videos = h.tiles.filter((t) => t.video).length;
  const noun = videos >= h.tiles.length - videos ? "clip" : "picture";
  const singleFailed = !multi && h.failed > 0;
  const sub = multi
    ? join([h.workflow, h.character, !h.live && plural(h.items, noun), c.ok, h.failed > 0 && `${h.failed} failed`, c.spent])
    : singleFailed
      ? join([h.workflow, h.character, SEARCH_COPY.failed, h.error])
      : join([h.workflow, h.character, c.ok, c.spent]);
  const lead = h.tiles.find((t) => t.state === "done") ?? h.tiles[0] ?? null;
  return {
    key: `run:${h.id}`,
    kind: "run",
    label: h.short,
    mono: true,
    sub,
    failed: singleFailed,
    running: h.live,
    at: h.at,
    href: h.runHref ?? HREF.barRun(h.id),
    lead: { type: "still", src: lead?.still ?? null, ar: lead?.ar ?? 9 / 16, failed: singleFailed },
    chip: h.short,
  };
}
/** an output's row (Outputs: "{run}/c-NNN" · "{workflow} · {ratio}"; failed → "Failed · {error}" in red) */
export function outputRow(h: HistRun, t: HistTile, label?: string | null): SearchRow {
  const failed = t.state === "fail";
  const sub = failed ? join([SEARCH_COPY.failed, t.error]) : join([label, h.workflow, t.state === "done" ? ratioWord(t.ar) : null]);
  return {
    key: `out:${t.key}`,
    kind: "output",
    label: t.displayId,
    mono: true,
    sub,
    failed,
    running: t.state === "work",
    at: null,
    href: t.runHref ?? h.runHref ?? HREF.barRun(h.id, t.displayId.includes("/") ? t.displayId.split("/")[1] : null),
    lead: { type: "still", src: t.still, ar: t.ar, failed },
    chip: t.displayId,
  };
}
type ReviewLite = Pick<ReviewRow, "id" | "number" | "kind" | "title" | "status" | "run_ids" | "items" | "decisions" | "settings" | "locked_at" | "updated_at" | "created_at">;
/** a review's row (Reviews: "Plan 3" · "{title} · {state}[ · run {id}]") */
export function reviewRow(r: ReviewLite): SearchRow {
  const label = `${KIND_LABEL[r.kind] ?? r.kind} ${r.number}`;
  const st = cardState(r as ReviewRow);
  const sub = join([r.title, st.run ? `${st.word} ${st.run}` : st.word]);
  const tile = tilesOf(r as ReviewRow, 1).tiles[0] ?? null;
  const src = tile ? (tile.poster ?? (tile.video ? stillOf(tile.url) : tile.url)) : null;
  return {
    key: `review:${r.id}`,
    kind: "review",
    label,
    mono: false,
    sub,
    failed: false,
    at: r.updated_at ?? r.created_at,
    href: HREF.review(r.id),
    lead: { type: "still", src, ar: tile?.video === false ? 3 / 4 : 9 / 16, failed: !!tile?.failed },
    chip: rowChip("review", label, sub),
  };
}
/** a character's row ("57ca70db · 196 videos" — the client adds "· last used today"); INT1: no avatar and not a man → the lead
 *  draws her 01 figure (`figure`) */
export function characterRow(c: { id: string; name: string; gender?: string | null }, avatar: string | null, videos: number | null, last: string | null): SearchRow {
  const short = c.id.replace(/-/g, "").slice(0, 8);
  return {
    key: `char:${c.id}`,
    kind: "character",
    label: c.name,
    mono: false,
    sub: join([short, videos !== null && plural(videos, "video")]),
    failed: false,
    lastUsedAt: last,
    href: HREF.character(c.id),
    lead: { type: "avatar", src: avatar, ...(!avatar && c.gender !== "man" ? { figure: true } : {}) },
    chip: c.name,
  };
}
/** a workflow's row ("Yours · Gemini 3.8 Flash → Wan 3.0 · ran fde5" / "System · …") */
export function workflowRow(w: { ref: string; name: string; steps: readonly StepLike[]; system: boolean }, names: Names, ran: string | null): SearchRow {
  const line = chipLine(stepChips(w.steps, names));
  return {
    key: `wf:${w.ref}`,
    kind: "workflow",
    label: w.name,
    mono: false,
    sub: join([w.system ? SEARCH_COPY.system : SEARCH_COPY.yours, line, ran && SEARCH_COPY.ran(ran)]),
    failed: false,
    href: HREF.workflow(w.ref),
    lead: { type: "icon", icon: "workflow" },
    chip: w.name,
  };
}
/** a model's row ("Wan 3.0 Prime" · "Reference to video · $0.0612 / s"; no price → the capability alone — never a zero) */
export function modelRow(e: CatalogEntry): SearchRow {
  const t = cheapestTier(e);
  const name = modelNameOf(e);
  return {
    key: `model:${e.id}`,
    kind: "model",
    label: name,
    mono: false,
    sub: join([capabilityOf(e).cap, t && `${fmtRate(t.usd)} ${unitOf(t.unit)}`, displayIdOf(e)]),
    failed: false,
    href: modelHref(e),
    lead: { type: "icon", icon: "model" },
    chip: name,
  };
}

// ── the matches, group by group ─────────────────────────────────────────────────────────────────────────────────────
type Ctx = {
  admin: SupabaseClient;
  userId: string;
  p: Parsed;
  limit: number;
  tzo: number;
  deps: SearchDeps;
  chars: Awaited<ReturnType<typeof readCharacters>>;
};
/** the top-level runs the query names, newest first (+ how they matched: the hex ones feed Outputs / Reviews / Workflows) */
async function matchRuns(x: Ctx, charIds: readonly string[]): Promise<{ all: WfRunLite[]; byHex: WfRunLite[] }> {
  const { admin, userId, p, limit } = x;
  const base = () => admin.from("workflow_runs").select(RUN_COLS).eq("user_id", userId).is("parent_run_id", null);
  const L = limit + 1;
  const jobs: Promise<Obj[]>[] = [];
  const hexJob = p.hex ? rows(base().gte("id", idRange(p.hex).gte).lte("id", idRange(p.hex).lte).order("created_at", { ascending: false }).limit(L)) : Promise.resolve([] as Obj[]);
  if (!p.item) {
    jobs.push(rows(base().ilike("definition->>name", p.like).order("created_at", { ascending: false }).limit(L)));
    if (charIds.length) {
      jobs.push(rows(base().in("inputs->>characterId", [...charIds]).order("created_at", { ascending: false }).limit(L)));
      jobs.push(rows(base().in("params->>characterId", [...charIds]).order("created_at", { ascending: false }).limit(L)));
    }
    if (p.status === "failed") jobs.push(rows(base().eq("status", "failed").order("created_at", { ascending: false }).limit(L)));
    if (p.status === "running") jobs.push(rows(base().in("status", ["queued", "running", "paused"]).order("created_at", { ascending: false }).limit(L)));
    if (p.status === "finished") jobs.push(rows(base().eq("status", "done").order("created_at", { ascending: false }).limit(L)));
    const day = p.day ? dayRange(p.day, x.deps.now(), x.tzo) : null;
    if (day) jobs.push(rows(base().gte("created_at", day.from).lt("created_at", day.to).order("created_at", { ascending: false }).limit(L)));
  }
  const [hex, ...rest] = await Promise.all([hexJob, ...jobs]);
  const byHex = hex.map(wfRunOf);
  const all = uniqBy([...hex, ...rest.flat()].sort(newestFirst), (r) => String(r.id)).map(wfRunOf);
  return { all, byHex };
}

/** the old bar rows the query names (D10 — History still lists them as runs): generations with no batch and no
 *  workflow stamp; the id prefix, the character, a state word, a day (their words are matched in the text group) */
async function matchBar(x: Ctx, charIds: readonly string[]): Promise<{ all: BarGen[]; byHex: BarGen[] }> {
  const { admin, userId, p, limit } = x;
  const base = () => admin.from("generations").select(BAR_COLS).eq("user_id", userId).is("archived_at", null).is("batch_id", null).is("params->workflow", null);
  const L = limit + 1;
  const hexJob = p.hex ? rows<BarGen>(base().gte("id", idRange(p.hex).gte).lte("id", idRange(p.hex).lte).order("created_at", { ascending: false }).limit(L)) : Promise.resolve([] as BarGen[]);
  const jobs: Promise<BarGen[]>[] = [];
  if (!p.item) {
    // "X as any subject" — the Characters page's own rule (characterRowsFilter below), one or() for every character
    if (charIds.length) jobs.push(rows<BarGen>(base().or(charIds.slice(0, 8).map(characterRowsFilter).join(",")).order("created_at", { ascending: false }).limit(L)));
    if (p.status === "failed") jobs.push(rows<BarGen>(base().eq("status", "failed").order("created_at", { ascending: false }).limit(L)));
    if (p.status === "running") jobs.push(rows<BarGen>(base().in("status", ["pending", "processing", "preparing", "submitted", "starting"]).order("created_at", { ascending: false }).limit(L)));
    if (p.status === "finished") jobs.push(rows<BarGen>(base().eq("status", "completed").order("created_at", { ascending: false }).limit(L)));
    const day = p.day ? dayRange(p.day, x.deps.now(), x.tzo) : null;
    if (day) jobs.push(rows<BarGen>(base().gte("created_at", day.from).lt("created_at", day.to).order("created_at", { ascending: false }).limit(L)));
  }
  const [hex, ...rest] = await Promise.all([hexJob, ...jobs]);
  return { all: uniqBy([...hex, ...rest.flat()], (g) => g.id).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)), byHex: hex };
}

/** the old Bulk batches the query names (D10 — History lists each as one run): the id prefix, the character, a state
 *  word, a day */
type BatchRow = { id: string; name: string | null; total: number; status: string; params: Obj | null; created_at: string };
async function matchBatches(x: Ctx, charIds: readonly string[]): Promise<{ all: BatchRow[]; byHex: BatchRow[] }> {
  const { admin, userId, p, limit } = x;
  const base = () => admin.from("bulk_batches").select(BATCH_COLS).eq("user_id", userId).is("archived_at", null);
  const L = limit + 1;
  const hexJob = p.hex ? rows<BatchRow>(base().gte("id", idRange(p.hex).gte).lte("id", idRange(p.hex).lte).order("created_at", { ascending: false }).limit(L)) : Promise.resolve([] as BatchRow[]);
  const jobs: Promise<BatchRow[]>[] = [];
  if (!p.item) {
    // the batch's name ("Showcase — beach set"; a small table, no index needed)
    jobs.push(rows<BatchRow>(base().ilike("name", p.like).order("created_at", { ascending: false }).limit(L)));
    // the character: bulk_batches has no character column since phase-u — the batch's rows carry it
    if (charIds.length) {
      jobs.push(
        (async () => {
          const owned = await rows<{ batch_id: string }>(
            admin.from("generations").select("batch_id").eq("user_id", userId).not("batch_id", "is", null).or(charIds.slice(0, 8).map(characterRowsFilter).join(",")).order("created_at", { ascending: false }).limit(200),
          );
          const ids = [...new Set(owned.map((o) => o.batch_id))].slice(0, L);
          return ids.length ? rows<BatchRow>(base().in("id", ids).order("created_at", { ascending: false }).limit(L)) : [];
        })(),
      );
    }
    if (p.status === "failed" || p.status === "finished") jobs.push(rows<BatchRow>(base().eq("status", "done").order("created_at", { ascending: false }).limit(L)));
    if (p.status === "running") jobs.push(rows<BatchRow>(base().in("status", ["preparing", "running"]).order("created_at", { ascending: false }).limit(L)));
    const day = p.day ? dayRange(p.day, x.deps.now(), x.tzo) : null;
    if (day) jobs.push(rows<BatchRow>(base().gte("created_at", day.from).lt("created_at", day.to).order("created_at", { ascending: false }).limit(L)));
  }
  const [hex, ...rest] = await Promise.all([hexJob, ...jobs]);
  return { all: uniqBy([...hex, ...rest.flat()], (b) => b.id).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)), byHex: hex };
}
/** batches → HistRuns with every output (History's runFromBatch over the batch's own generations + its aggregates) */
async function batchRuns(admin: SupabaseClient, userId: string, list: readonly BatchRow[], idx: CharacterIndex): Promise<HistRun[]> {
  if (!list.length) return [];
  const ids = list.map((b) => b.id);
  const [gens, aggRows] = await Promise.all([
    rows<BatchGenLite & { batch_id: string }>(admin.from("generations").select(BATCH_GEN_COLS).eq("user_id", userId).in("batch_id", ids).order("created_at", { ascending: true }).limit(5000)),
    rows<AggGen>(admin.from("generations").select(AGG_GEN_COLS).eq("user_id", userId).in("batch_id", ids).order("created_at", { ascending: true }).limit(5000)),
  ]);
  const agg = aggregateGens(aggRows);
  return list.map((b) => {
    const a = agg.get(b.id);
    const lite: BatchLite = { ...b, done: a?.done ?? 0, failed: a?.failed ?? 0, running: a?.running ?? 0, thumbs: a?.thumbs ?? [], atlasUsd: a?.atlasUsd, analysisUsd: a?.analysisUsd, swapUsd: a?.swapUsd };
    return runFromBatch(lite, gens.filter((g) => g.batch_id === b.id), idx);
  });
}

async function matchCharacters(x: Ctx): Promise<CharRow[]> {
  const { admin, userId, p, limit, chars } = x;
  const L = limit + 1;
  const [byName, byAgency, byHex] = await Promise.all([
    p.item ? Promise.resolve([] as CharRow[]) : rows<CharRow>(admin.from("characters").select("id, name, gender, avatar_url, created_at").eq("user_id", userId).ilike("name", p.like).limit(L)),
    p.item ? Promise.resolve([] as { character_id: string }[]) : rows<{ character_id: string }>(admin.from("character_agency_names").select("character_id").eq("user_id", userId).ilike("name_lower", p.like.toLowerCase()).limit(L)),
    p.hex && p.hex.length <= 32 && !p.item ? rows<CharRow>(admin.from("characters").select("id, name, gender, avatar_url, created_at").eq("user_id", userId).gte("id", idRange(p.hex).gte).lte("id", idRange(p.hex).lte).limit(L)) : Promise.resolve([] as CharRow[]),
  ]);
  const byId = new Map(chars.list.map((c) => [c.id, c]));
  const agency = byAgency.map((a) => byId.get(a.character_id)).filter((c): c is CharRow => !!c);
  return uniqBy([...byHex, ...byName, ...agency], (c) => c.id);
}

const NOT_AUDIO = "params->run->>kind.is.null,params->run->>kind.neq.audio";
async function characterStats(admin: SupabaseClient, userId: string, id: string): Promise<{ videos: number | null; last: string | null }> {
  try {
    const { data, count, error } = await admin
      .from("generations")
      .select("created_at", { count: "exact" })
      .eq("user_id", userId)
      .or(characterRowsFilter(id))
      .or(NOT_AUDIO)
      .is("archived_at", null)
      .is("dismissed_at", null)
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) return { videos: null, last: null };
    return { videos: count ?? null, last: (data?.[0] as { created_at?: string } | undefined)?.created_at ?? null };
  } catch {
    return { videos: null, last: null };
  }
}

async function matchReviews(x: Ctx, runUuids: readonly string[]): Promise<ReviewLite[]> {
  const { admin, userId, p, limit } = x;
  const L = limit + 1;
  const base = () => admin.from("reviews").select(REVIEW_COLS).eq("user_id", userId);
  const jobs: Promise<ReviewLite[]>[] = [];
  if (!p.item) jobs.push(rows<ReviewLite>(base().or(`title.ilike.${p.like},note.ilike.${p.like}`).order("updated_at", { ascending: false }).limit(L)));
  const prefix = p.review ?? (p.item ? null : p.hex);
  if (prefix) jobs.push(rows<ReviewLite>(base().gte("id", idRange(prefix).gte).lte("id", idRange(prefix).lte).order("updated_at", { ascending: false }).limit(L)));
  if (p.reviewKind) {
    let q = base().eq("kind", p.reviewKind.kind);
    if (p.reviewKind.number !== null) q = q.eq("number", p.reviewKind.number);
    jobs.push(rows<ReviewLite>(q.order("updated_at", { ascending: false }).limit(L)));
  }
  if (runUuids.length) jobs.push(rows<ReviewLite>(base().overlaps("run_ids", [...runUuids]).order("updated_at", { ascending: false }).limit(L)));
  const all = (await Promise.all(jobs)).flat();
  return uniqBy(all, (r) => r.id).sort((a, b) => Date.parse(b.updated_at ?? b.created_at) - Date.parse(a.updated_at ?? a.created_at));
}

type WfLite = { ref: string; name: string; steps: readonly StepLike[]; system: boolean };
const stepsOf = (def: unknown): StepLike[] => (isObj(def) && Array.isArray(def.steps) ? (def.steps as StepLike[]) : []);
async function matchWorkflows(x: Ctx, ranBy: ReadonlyMap<string, string>): Promise<{ list: WfLite[]; ran: Map<string, string> }> {
  const { admin, userId, p, limit, deps } = x;
  const L = limit + 1;
  const t = p.text.toLowerCase();
  const mine = p.item
    ? []
    : await rows<{ id: string; name: string; definition: unknown }>(
        admin.from("workflows").select("id, name, definition").eq("user_id", userId).is("archived_at", null).neq("created_by", "system").ilike("name", p.like).order("updated_at", { ascending: false }).limit(L),
      );
  const sys = p.item ? [] : deps.system().filter((w) => w.name.toLowerCase().includes(t));
  // the workflows the matched runs used ("ran fde5"), read by ref
  const usedRefs = [...ranBy.keys()];
  const usedIds = usedRefs.filter((r) => !r.startsWith("builtin:"));
  const used = usedIds.length
    ? await rows<{ id: string; name: string; definition: unknown }>(admin.from("workflows").select("id, name, definition").eq("user_id", userId).in("id", usedIds).limit(L))
    : [];
  const list: WfLite[] = uniqBy(
    [
      ...used.map((w) => ({ ref: w.id, name: w.name, steps: stepsOf(w.definition), system: false })),
      ...deps.system().filter((w) => ranBy.has(w.ref)).map((w) => ({ ...w, system: true })),
      ...mine.map((w) => ({ ref: w.id, name: w.name, steps: stepsOf(w.definition), system: false })),
      ...sys.map((w) => ({ ...w, system: true })),
    ],
    (w) => w.ref,
  );
  // the rest: their last run ("ran 9a31") — one small read each, the shown ones only
  const ran = new Map(ranBy);
  await Promise.all(
    list.slice(0, limit).filter((w) => !ran.has(w.ref)).map(async (w) => {
      const col = w.ref.startsWith("builtin:") ? "workflow_slug" : "workflow_id";
      const last = await rows<{ id: string }>(admin.from("workflow_runs").select("id").eq("user_id", userId).is("parent_run_id", null).eq(col, w.ref).order("created_at", { ascending: false }).limit(1));
      if (last[0]) ran.set(w.ref, runShortId(last[0].id));
    }),
  );
  return { list, ran };
}

/** the catalog's rule (listCatalog: every word in id + name + family + tags) — over the display id too; curated first */
function matchModels(x: Ctx): CatalogEntry[] {
  const words = x.p.text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length || x.p.item) return [];
  const cur = x.deps.curated();
  const hits = x.deps.catalog().filter((e) => {
    const hay = [e.id, displayIdOf(e), e.name, modelNameOf(e), e.family, ...(e.tags ?? [])].join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  return [...hits.filter((e) => cur.has(e.id)), ...hits.filter((e) => !cur.has(e.id))];
}

const TRENDING_WAIT_MS = 1500;
async function matchTrending(x: Ctx): Promise<SearchRow[]> {
  const { p } = x;
  // an id never names a handle or a tag; the agency is asked for words only
  if (p.item || p.review || p.hex) return [];
  const t = p.text.toLowerCase().replace(/^[@#]/, "");
  if (t.length < 2) return [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const idx = await Promise.race([
    x.deps.trending(x.userId).catch(() => null),
    new Promise<null>((res) => {
      timer = setTimeout(() => res(null), TRENDING_WAIT_MS);
    }),
  ]);
  if (timer) clearTimeout(timer);
  if (!idx) return [];
  const profiles = idx.profiles
    .filter((pr) => pr.handle.toLowerCase().includes(t) || pr.name.toLowerCase().includes(t))
    .map<SearchRow>((pr) => ({
      key: `profile:${pr.network}:${pr.handle}`,
      kind: "profile",
      label: `@${pr.handle}`,
      mono: false,
      sub: join([pr.name !== pr.handle && pr.name, pr.reel_count > 0 && plural(pr.reel_count, "reel"), pr.network]),
      failed: false,
      href: HREF.profile(pr.handle, pr.network),
      lead: { type: "avatar", src: pr.avatar_url },
      chip: `@${pr.handle}`,
    }));
  const tags = idx.tags
    .filter((tg) => tg.slug.toLowerCase().includes(t) || tg.name.toLowerCase().includes(t))
    .map<SearchRow>((tg) => ({
      key: `tag:${tg.slug}`,
      kind: "tag",
      label: `#${tg.name}`,
      mono: false,
      sub: "Tag",
      failed: false,
      href: HREF.tag(tg.slug),
      lead: { type: "icon", icon: "tag" },
      chip: `#${tg.name}`,
    }));
  return [...profiles, ...tags];
}

type TextGen = { id: string; batch_id: string | null; status: string; image_urls: string[] | null; created_at: string; run_id: string | null; prompt: string | null; p1: string | null; p2: string | null; note: string | null; w?: unknown; h?: unknown };
async function matchText(x: Ctx): Promise<SearchRow[]> {
  const { admin, userId, p, limit } = x;
  if (p.item) return [];
  const L = limit + 1;
  const like = p.like;
  const [gens, runNotes] = await Promise.all([
    rows<TextGen>(
      admin
        .from("generations")
        .select("id, batch_id, status, image_urls, created_at, run_id:params->workflow->>runId, prompt, p1:params->>prompt, p2:params->run->inputs->>prompt, note:params->>note, w:params->width, h:params->height")
        .eq("user_id", userId)
        .is("archived_at", null)
        .or(`prompt.ilike.${like},params->>prompt.ilike.${like},params->run->inputs->>prompt.ilike.${like},params->>note.ilike.${like}`)
        .order("created_at", { ascending: false })
        .limit(L),
    ),
    rows<{ id: string; parent_run_id: string | null; item_index: number | null; note: string | null; created_at: string }>(
      admin.from("workflow_runs").select("id, parent_run_id, item_index, note:params->>note, created_at").eq("user_id", userId).ilike("params->>note", like).order("created_at", { ascending: false }).limit(L),
    ),
  ]);
  // each generation's run: a batch child → its parent + c-NNN
  const runIds = [...new Set(gens.map((g) => g.run_id).filter((v): v is string => !!v))];
  const runs = new Map<string, { id: string; parent_run_id: string | null; item_index: number | null }>();
  for (const ids of chunks(runIds, 120)) {
    for (const r of await rows<{ id: string; parent_run_id: string | null; item_index: number | null }>(admin.from("workflow_runs").select("id, parent_run_id, item_index").eq("user_id", userId).in("id", ids).limit(1000))) runs.set(r.id, r);
  }
  // a Bulk batch's row → its place in the batch ("b47b/c-002", History's runFromBatch ids)
  const batchIds = [...new Set(gens.filter((g) => !g.run_id && g.batch_id).map((g) => g.batch_id as string))];
  const batchList = batchIds.length ? await rows<BatchRow>(admin.from("bulk_batches").select(BATCH_COLS).eq("user_id", userId).in("id", batchIds).limit(batchIds.length)) : [];
  const batches = new Map((await batchRuns(admin, userId, batchList, x.chars.idx)).map((h) => [h.id, h]));
  const labelOf = (run: { id: string; parent_run_id: string | null; item_index: number | null } | undefined, video: boolean, fallback: string) =>
    run?.parent_run_id ? `${runShortId(run.parent_run_id)}/${video ? "c" : "p"}-${pad3((run.item_index ?? 0) + 1)}` : run ? runShortId(run.id) : runShortId(fallback);
  const needle = p.text;
  const out: SearchRow[] = [];
  for (const g of gens) {
    const field = [g.note, g.p1, g.p2, g.prompt].find((t) => typeof t === "string" && t.toLowerCase().includes(needle.toLowerCase())) ?? null;
    const parts = field ? snippetOf(field, needle) : null;
    if (!parts) continue;
    const url = g.image_urls?.find((u) => typeof u === "string" && u) ?? null;
    const video = url ? VIDEO_RE.test(url) : true;
    // a workflow's output → its run's id ("fde5/c-005"); an old bar row → its own 4 hex (U1's rule)
    const batchTile = g.batch_id ? batches.get(g.batch_id)?.tiles.find((t) => t.key.startsWith(`${g.id}:`)) : undefined;
    const label = g.run_id ? labelOf(runs.get(g.run_id), video, g.run_id) : batchTile ? batchTile.displayId : runShortId(g.id);
    const w = Number(g.w);
    const h = Number(g.h);
    out.push({
      key: `text:${g.id}`,
      kind: "text",
      label,
      mono: true,
      sub: parts.map((x) => x.t).join(""),
      parts,
      failed: g.status === "failed",
      at: g.created_at,
      href: g.run_id ? HREF.text(g.run_id) : HREF.barRun(g.batch_id ?? g.id, batchTile?.displayId.includes("/") ? batchTile.displayId.split("/")[1] : null),
      lead: { type: "still", src: stillOf(url), ar: w > 0 && h > 0 ? w / h : video ? 9 / 16 : 3 / 4, failed: g.status === "failed" },
      chip: label,
    });
  }
  for (const r of runNotes) {
    const parts = r.note ? snippetOf(r.note, needle) : null;
    if (!parts) continue;
    const label = r.parent_run_id ? `${runShortId(r.parent_run_id)}/c-${pad3((r.item_index ?? 0) + 1)}` : runShortId(r.id);
    out.push({
      key: `text:run:${r.id}`,
      kind: "text",
      label,
      mono: true,
      sub: parts.map((x) => x.t).join(""),
      parts,
      failed: false,
      at: r.created_at,
      href: HREF.text(r.id),
      lead: { type: "still", src: null, ar: 9 / 16, failed: false },
      chip: label,
    });
  }
  return uniqBy(out, (r) => `${r.href}|${r.label}`).sort((a, b) => Date.parse(b.at ?? "") - Date.parse(a.at ?? ""));
}

// ── the whole answer ─────────────────────────────────────────────────────────────────────────────────────────────────
const group = (key: GroupKey, list: readonly SearchRow[], limit: number): SearchGroup => ({ key, label: GROUP_LABEL[key], rows: list.slice(0, limit), more: list.length > limit });

export async function searchAll(admin: SupabaseClient, userId: string, p: Parsed, opts: SearchOptions, deps: SearchDeps): Promise<SearchAnswer> {
  if (p.empty) return { q: p.text, groups: [] };
  const only = opts.group ?? null;
  const limit = only ? MORE_LIMIT : PER_GROUP;
  const want = (k: GroupKey) => !only || only === k;
  const chars = await readCharacters(admin, userId);
  const x: Ctx = { admin, userId, p, limit, tzo: opts.tzo, deps, chars };

  const needRuns = want("runs") || want("outputs") || want("reviews") || want("workflows");
  const charMatches = want("characters") || needRuns ? await matchCharacters(x) : [];
  const charIds = charMatches.map((c) => c.id);
  const [runMatch, barMatch, batchMatch] = needRuns
    ? await Promise.all([matchRuns(x, charIds), matchBar(x, charIds), matchBatches(x, charIds)])
    : [{ all: [], byHex: [] }, { all: [], byHex: [] }, { all: [], byHex: [] }];

  // a batch item's label → its output (E1: the label rides on the child run's params)
  const labelKids = want("outputs") && !p.item
    ? await rows<{ id: string; parent_run_id: string; item_index: number | null; label: string | null }>(
        admin.from("workflow_runs").select("id, parent_run_id, item_index, label:params->>label").eq("user_id", userId).not("parent_run_id", "is", null).ilike("params->>label", p.like).order("created_at", { ascending: false }).limit(limit + 1),
      )
    : [];
  const labelParentIds = [...new Set(labelKids.map((k) => k.parent_run_id))].filter((id) => !runMatch.all.some((r) => r.id === id));
  const labelParents = labelParentIds.length
    ? (await rows<Obj>(admin.from("workflow_runs").select(RUN_COLS).eq("user_id", userId).in("id", labelParentIds).limit(labelParentIds.length))).map(wfRunOf)
    : [];

  // build what is shown (History's builders): the workflow runs, the old bar rows
  const wfShown = runMatch.all.slice(0, limit + 1);
  const wfToBuild = uniqBy([...wfShown, ...runMatch.byHex, ...labelParents], (r) => r.id);
  const builtWf = await histRuns(admin, userId, wfToBuild, chars.idx);
  const barToBuild = uniqBy([...barMatch.all.slice(0, limit + 1), ...barMatch.byHex], (g) => g.id);
  const builtBar = barToBuild.map((g) => runFromBar([g], barMoney, chars.idx));
  const builtBatch = await batchRuns(admin, userId, uniqBy([...batchMatch.all.slice(0, limit + 1), ...batchMatch.byHex], (b) => b.id), chars.idx);
  const histById = new Map([...builtWf, ...builtBar, ...builtBatch].map((h) => [h.id, h]));
  const pick = (ids: readonly string[]) => ids.map((id) => histById.get(id)).filter((h): h is HistRun => !!h);
  const byAt = (a: HistRun, b: HistRun) => Date.parse(b.at) - Date.parse(a.at);
  const hexRuns = [...pick(runMatch.byHex.map((r) => r.id)), ...pick(barMatch.byHex.map((g) => g.id)), ...pick(batchMatch.byHex.map((b) => b.id))].sort(byAt);

  const groups: SearchGroup[] = [];
  const add = (key: GroupKey, list: readonly SearchRow[]) => {
    if (want(key) && list.length) groups.push(group(key, list, limit));
  };

  // Runs ("fde5/c-008" lists the run the id belongs to)
  if (want("runs")) {
    const list = p.item
      ? hexRuns
      : uniqBy([...pick(runMatch.all.map((r) => r.id)), ...pick(barMatch.all.map((g) => g.id)), ...pick(batchMatch.all.map((b) => b.id))], (h) => h.id)
          // a state word reads History's own counts: "failed" = a run with a failed output
          .filter((h) => p.status !== "failed" || h.failed > 0)
          .sort(byAt);
    add("runs", list.map(runRow));
  }
  // Outputs: the outputs of the runs an id names (all of a multi-output run; "fde5/c-008" → that one) + labels
  if (want("outputs")) {
    const out: SearchRow[] = [];
    if (p.item) {
      const tail = `/${p.item.letter}-${pad3(p.item.n)}`;
      for (const h of hexRuns) for (const t of h.tiles) if (t.displayId.endsWith(tail)) out.push(outputRow(h, t));
    } else {
      for (const h of hexRuns) if (h.items > 1) for (const t of h.tiles) out.push(outputRow(h, t));
    }
    for (const k of labelKids) {
      const h = histById.get(k.parent_run_id);
      const t = h?.tiles.find((tile) => tile.key === k.id) ?? h?.tiles[k.item_index ?? 0] ?? null;
      if (h && t) out.push(outputRow(h, t, k.label));
    }
    add("outputs", uniqBy(out, (r) => r.key));
  }
  // the rest at once (each is its own small read)
  const ranBy = new Map<string, string>();
  for (const h of hexRuns) if (h.workflowRef && !ranBy.has(h.workflowRef)) ranBy.set(h.workflowRef, h.short);
  const shownChars = charMatches.slice(0, limit + 1);
  const [reviews, stats, wfs, trending, text] = await Promise.all([
    // Reviews (the runs an id names: Results 2 and Plan 2 match "fde5")
    want("reviews") ? matchReviews(x, runMatch.byHex.map((r) => r.id)) : Promise.resolve([] as ReviewLite[]),
    want("characters") ? Promise.all(shownChars.map((c) => characterStats(admin, userId, c.id))) : Promise.resolve([] as { videos: number | null; last: string | null }[]),
    // Workflows (+ the ones the id-named runs used: "ran fde5")
    want("workflows") ? matchWorkflows(x, ranBy) : Promise.resolve({ list: [] as WfLite[], ran: new Map<string, string>() }),
    want("trending") ? matchTrending(x) : Promise.resolve([] as SearchRow[]),
    want("text") ? matchText(x) : Promise.resolve([] as SearchRow[]),
  ]);
  add("reviews", reviews.map(reviewRow));
  add("characters", shownChars.map((c, i) => characterRow(c, chars.idx.byId.get(c.id)?.avatar ?? null, stats[i]?.videos ?? null, stats[i]?.last ?? null)));
  add("workflows", wfs.list.map((wf) => workflowRow(wf, deps.names, wfs.ran.get(wf.ref) ?? null)));
  if (want("models")) add("models", matchModels(x).slice(0, limit + 1).map(modelRow));
  add("trending", trending);
  // a note / prompt that names a row already shown adds nothing
  const shown = new Set(groups.flatMap((g) => g.rows.map((r) => `${r.href}|${r.label}`)));
  add("text", text.filter((r) => !shown.has(`${r.href}|${r.label}`)));
  groups.sort((a, b) => GROUP_ORDER.indexOf(a.key as GroupKey) - GROUP_ORDER.indexOf(b.key as GroupKey));
  return { q: p.text, groups };
}

/** The empty state's suggestions (CHANGES §2 "Open": "a few suggestions" — not drawn): the newest two runs, the reviews
 *  waiting for you (two), the newest character, the newest of your workflows. */
export async function suggestions(admin: SupabaseClient, userId: string, deps: SearchDeps): Promise<SearchAnswer> {
  const chars = await readCharacters(admin, userId);
  const [runRows, barRows, waiting, wfs] = await Promise.all([
    rows<Obj>(admin.from("workflow_runs").select(RUN_COLS).eq("user_id", userId).is("parent_run_id", null).order("created_at", { ascending: false }).limit(2)),
    rows<BarGen>(admin.from("generations").select(BAR_COLS).eq("user_id", userId).is("archived_at", null).is("batch_id", null).is("params->workflow", null).order("created_at", { ascending: false }).limit(2)),
    rows<ReviewLite>(admin.from("reviews").select(REVIEW_COLS).eq("user_id", userId).eq("status", "waiting").order("updated_at", { ascending: false }).limit(2)),
    rows<{ id: string; name: string; definition: unknown }>(admin.from("workflows").select("id, name, definition").eq("user_id", userId).is("archived_at", null).neq("created_by", "system").order("updated_at", { ascending: false }).limit(1)),
  ]);
  const built = [...(await histRuns(admin, userId, runRows.map(wfRunOf), chars.idx)), ...barRows.map((g) => runFromBar([g], barMoney, chars.idx))]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 2);
  const c = chars.list[0] ?? null;
  const cStats = c ? await characterStats(admin, userId, c.id) : null;
  const list: SearchRow[] = [
    ...built.map(runRow),
    ...waiting.map(reviewRow),
    ...(c && cStats ? [characterRow(c, chars.idx.byId.get(c.id)?.avatar ?? null, cStats.videos, cStats.last)] : []),
    ...wfs.map((w) => workflowRow({ ref: w.id, name: w.name, steps: stepsOf(w.definition), system: false }, deps.names, null)),
  ];
  return { q: "", groups: list.length ? [{ key: "suggest", label: GROUP_LABEL.suggest, rows: list, more: false }] : [] };
}

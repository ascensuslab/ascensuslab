// Job-feed model: a generations row → the UI's Job, and the merge logic for hydration / Realtime / polls. Pure data,
// no React, client-safe (the server reads params.upscale with the same readUpscaleParams).
// Row kinds: mode "upscale" (params.upscale; a video), "carousel" (one row per slide, params.carousel; grouped by
// carousel.id), "model" (params.run; `kind` is params.run.kind), "swap" (params.swap). A model run whose kind is video
// or image is a FEED run (isFeedRun). A row a workflow made carries params.workflow:
// workflowRunOf reads its run id for the rails' "workflow run <short id>" line.

import { CAROUSEL_MODE, readCarouselParams, type CarouselParams } from "@/lib/carousel/types";
import { isModelRunRow, readRunParams, type ModelKind } from "@/lib/models/types";

type JobState = "submitting" | "queued" | "generating" | "done" | "error";

export type Job = {
  id: string; // React key: the DB row id once known, else a local uuid
  dbId?: string; // generations.id
  jobRef?: string; // the provider job ref: "atlas:{prediction}" (old image rows: RunPod "{endpoint}:{jobId}")
  seed: number;
  prompt: string;
  width: number;
  height: number;
  status: JobState;
  images?: string[];
  /** a swap row: its RAW decodes (no LUT), paired 1:1 with `images` (rawSwapImages); absent or [] = none */
  rawImages?: string[];
  error?: string;
  startedAt: number;
  // Redesign extras (ledger columns) — carried through from the row when known.
  mode?: string | null;
  model?: string | null;
  completedAt?: number;
  params?: Record<string, unknown> | null;
  /** generations.character_id — the saved character the video was made with */
  characterId?: string | null;
  /** an upscale row (mode "upscale"): what it was made with — params.upscale, read defensively
   *  (readUpscaleParams). Absent on every other row, and on a row heard without its params. */
  upscale?: UpscaleParams;
  /** an upscale row: "video" (isVideoJob says the same for every video row); a carousel slide: "image";
   *  a model run: params.run.kind ("audio" only there) */
  kind?: ModelKind;
  /** a carousel slide (mode "carousel"): params.carousel, read defensively (readCarouselParams) —
   *  the group key is carousel.id, the order carousel.idx (1-based; the original photo is not a row).
   *  Absent on every other row, and on a row heard without its params (mergeOnto keeps the known one). */
  carousel?: CarouselParams;
  /** an upscale row, done: the upscaled video — our R2 mirror (= images[0]) */
  videoUrl?: string;
};

// A generations row (hydration / Realtime payload) → the UI's Job shape.
export type GenRow = {
  id: string;
  provider_job_id: string | null;
  status: string;
  prompt: string | null;
  mode?: string | null;
  model?: string | null;
  params: Record<string, unknown> | null;
  image_urls: string[] | null;
  error: string | null;
  created_at: string;
  completed_at?: string | null;
  character_id?: string | null;
  /** soft hide: set = not shown in the feed. Only Realtime payloads carry it (the selects filter on it instead of
   *  selecting it); undefined = live. */
  archived_at?: string | null;
  /** "Clear failed": set = the user cleared this failed row from the Studio feed and the character pages (History still
   *  shows it). Only Realtime payloads carry it; the selects filter on it. */
  dismissed_at?: string | null;
};

export const ROW_COLUMNS =
  "id, provider_job_id, status, prompt, mode, model, params, image_urls, error, created_at, completed_at, character_id";

/** OP8 (2026-12-07, D1): the Feed's LIST reads (the newest 100, the newer-only focus read, the older pages) take `params`
 *  through the computed field `params_lite` (supabase/op8-feed-params-lite-2026-12-07.sql): the row's params with a
 *  model run's `run.inputs` / `run.sent` cut to what a tile reads (`aspect_ratio`, `ratio`, `duration`), `run.estimate` to
 *  its `usd`, no `atlasKey`, and `run.lite: true`. Those two lists were 400 of the 600 kB the Feed read on open. A lite
 *  row draws the same tile (scripts/feed-lite-golden.mts compares the Feed's items, whole vs lite, on real rows); what
 *  needs the rest (the Lightbox's Made from + Info) reads the whole row by id when it is shown (FeedNext). Every other
 *  read (by id, Realtime) stays whole. Same row type: the field is aliased to `params`. */
export const LITE_ROW_COLUMNS =
  "id, provider_job_id, status, prompt, mode, model, params:params_lite, image_urls, error, created_at, completed_at, character_id";
/** the columns a Feed list read asks for */
export type ListColumns = typeof ROW_COLUMNS | typeof LITE_ROW_COLUMNS;
/** a row's params as the lite read gave them (LITE_ROW_COLUMNS): its run's inputs / sent cut down */
export const isLiteParams = (p: unknown): boolean => isObj(p) && isObj(p.run) && p.run.lite === true;

export const HYDRATE_LIMIT = 100;
// Slow safety net while jobs are active: reconcile (DB↔Atlas) + refetch. Prod updates arrive via webhook→Realtime long
// before this fires; this covers Realtime hiccups and local dev, where Atlas can't reach a webhook. The refetch reads only
// the ACTIVE rows by id (activeRowIds), never the newest 100 again (too heavy every 12 s per open tab).
export const FALLBACK_MS = 12_000;
// The fallback poll's POST /api/reconcile (the server asks Atlas about every in-flight row) runs only this often — 60 s
// in production, where the webhook → Realtime brings every settle first; every tick in development, where no webhook can
// reach. The mount's sweep counts as the last one (reconcileDue). The ticks between still read the active rows.
export const RECONCILE_MS = process.env.NODE_ENV === "development" ? FALLBACK_MS : 60_000;
/** the most active rows one tick reads by id */
export const ACTIVE_READ_MAX = 40;
// The swap card's live poll (GET /api/swap/status) while a swap runs: its progress (the ticks)
// moves every 3 s even where no webhook reaches (local dev) and between Realtime pushes.
export const SWAP_POLL_MS = 3_000;

/** a card still in flight (the fallback poll runs while one is) */
export const isActiveJob = (j: Pick<Job, "status">): boolean => j.status === "submitting" || j.status === "queued" || j.status === "generating";

/** the rows the fallback poll reads — the active cards' row ids, newest first, ≤ `max` (a card with no row id yet is
 *  skipped: the next tick has it). */
export function activeRowIds(jobs: readonly Job[], max = ACTIVE_READ_MAX): string[] {
  const ids = jobs
    .filter((j): j is Job & { dbId: string } => isActiveJob(j) && !!j.dbId)
    .sort((a, b) => b.startedAt - a.startedAt)
    .map((j) => j.dbId);
  return [...new Set(ids)].slice(0, max);
}

/** is the fallback poll's reconcile due — `every` since the last one, less half a tick (a timer that fires a few ms
 *  early still counts). */
export const reconcileDue = (last: number, now: number, every: number = RECONCILE_MS): boolean => now - last >= every - FALLBACK_MS / 2;

function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

// ── Upscale (BytePlus's video upscaler on Atlas; docs/UPSCALE.md) ──
export const UPSCALE_MODE = "upscale";
/** params.upscale as the server writes it (upscaleStart). */
export type UpscaleParams = {
  engine: string; // "byteplus"
  toolVersion: string; // "standard"
  resolution: string; // "720p" | "1080p" (a string here: an older / newer row may say another)
  fps: number; // 60
  bitrate: string; // "high"
  scene: string; // "common"
  /** the generations row the source video came from; null = an uploaded clip */
  sourceId: string | null;
  /** the source video, on our storage */
  sourceUrl: string;
  /** the source's length in seconds (ffmpeg's, at the submit) — the output is as long; null = unknown */
  sourceSeconds: number | null;
  /** Atlas's price per output second at the submit */
  usdPerSecond: number;
};

/** params.upscale → UpscaleParams, or null when the params carry none (not an upscale, or a row
 *  heard without its params). Defensive: every field typed, a missing one defaulted. */
export function readUpscaleParams(params: unknown): UpscaleParams | null {
  const u = isObj(params) && isObj(params.upscale) ? params.upscale : null;
  if (!u) return null;
  const secs = num(u.sourceSeconds);
  const txt = (v: unknown, dflt: string) => (typeof v === "string" && v ? v : dflt);
  return {
    engine: txt(u.engine, "byteplus"),
    toolVersion: txt(u.toolVersion, "standard"),
    resolution: txt(u.resolution, ""),
    fps: num(u.fps) ?? 60,
    bitrate: txt(u.bitrate, "high"),
    scene: txt(u.scene, "common"),
    sourceId: typeof u.sourceId === "string" && u.sourceId ? u.sourceId : null,
    sourceUrl: txt(u.sourceUrl, ""),
    sourceSeconds: secs !== undefined && secs > 0 ? secs : null,
    usdPerSecond: num(u.usdPerSecond) ?? 0,
  };
}

/** An upscale row or card: mode "upscale", or params.upscale (one heard without its mode). */
export function isUpscaleRow(r: { mode?: string | null; params?: unknown }): boolean {
  return r.mode === UPSCALE_MODE || readUpscaleParams(r.params) !== null;
}

/** A swap row's GRADED images (docs/SWAP_QWEN21.md) — the ones the UI shows (the raw decodes only in the lightbox with
 *  Raw on — rawSwapImages). The worker delivers output_0…output_{b-1} (graded) then raw_0…raw_{b-1}: params.swapOutputs
 *  with prefix "output" when the row has them; else the files named output_<i>.png; else the first params.swap.batch
 *  URLs (graded come first); else them all. */
export function gradedSwapImages(urls: readonly string[] | null | undefined, params: unknown): string[] {
  const list = (urls ?? []).filter((u): u is string => typeof u === "string" && !!u);
  const p = isObj(params) ? params : {};
  const outs = Array.isArray(p.swapOutputs) ? p.swapOutputs : [];
  const graded = outs.flatMap((o) => (isObj(o) && (o.prefix === "output" || o.prefix === "final") && typeof o.url === "string" ? [o.url] : []));
  if (graded.length) return graded;
  const named = list.filter((u) => /\/(output|final)_\d+\.png(\?|$)/i.test(u));
  if (named.length) return named;
  const batch = isObj(p.swap) ? num(p.swap.batch) : undefined;
  return batch && batch > 0 ? list.slice(0, batch) : list;
}

/** A swap row's RAW decodes (no LUT), paired 1:1 with gradedSwapImages (raw k = output k before the grade), in the
 *  worker's order: params.swapOutputs with prefix "raw"; else the files named raw_<i>.png; else the URLs after the first
 *  params.swap.batch. [] when there are none, or when they don't pair up with the graded ones — the lightbox's Raw
 *  switch is hidden then. */
export function rawSwapImages(urls: readonly string[] | null | undefined, params: unknown): string[] {
  const list = (urls ?? []).filter((u): u is string => typeof u === "string" && !!u);
  const p = isObj(params) ? params : {};
  const outs = Array.isArray(p.swapOutputs) ? p.swapOutputs : [];
  let raw = outs.flatMap((o) => (isObj(o) && o.prefix === "raw" && typeof o.url === "string" ? [o.url] : []));
  if (!raw.length) raw = list.filter((u) => /\/raw_\d+\.png(\?|$)/i.test(u));
  if (!raw.length) {
    const batch = isObj(p.swap) ? num(p.swap.batch) : undefined;
    if (batch && batch > 0) raw = list.slice(batch, 2 * batch);
  }
  return raw.length && raw.length === gradedSwapImages(urls, params).length ? raw : [];
}

/** A generations row → the feed's Job. A swap row (mode "swap"): its seed is params.swap.seed,
 *  its size 0×0 (the tile is 9:16 whatever the canvas), its images the GRADED ones only (the raw
 *  decodes apart, in rawImages — the lightbox's no-LUT view). An upscale row (mode "upscale"):
 *  + upscale (params.upscale, only when the row carries its params), kind "video", videoUrl (done). */
export function rowToJob(row: GenRow): Job {
  const swap = row.mode === "swap" || row.mode === "krea2";
  const sw = swap && isObj(row.params?.swap) ? (row.params!.swap as Obj) : null;
  const up = readUpscaleParams(row.params);
  const upscaled = row.mode === UPSCALE_MODE || up !== null;
  const video0 = row.image_urls?.find((u) => typeof u === "string" && !!u);
  const slide = readCarouselParams(row.params);
  const isSlide = row.mode === CAROUSEL_MODE || slide !== null;
  const run = readRunParams(row.params);
  return {
    id: row.id,
    dbId: row.id,
    jobRef: row.provider_job_id ?? undefined,
    seed: (sw ? num(sw.seed) : num(row.params?.seed)) ?? 0,
    prompt: row.prompt ?? "",
    width: swap ? 0 : (num(row.params?.width) ?? 1024),
    height: swap ? 0 : (num(row.params?.height) ?? 1024),
    status:
      row.status === "completed"
        ? "done"
        : row.status === "failed"
          ? "error"
          : "generating",
    images: swap ? (row.image_urls ? gradedSwapImages(row.image_urls, row.params) : undefined) : (row.image_urls ?? undefined),
    ...(swap && row.image_urls ? { rawImages: rawSwapImages(row.image_urls, row.params) } : {}),
    error: row.error ?? undefined,
    startedAt: new Date(row.created_at).getTime(),
    mode: row.mode,
    model: row.model,
    completedAt: row.completed_at ? new Date(row.completed_at).getTime() : undefined,
    params: row.params,
    ...(row.character_id !== undefined ? { characterId: row.character_id } : {}),
    // conditional keys: a row heard without its params never wipes a known card's `upscale` (mergeOnto)
    ...(up ? { upscale: up } : {}),
    ...(upscaled ? { kind: "video" as const } : {}),
    ...(upscaled && video0 ? { videoUrl: video0 } : {}),
    ...(slide ? { carousel: slide } : {}),
    ...(isSlide && !upscaled ? { kind: "image" as const } : {}),
    // a model run (a row heard without its params keeps the card's kind — mergeOnto)
    ...(run && !upscaled && !isSlide ? { kind: run.kind } : {}),
  };
}

/** A carousel slide card (it carries params.carousel — see Job.carousel). */
export const isCarouselJob = (j: Job): j is Job & { carousel: CarouselParams } => !!j.carousel;

/** A Realtime UPDATE carries NO `params` when only small columns changed (status, image_urls): the big jsonb is TOASTed
 *  and logical replication sends it as "unchanged" — so the payload has params missing / null. Merge a row onto a known
 *  job keeping the params-derived fields. */
function mergeOnto(cur: Job, incoming: Job, row: GenRow): Job {
  const next: Job = { ...cur, ...incoming, id: cur.id };
  if (row.params == null && cur.params) {
    next.params = cur.params;
    next.seed = cur.seed;
    next.width = cur.width;
    next.height = cur.height;
    // a swap / krea2 row's graded images (and the raw ones) are picked with its params (the known ones)
    if ((row.mode === "swap" || row.mode === "krea2") && row.image_urls) {
      next.images = gradedSwapImages(row.image_urls, cur.params);
      next.rawImages = rawSwapImages(row.image_urls, cur.params);
    }
    // a completed row has no live progress (the settle drops params.progress): the kept ones lose it
    if (incoming.status === "done" && "progress" in cur.params) {
      const { progress: _progress, ...rest } = cur.params;
      void _progress;
      next.params = rest;
    }
  }
  if (row.character_id === undefined && cur.characterId !== undefined) next.characterId = cur.characterId;
  // OP8 (D1): a lite list read over a whole row of a FINISHED output keeps the whole params (they no longer change: the
  // settle wrote them); a row still in flight takes the lite one (its progress lives in params)
  if (isLiteParams(next.params) && cur.params && !isLiteParams(cur.params) && cur.status === next.status && (next.status === "done" || next.status === "error")) next.params = cur.params;
  return next;
}

const STATUS_RANK: Record<JobState, number> = {
  submitting: 0,
  queued: 1,
  generating: 2,
  done: 3,
  error: 3,
};

/** A card whose final status came from its ROW: done (only a row brings it), or failed with the
 *  row's completed_at (every settle stamps it). A card that failed HERE — the POST lost, an unsent
 *  card, the swap poll's "failed" before its row is read — is not: its row may still run, and lands. */
function settledByRow(j: Job): boolean {
  return j.status === "done" || (j.status === "error" && j.completedAt !== undefined);
}

/** true = `incoming` (a row read or pushed) is OLDER news than the card `cur` and must not land on it — a row still in
 *  flight onto a card its row already settled (a select read before the webhook's write that lands after Realtime
 *  brought the completion; a late Realtime UPDATE), or an earlier settle than the one shown. A row settles once (every
 *  settle write is conditional on pending / processing), so two final states are the same settle unless their
 *  completed_at say otherwise. Rank: submitting < queued < generating < done = error. */
export function isStaleRow(cur: Job, incoming: Job): boolean {
  if (!settledByRow(cur)) return false;
  if (STATUS_RANK[incoming.status] < STATUS_RANK[cur.status]) return true;
  return incoming.completedAt !== undefined && cur.completedAt !== undefined && incoming.completedAt < cur.completedAt;
}

/** Of two cards of one generation, is `a` the one further along? The higher status; of two final ones, the row's
 *  settle over a card's own error, then the later completed_at; else `a` (the later card in the list). */
function outranks(a: Job, b: Job): boolean {
  const ra = STATUS_RANK[a.status];
  const rb = STATUS_RANK[b.status];
  if (ra !== rb) return ra > rb;
  if (ra === STATUS_RANK.done) {
    const sa = settledByRow(a);
    const sb = settledByRow(b);
    if (sa !== sb) return sa;
    if (a.completedAt !== undefined && b.completedAt !== undefined && a.completedAt !== b.completedAt) {
      return a.completedAt > b.completedAt;
    }
  }
  return true;
}

// INVARIANT: one generation = exactly one card. An optimistic submit card and
// its DB counterpart (Realtime INSERT, hydration, reconcile refetch) can race
// in any order — the DB insert precedes the /api/generate response, so
// Realtime regularly wins. Collapse cards sharing a dbId into one: the
// further-along status wins (outranks), missing fields fill in from the other, and the
// first-rendered card keeps its React key so nothing remounts.
export function dedupeJobs(list: Job[]): Job[] {
  const byDb = new Map<string, number>();
  const out: Job[] = [];
  for (const j of list) {
    const at = j.dbId ? byDb.get(j.dbId) : undefined;
    if (at === undefined) {
      if (j.dbId) byDb.set(j.dbId, out.length);
      out.push(j);
      continue;
    }
    const cur = out[at];
    const adv = outranks(j, cur) ? j : cur;
    const other = adv === j ? cur : j;
    out[at] = {
      ...other,
      ...adv,
      id: cur.id,
      // a row heard without its params (a Realtime UPDATE, see mergeOnto) keeps the other's
      params: adv.params ?? other.params,
      ...(adv.params ? {} : { width: other.width, height: other.height }),
      characterId: adv.characterId ?? other.characterId,
      jobRef: adv.jobRef ?? other.jobRef,
      images: adv.images ?? other.images,
      // the raw decodes go with the images they pair with
      rawImages: adv.images ? adv.rawImages : other.rawImages,
      error: adv.error ?? other.error,
      seed: adv.seed || other.seed,
      prompt: adv.prompt || other.prompt,
    };
  }
  return out;
}

/** one field of two cards holds the same — the same value; two lists with the same entries; two small objects that
 *  serialize the same. */
function sameField(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  if (isObj(a) && isObj(b)) return JSON.stringify(a) === JSON.stringify(b);
  return false;
}
/** the merge gave the card back as it was — every field the same (sameField) */
function sameJob(a: Job, b: Job): boolean {
  const ka = Object.keys(a) as (keyof Job)[];
  return ka.length === Object.keys(b).length && ka.every((k) => sameField(a[k], b[k]));
}

// Merge DB rows into the job list: update matching jobs in place (by dbId, or by jobRef for optimistic entries whose
// insert we haven't heard back for), prepend rows we've never seen, then collapse any duplicates. A row that is older
// news than its card (isStaleRow) is dropped. A row that brings nothing new (mergeOnto would give the card back as it
// is) leaves the card untouched; with no change the very `prev` comes back, so a no-op read (the poll, Realtime, a
// refetch) re-renders nothing and writes no snapshot. scripts/cache-golden.mts pins it.
export function mergeRows(prev: Job[], rows: GenRow[]): Job[] {
  let next = prev;
  const fresh: Job[] = [];
  for (const row of rows) {
    const incoming = rowToJob(row);
    const at = next.findIndex(
      (j) => j.dbId === row.id || (!!j.jobRef && j.jobRef === row.provider_job_id),
    );
    if (at >= 0) {
      const cur = next[at];
      if (isStaleRow(cur, incoming)) continue;
      const merged = mergeOnto(cur, incoming, row);
      if (sameJob(merged, cur)) continue;
      if (next === prev) next = prev.slice();
      next[at] = merged;
    } else {
      fresh.push(incoming);
    }
  }
  if (next === prev && !fresh.length) return prev;
  fresh.sort((a, b) => b.startedAt - a.startedAt);
  return dedupeJobs(fresh.length ? [...fresh, ...next] : next);
}

/** Swap results (Qwen 2.1 BFS on RunPod, the Studio's Image tab): mode "swap", or params.swap (a card or row heard
 *  without its mode). */
export function isSwapJob(j: Job): boolean {
  return j.mode === "swap" || isObj(j.params?.swap);
}

/** Video results: mode "video" rows, upscale rows (mode "upscale" / params.upscale — a pending one
 *  has no output yet), a video model run (kind "video" — rowToJob), or any mp4/webm output. */
export function isVideoJob(j: Job): boolean {
  if (j.mode === "video") return true;
  if (j.kind === "video" || isUpscaleRow(j)) return true;
  if (j.prompt.startsWith("[video]")) return true;
  const url = j.images?.[0];
  return !!url && /\.(mp4|webm)(\?|$)/i.test(url);
}

/** A model run the feed shows like a bespoke row: its kind is video or image (params.run.kind, else a card's kind kept
 *  through a merge without params) and, once finished, its output 0 is a picture or a video — with a character or
 *  without (2026-11-29, Bartolic: Playground pictures belong in the Feed; until then a run had to carry a character or
 *  be a Studio / Edit try). An audio run, a 3D file and every bespoke row: false. */
export function isFeedRun(x: {
  mode?: string | null;
  params?: unknown;
  kind?: ModelKind;
  /** a row's or a card's character — taken, no longer asked (a run about nobody is a feed run too) */
  characterId?: string | null;
  character_id?: string | null;
  images?: string[];
  image_urls?: string[] | null;
}): boolean {
  if (!isModelRunRow(x)) return false;
  const kind = readRunParams(x.params)?.kind ?? x.kind;
  if (kind !== "video" && kind !== "image") return false;
  // a finished run's output 0 must be a picture or a video (an "image" model may answer a 3D file — no tile draws it)
  const out = x.images?.[0] ?? x.image_urls?.[0];
  return !out || FEED_MEDIA_RE.test(out);
}
/** The Playground's Run is a one-step WORKFLOW run, so its own card (put in at the click: its id = the run's id, no
 *  `dbId`) and the row the run's model step makes (`params.workflow.runId` = the card's id) are one run: the row takes
 *  the card's place, in either order; a card no row names yet stays. Nothing to adopt → the very list back. Pure. */
export function adoptRunRows(jobs: readonly Job[]): Job[] {
  const byRun = new Set<string>();
  for (const j of jobs) {
    const w = j.dbId ? workflowRunOf(j.params) : null;
    if (w) byRun.add(w.id);
  }
  if (!byRun.size) return jobs as Job[];
  const out = jobs.filter((j) => j.dbId || !byRun.has(j.id));
  return out.length === jobs.length ? (jobs as Job[]) : out;
}

/** a file the feed's tiles draw: a picture or a video, by its extension */
const FEED_MEDIA_RE = /\.(png|jpe?g|webp|gif|avif|mp4|webm|mov)(?:[?#]|$)/i;
export const isMediaFile = (url: string): boolean => FEED_MEDIA_RE.test(url);

/** The workflow run a row was made by (params.workflow.runId — the runner's stamp, read like workflows/types.ts
 *  readWorkflowParams), its short form (the first 8) and its History path (/history/<run id>); null = not a workflow's
 *  row. Pure, client-safe. */
export function workflowRunOf(params: unknown): { id: string; short: string; href: string } | null {
  const w = isObj(params) && isObj(params.workflow) ? params.workflow : null;
  if (!w || typeof w.runId !== "string" || !w.runId || typeof w.stepId !== "string" || typeof w.key !== "string") return null;
  return { id: w.runId, short: w.runId.slice(0, 8), href: `/history/${w.runId}` };
}

// The Feed's model. Pure; no React. The data underneath is the live feed (useFeedJobs → useJobsFeed: the snapshot,
// Realtime, the older pages); this file turns its rows into OUTPUTS: one tile per output, at its real shape, in the page's
// order, with its id, its run, its status and its words.
//   - The set: the videos, the swap pictures, the upscales, the carousel slides and the feed runs (jobsView galleryOf +
//     upscales + slides), newest first; a carousel's slides stay together (groupCarousels) and a workflow run's rows too
//     (groupRuns, by the run each row's own stamp names — FG1: never by a read that lands later), each at its newest
//     row's place. FG1 (2026-12-03): only final generations — a step on the way (a depth map, a mask, a cut-out, a
//     tool's try) is left out (feedJobsOf, jobsView isStepRow).
//   - An output: a row's every picture (a swap ×4 = 4 tiles — 4 placeholders while it runs), a slide, a video.
//   - Its run (the id rule, lib/displayIds.ts): the workflow run that made it (a batch's for a batch child); else a row
//     or a carousel with several outputs is a run of its own (its first row's id); else none (a bar row of one output).
//   - Order: "all" = one grid; "run" = per day, a section per multi-output run ("Run fde5" · "Yesterday · 26 finished ·
//     2 failed · $19.84 spent"), then "One-offs · Today"; "day" = "Today" · "Thursday 8 October · 10 made · 2 running".
//   - The grid's numbers: rows at the target heights [120, 160, 210, 270, 340] (default 210), each tile
//     `flex: <ar> 1 <ar × H>px`; squares at N [16, 13, 10, 8, 6]. Phone: 3 a row at the smallest size.
// A zero price is never shown ("$… spent" only when something was spent).
// - A run with no row yet (its LLM steps run before its model step makes the row) is a QUEUED card (./queuedRuns.ts —
//   feedItemsOf's `queued`): one placeholder tile per run (a batch: per child item), at the run's time, in its run's
//   group, status "running" (Select mode cannot pick it; the lightbox never walks it; the snapshot never holds it), its
//   picture the run's own input (else the character's ★ face, else none). Its key is the run's (`run:{runId}` /
//   `run:{runId}:{itemIndex}`), and once the run's row lands that row's first output carries the same React key (`rk`):
//   the tile is handed over in place.
// - A finished swap picture carries its RAW decode (`raw`: jobs.ts rawSwapImages, paired 1:1 with the graded images)
//   and its LbItem carries it with the LUT strength: the lightbox's "Raw" toggle.
// - In TEAM MODE an opened output's last Info row is "By | daniel · 5 Nov" (docs/TEAM.md "Who did it") — starterOf +
//   team.ts whoRowOf, handed to lightboxItemsOf as `byOf`. FT1 (2026-11-29, Adam): the finished tiles wear the same
//   name and day as a small tag (withByTags / byTagOf — Saved's tag), team mode only; never a section's title or facts.

import { isLiteParams, isSwapJob, isUpscaleRow, isVideoJob, type Job } from "@/lib/jobs";
import type { FeedRunInfo, FeedRuns } from "@/lib/feedRunRows";
import { readRunParams, isModelRunRow } from "@/lib/models/types";
import { imageClassOf, videoClassOf } from "@/lib/models/sizeClass";
import { settingRowsOf } from "@/lib/models/settingRows";
import { galleryOf, clipOf, feedRunOf, groupRuns, isStepRow, lengthOf, modelNameOf, subjectsOf, swapOf, type RunParents } from "@/components/feed/jobsView";
import { carouselOf, groupCarousels, isCarouselJob } from "@/components/carousel/carouselJobs";
import { isWanRow, rowUsd, wanAnalysisUsd, wanAtlasUsd } from "@/lib/useSpend";
import { fmtUsdFlat, fmtUsdTiny } from "@/lib/pricing";
import { outputDisplayId, runShortId, type DisplayRun } from "@/lib/displayIds";
import { characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { posterUrlOf } from "@/lib/poster";
import { isOwnStorageUrl, isTrendingFile } from "@/lib/media";
import { thumbUrl } from "@/lib/thumb";
import { withWhoRow, type LbItem, type LbRow, type LbSource } from "@/components/lightbox/lightboxModel";
import { TEAM_COPY, savedOnDate } from "@/lib/team";
import type { TileTagValue } from "@/components/ui/TileTag";
import { studioTargetOf } from "@/components/studio/fromRow";
import { libraryStudioHref } from "@/lib/studio/libraryHandoff";
import { runHref } from "@/components/models/modelsView";
import { imageEditNameOf, isImageEditRef } from "@/lib/imageEdit/models";
import { queuedKeyOf, queuedViewOf, rowRunKeyOf, type QueuedCard, type QueuedView } from "@/components/feed/queuedRuns";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const pos = (v: unknown): number => {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** money in the Feed's words: whole cents from a cent up ("$19.84", "$0.76"), the real figure below ("$0.0096") */
export const money = (n: number): string => (n >= 0.01 ? fmtUsdFlat(n) : fmtUsdTiny(n));

// ── the grid's numbers ──
/** row heights per size level */
export const ROW_H = [120, 160, 210, 270, 340] as const;
/** columns per size level */
export const SQUARE_N = [16, 13, 10, 8, 6] as const;
/** the phone's (rows at a target 132 px, squares 4 across, at the default level; the other levels scale the desktop's
 *  steps around it — − / + in the sheet) */
export const ROW_H_PHONE = [75, 101, 132, 170, 214] as const;
export const SQUARE_N_PHONE = [6, 5, 4, 3, 2] as const;
export const DEFAULT_SIZE = 2;
export type FeedShape = "rows" | "square";
/** OG1: "original" = All generations · By original (originals/OriginalsView.tsx draws in place of the grid) */
export type FeedOrder = "all" | "run" | "day" | "original";
export type FeedStatus = "done" | "running" | "failed";
/** TY1: the Type filter — a picture or a video output */
export type FeedKind = "image" | "video";

/** A tile's flex in the justified rows: `<ar> 1 <ar × H>px`. */
export const tileFlex = (ar: number, h: number): string => `${ar.toFixed(4)} 1 ${Math.round(ar * h)}px`;
/** the trailing filler that stops the last row stretching */
export const ROW_FILLER = "100000 1 0px";

/** An aspect ratio in words: the nearest of the usual shapes within 3 %, else "w:h" from the numbers. */
const SHAPES: readonly [string, number][] = [
  ["9:16", 9 / 16],
  ["16:9", 16 / 9],
  ["3:4", 3 / 4],
  ["4:3", 4 / 3],
  ["1:1", 1],
  ["2:3", 2 / 3],
  ["3:2", 3 / 2],
  ["4:5", 4 / 5],
  ["21:9", 21 / 9],
];
export function ratioWords(ar: number): string {
  if (!(ar > 0)) return "";
  for (const [w, r] of SHAPES) if (Math.abs(ar / r - 1) <= 0.03) return w;
  return ar >= 1 ? `${ar.toFixed(2)}:1` : `1:${(1 / ar).toFixed(2)}`;
}
const RATIO_RE = /^(\d+(?:\.\d+)?)\s*[:x/]\s*(\d+(?:\.\d+)?)$/;
const ratioOf = (v: unknown): number => {
  const m = str(v).trim().match(RATIO_RE);
  if (!m) return 0;
  const a = Number(m[1]);
  const b = Number(m[2]);
  return a > 0 && b > 0 ? a / b : 0;
};

/** "0:12" (a tile's length, the Info row). */
export const fmtClock = (seconds: number): string => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

// ── the runs the Feed read (workflow_runs: the batch a child belongs to, the workflow's id / slug / name): the type and
// runFromOf live in lib/feedRunRows.ts since 2026-12-12 (the made-with route reads the same runs on the server)
export { runFromOf, type FeedRunInfo, type FeedRuns } from "@/lib/feedRunRows";
/** child run → its batch (groupRuns' `parents`) */
export function parentsOf(runs: FeedRuns): RunParents {
  const m = new Map<string, string>();
  for (const [id, r] of runs) if (r.parent) m.set(id, r.parent);
  return m;
}

/** One output tile (see the header). */
export type FeedItem = {
  /** `<row id>#<output index>` — the page's key (the lightbox's open id) */
  key: string;
  job: Job;
  /** the output's index on its row */
  k: number;
  /** the original (finished only) */
  url: string | null;
  video: boolean;
  /** what a running / failed tile shows (the source clip or photo), null = the tile's ground */
  still: string | null;
  /** real width / height, and in words */
  ar: number;
  ratio: string;
  status: FeedStatus;
  /** a video's length (0 = not known) */
  seconds: number;
  run: DisplayRun | null;
  /** the 1-based place in its run */
  n: number;
  /** the output id ("fde5/c-008") */
  id: string;
  /** the people in it (named only) */
  names: string[];
  /** the entry's time (its newest row's — the day it is filed under) */
  at: number;
  /** the workflow's name, else the model's ("Video · Wan 3.0" for a row a bar made) */
  name: string;
  /** the workflow it ran (its ref), null = none */
  workflowRef: string | null;
  /** the React key, when it is not `key` — a run's queued card and its first row's first output share it (the hand-over
   *  keeps the tile) */
  rk?: string;
  /** a queued card (a run with no row yet): its foot line and its Open */
  queued?: QueuedView;
  /** a finished swap picture's RAW decode (the LUT off — the original raw_<k>.png); null = none (see rawOf) */
  raw: string | null;
  /** FT1: who made it and when, the tile's tag ("daniel · 26 Nov" — team mode only, withByTags); absent = none */
  by?: TileTagValue | null;
  /** SB2: what its run made it from (FeedRunInfo.from, with the words of its Made from row); absent = not known */
  from?: ItemFrom;
};
/** SB2: an output's original as its run names it — the lightbox's Made from row (Side by side plays it) */
export type ItemFrom = { url: string; video: boolean; label: string; meta: string; exact?: true };

/** AO1: work made through the connector — added from outside the app (params.outside, lib/mcp/appAdd.ts) or run by it
 *  (params.via: the token's stamp) → the token's name and whether it was made outside; null = made in the app. AO3: a
 *  connector run told its original and the custom engine it reproduces (via.source, via.recipe — lib/mcp/appRun.ts)
 *  gives them as an outside one does. Pure. */
export function mcpOf(params: unknown): { token: string; outside: boolean; engine: string | null; source: string | null } | null {
  const p = obj(params);
  const out = obj(p.outside);
  if (Object.keys(out).length) {
    return { token: str(obj(out.added).tokenName), outside: true, engine: str(out.engine) || null, source: str(out.source) || null };
  }
  const via = obj(p.via);
  return str(via.token) ? { token: str(via.tokenName), outside: false, engine: str(via.recipe) || null, source: str(via.source) || null } : null;
}

/** AO1: the original an outside generation was made from (params.outside.source; AO3: a connector run's via.source) —
 *  that exact file, not its Clip (the request's first video may be a control video: a depth map). Pure. */
export function fromOfOutside(params: unknown): ItemFrom | null {
  const src = mcpOf(params)?.source;
  const f = src ? fromOfRun({ from: src, slug: "" }) : null;
  return f ? { ...f, exact: true } : null;
}

/** Edit V2: the original a Lightbox retouch edit was made from (params.edit.from.url) — gives Made from + Side by side. Pure. */
export function fromOfEdit(params: unknown): ItemFrom | null {
  const e = obj(obj(params).edit);
  const url = str(obj(e.from).url);
  if (!url || !/^https?:\/\//.test(url)) return null;
  const video = e.kind === "video" || VIDEO_FILE_RE.test(url);
  return { url, video, label: "Original", meta: video ? "The video before retouch" : "The picture before retouch", exact: true };
}

/** The Feed's set: galleryOf + the upscales + the carousel slides. */
export function feedSetOf(jobs: readonly Job[]): Job[] {
  const base = new Set(galleryOf(jobs));
  return jobs.filter((j) => base.has(j) || isUpscaleRow(j) || isCarouselJob(j));
}
/** SV9: Saved's set: the Feed's, and any other finished row with a file — what was saved always has its tile, whatever the
 *  row's shape (its folder counts it) */
function savedSetOf(jobs: readonly Job[]): Job[] {
  const base = new Set(feedSetOf(jobs));
  return jobs.filter((j) => base.has(j) || (j.status === "done" && (j.images ?? []).some(Boolean)));
}
const byNewest = (list: readonly Job[]): Job[] => [...list].sort((a, b) => b.startedAt - a.startedAt);

/** A row made by a bar has no workflow; it carries the name of the system workflow that does its work. */
const BAR_NAMES: Readonly<Record<string, string>> = {
  video: "Video · Wan 3.0 Prime",
  swap: "Image · Qwen 2.1",
  upscale: "Upscale · BytePlus",
  carousel: "Carousel · Nano Banana",
};
const OLD_MODELS: Readonly<Record<string, string>> = { sky: "SKY" };
function nameOf(j: Job, runs: FeedRuns, runKey: string | null): string {
  const run = runKey ? runs.get(runKey) : undefined;
  // a run of builtin:image-edit is named by the model it ran ("Image · Nano Banana 2")
  const mine = run ?? (feedRunOf(j) ? runs.get(feedRunOf(j)!.runId) : undefined);
  if (mine && isImageEditRef(mine.slug)) {
    const edit = imageEditNameOf(str(j.model));
    if (edit) return edit;
  }
  // AO3: a connector run that reproduces a custom engine is named by it (its run is the plain model's)
  const told = mcpOf(j.params);
  if (told && !told.outside && told.engine) return told.engine;
  if (run?.name) return run.name;
  const own = feedRunOf(j);
  const child = own ? runs.get(own.runId) : undefined;
  if (child?.name) return child.name;
  if (isModelRunRow(j)) return mcpOf(j.params)?.engine || readRunParams(j.params)?.name || modelNameOf(j);
  const m = str(j.model);
  if (m && OLD_MODELS[m]) return OLD_MODELS[m];
  if (isUpscaleRow(j)) return BAR_NAMES.upscale;
  if (isCarouselJob(j)) return BAR_NAMES.carousel;
  if (isSwapJob(j)) return BAR_NAMES.swap;
  if (m === "wan3") return BAR_NAMES.video;
  return modelNameOf(j) || (isVideoJob(j) ? "Video" : "Image");
}
function workflowRefOf(j: Job, runs: FeedRuns, runKey: string | null): string | null {
  const own = feedRunOf(j);
  for (const id of [runKey, own?.runId]) {
    const r = id ? runs.get(id) : undefined;
    if (r && (r.workflowId || r.slug)) return r.workflowId ?? r.slug;
  }
  return null;
}

/** A row's outputs: a finished row's files (a swap's pictures; PN1 2026-12-17: a model run's every picture — GPT Image's
 *  N from one press; any other row its first), else its placeholders (a swap ×n while it runs; one for anything else,
 *  and one for a failed row). */
function outputsOf(j: Job): string[] | null[] {
  const files = (j.images ?? []).filter((u) => typeof u === "string" && !!u);
  if (j.status === "done" && files.length) return isSwapJob(j) || isModelRunRow(j) ? files : [files[0]];
  if (j.status === "error") return [null];
  const n = isSwapJob(j) ? Math.min(8, Math.max(1, Math.floor(swapOf(j)?.batch ?? 1))) : 1;
  return Array.from({ length: n }, () => null);
}

/** output k's RAW decode — a finished swap row's rawImages[k] when its raws pair 1:1 with the pictures it shows
 *  (jobs.ts rawSwapImages answers [] when they don't; the count is checked again here against the shown files); null for
 *  anything else (a video, a run's picture, an edit-model picture, an old swap without raws). */
export function rawOf(j: Job, k: number): string | null {
  if (j.status !== "done" || !isSwapJob(j)) return null;
  const files = (j.images ?? []).filter((u) => typeof u === "string" && !!u);
  const raws = (j.rawImages ?? []).filter((u) => typeof u === "string" && !!u);
  return raws.length > 0 && raws.length === files.length && raws[k] !== files[k] ? (raws[k] ?? null) : null;
}

/** The output's real shape: the row's own width / height, else its settings' ratio, else a run's inputs, else the
 *  kind's usual (a video 9:16, a picture 3:4). */
function arOf(j: Job, video: boolean): number {
  const p = obj(j.params);
  const w = pos(p.width);
  const h = pos(p.height);
  if (w && h) return w / h;
  const set = ratioOf(obj(p.settings).ratio);
  if (set) return set;
  const run = readRunParams(j.params);
  if (run) {
    const r = ratioOf(run.inputs.aspect_ratio ?? run.inputs.ratio ?? run.sent?.aspect_ratio);
    if (r) return r;
  }
  return video ? 9 / 16 : 3 / 4;
}

/** failed; done = finished WITH its file; anything else (queued, generating, a finished row whose file is not heard
 *  yet) runs */
const statusOf = (j: Job, url: string | null): FeedStatus => (j.status === "error" ? "failed" : j.status === "done" && url ? "done" : "running");

/** What a running / failed tile shows: the source (a Wan clip / an upscale's source, a swap's canvas, a carousel's
 *  photo); null = the ground. */
function stillOf(j: Job): string | null {
  return clipOf(j) || swapOf(j)?.canvasUrl || carouselOf(j)?.photoUrl || null;
}

/** a queued card as a job of the feed's list (never a row: no dbId, nothing to merge, status queued) — its run's stamp
 *  (so it groups with its run), its character, its kind (the output's: the tile's shape). */
export function queuedJobOf(c: QueuedCard): Job {
  const r = c.run;
  return {
    id: queuedKeyOf(r),
    seed: 0,
    prompt: "",
    width: 0,
    height: 0,
    status: "queued",
    startedAt: Date.parse(r.createdAt) || 0,
    params: { workflow: { runId: r.id, stepId: "", key: "", ...(r.itemIndex !== null ? { itemIndex: r.itemIndex } : {}) } },
    characterId: r.characterId,
    kind: c.def?.video ? "video" : "image",
  };
}

const VIDEO_FILE_RE = /\.(mp4|mov|webm|m4v)(?:[?#]|$)/i;
const AUDIO_FILE_RE = /\.(mp3|wav|m4a|aac|ogg|flac)(?:[?#]|$)/i;
/** SB2: a run's original with its Made from words — a Carousel's "Her picture", a swap's "The picture it reproduces",
 *  a reel, else "The picture it was made from". Pure. */
export function fromOfRun(info: Pick<FeedRunInfo, "from" | "slug"> | undefined): ItemFrom | null {
  const url = info?.from;
  if (!url) return null;
  const video = VIDEO_FILE_RE.test(url);
  const slug = (info.slug ?? "").replace(/^builtin:/, "");
  if (video) return { url, video, label: "Original", meta: "The reel it was made from" };
  if (slug === "carousel") return { url, video, label: "Her picture", meta: "The picture the slides are made from" };
  return { url, video, label: "Original", meta: slug === "character-swap" ? "The picture it reproduces" : "The picture it was made from" };
}

/** SB2: the items' run originals, for a page that keeps its tiles the rows' own (Saved: feedItemsOf without the runs) and
 *  reads the runs for this alone; an item that has one keeps it. Pure. */
export function withRunFrom(items: readonly FeedItem[], runs: FeedRuns): FeedItem[] {
  return items.map((it) => {
    if (it.from) return it;
    const f = fromOfRun(runs.get(feedRunOf(it.job)?.runId ?? "")) ?? fromOfOutside(it.job.params) ?? fromOfEdit(it.job.params);
    return f ? { ...it, from: f } : it;
  });
}

/** SV9: the outputs of Saved's rows (Saved › Trash too): every one of savedSetOf, no runs read — each output its own. */
export const savedItemsOf = (jobs: readonly Job[]): FeedItem[] => feedItemsOf(jobs, new Map(), [], [], undefined, savedSetOf);
/** FI1: the outputs of a row opened by its copied id (Search's Pictures and videos — components/mediaOpen): Saved's set
 *  (any finished row with a file, a step's row too), named by its run as the Feed names it */
export const openedItemsOf = (jobs: readonly Job[], runs: FeedRuns): FeedItem[] => feedItemsOf(jobs, runs, [], [], undefined, savedSetOf);

/** Every output of the feed, in the page's order (see the header); `queued` = the runs that draw a queued card
 *  (queuedRuns.ts shownQueued); `knownParents` = the batch of every child the open runs know (queuedParentsOf); `setOf` =
 *  the rows drawn (the Feed's set; Saved's: savedItemsOf). */
export function feedItemsOf(
  jobs: readonly Job[],
  runs: FeedRuns,
  characters: readonly CharacterWithAssets[] = [],
  queued: readonly QueuedCard[] = [],
  knownParents?: ReadonlyMap<string, string>,
  setOf: (jobs: readonly Job[]) => Job[] = feedSetOf,
): FeedItem[] {
  const parents = new Map(parentsOf(runs));
  for (const [child, batch] of knownParents ?? []) if (!parents.has(child)) parents.set(child, batch);
  const cards = new Map<string, QueuedCard>();
  for (const c of queued) {
    cards.set(queuedKeyOf(c.run), c);
    if (c.run.parent) parents.set(c.run.id, c.run.parent);
  }
  const set = setOf(jobs);
  // each run's first row (its oldest) — its first output takes the run's key as its React key
  const firstOfRun = new Map<string, Job>();
  for (const j of set) {
    const rk = rowRunKeyOf(j);
    if (!rk) continue;
    const f = firstOfRun.get(rk);
    if (!f || j.startedAt < f.startedAt || (j.startedAt === f.startedAt && j.id < f.id)) firstOfRun.set(rk, j);
  }
  const { list: base, groups: carousels } = groupCarousels(byNewest(cards.size ? [...set, ...queued.map(queuedJobOf)] : set));
  // FG1: a place never waits on a read — each run's rows together at its newest row's place, by the run the ROW names
  // (its stamp). A batch's children are not pulled together: the batch is known only once the runs read answers, and
  // pulling them together then moved tiles already on screen. The batch still names its outputs' run (and counts them).
  const { list: shown, groups: runGroups } = groupRuns(base);
  // the run an entry names: its group's, else (a swap row stands alone) a batch child's own run
  const ownRunOf = (lead: Job): string | null => {
    const g = runGroups.get(lead.id)?.key;
    if (g) return g;
    const r = carousels.has(lead.id) ? null : feedRunOf(lead)?.runId;
    return r && parents.has(r) ? r : null;
  };
  const rowsOf = (lead: Job): Job[] => carousels.get(lead.id)?.slides ?? runGroups.get(lead.id)?.items ?? [lead];
  const batchOf = (k: string): string => parents.get(k) ?? k;
  const runOutputs = new Map<string, number>();
  for (const lead of shown) {
    const own = ownRunOf(lead);
    if (own) runOutputs.set(batchOf(own), (runOutputs.get(batchOf(own)) ?? 0) + rowsOf(lead).reduce((n, j) => n + outputsOf(j).length, 0));
  }
  const out: FeedItem[] = [];
  for (const lead of shown) {
    const rows = rowsOf(lead);
    const own = ownRunOf(lead);
    const runKey = own ? batchOf(own) : null;
    const flat = rows.flatMap((j) => outputsOf(j).map((url, k) => ({ j, url, k })));
    // the run (lib/displayIds.ts): the workflow's (a batch's: every child's outputs); else several outputs = a run of
    // their own (the first row's id)
    const run: DisplayRun | null = runKey ? { id: runKey, outputs: runOutputs.get(runKey) ?? flat.length } : flat.length > 1 ? { id: rows[0].id, outputs: flat.length } : null;
    // a workflow run's place: its item index when every row has one and one output (stable while the feed loads
    // only part of a batch), else the place in the run
    const itemIdx = runKey && rows.every((j) => feedRunOf(j)?.itemIndex != null) && flat.length === rows.length;
    flat.forEach(({ j, url, k }, i) => {
      const picture = !isVideoJob(j);
      const video = !picture;
      const ar = arOf(j, video);
      const n = itemIdx ? (feedRunOf(j)!.itemIndex as number) + 1 : i + 1;
      const status = statusOf(j, url);
      const card = j.dbId ? undefined : cards.get(j.id);
      if (card) {
        const face = card.run.characterId ? characters.find((c) => c.id === card.run.characterId) : undefined;
        out.push({
          key: j.id,
          rk: j.id,
          job: j,
          k: 0,
          url: null,
          video,
          still: card.run.still ?? (face ? characterAvatar(face) : null),
          ar,
          ratio: ratioWords(ar),
          status: "running",
          seconds: 0,
          run,
          n,
          id: outputDisplayId({ rowId: card.run.id, picture, n }, run),
          names: subjectsOf(j, characters).filter((s) => s.named).map((s) => s.name),
          at: lead.startedAt,
          name: card.def?.name ?? "",
          workflowRef: card.def?.ref ?? null,
          queued: queuedViewOf(card.run, card.def),
          raw: null,
        });
        return;
      }
      const rk = k === 0 ? rowRunKeyOf(j) : null;
      const from = fromOfRun(runs.get(feedRunOf(j)?.runId ?? "")) ?? fromOfOutside(j.params) ?? fromOfEdit(j.params);
      out.push({
        key: `${j.id}#${k}`,
        job: j,
        k,
        url,
        video,
        still: status === "done" ? null : stillOf(j),
        ar,
        ratio: ratioWords(ar),
        status,
        seconds: video ? lengthOf(j) : 0,
        run,
        n,
        id: outputDisplayId({ rowId: j.dbId ?? j.id, picture, n }, run),
        names: subjectsOf(j, characters).filter((s) => s.named).map((s) => s.name),
        at: lead.startedAt,
        name: nameOf(j, runs, runKey),
        workflowRef: workflowRefOf(j, runs, runKey),
        ...(rk && firstOfRun.get(rk) === j ? { rk } : {}),
        raw: url ? rawOf(j, k) : null,
        ...(from ? { from } : {}),
      });
    });
  }
  return out;
}

// ── the filter (empty = everything) ──
/** UF1: who made an output — the person's id (FeedNext: starterOf's `by`); null = not recorded (an output made before
 *  the team's own logins, 2026-11-05) */
export type WhoMade = (it: FeedItem) => string | null;
const nobody: WhoMade = () => null;
/** The filter: each set empty = everything. `maker` (UF1) = the person picked under Made by (their id; null = everyone):
 *  an output whose maker is not recorded never matches a person. */
export function filterItems(
  items: readonly FeedItem[],
  characters: ReadonlySet<string>,
  statuses: ReadonlySet<FeedStatus>,
  kinds: ReadonlySet<FeedKind> = new Set(),
  maker: string | null = null,
  whoMade: WhoMade = nobody,
): FeedItem[] {
  return items.filter(
    (it) =>
      (statuses.size === 0 || statuses.has(it.status)) &&
      (kinds.size === 0 || kinds.has(it.video ? "video" : "image")) &&
      (characters.size === 0 || it.names.some((n) => characters.has(n.toLowerCase()))) &&
      (maker === null || whoMade(it) === maker),
  );
}

export type FilterCharacter = { name: string; avatar: string | null; n: number };
/** The Character rows: every saved character, then the names only older outputs carry — each with its count of
 *  outputs in the feed. */
export function filterCharactersOf(items: readonly FeedItem[], characters: readonly CharacterWithAssets[]): FilterCharacter[] {
  const counts = new Map<string, number>();
  const first = new Map<string, string>();
  for (const it of items) {
    for (const n of new Set(it.names.map((x) => x.toLowerCase()))) counts.set(n, (counts.get(n) ?? 0) + 1);
    for (const n of it.names) if (!first.has(n.toLowerCase())) first.set(n.toLowerCase(), n);
  }
  const saved = characters.map((c) => ({ name: c.name, avatar: characterAvatar(c), n: counts.get(c.name.toLowerCase()) ?? 0 }));
  const known = new Set(saved.map((c) => c.name.toLowerCase()));
  const older = [...first].filter(([k]) => !known.has(k)).map(([k, name]) => ({ name, avatar: null, n: counts.get(k) ?? 0 }));
  return [...saved, ...older];
}

// ── days and sections ──
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const startOfDay = (t: number): number => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
const DAY_MS = 86_400_000;
/** "Thursday 8 October" (+ the year when it is not this year's) */
export function longDay(t: number, now: number): string {
  const d = new Date(t);
  const y = d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : "";
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}${y}`;
}
/** "7 Oct" (the lightbox's Date row) */
export function shortDay(t: number): string {
  const d = new Date(t);
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
}
/** a day older than the week (its label is a date, not a word) */
export const isOlderDay = (t: number, now: number): boolean => Math.round((startOfDay(now) - startOfDay(t)) / DAY_MS) >= 7;
/** "Today" · "Yesterday" · the weekday within the week · "9 September" (+ the year) before that */
export function dayLabel(t: number, now: number): string {
  const days = Math.round((startOfDay(now) - startOfDay(t)) / DAY_MS);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  const d = new Date(t);
  if (days < 7) return WEEKDAYS[d.getDay()];
  const y = d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : "";
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${y}`;
}

/** What a set of outputs spent: each finished row once — its key spend (atlasUsd) + the app's (a Wan row's analysis,
 *  else the row's GPU); a failed row only its analysis (a failed Wan job is never billed on the key). */
export function spentOf(items: readonly FeedItem[]): number {
  let usd = 0;
  const seen = new Set<string>();
  for (const it of items) {
    const j = it.job;
    if (seen.has(j.id)) continue;
    seen.add(j.id);
    const row = { mode: j.mode ?? null, prompt: j.prompt, params: j.params ?? null, image_urls: j.images ?? null };
    if (isWanRow(row)) usd += (j.status === "done" ? wanAtlasUsd(row) : 0) + wanAnalysisUsd(row);
    else if (j.status === "done") usd += rowUsd(row);
  }
  return usd;
}

const countsOf = (items: readonly FeedItem[]) => ({
  done: items.filter((i) => i.status === "done").length,
  running: items.filter((i) => i.status === "running").length,
  failed: items.filter((i) => i.status === "failed").length,
});

/** A run's facts: "26 finished · 2 failed · $19.84 spent" (running / failed / spent only when there are any). */
export function runFacts(items: readonly FeedItem[]): string[] {
  const c = countsOf(items);
  const usd = spentOf(items);
  return [`${c.done} finished`, ...(c.running ? [`${c.running} running`] : []), ...(c.failed ? [`${c.failed} failed`] : []), ...(usd > 0 ? [`${money(usd)} spent`] : [])];
}
/** A day's facts: "Thursday 8 October · 10 made · 2 running" (· N failed); `withDate` false = without the long date
 *  (an older day's heading carries it as its title — it reads once). */
export function dayFacts(items: readonly FeedItem[], t: number, now: number, withDate = true): string {
  const c = countsOf(items);
  return [...(withDate ? [longDay(t, now)] : []), `${items.length} made`, ...(c.running ? [`${c.running} running`] : []), ...(c.failed ? [`${c.failed} failed`] : [])].join(" · ");
}

export type FeedSection = { key: string; title: string; facts: string; items: FeedItem[] };

/** The page's sections (see the header). "all" = one section without a heading (title ""). */
export function sectionsOf(items: readonly FeedItem[], order: FeedOrder, now: number): FeedSection[] {
  if (order === "all") return [{ key: "all", title: "", facts: "", items: [...items] }];
  const days: { day: number; t: number; items: FeedItem[] }[] = [];
  for (const it of items) {
    const day = startOfDay(it.at);
    const last = days.find((d) => d.day === day);
    if (last) last.items.push(it);
    else days.push({ day, t: it.at, items: [it] });
  }
  // a recent day: "Today" + "Thursday 8 October · 10 made"; an older one reads its date once: "Saturday 26 September" +
  // "4 made"
  if (order === "day")
    return days.map((d) => {
      const older = isOlderDay(d.t, now);
      return { key: `d:${d.day}`, title: older ? longDay(d.t, now) : dayLabel(d.t, now), facts: dayFacts(d.items, d.t, now, !older), items: d.items };
    });
  return days.flatMap((d) => {
    const label = dayLabel(d.t, now);
    const runs = new Map<string, FeedItem[]>();
    const one: FeedItem[] = [];
    for (const it of d.items) {
      if (it.run && it.run.outputs > 1) {
        const k = it.run.id;
        runs.set(k, [...(runs.get(k) ?? []), it]);
      } else one.push(it);
    }
    const out: FeedSection[] = [...runs].map(([id, xs]) => ({
      key: `r:${id}`,
      title: `Run ${runShortId(id)}`,
      facts: [label, ...runFacts(xs)].join(" · "),
      items: xs,
    }));
    if (one.length) out.push({ key: `o:${d.day}`, title: `One-offs · ${label}`, facts: `${one.length}`, items: one });
    return out;
  });
}

/** The ambient still (the shell's default, (app)/layout.tsx readAmbient): the newest finished output on our storage — a
 *  video's poster, a picture itself; null = none. Fixed per screen. */
export function ambientOf(items: readonly FeedItem[]): string | null {
  let best: FeedItem | null = null;
  for (const it of items) {
    if (it.status !== "done" || !it.url) continue;
    if (it.video && !posterUrlOf(it.url)) continue;
    if (!best || it.job.startedAt > best.job.startedAt) best = it;
  }
  if (!best?.url) return null;
  return best.video ? posterUrlOf(best.url) : best.url;
}

// ── the lightbox's item (lightbox/lightboxModel.ts LbItem) ──

/** The picture a tile shows (FeedGrid's Media): its 400 px variant. OP12: also the Lightbox's light picture (LbItem.light),
 *  so the stage's first paint is a file the browser and Cloudflare already have. One rule for both, or the light picture
 *  becomes a new transformation per open. */
export const tilePreviewOf = (url: string): string => thumbUrl(url, 400);
const fileNameOf = (url: string): string => decodeURIComponent(url.split("#")[0].split("?")[0].split("/").pop() ?? "");
const extOf = (url: string): string => (fileNameOf(url).split(".").pop() ?? "").toUpperCase();
const picOf = (v: unknown): { url: string; name: string } => (typeof v === "string" ? { url: v, name: "" } : { url: str(obj(v).url), name: str(obj(v).name) });

/** SB2: the files a model's run was sent, in the order of its inputs — `{ url, type }` entries (Wan's reference-to-video
 *  list) always; with `strings`, also plain web addresses, alone or in a list (Seedream's `reference_images`, Qwen's
 *  `reference_image_urls`, MAGI-2's `reference_videos`), a video by its file's ending, a sound left out. Pure. */
export function runMediaOf(inputs: Readonly<Record<string, unknown>>, strings: boolean): { url: string; type: "image" | "video" }[] {
  const out: { url: string; type: "image" | "video" }[] = [];
  const add = (v: unknown) => {
    if (typeof v === "string") {
      if (!strings || !/^https?:\/\//.test(v) || AUDIO_FILE_RE.test(v)) return;
      out.push({ url: v, type: VIDEO_FILE_RE.test(v) ? "video" : "image" });
      return;
    }
    const o = obj(v);
    if ((o.type === "image" || o.type === "video") && str(o.url)) out.push({ url: str(o.url), type: o.type });
  };
  for (const v of Object.values(inputs)) {
    if (Array.isArray(v)) v.forEach(add);
    else add(v);
  }
  return out;
}
/** "Made from": the clip (a Wan row's, an upscale's source, a run's video input) with its name and the output's length,
 *  the photo (a swap's canvas, a carousel's), then Subject 1's face (params.references, else the job's) with the
 *  character's name. Nothing known → [] (the section is left out). SB2: the files a model's own run was sent (a Studio
 *  try, a Playground run: its `{ url, type }` entries and its plain web addresses — runMediaOf), and the original marked
 *  (withOriginal: Side by side plays it). */
export function sourcesOf(it: FeedItem): LbSource[] {
  return withOriginal(it, listedSourcesOf(it));
}

/** SB2: the content the output was made from, marked `original` (compareSourceOf plays it): its run's (FeedItem.from — a
 *  swap's picture to reproduce, a Carousel's picture of her, the reel) — that row when the list has its file, else a row
 *  of its own first; a video made from a reel keeps its Clip (the reel as it was sent: a swap's first seconds). Else a
 *  video's Clip, a swap's / carousel's Photo, the first Trending file of the output's kind. Nothing → the list as it is
 *  (Side by side takes the first of the output's kind). Pure. */
export function withOriginal(it: Pick<FeedItem, "video" | "from">, list: LbSource[]): LbSource[] {
  const ofKind = (x: LbSource) => !!x.url && (it.video ? x.video === true : !x.video);
  const mark = (i: number) => list.map((x, k) => (k === i ? { ...x, original: true as const } : x));
  const f = it.from;
  if (f) {
    const clip = it.video && f.video && !f.exact ? list.findIndex((x) => x.label === "Clip" && ofKind(x)) : -1;
    if (clip >= 0) return mark(clip);
    const at = list.findIndex((x) => x.url === f.url);
    if (at >= 0) return mark(at);
    return [{ label: f.label, meta: f.meta, thumb: f.url, ...(f.video ? { video: true } : {}), url: f.url, original: true }, ...list];
  }
  let i = it.video ? list.findIndex((x) => x.label === "Clip" && ofKind(x)) : -1;
  if (i < 0) i = list.findIndex((x) => x.label === "Photo" && ofKind(x));
  if (i < 0) i = list.findIndex((x) => ofKind(x) && isTrendingFile(x.url));
  return i >= 0 ? mark(i) : list;
}

function listedSourcesOf(it: FeedItem): LbSource[] {
  const j = it.job;
  const p = obj(j.params);
  const out: LbSource[] = [];
  const job = obj(p.job);
  const run = readRunParams(j.params);
  const clip = picOf(job.clip);
  // SB2: a model's own run (a Studio try, a Playground run, a step "run": no recipe around it) lists its plain web
  // addresses too; a recipe's step lists only its { url, type } entries (a swap's depth map and her pictures are not
  // what it was made from — its run's original is: withOriginal)
  const stepKey = str(obj(p.workflow).key);
  const media = run ? runMediaOf(run.inputs, !stepKey || stepKey === "run") : [];
  // a run's clip: the first video among its inputs (Wan's reference-to-video list, MAGI-2's reference_videos)
  const runClip = media.find((v) => v.type === "video");
  const clipUrl = clip.url || clipOf(j) || str(runClip?.url);
  if (clipUrl) {
    const name = clip.name || fileNameOf(clipUrl);
    out.push({ label: "Clip", meta: [name, it.seconds > 0 ? fmtClock(it.seconds) : ""].filter(Boolean).join(" · "), thumb: clipUrl, video: true, url: clipUrl });
  }
  const photo = swapOf(j)?.canvasUrl || carouselOf(j)?.photoUrl || "";
  if (photo) out.push({ label: "Photo", meta: fileNameOf(photo), thumb: photo, url: photo });
  // a Wan row's "files sent" (params.uploads: { url, role, token, char } — the video, then every picture in @-order: the
  // face, the body, the expression sheet, the outfit, a background, props), each row the ORIGINAL
  const uploads = Array.isArray(p.uploads) ? (p.uploads as unknown[]).map(obj) : [];
  const ROLE_LABEL: Record<string, string> = {
    face: "Face", body: "Body", expressions: "Expression sheet", outfit: "Outfit", background: "Background", prop: "Reference",
  };
  for (const u of uploads) {
    const role = str(u.role);
    const url = str(u.url);
    if (!url || role === "video") continue;
    const label = ROLE_LABEL[role] ?? "Reference";
    const who = str(u.char) || (role === "face" || role === "body" || role === "expressions" ? it.names[0] ?? "" : "");
    const meta = [who || (role === "outfit" ? fileNameOf(url) : ""), str(u.token)].filter(Boolean).join(" · ");
    out.push({ label, meta, thumb: url, url });
  }
  if (uploads.some((u) => str(u.url) && str(u.role) !== "video")) return out;
  const refs = obj(p.references);
  // a raw model-node row: the request's pictures in @-order — `run.inputs.refers[]` ({ url, type }) or any image list
  // among the inputs; the role is known only when the row carries params.references, else "Picture n"
  if (run) {
    const pics = media.filter((v) => v.type === "image");
    if (pics.length > 0) {
      const who = str(obj(p.run).characterName) || it.names[0] || "";
      const byUrl = new Map<string, string>();
      for (const [role, label] of [["face", "Face"], ["body", "Body"], ["expressions", "Expression sheet"], ["outfit", "Outfit"]] as const) {
        const u = str(obj(refs[role]).url);
        if (u) byUrl.set(u, label);
      }
      pics.forEach((v, i) => {
        const url = str(v.url);
        const label = byUrl.get(url) ?? `Picture ${i + 1}`;
        out.push({ label, meta: [label === `Picture ${i + 1}` ? who : who, `@Image${i + 1}`].filter(Boolean).join(" · "), thumb: url, url });
      });
      return out;
    }
  }
  const face = str(obj(refs.face).url) || picOf(obj((job.characters as unknown[] | undefined)?.[0]).face).url || (swapOf(j)?.refs.head ?? "");
  if (face) out.push({ label: "Face", meta: it.names[0] ?? "", thumb: face, url: face });
  // the other references a job recorded (params.references — body, the expression sheet, the outfit), each the original;
  // a swap row (Qwen 2.1: the MCP's generate_image, the Image workflow's gpu step) records its pictures under
  // params.swap.refs (head · body · expressions · clothing · extras), not params.references — read them too
  const sw = swapOf(j)?.refs;
  const body = str(obj(refs.body).url) || sw?.body || "";
  if (body) out.push({ label: "Body", meta: it.names[0] ?? "", thumb: body, url: body });
  const sheet = str(obj(refs.expressions).url) || sw?.expressions || "";
  if (sheet) out.push({ label: "Expression sheet", meta: it.names[0] ?? "", thumb: sheet, url: sheet });
  const outfit = str(obj(refs.outfit).url) || sw?.clothing || "";
  if (outfit) out.push({ label: "Outfit", meta: str(obj(refs.outfit).name) || fileNameOf(outfit), thumb: outfit, url: outfit });
  for (const x of sw?.extras ?? []) out.push({ label: "Reference", meta: fileNameOf(x), thumb: x, url: x });
  return out;
}

/** The Info rows (Run, Date, Output, Length, Cost, File): Run only when the output has one; Output "480p · 9:16" (SZ1)
 *  (the size when the row has it); Length a video's ("—" for a picture); Cost "≈ $0.78 · your key" (the key's part,
 *  else the app's — never a zero). */
export function infoOf(it: FeedItem): LbRow[] {
  const j = it.job;
  const p = obj(j.params);
  const rows: LbRow[] = [];
  if (it.run) rows.push({ label: "Run", value: runShortId(it.run.id) });
  rows.push({ label: "Date", value: shortDay(j.startedAt) });
  const w = pos(p.width);
  const h = pos(p.height);
  // SZ1: the size as its class ("720p", "2K"), the pixels in the hover tip
  const cls = w && h ? (it.video ? videoClassOf(w, h) : imageClassOf(w, h)) : "";
  rows.push({ label: "Output", value: [cls, it.ratio].filter(Boolean).join(" · "), ...(w && h ? { title: `${Math.round(w)} × ${Math.round(h)} px` } : {}) });
  rows.push({ label: "Length", value: it.video ? (it.seconds > 0 ? fmtClock(it.seconds) : "—") : "—" });
  // GP1: the model and every setting it was sent (quality, size, resolution, seed, …), as sent to the provider
  const sent = readRunParams(j.params);
  // OP8 D1: a row read lite (the Feed's list) carries only ratio and duration of what was sent — its settings are left out
  // until the whole row is read (on open), never shown cut as if complete
  if (sent) rows.push({ label: "Model", value: sent.name || sent.model, title: sent.model }, ...(isLiteParams(j.params) ? [] : settingRowsOf(sent.sent ?? sent.inputs)));
  // AO1: work made through the connector (MCP): added from outside the app (lib/mcp/appAdd.ts params.outside — its engine
  // when it was said) or run by it (params.via)
  const mcp = mcpOf(j.params);
  if (mcp) {
    // MCP right after the engine (the Info value ellipsises at the panel's width: "Motion control · MCP · outside the app")
    const value = (mcp.outside ? [mcp.engine, "MCP", "outside the app"] : [mcp.engine, "MCP"]).filter(Boolean).join(" · ");
    const how = mcp.outside ? "Made outside the app, added through the connector (MCP)" : "Run through the connector (MCP)";
    rows.push({ label: "Made", value: value.charAt(0).toUpperCase() + value.slice(1), title: `${how}${mcp.token ? ` · token ${mcp.token}` : ""}` });
  }
  const row = { mode: j.mode ?? null, prompt: j.prompt, params: j.params ?? null, image_urls: j.images ?? null };
  const outputs = Math.max(1, (j.images ?? []).length);
  const key = isWanRow(row) ? wanAtlasUsd(row) / (isSwapJob(j) ? outputs : 1) : 0;
  const app = (isWanRow(row) ? wanAnalysisUsd(row) : rowUsd(row)) / (isSwapJob(j) ? outputs : 1);
  if (key > 0) rows.push({ label: "Cost", value: `≈ ${money(key)} · your key` });
  else if (app > 0) rows.push({ label: "Cost", value: `≈ ${money(app)} · your key` }); // the LLM / GPU money is the user's key's too
  if (it.url) rows.push({ label: "File", value: fileNameOf(it.url) });
  return rows;
}

/** The phone details sheet's facts line: a multi-output run's "7 Oct · 26 finished · 2 failed · $19.84 spent · run
 *  fde5", else "7 Oct · Video · Wan 3.0". `runItems` = every output of the item's run in the feed. */
export function lbFactsOf(it: FeedItem, runItems: readonly FeedItem[]): string {
  const d = shortDay(it.job.startedAt);
  if (it.run && it.run.outputs > 1) return [d, ...runFacts(runItems), `run ${runShortId(it.run.id)}`].join(" · ");
  return `${d} · ${it.name}`;
}

/** Who started an output, and when (docs/TEAM.md "Who did it") — the run that made its row (the row's own run: a batch
 *  child's, else the group's run: the batch), else the row itself (generations.started_by — `rows`, the Feed's team-mode
 *  read of the rows no run stands for: a Studio carousel's slides, a Playground model run); null = not recorded (an old
 *  run, an MCP direct job). A workflow STEP's generation carries none — its run stands for it. */
export function starterOf(it: Pick<FeedItem, "job" | "run">, runs: FeedRuns, rows?: ReadonlyMap<string, string>): { by: string; at: string | null } | null {
  const own = feedRunOf(it.job)?.runId;
  for (const id of [own, it.run?.id]) {
    const r = id ? runs.get(id) : undefined;
    if (r?.startedBy) return { by: r.startedBy, at: r.at ?? null };
  }
  const by = it.job.dbId ? rows?.get(it.job.dbId) : undefined;
  return by ? { by, at: Number.isFinite(it.job.startedAt) && it.job.startedAt > 0 ? new Date(it.job.startedAt).toISOString() : null } : null;
}

/** FL1 (Saved's "Made by" filter): the person starterOf names, with the run's read told apart — `rowBy` = the row's own
 *  started_by, `unread` = useFeedRuns' runUnread. null = not recorded; undefined = its run is not read yet */
export function makerOf(it: Pick<FeedItem, "job" | "run">, runs: FeedRuns, rowBy: string | null | undefined, unread: (runId: string) => boolean): string | null | undefined {
  const by = starterOf(it, runs)?.by;
  if (by) return by;
  return [feedRunOf(it.job)?.runId, it.run?.id].some((id) => !!id && unread(id)) ? undefined : (rowBy ?? null);
}

/** FT1: the tile's "who · when" tag — the same name and day as the opened output's "By" row (whoRowOf: `name` = the
 *  seed's name for the starter, null = no tag), the tooltip its words ("By daniel · 5 Nov") */
export function byTagOf(name: string | null, at: string | null | undefined): TileTagValue | null {
  if (!name) return null;
  const date = savedOnDate(at);
  return { name, date, tip: `${TEAM_COPY.by} ${date ? `${name} · ${date}` : name}` };
}

/** FT1: the finished outputs with their tag (`tagOf` — FeedNext's starterOf + saverName, team mode only); an item
 *  without one is handed back as it is (no `by` key) */
export function withByTags(items: readonly FeedItem[], tagOf: (it: FeedItem) => TileTagValue | null): FeedItem[] {
  return items.map((it) => {
    const by = it.status === "done" && it.url ? tagOf(it) : null;
    // AO1: made through the connector → the MCP mark before the name
    const mcp = by ? mcpOf(it.job.params) : null;
    return by ? { ...it, by: mcp ? { ...by, mark: "mcp" as const, tip: `${by.tip} · ${mcp.outside ? "made outside the app, added through MCP" : "through MCP"}` } : by } : it;
  });
}

/** The lightbox's items for the page's walk, each with its facts line (the runs read off `all`, the whole feed). `byOf`
 *  = the output's "By" value ("daniel · 5 Nov" — team mode only; FeedNext's starterOf + team.ts whoRowOf), its last Info
 *  row; absent or null = no row (an individual account). */
export function lightboxItemsOf(walk: readonly FeedItem[], all: readonly FeedItem[], byOf?: (it: FeedItem) => string | null): LbItem[] {
  const byRun = new Map<string, FeedItem[]>();
  for (const it of all) if (it.run && it.run.outputs > 1) byRun.set(it.run.id, [...(byRun.get(it.run.id) ?? []), it]);
  return walk.map((it) => withWhoRow({ ...lightboxItemOf(it), facts: lbFactsOf(it, (it.run && byRun.get(it.run.id)) || [it]) }, TEAM_COPY.by, byOf?.(it)));
}

/** The lightbox's item for a finished output. */
export function lightboxItemOf(it: FeedItem): LbItem {
  const url = it.url ?? "";
  const run = readRunParams(it.job.params);
  const bytes = run?.outputs?.[it.k]?.bytes;
  return {
    key: it.key,
    url,
    video: it.video,
    ar: it.ar,
    ratio: it.ratio,
    id: it.id,
    name: it.name,
    seconds: it.seconds,
    // OP8 D1: Made from only from the whole row (a lite row's run inputs are cut)
    sources: isLiteParams(it.job.params) ? [] : sourcesOf(it),
    info: infoOf(it),
    file: { type: extOf(url) || (it.video ? "MP4" : "PNG"), bytes: typeof bytes === "number" && bytes > 0 ? bytes : null },
    link: null,
    studio: studioOf(it),
    thumb: url,
    // OP12: the stage's first paint = the tile's own preview (a picture only; a video plays its own file)
    ...(it.video || !url ? {} : { light: tilePreviewOf(url) }),
    // the raw decode and the LUT it was graded with — only on a swap picture that has one (the toggle's)
    ...(it.raw ? { raw: it.raw, lut: swapOf(it.job)?.lutStrength ?? null } : {}),
    // LE4: a generations row = an output of a Lab run → Edit is offered
    generated: true,
  };
}
/** Open in the Playground — a model run no other page opens again (2026-11-29: Playground pictures are in the Feed) */
export const PLAYGROUND_OPEN = {
  label: "Open in Playground",
  hint: "Opens this model in the Playground with the pictures, prompt and settings this run was made with. Nothing is spent until you press Run.",
} as const;
/** BK1: Open in Studio on a picture whose model the app does not hold */
export const PICTURE_OPEN = {
  label: "Open in Studio",
  hint: "Opens the Image Studio with this picture in its bar. It was made outside the app, so its own settings cannot be opened again. Nothing is spent until you press Generate.",
} as const;
/** the output's row → Open in the Studio (a Qwen swap, a one-person Wan video, a carousel slide), else, for a model
 *  run, Open in Playground (modelsView.runHref), else null. BK1 (2026-12-31): a run made outside the app under a name of its
 *  own ("Anna Lush carousel · Krea 2 + …", no "/": no catalog model) has no page in the Playground — the button opened the
 *  bare list of models — so its picture opens in the Image Studio's bar instead (a video: no button). */
export function studioOf(it: FeedItem): { href: string; hint: string; label?: string } | null {
  const j = it.job;
  const t = studioTargetOf({ id: j.dbId ?? j.id, status: j.status, mode: j.mode ?? null, model: j.model ?? null, prompt: j.prompt, params: j.params ?? null, character_id: j.characterId ?? null }, { workflowRef: it.workflowRef });
  if (t) return { href: t.href, hint: t.hint, ...(t.label ? { label: t.label } : {}) };
  if (!j.dbId || !isModelRunRow(j)) return null;
  const model = readRunParams(j.params)?.model ?? j.model ?? "";
  if (model && !model.includes("/")) {
    if (it.video || !it.url || !isOwnStorageUrl(it.url)) return null;
    const her = j.characterId && /^[0-9a-f-]{36}$/i.test(j.characterId) ? j.characterId : null;
    return { href: libraryStudioHref({ url: it.url, label: it.name || "Picture", characterId: her }), hint: PICTURE_OPEN.hint, label: PICTURE_OPEN.label };
  }
  return { href: runHref(j.dbId), hint: PLAYGROUND_OPEN.hint, label: PLAYGROUND_OPEN.label };
}

// ── Select mode and the Trash ────────────────────────────────────────────────────────────────────────────────────────
// Nothing is deleted from the Feed — an output moves to Trash (Saved › Trash restores it). The Feed shows no failed card
// (its rows are not read — useJobsFeed — and a card the swap poll failed, or a Realtime row, is left out here) and no
// row moved to Trash. Select mode (Trending's parts): a click on a finished output selects its ROW — every output of that
// row lights up and leaves together (a swap ×4 = 4); a running tile cannot be picked until it settles. The set bar counts
// OUTPUTS: `{n} selected` and `Move {n} to Trash` = what leaves the Feed. The selection is kept across the filter (a
// hidden pick stays selected: `3 selected · 1 hidden`).

/** The cards the Feed shows (see the header): not failed (status "error" — a failed row), not moved to Trash here
 *  (`gone`: the rows this page moved — the route answers, Realtime follows), no step on the way (FG1 isStepRow: only
 *  final generations), and no row older than `floor` (FG1: the oldest row the Feed's reads reached without a gap, in ms —
 *  a row read out of order waits until the pages reach it instead of landing in the middle). */
export function feedJobsOf(jobs: readonly Job[], gone: ReadonlySet<string> = new Set(), floor: number | null = null): Job[] {
  return jobs.filter((j) => j.status !== "error" && !(j.dbId && gone.has(j.dbId)) && !isStepRow(j) && !(floor !== null && j.dbId && j.startedAt < floor));
}
/** the row an output is on (its generations id) */
export const rowIdOf = (it: Pick<FeedItem, "job">): string => it.job.dbId ?? it.job.id;
/** an output Select mode takes: finished, with its file, on a row the database knows */
export const selectableItem = (it: FeedItem): boolean => it.status === "done" && !!it.url && !!it.job.dbId;

export type FeedSel = {
  /** the selected rows, in the Feed's order (what Move to Trash sends) */
  rows: string[];
  /** the outputs that leave (every output of those rows in the Feed) */
  n: number;
  /** how many of them the filter hides */
  hidden: number;
  /** `Select all {n}`: the selectable outputs the filter leaves */
  allN: number;
};
/** Saved › Trash's rule: any output on a row the database knows (a failed row the agent moved there comes back too) */
export const restorableItem = (it: FeedItem): boolean => !!it.job.dbId;
type Pick_ = (it: FeedItem) => boolean;
/** the set bar's numbers for the rows `sel` (see the header); `can` = what may be picked (the Feed: selectableItem) */
export function feedSelOf(sel: ReadonlySet<string>, all: readonly FeedItem[], shown: readonly FeedItem[], can: Pick_ = selectableItem): FeedSel {
  const shownKeys = new Set(shown.map((it) => it.key));
  const picked = all.filter((it) => can(it) && sel.has(rowIdOf(it)));
  const rows: string[] = [];
  for (const it of picked) if (!rows.includes(rowIdOf(it))) rows.push(rowIdOf(it));
  return { rows, n: picked.length, hidden: picked.filter((it) => !shownKeys.has(it.key)).length, allN: shown.filter(can).length };
}
/** a click on an output in Select mode: its row in or out */
export function toggleRow(sel: ReadonlySet<string>, it: FeedItem, can: Pick_ = selectableItem): Set<string> {
  const next = new Set(sel);
  if (!can(it)) return next;
  const id = rowIdOf(it);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}
/** a paint over an output — its row set in (true) or out (false), never toggled; the same set back when nothing changes
 *  (a second output of a row already set, an output it may not pick). The empty set leaves the mode (useHold
 *  selectModeOn). */
export function setRow(sel: ReadonlySet<string>, it: FeedItem, value: boolean, can: Pick_ = selectableItem): ReadonlySet<string> {
  const id = rowIdOf(it);
  if (!can(it) || sel.has(id) === value) return sel;
  const next = new Set(sel);
  if (value) next.add(id);
  else next.delete(id);
  return next;
}
/** Select all: every selectable output the filter leaves (its row), added to what is selected */
export const selectAllRows = (sel: ReadonlySet<string>, shown: readonly FeedItem[], can: Pick_ = selectableItem): Set<string> => new Set([...sel, ...shown.filter(can).map(rowIdOf)]);

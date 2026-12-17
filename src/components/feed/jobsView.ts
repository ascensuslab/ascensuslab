// What the Feed reads off a job (a generations row as the live feed holds it) — pure; no React.
// A Wan 3.0 row carries its whole job in params.job (Gemini's outputs merged in) and its settings in params.settings.
// A swap row (Qwen 2.1 BFS, docs/SWAP_QWEN21.md) carries its inputs in params.swap and, while it runs, params.progress —
// the worker's, or the row-level "writing prompt" (src/lib/swapProgress.ts); the feed's 3 s poll merges GET
// /api/swap/status onto the card (mergeSwapStatus) and re-reads a card stuck at the worker's "done" (swapAtDone /
// swapHealDue). Upscale rows (mode "upscale", params.upscale): lengthOf reads the source's measured length, clipOf the
// source video. A model run is in the Feed only when it is a feed run (jobs.ts isFeedRun): a video or a picture, a
// character's or not. A free step is never displayed. LE5: an edit made in the lightbox (mode "edit", params.edit —
// editedMediaModel isEditRow) is an output like any other: in the set, its length params.edit.duration.

import { isFeedRun, isSwapJob, isVideoJob, readUpscaleParams, type Job } from "@/lib/jobs";
import { isModelRunRow, readRunParams } from "@/lib/models/types";
import { isCarouselRow } from "@/lib/carousel/types";
import { characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { SWAP_WRITING_PHASE, type SwapProgress } from "@/lib/swapProgress";
import { editSecondsOf, isEditRow } from "@/lib/editedMediaModel";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const urlOf = (v: unknown): string => (typeof v === "string" ? v : str(obj(v).url));

export type Subject = { name: string; face: string; /** a real name (character or typed), not "Person N" */ named: boolean };

/** Every person a Wan row replaced, in order. Per subject: the saved character — Subject 1 from the row's character_id
 *  (else params.characterId), every subject from params.characterIds when the row has it — → the loaded characters
 *  (name + characterAvatar()); else the job snapshot's name + face (params.job.characters[i]); nameless = "Person N".
 *  [] = no job snapshot. */
export function subjectsOf(j: Job, characters?: readonly CharacterWithAssets[]): Subject[] {
  const chars = (obj(j.params?.job).characters as unknown[] | undefined) ?? [];
  const ids = Array.isArray(j.params?.characterIds) ? (j.params!.characterIds as unknown[]) : [];
  // a swap row: one person — character_id, else the name and head picture it was made with; a model run: the
  // character_id column, else the name it was made with (params.run.characterName)
  const sw = obj(j.params?.swap);
  const swapName = str(sw.characterName).trim() || str(obj(j.params?.run).characterName).trim();
  const n = Math.max(chars.length, ids.length, j.characterId || swapName ? 1 : 0);
  const out: Subject[] = [];
  for (let i = 0; i < n; i++) {
    const id = (str(ids[i]) || (i === 0 ? (j.characterId ?? str(j.params?.characterId)) : "")).toLowerCase();
    const saved = id ? characters?.find((x) => x.id === id) : undefined;
    const c = obj(chars[i]);
    const name = saved?.name || str(c.name).trim() || (i === 0 ? swapName : "");
    const face = (saved ? characterAvatar(saved) : null) || urlOf(c.face) || (i === 0 ? str(obj(sw.refs).head) : "");
    out.push({ name: name || `Person ${i + 1}`, face, named: !!name });
  }
  return out;
}


/** The video's length in seconds (the settings it was made with; an upscale: its source's measured
 *  length — the output is as long; a model run: its `duration` input; LE5 an edit: params.edit.duration), or 0. */
export function lengthOf(j: Job): number {
  const d = obj(j.params?.settings).duration;
  if (typeof d === "number" && Number.isFinite(d) && d > 0) return d;
  const run = readRunParams(j.params);
  if (run) {
    const rd = Number(run.inputs.duration ?? run.sent?.duration);
    return Number.isFinite(rd) && rd > 0 ? rd : 0;
  }
  const edit = editSecondsOf(j.params);
  if (edit) return edit;
  return readUpscaleParams(j.params)?.sourceSeconds ?? 0;
}

/** A feed card: a feed Job plus what the swap poll keeps on it (never on a DB row; a row merged onto the card keeps
 *  them — mergeOnto / dedupeJobs spread the card first). */
export type FeedJob = Job & {
  /** an optimistic card's stage (the poll clears it once the server has the row) */
  stage?: string;
  /** a swap card: the last progress phase seen while it ran (the 3 s poll keeps it) */
  lastPhase?: string;
  /** a carousel slide's group key (carouselKeyOf, components/carousel/carouselJobs.ts) */
  carouselKey?: string;
};

/** The row's source clip URL (params.job.clip; an upscale: params.upscale.sourceUrl), "" when the
 *  row has none (old rows). */
export const clipOf = (j: Job): string => urlOf(obj(j.params?.job).clip) || (readUpscaleParams(j.params)?.sourceUrl ?? "");

/** Running: a submitting card whatever its stage, a queued or generating row. */
export const isActive = (j: Job) => j.status === "submitting" || j.status === "queued" || j.status === "generating";

// ── swap rows and cards ───────────────────────────────────────────────────────

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The Feed's set: the videos and the swap images, in feed order — a model run only when it is a feed run (a video or
 *  a picture); LE5: an edit (a picture's too — it is no swap, no run: it was left out of the Feed and of Saved › Outputs). */
export const galleryOf = (jobs: readonly Job[]): Job[] =>
  jobs.filter((j) => ((isVideoJob(j) || isSwapJob(j)) && !isModelRunRow(j)) || isFeedRun(j) || isEditRow(j));

export type SwapRefsView = { head: string; body: string; expressions: string; clothing?: string; extras?: string[] };
/** What a swap was made with (params.swap — the row's, or the optimistic card's). */
export type SwapInfo = {
  /** the Notes sent to Gemini ("" = none, or a prompt-path row) */
  task: string;
  canvasUrl: string;
  steps: number;
  batch: number;
  /** the seed that ran (on a card before the server answered: the one asked for, null = random) */
  seed: number | null;
  /** the server rolled the seed — "Run again" rolls a new one */
  seedRandom: boolean;
  refs: SwapRefsView;
  /** null on a card (the server's default applies) */
  lutStrength: number | null;
  outfitId: string | null;
  /** the character's name when the swap was sent ("" on older rows) */
  characterName: string;
};

/** A swap job's inputs, or null when the job is not a swap. Takes a feed Job, a card, or a raw
 *  generations row (anything with `params`). */
export function swapOf(j: Pick<Job, "params">): SwapInfo | null {
  const sw = j.params?.swap;
  if (!sw || typeof sw !== "object" || Array.isArray(sw)) return null;
  const o = sw as Obj;
  const r = obj(o.refs);
  const extras = Array.isArray(r.extras) ? r.extras.filter((u): u is string => typeof u === "string" && !!u) : [];
  const refs: SwapRefsView = { head: str(r.head), body: str(r.body), expressions: str(r.expressions) };
  if (str(r.clothing)) refs.clothing = str(r.clothing);
  if (extras.length) refs.extras = extras;
  return {
    task: str(o.task),
    canvasUrl: str(o.canvasUrl),
    steps: num(o.steps) ?? 80,
    batch: num(o.batch) ?? 1,
    seed: num(o.seed),
    seedRandom: o.seedRandom === true,
    refs,
    lutStrength: num(o.lutStrength),
    outfitId: str(o.outfitId) || null,
    characterName: str(o.characterName),
  };
}

/** The phases a swap card can show, in order: the row-level "writing prompt" (one-click, Gemini on
 *  the server), then the worker's (qwen21-bfs-worker ProgressRelay). Nothing at all = queued:
 *  nothing heard from the worker yet (or a prompt-path row waiting at RunPod). */
export type SwapPhase =
  | typeof SWAP_WRITING_PHASE
  | "loading"
  | "encoding"
  | "extracting LUT"
  | "sampling"
  | "decoding"
  | "grading"
  | "saving"
  | "done";
/** params.progress as the card reads it; `phase` may also be a word a newer worker sends. */
export type SwapProgressView = Omit<SwapProgress, "phase"> & { phase: SwapPhase | (string & {}) };

/** A running swap's progress (params.progress), or null — queued, settled, or not a swap. Read
 *  like the server's readSwapProgress (src/lib/runpod.ts). */
export function swapProgressOf(j: Job): SwapProgressView | null {
  const o = j.params?.progress;
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const p = o as Obj;
  if (typeof p.phase !== "string" || !p.phase) return null;
  return {
    phase: p.phase,
    stage: num(p.stage),
    stages: num(p.stages),
    step: num(p.step),
    stage_steps: num(p.stage_steps),
    steps_done: num(p.steps_done) ?? 0,
    steps_total: num(p.steps_total) ?? 0,
    pct: Math.max(0, Math.min(100, num(p.pct) ?? 0)),
    elapsed: num(p.elapsed) ?? 0,
  };
}


/** One row of GET /api/swap/status. */
export type SwapStatusRow = { id: string; status: string; progress?: unknown; error?: string };

/** The feed's 3 s swap poll answer merged onto it (useJobsFeed). Only RUNNING swap jobs
 *  change; any other job keeps its object. In flight (pending / processing): params.progress
 *  becomes the answer's — or goes, when the answer has none (queued, or the prompt was written) —
 *  the optimistic stage ends (the server has the row: the tab may close), and lastPhase keeps the
 *  last phase seen. Failed: the error tile at once (the row itself follows by refetch or Realtime).
 *  Completed: nothing here — the images come with the row (the caller refetches it).
 *  `settled` = the ids that reached a final status (the caller refetches those rows). */
export function mergeSwapStatus(jobs: readonly Job[], rows: readonly SwapStatusRow[]): { jobs: Job[]; settled: string[] } {
  const byId = new Map(rows.map((r) => [r.id.toLowerCase(), r]));
  const settled = rows.filter((r) => r.status === "completed" || r.status === "failed").map((r) => r.id);
  let changed = false;
  const next = jobs.map((j) => {
    const r = j.dbId ? byId.get(j.dbId.toLowerCase()) : undefined;
    if (!r || !isSwapJob(j) || !isActive(j)) return j;
    const card = j as FeedJob;
    if (r.status === "failed") {
      changed = true;
      return { ...card, status: "error", error: r.error || card.error || "the swap failed", stage: undefined } as FeedJob;
    }
    if (r.status !== "pending" && r.status !== "processing") return j;
    const progress = swapProgressOf({ ...j, params: { progress: r.progress } });
    const cur = j.params?.progress;
    const sameProgress = JSON.stringify(cur ?? null) === JSON.stringify(progress ?? null);
    const lastPhase = progress?.phase ?? card.lastPhase;
    if (sameProgress && card.stage === undefined && lastPhase === card.lastPhase) return j;
    changed = true;
    const params: Record<string, unknown> = { ...(j.params ?? {}) };
    if (progress) params.progress = progress;
    else delete params.progress;
    return { ...card, params, stage: undefined, ...(lastPhase ? { lastPhase } : {}) } as FeedJob;
  });
  return { jobs: changed ? next : (jobs as Job[]), settled };
}

/** the self-heal's wait: a swap card at the worker's "done" for longer than this reads its row again, then again every
 *  SWAP_HEAL_MS until the row settles. */
export const SWAP_HEAL_MS = 6_000;
/** ≤ this many row ids a heal read (the poll's cap too) */
const SWAP_HEAL_IDS = 20;
export type SwapHealState = {
  /** row id → when the card was first seen at "done" */
  since: Record<string, number>;
  /** row id → when its row was last read by the heal */
  asked: Record<string, number>;
};

/** A running swap card at the worker's last phase — "done", or pct 100: its files are written, only
 *  the row's settle is left (the webhook, the poll, reconcile). */
export function swapAtDone(j: Job): boolean {
  if (!isSwapJob(j) || !isActive(j)) return false;
  const p = swapProgressOf(j);
  return !!p && (p.phase === "done" || p.pct >= 100);
}

/** The self-heal (useJobsFeed): the row ids to read again NOW — the swap cards (with a row id) at
 *  "done" for ≥ SWAP_HEAL_MS, each at most once every SWAP_HEAL_MS, ≤ 20 a read in feed order. `state`
 *  carries when each was first seen there and last asked; a card that left "done" (settled, gone) is
 *  forgotten. Pure: the caller keeps the returned state. */
export function swapHealDue(
  jobs: readonly Job[],
  state: SwapHealState,
  now: number,
): { due: string[]; state: SwapHealState } {
  const since: Record<string, number> = {};
  const asked: Record<string, number> = {};
  const due: string[] = [];
  for (const j of jobs) {
    const id = j.dbId;
    if (!id || id in since || !swapAtDone(j)) continue;
    since[id] = state.since[id] ?? now;
    const last = state.asked[id];
    if (last !== undefined) asked[id] = last;
    if (due.length < SWAP_HEAL_IDS && now - since[id] >= SWAP_HEAL_MS && (last === undefined || now - last >= SWAP_HEAL_MS)) {
      due.push(id);
      asked[id] = now;
    }
  }
  return { due, state: { since, asked } };
}

// ── the Feed: a workflow's rows ──────────────────────────────────────────────────────────────────────────────────────
// What the Feed reads off a row a workflow made (params.workflow — the runner's stamp; params.via — the MCP token that
// started the run):
//   feedRunOf    — the stamp, light (jobs.ts workflowRunOf's rule — no zod in the browser): the run, the batch item (a
//                  child run's `itemIndex`), the agent's token name.
//   groupRuns    — the rows of ONE run collapsed into one entry of a newest-first list, at the newest row's place (the
//                  carousels' rule, groupCarousels): a batch's children's rows join their batch through `parents` (child
//                  run id → the batch's id; the row's stamp names the CHILD run); the items by item index, then oldest
//                  first. A swap row (×n — its own group) and a carousel slide (groupCarousels) pass through — except a
//                  swap row of a BATCH's child (a bulk Image run), which joins its batch like a video child.
//   modelNameOf  — the model fact in product words ("Wan 3.0" — never show a model id: "wan3").

/** A row's workflow stamp as the Feed reads it. */
/** `final` (FG1): false = a step on the way (a depth map, a mask, a tool's try) — not a generation; null = stamped before FG1 */
export type FeedRunStamp = { runId: string; itemIndex: number | null; tokenName: string | null; final: boolean | null };
/** child run id → its batch's run id (the Feed reads them: workflow_runs.parent_run_id) */
export type RunParents = ReadonlyMap<string, string>;

/** The stamp of a row a workflow made (params.workflow { runId, stepId, key }, + params.via.tokenName when the agent
 *  started the run); null = no workflow made it. */
export function feedRunOf(j: { params?: unknown }): FeedRunStamp | null {
  const p = obj(j.params);
  const w = obj(p.workflow);
  if (typeof w.runId !== "string" || !w.runId || typeof w.stepId !== "string" || typeof w.key !== "string") return null;
  const name = str(obj(p.via).tokenName).trim().slice(0, 40);
  const item = w.itemIndex;
  return {
    runId: w.runId.toLowerCase(),
    itemIndex: typeof item === "number" && Number.isInteger(item) && item >= 0 ? item : null,
    tokenName: name || null,
    final: typeof w.final === "boolean" ? w.final : null,
  };
}

/** FG1: a row a step on the way made (its stamp says `final: false`) — the Feed shows only final generations */
export const isStepRow = (j: { params?: unknown }): boolean => feedRunOf(j)?.final === false;

/** The run a row belongs to in the Feed: its batch's (a child run's, through `parents`), else its own; null = none. */
export function runKeyOf(j: { params?: unknown }, parents?: RunParents): string | null {
  const s = feedRunOf(j);
  return s ? (parents?.get(s.runId) ?? s.runId) : null;
}

export type RunGroup<T> = {
  /** the run the group stands for (a batch's id for a batch) */
  key: string;
  /** the entry that stands for the group in the list (the first met: the newest row's place) */
  lead: T;
  /** every row of the run, by item index, then oldest first — items[0] is the first tile */
  items: T[];
  /** the agent's token name when the agent started the run */
  tokenName: string | null;
};

/** One tile each, so they can join a run's group: a swap row is a ×n group of its own, a carousel slide groupCarousels'.
 *  A swap row of a batch's child joins the batch (its run has a parent). */
const runGroupable = (j: Job, parents?: RunParents): boolean => {
  if (isCarouselRow(j)) return false;
  if (!isSwapJob(j)) return true;
  const s = feedRunOf(j);
  return !!s && !!parents?.has(s.runId);
};
const itemOf = (j: Job): number => feedRunOf(j)?.itemIndex ?? Number.MAX_SAFE_INTEGER;
const byItem = (a: Job, b: Job): number => itemOf(a) - itemOf(b) || a.startedAt - b.startedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Collapse the rows of each run into ONE entry of a newest-first list (see the header). → `list` (a run's later rows
 *  left out) and `groups` by the lead's id — every run, one row or many (a one-row run is a plain tile with the badge). */
export function groupRuns<T extends Job>(list: readonly T[], parents?: RunParents): { list: T[]; groups: Map<string, RunGroup<T>> } {
  const byKey = new Map<string, RunGroup<T>>();
  const groups = new Map<string, RunGroup<T>>();
  const out: T[] = [];
  for (const j of list) {
    const key = runGroupable(j, parents) ? runKeyOf(j, parents) : null;
    if (!key) {
      out.push(j);
      continue;
    }
    const g = byKey.get(key);
    if (g) {
      g.items.push(j);
      g.tokenName ??= feedRunOf(j)?.tokenName ?? null;
      continue;
    }
    const fresh: RunGroup<T> = { key, lead: j, items: [j], tokenName: feedRunOf(j)?.tokenName ?? null };
    byKey.set(key, fresh);
    groups.set(j.id, fresh);
    out.push(j);
  }
  for (const g of groups.values()) g.items.sort(byItem);
  return { list: out, groups };
}

/** The model column's ids in product words. */
export const MODEL_NAMES: Readonly<Record<string, string>> = { wan3: "Wan 3.0 Prime", "qwen21-bfs": "Qwen 2.1", "photo-editor": "Photo retouch", "video-editor": "Video retouch", "grid-cut": "Grid cut", upload: "Upload" };
/** The model fact: a model run's catalog name, else the column's id in product words, else the column as is. */
export function modelNameOf(j: Pick<Job, "model" | "params">): string {
  const run = readRunParams(j.params);
  if (run?.name) return run.name;
  const m = str(j.model);
  return MODEL_NAMES[m] ?? m;
}

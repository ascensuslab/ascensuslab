// Studio › Video — what the gallery, its header and the lightbox read off a job
// (docs/REDESIGN_2026-09.md §5 R1). Pure; no React. A Wan 3.0 row carries its
// whole job in params.job (Gemini's outputs merged in) and its settings in
// params.settings; the optimistic card carries params.settings only.
// Studio › Image (2026-09-29): a swap row (Qwen 2.1 BFS on RunPod, docs/SWAP_QWEN21.md) carries
// its inputs in params.swap and, while it runs, params.progress — the worker's, or the row-level
// "writing prompt" of the one-click path (src/lib/swapProgress.ts). The optimistic card carries
// the same two. Its Subject 1 is character_id (params.swap.characterName once it is deleted), so
// characterNames / matchesVideoFilter see swap rows too; swapOf / swapProgressOf / tickState /
// swapEtaSeconds / swapTooltip are what the Image card and the lightbox read. swapAtDone / swapHealDue
// are the feed's self-heal (stuck-done, 2026-09-29: a card at the worker's "done" re-reads its row).
// Upscale rows (2026-09-30, mode "upscale", params.upscale — docs/UPSCALE.md): lengthOf reads the
// source's measured length (the output is as long) and clipOf the source video, so the length badge
// and a reloaded card's tint work for them through the video path as it is.
// Models (2026-10-06, docs/MODELS.md §3 D — Daniel: "Studio and Bulk are for manual use; anything else goes to
// the agent through the MCP"): a model run (mode "model", params.run) is never in the Studio gallery — videosOf,
// imagesOf and galleryOf leave it out (the feed may still hold the row; History and Costs show it).
// RB1 (2026-10-07 — Daniel: "in the end I want the workflows to be raw … our current setups … from raw building
// blocks"): a run of kind video or image that carries a character (jobs.ts isFeedRun — a workflow's Wan video made by
// the raw `model` node, a run_model about a character) IS in the gallery like a bespoke row: videosOf / galleryOf take
// it (imagesOf stays the swap images); its subject is the character_id column (its name from params.run.characterName
// when the character list no longer has it) and its length params.run.inputs.duration. A run about nobody stays out.
// The Feed (2026-10-07, slice U5 — design/handoff-workflows-2026-10-07/CHANGES.md "Feed"; Daniel: "you're just chatting
// with the agent … the app is for watching, judging, reusing"): the last section reads a row a WORKFLOW made — its run,
// the run's group in the grid and its badge, the lightbox's RailRun block, "Run with…" — pure, as the rest.
// FR (2026-10-07 — Daniel: "in the runs don't display if the node is free … anywhere … if it's free just don't display,
// if it costs display"): RailRun shows only the steps that cost (an LLM call, a model, the GPU); a free step (measure,
// character, template, script) has no row — unless it failed (a failure is never hidden). No cost reads free; an app
// cost prints its real figure (fmtUsdTiny: "$0.0002 · app", never "$0.000").

import { isFeedRun, isSwapJob, isVideoJob, readUpscaleParams, type Job } from "@/lib/jobs";
import { isModelRunRow, readRunParams } from "@/lib/models/types";
import { isCarouselRow } from "@/lib/carousel/types";
import { characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { SWAP_SECONDS, estSwapSeconds, fmtUsdFlat, fmtUsdTiny } from "@/lib/pricing";
import { SWAP_WRITING_PHASE, type SwapProgress } from "@/lib/swapProgress";
import type { VideoFilter } from "@/components/studio/useStudioState";
import type { TintStage } from "@/components/studio/cardTint";
import type { RunView, StepStatus, StepView } from "@/lib/workflows/types";
import type { LibraryCard } from "@/lib/workflows/client";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const urlOf = (v: unknown): string => (typeof v === "string" ? v : str(obj(v).url));

export type Subject = { name: string; face: string; /** a real name (character or typed), not "Person N" */ named: boolean };

/** Every person a Wan row replaced, in order (R15). Per subject: the saved character — Subject 1
 *  from the row's character_id (else params.characterId), every subject from params.characterIds
 *  when the row has it — → the loaded characters (name + characterAvatar()); else the job
 *  snapshot's name + face (params.job.characters[i]); nameless = "Person N". [] = no job snapshot. */
export function subjectsOf(j: Job, characters?: readonly CharacterWithAssets[]): Subject[] {
  const chars = (obj(j.params?.job).characters as unknown[] | undefined) ?? [];
  const ids = Array.isArray(j.params?.characterIds) ? (j.params!.characterIds as unknown[]) : [];
  // a swap row: one person — character_id, else the name and head picture it was made with; a model run (RB1): the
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

/** Subject 1 (the lightbox's "who replaced whom"). */
export function subjectOf(j: Job, characters?: readonly CharacterWithAssets[]): { name: string; face: string } {
  const s = subjectsOf(j, characters)[0];
  return s && s.named ? { name: s.name, face: s.face } : { name: "", face: s?.face ?? "" };
}

/** The chip's words: every person ("Aria · Elena", nameless = "Person N"), or "" when nobody in
 *  the row has a real name (an old row, or a job of nameless pictures). */
export function subjectsLabel(subjects: readonly Subject[]): string {
  return subjects.some((s) => s.named) ? subjects.map((s) => s.name).join(" · ") : "";
}

/** The video's length in seconds (the settings it was made with; an upscale: its source's measured
 *  length — the output is as long; a model run: its `duration` input), or 0. */
export function lengthOf(j: Job): number {
  const d = obj(j.params?.settings).duration;
  if (typeof d === "number" && Number.isFinite(d) && d > 0) return d;
  const run = readRunParams(j.params);
  if (run) {
    const rd = Number(run.inputs.duration ?? run.sent?.duration);
    return Number.isFinite(rd) && rd > 0 ? rd : 0;
  }
  return readUpscaleParams(j.params)?.sourceSeconds ?? 0;
}

/** The videos of the feed, newest first as the feed keeps them (a model run only when it is a feed run — RB1). */
export const videosOf = (jobs: readonly Job[]): Job[] => jobs.filter((j) => isVideoJob(j) && (!isModelRunRow(j) || isFeedRun(j)));

/** Instant feedback (2026-09-26): the optimistic card exists from the Generate click on. Its
 *  stage while nothing is on Atlas yet: "enhancing" = the Gemini analysis runs, "sending" = the
 *  POST /api/video is in flight (the route inserts the row, then uploads the files to Atlas —
 *  the row's Realtime INSERT can land meanwhile; the card keeps "sending" until the POST
 *  answers). undefined = the row's own status speaks. */
export type JobStage = "enhancing" | "sending";
/** The Studio's card: a feed Job plus the optimistic card's extras (never on a DB row, and a
 *  row merged onto the card keeps them — mergeOnto / dedupeJobs spread the card first).
 *  `unsent` = a card that failed before the server took it (the enhance failed, or
 *  /api/video refused it): no row exists, so the ✕ on its tile (or
 *  "Clear failed") only drops it from the feed. */
export type StudioJob = Job & {
  stage?: JobStage;
  unsent?: boolean;
  /** the card's tint (card 5a, 2026-09-26): 4 colours read off the source clip's first frame at
   *  the Generate click (cardTint.ts clipPalette; a swap card: its canvas, imagePalette); kept
   *  through a Realtime merge like the rest */
  palette?: string[];
  /** a swap card: the last progress phase seen while it ran (the 3 s poll keeps it) — a failed
   *  row has its progress dropped, so "failed at <stage>" reads this (swapFailedAt) */
  lastPhase?: string;
  /** a carousel slide's card (2026-10-04): its group's key, minted at the Generate click (the server mints the
   *  carousel id only later) — every card of one launch shares it and keeps it through the row's merges
   *  (carouselKeyOf, components/carousel/carouselJobs.ts) */
  carouselKey?: string;
};
export const stageOf = (j: Job): JobStage | undefined => (j as StudioJob).stage;
export const isUnsent = (j: Job): boolean => !!(j as StudioJob).unsent;
export const paletteOf = (j: Job): string[] | undefined => (j as StudioJob).palette;

/** The row's source clip URL (params.job.clip; an upscale: params.upscale.sourceUrl), "" when the
 *  row has none (the optimistic card, old rows) — a row heard without the card's palette (a reload
 *  mid-generation) reads it from here. */
export const clipOf = (j: Job): string => urlOf(obj(j.params?.job).clip) || (readUpscaleParams(j.params)?.sourceUrl ?? "");

/** Running: a submitting card whatever its stage, a queued or generating row. */
export const isActive = (j: Job) => j.status === "submitting" || j.status === "queued" || j.status === "generating";

/** A video card's tint stage (cardTint's table): the optimistic card's while it has one, else the
 *  job's status; a done row whose frame is not drawn yet is "loading" (4). A generations row read
 *  from the database (rowToJob) is "generating" (3) until it settles. (Moved from VideoGallery,
 *  2026-09-29, for the character page and History — GenCard.) */
export function tintStageOf(j: Job): TintStage {
  const stage = stageOf(j);
  if (stage === "enhancing") return 0;
  if (stage === "sending" || j.status === "submitting") return 1;
  if (j.status === "queued") return 2;
  if (j.status === "generating") return 3;
  return 4;
}

/** Every character name the feed's videos (and swap images) were made with — in ANY subject
 *  position — most recent first (each once). */
export function characterNames(jobs: readonly Job[], characters?: readonly CharacterWithAssets[]): string[] {
  const out: string[] = [];
  const lower = new Set<string>();
  for (const j of jobs) {
    for (const s of subjectsOf(j, characters)) {
      if (s.named && !lower.has(s.name.toLowerCase())) {
        lower.add(s.name.toLowerCase());
        out.push(s.name);
      }
    }
  }
  return out;
}

export function matchesVideoFilter(j: Job, f: VideoFilter, characters?: readonly CharacterWithAssets[]): boolean {
  if (f.kind === "failed") return j.status === "error";
  if (f.kind === "character") return subjectsOf(j, characters).some((s) => s.named && s.name.toLowerCase() === f.name.toLowerCase());
  return true;
}

/** "the woman in @Video1 walking past the storefront" → "the woman walking past the storefront". */
function targetWords(target: string): string {
  return target
    .replace(/\s+in\s+@Video1\b/g, "")
    .replace(/@Video1/g, "the clip")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\.+$/, "");
}

/** Who Subject 1 replaced, from the row's merged job (else its stored analysis). */
export function replacedOf(j: Job): string {
  const c = obj((obj(j.params?.job).characters as unknown[] | undefined)?.[0]);
  const t = str(c.target);
  if (t) return targetWords(t);
  const a = obj(obj(j.params?.analysis).analysis ?? j.params?.analysis);
  const first = obj((a.assignments as unknown[] | undefined)?.find((x) => str(obj(x).label) === "Subject 1"));
  return targetWords(str(first.target));
}

// ── Studio › Image: swap rows and cards (2026-09-29) ──────────────────────────

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** The swap images of the feed (rows and optimistic cards), newest first as the feed keeps them. */
export const imagesOf = (jobs: readonly Job[]): Job[] => jobs.filter((j) => isSwapJob(j) && !isModelRunRow(j));
/** The Studio gallery's set: the videos and the swap images, in feed order — a model run only when it is a feed run
 *  (a video or an image about a character — RB1). */
export const galleryOf = (jobs: readonly Job[]): Job[] =>
  jobs.filter((j) => ((isVideoJob(j) || isSwapJob(j)) && !isModelRunRow(j)) || isFeedRun(j));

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
  /** the server rolled the seed — "Run again" rolls a new one (IMAGE.md §4) */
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

/** A swap card's last phase seen while it ran (StudioJob.lastPhase). */
export const lastPhaseOf = (j: Job): string | undefined => (j as StudioJob).lastPhase;
/** "failed at <stage>" (IMAGE.md §3): the phase a failed swap was in — the last one the poll saw;
 *  else "writing prompt" for a one-click row that failed with no prompt written; else null. */
export function swapFailedAt(j: Job): string | null {
  if (j.status !== "error" || !isSwapJob(j)) return null;
  const last = lastPhaseOf(j);
  if (last) return last;
  return !j.prompt && typeof obj(j.params?.swap).task === "string" ? SWAP_WRITING_PHASE : null;
}

/** The failed swap card's second line under the reason (cap3, 2026-09-29): a run that hit the worker's
 *  900 s execution limit ("… exceeded 900 …" — ×4 at 1.4 MP did) → "try a smaller batch"; else none. */
export const swapFailHint = (error: string | null | undefined): string | undefined =>
  error && /exceeded 900/i.test(error) ? "try a smaller batch" : undefined;

/** The ticks row of a swap card (IMAGE.md §3, "Image Pending"): how many of `ticks` are lit and
 *  how the row moves. From the design:
 *    nothing heard (queued)                   → "dim": every tick dim, breathing;
 *    "writing prompt"                         → "sweep-fast" (~1.1 s a pass);
 *    loading · encoding · extracting LUT      → "sweep-slow" (warming up, ~2.9 s a pass) — also a
 *                                               phase this code does not know yet (still working);
 *    sampling                                 → "steps": tick j lights when steps_done ≥
 *                                               (j+1)·steps_total/ticks, i.e. lit = ⌊done·ticks/total⌋;
 *    decoding · grading · saving              → "all-breathing": all lit, breathing .6–.9;
 *    done                                     → "done": all lit (the preview fades in over them). */
export type TickMode = "dim" | "sweep-slow" | "sweep-fast" | "steps" | "all-breathing" | "done";
export function tickState(
  progress: Pick<SwapProgress, "phase" | "steps_done" | "steps_total"> | null | undefined,
  ticks = 40,
): { lit: number; mode: TickMode } {
  const n = Math.max(0, Math.floor(ticks));
  if (!progress || !progress.phase || progress.phase === "queued") return { lit: 0, mode: "dim" };
  switch (progress.phase) {
    case SWAP_WRITING_PHASE:
      return { lit: 0, mode: "sweep-fast" };
    case "sampling": {
      const total = progress.steps_total;
      const done = progress.steps_done;
      const lit = total > 0 && done > 0 ? Math.floor((Math.min(done, total) * n) / total) : 0;
      return { lit: Math.max(0, Math.min(n, lit)), mode: "steps" };
    }
    case "decoding":
    case "grading":
    case "saving":
      return { lit: n, mode: "all-breathing" };
    case "done":
      return { lit: n, mode: "done" };
    default: // loading, encoding, extracting LUT, or a newer word
      return { lit: 0, mode: "sweep-slow" };
  }
}

/** Gemini's share of the one-click path (docs/SWAP_PROMPT.md "Cost and time": ≈ 20 s). */
const WRITE_PROMPT_S = 20;
/** Of SWAP_SECONDS.base per image: what comes after sampling (decode, grade, save) — a guess. */
const TAIL_SHARE = 0.4;

/** A rough time left for a running swap, in whole seconds (the card's tooltip), from its phase
 *  and steps_done / steps_total against estSwapSeconds (a WARM worker); null when the job is
 *  not a running swap. "writing prompt" counts what is left of Gemini's ≈ 20 s (at least 5 s)
 *  since the card started; queued / warming up = the whole run. */
export function swapEtaSeconds(j: Job, now = Date.now()): number | null {
  if (!isActive(j)) return null;
  const sw = swapOf(j);
  if (!sw) return null;
  const p = swapProgressOf(j);
  const batch = Math.max(1, sw.batch);
  const steps = p?.steps_total || sw.steps;
  const full = estSwapSeconds(steps, batch);
  const tail = SWAP_SECONDS.base * TAIL_SHARE * batch;
  let left = full;
  switch (p?.phase) {
    case SWAP_WRITING_PHASE:
      left = Math.max(5, WRITE_PROMPT_S - Math.max(0, (now - j.startedAt) / 1000)) + full;
      break;
    case "sampling":
      left = Math.max(0, steps - p.steps_done) * SWAP_SECONDS.perStep * batch + tail;
      break;
    case "decoding":
    case "grading":
    case "saving":
      left = tail;
      break;
    case "done":
      left = 0;
      break;
  }
  return Math.max(0, Math.round(left));
}

/** 58 → "0:58" · 130 → "2:10". */
export const fmtEta = (seconds: number): string => {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The swap card's `title` (IMAGE.md §3 — the card itself has no stage words):
 *  "sampling 2/3 · step 41/80 · ≈ 0:58 left", "writing prompt · ≈ 2:10 left", "queued · ≈ 1:50 left";
 *  "" when the job is not a running swap. */
export function swapTooltip(j: Job, now = Date.now()): string {
  const eta = swapEtaSeconds(j, now);
  if (eta === null) return "";
  const p = swapProgressOf(j);
  const parts: string[] = [];
  if (!p) parts.push("queued");
  else if (p.phase === "sampling" && p.stage && p.stages) parts.push(`sampling ${p.stage}/${p.stages}`);
  else parts.push(p.phase);
  if (p?.phase === "sampling" && p.steps_total > 0) parts.push(`step ${p.steps_done}/${p.steps_total}`);
  parts.push(`≈ ${fmtEta(eta)} left`);
  return parts.join(" · ");
}

/** One row of GET /api/swap/status. */
export type SwapStatusRow = { id: string; status: string; progress?: unknown; error?: string };

/** The Studio's 3 s swap poll answer merged onto the feed (useJobsFeed). Only RUNNING swap jobs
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
    const card = j as StudioJob;
    if (r.status === "failed") {
      changed = true;
      return { ...card, status: "error", error: r.error || card.error || "the swap failed", stage: undefined } as StudioJob;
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
    return { ...card, params, stage: undefined, ...(lastPhase ? { lastPhase } : {}) } as StudioJob;
  });
  return { jobs: changed ? next : (jobs as Job[]), settled };
}

/** stuck-done (2026-09-29) — the self-heal's wait: a swap card at the worker's "done" for longer than
 *  this reads its row again, then again every SWAP_HEAL_MS until the row settles. */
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

// ── the Feed: a workflow's rows (2026-10-07, slice U5 — design/handoff-workflows-2026-10-07/CHANGES.md "Feed") ──────
// What the Feed reads off a row a workflow made (params.workflow — the runner's stamp; params.via — the MCP token that
// started the run) and off the run's view (GET /api/workflows/runs/<id> — a RunView):
//   feedRunOf    — the stamp, light (jobs.ts workflowRunOf's rule — no zod in the browser): the run, the batch item (a
//                  child run's `itemIndex`), the agent's token name.
//   groupRuns    — the rows of ONE run collapsed into one entry of a newest-first list, at the newest row's place (the
//                  carousels' rule, groupCarousels): a batch's children's rows join their batch through `parents` (child
//                  run id → the batch's id; the row's stamp names the CHILD run — the Feed reads the parents); the items by
//                  item index, then oldest first. A swap row (×n — its own group) and a carousel slide (groupCarousels)
//                  pass through. The handoff: "a run with more than one item is ONE joined group (BatchGroup, as built
//                  for ×n images)".
//   runBadgeOf   — the scrim badge on a run's first tile: "c1e4 · 3" (the run's first 4 · its tiles), an agent's run
//                  with its token name first ("mac ·"), the link to /runs/<id> (the batch's for a batch).
//   feedOrderOf  — the lightbox's walk in the gallery's drawn order (a run's rows together, by item).
//   modelNameOf  — the model fact in product words ("Wan 3.0" — "never show a model id": "wan3").
//   railRunOf    — the lightbox rail's RailRun block: the head ("Video · Wan 3.0 · item 8 of 12"), one row per step that
//                  costs (an LLM, a model, the GPU) in product words with its time and cost ("Who is who · Gemini 3.8
//                  Flash ✓ 0:06 $0.0096 · app" — an LLM step by its OWN title + the model that served it, RAW 2026-10-07;
//                  "Wan 3.0 ✓ 2:26 $0.86 · key"), the free helpers in ONE row ("Measure · Character · 6 scripts ✓ 0:01
//                  free"), then the cost line ("$0.86 · your key" — the row's cost fact moves here).
//   runWithOf    — "Run with…": the library's workflows whose FIRST input takes this kind of media, the ones the media
//                  alone can run first ("Upscale · BytePlus · 720p or 1080p", then "Video · Wan 3.0 · as the clip").

/** A row's workflow stamp as the Feed reads it. */
export type FeedRunStamp = { runId: string; itemIndex: number | null; tokenName: string | null };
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
  };
}

/** The run a row belongs to in the Feed: its batch's (a child run's, through `parents`), else its own; null = none. */
export function runKeyOf(j: { params?: unknown }, parents?: RunParents): string | null {
  const s = feedRunOf(j);
  return s ? (parents?.get(s.runId) ?? s.runId) : null;
}

/** The child runs among `jobs` — the rows with an item index — whose batch the Feed has to ask for (each once). */
export function batchChildRunIds(jobs: readonly { params?: unknown }[], known?: RunParents): string[] {
  const out = new Set<string>();
  for (const j of jobs) {
    const s = feedRunOf(j);
    if (s && s.itemIndex !== null && !known?.has(s.runId)) out.add(s.runId);
  }
  return [...out];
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

/** One tile each, so they can join a run's group: a swap row is a ×n group of its own, a carousel slide groupCarousels'. */
const runGroupable = (j: Job): boolean => !isSwapJob(j) && !isCarouselRow(j);
const itemOf = (j: Job): number => feedRunOf(j)?.itemIndex ?? Number.MAX_SAFE_INTEGER;
const byItem = (a: Job, b: Job): number => itemOf(a) - itemOf(b) || a.startedAt - b.startedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Collapse the rows of each run into ONE entry of a newest-first list (see the header). → `list` (a run's later rows
 *  left out) and `groups` by the lead's id — every run, one row or many (a one-row run is a plain tile with the badge). */
export function groupRuns<T extends Job>(list: readonly T[], parents?: RunParents): { list: T[]; groups: Map<string, RunGroup<T>> } {
  const byKey = new Map<string, RunGroup<T>>();
  const groups = new Map<string, RunGroup<T>>();
  const out: T[] = [];
  for (const j of list) {
    const key = runGroupable(j) ? runKeyOf(j, parents) : null;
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

/** The lightbox's walk in the gallery's drawn order: each run's rows together, by item (groupRuns flattened). */
export function feedOrderOf<T extends Job>(list: readonly T[], parents?: RunParents): T[] {
  const { list: shown, groups } = groupRuns(list, parents);
  return shown.flatMap((j) => groups.get(j.id)?.items ?? [j]);
}

export type RunBadge = { text: string; agent: string | null; href: string; title: string };
/** The badge on a run's first tile (the handoff: mono "c1e4 · 3"; an agent run shows the plug glyph + "mac ·" first;
 *  it opens /runs/<id>). */
export function runBadgeOf(g: Pick<RunGroup<unknown>, "key" | "items" | "tokenName">): RunBadge {
  return { text: `${g.key.slice(0, 4)} · ${g.items.length}`, agent: g.tokenName, href: `/runs/${g.key}`, title: "open run" };
}

/** The model column's ids in product words (the bars' MODE_MODEL words — BarTabs.tsx). */
export const MODEL_NAMES: Readonly<Record<string, string>> = { wan3: "Wan 3.0", "qwen21-bfs": "Qwen 2.1" };
/** The model fact: a model run's catalog name, else the column's id in product words, else the column as is. */
export function modelNameOf(j: Pick<Job, "model" | "params">): string {
  const run = readRunParams(j.params);
  if (run?.name) return run.name;
  const m = str(j.model);
  return MODEL_NAMES[m] ?? m;
}

// ── RailRun (the lightbox rail's block for a row a workflow made) ──
/** the free steps — pure and instant (runModel's FREE_KINDS): never a row (FR, 2026-10-07 — Daniel: "if it's free just
 *  don't display"), except a failed one */
const FREE_KINDS: ReadonlySet<string> = new Set(["measure", "character", "template", "script"]);
/** the paid kinds the app pays (an LLM call, our own GPU); every other paid kind runs on the user's key */
const APP_PAID: ReadonlySet<string> = new Set(["llm", "gpu", "core.swap"]);
/** a step title's node prefix ("LLM · Gemini 3.8 Flash", "Model · Wan 3.0", "GPU · Qwen 2.1" — the first build's titles,
 *  kept in old runs' snapshots) */
const NODE_PREFIX_RE = /^(?:LLM|Model|GPU)\s*·\s*/;
/** an old run's LLM step titled by the app's former switch word (the first build, 2026-10-06/07 — Daniel, 2026-10-07: that
 *  word is removed everywhere): read as untitled, the model alone */
const FORMER_SWITCH_TITLE_RE = /^prompt[ -]enhance$/i;
const ACRONYMS: Readonly<Record<string, string>> = { gpt: "GPT", vl: "VL", ai: "AI" };
/** "google/gemini-3.8-flash" → "Gemini 3.8 Flash" (an LLM step's model when its title does not name it) */
export function llmNameOf(id: string): string {
  const last = id.split("/").pop() ?? "";
  return last
    .split(/[-_]+/)
    .filter(Boolean)
    .map((t) => ACRONYMS[t.toLowerCase()] ?? (/^\d/.test(t) ? t : t[0].toUpperCase() + t.slice(1)))
    .join(" ");
}
/** A step in product words (RAW, 2026-10-07 — an LLM step's product word is its OWN title): an LLM step "<title> ·
 *  <model>" once its model is known ("Who is who · Gemini 3.8 Flash"; the model = the one that served it, outputs.model);
 *  an old snapshot's "LLM · <model>" title (or the former switch word) → the model alone ("Gemini 3.8 Flash"); a model /
 *  GPU step its model ("Wan 3.0" from "Model · Wan 3.0"). */
export function stepNameOf(s: Pick<StepView, "kind" | "title" | "key" | "outputs">): string {
  const title = (s.title || s.key).trim();
  const prefixed = NODE_PREFIX_RE.test(title);
  const bare = title.replace(NODE_PREFIX_RE, "").trim();
  if (s.kind !== "llm") return bare || title;
  const served = llmNameOf(str(obj(s.outputs).model));
  if (prefixed) return bare || served || "LLM";
  if (FORMER_SWITCH_TITLE_RE.test(title)) return served || "LLM";
  return served && served !== title ? `${title} · ${served}` : title;
}

const usdOf = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const secondsOf = (s: Pick<StepView, "startedAt" | "finishedAt">): number | null => {
  const a = s.startedAt ? Date.parse(s.startedAt) : NaN;
  const b = s.finishedAt ? Date.parse(s.finishedAt) : NaN;
  return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, (b - a) / 1000) : null;
};
/** "✓ 0:06" · "✕ 0:40" · "skipped" · "running" · "—" (not started) */
function stepTimeWords(status: StepStatus, seconds: number | null): string {
  if (status === "done") return `✓ ${fmtEta(seconds ?? 0)}`;
  if (status === "failed") return seconds === null ? "✕" : `✕ ${fmtEta(seconds)}`;
  if (status === "skipped" || status === "cancelled" || status === "running") return status;
  return "—";
}
/** the row's own money on the user's key (params.atlasUsd — the estimate until the settle writes the real one) */
const keyUsdOf = (j: Pick<Job, "params">): number => usdOf(j.params?.atlasUsd);
const madeRow = (s: Pick<StepView, "generationId" | "generationIds">, rowId: string): boolean =>
  !!rowId && (s.generationId?.toLowerCase() === rowId || (s.generationIds ?? []).some((x) => x.toLowerCase() === rowId));

/** a step's row: its name · "✓ 0:06" · its cost ("$0.0096 · app", "$0.86 · key"; "—" nothing yet / skipped; "" a failed
 *  free step) */
export type RailRunRow = { key: string; name: string; time: string; cost: string };
export type RailRunModel = {
  /** "Video · Wan 3.0 · item 8 of 12" */
  title: string;
  /** the run the link opens (a batch's for a batch child) and its first 4 ("7af6") */
  runId: string;
  short: string;
  href: string;
  rows: RailRunRow[];
  /** "$0.86 · your key" · "$0 · nothing charged" · "$0.064 · app" */
  cost: string;
};

/** The RailRun block of `job` from its run's view (+ the batch's view for a batch child — "item 8 of 12"). */
export function railRunOf(view: RunView, job: Pick<Job, "id" | "dbId" | "status" | "params">, parent?: RunView | null): RailRunModel {
  const rowId = (job.dbId ?? job.id).toLowerCase();
  // one view per definition step: the row that made this item (a map step's child), else the step's own row
  const byKey = new Map<string, StepView[]>();
  for (const s of view.steps) byKey.set(s.key, [...(byKey.get(s.key) ?? []), s]);
  const picked = [...byKey.values()].map((rows) => rows.find((s) => madeRow(s, rowId)) ?? rows.find((s) => s.mapIndex === null) ?? rows[0]);
  const made = picked.find((s) => madeRow(s, rowId));

  const rows: RailRunRow[] = [];
  for (const s of picked) {
    // a free step: no row — a failed one keeps its own (its title and ✕; no cost)
    if (FREE_KINDS.has(s.kind)) {
      if (s.status === "failed") rows.push({ key: s.key, name: stepNameOf(s), time: stepTimeWords(s.status, secondsOf(s)), cost: "" });
      continue;
    }
    const app = APP_PAID.has(s.kind);
    let cost: string;
    if (s.kind === "llm") {
      const usd = usdOf(s.usd) || usdOf(obj(s.outputs).usd);
      cost = usd > 0 ? `${fmtUsdTiny(usd)} · app` : "—";
    } else {
      const usd = s === made && job.status === "error" ? 0 : (s === made && !app && keyUsdOf(job)) || usdOf(s.usd) || usdOf(obj(s.outputs).usd);
      cost = s === made && job.status === "error" ? "$0" : usd > 0 ? `${app ? fmtUsdTiny(usd) : fmtUsdFlat(usd)} · ${app ? "app" : "key"}` : "—";
    }
    rows.push({ key: s.key, name: stepNameOf(s), time: stepTimeWords(s.status, secondsOf(s)), cost });
  }

  // "item 8 of 12": a batch child (its index among the batch's items), else a map step's child (among that step's)
  let item = "";
  if (view.parentRunId && view.itemIndex !== null) {
    const n = parent?.children?.length || parent?.counts.items || 0;
    item = n ? `item ${view.itemIndex + 1} of ${n}` : `item ${view.itemIndex + 1}`;
  } else if (made && made.mapIndex !== null) {
    const n = (byKey.get(made.key) ?? []).filter((s) => s.mapIndex !== null).length;
    item = `item ${made.mapIndex + 1} of ${n}`;
  }
  const runId = view.parentRunId ?? view.id;
  const key = keyUsdOf(job);
  const appUsd = made && APP_PAID.has(made.kind) ? usdOf(made.usd) || usdOf(obj(made.outputs).usd) : 0;
  const cost =
    job.status === "error" ? "$0 · nothing charged" : key > 0 ? `${fmtUsdFlat(key)} · your key` : appUsd > 0 ? `${fmtUsdTiny(appUsd)} · app` : "—";
  return {
    title: [view.workflow.name || "Run", item].filter(Boolean).join(" · "),
    runId,
    short: runId.slice(0, 4),
    href: `/runs/${runId}`,
    rows,
    cost,
  };
}

// ── "Run with…" (the lightbox foot) ──
export type RunWithRow = {
  ref: string;
  /** "Upscale" — the workflow's name before its model */
  name: string;
  /** "BytePlus · 720p or 1080p" · "Wan 3.0 · as the clip" */
  meta: string;
  /** the first input: the media goes there (a list input: as its one item) */
  inputKey: string;
  list: boolean;
  /** a single-character input the row's character fills (the video's character — its page and the feed) */
  characterKey: string | null;
  /** the media alone can run it (no other required input without a default) */
  ready: boolean;
};
/** The library's workflows whose first input takes `kind` (the handoff: "the workflows whose first input takes a video"),
 *  in words: the name, then its model and either the choice left (a ready one: its select's options, "720p or 1080p")
 *  or the role the media plays ("as the clip"). The ready ones first, each group in the library's order. */
export function runWithOf(cards: readonly Pick<LibraryCard, "ref" | "name" | "inputs">[], kind: "video" | "image"): RunWithRow[] {
  const rows = cards.flatMap((c): RunWithRow[] => {
    const first = c.inputs[0];
    if (!first) return [];
    const list = first.type === "list" && first.item === kind;
    if (first.type !== kind && !list) return [];
    const [name, ...model] = c.name.split(" · ");
    const others = c.inputs.slice(1);
    const ready = !others.some((i) => i.required && i.default === undefined);
    const select = others.find((i) => i.type === "select" && (i.options?.length ?? 0) > 1);
    const hint = ready && select ? select.options!.map(String).join(" or ") : `as the ${(first.label || first.key).toLowerCase()}`;
    const character = others.find((i) => i.type === "character");
    return [{
      ref: c.ref,
      name: name.trim() || c.name,
      meta: [model.join(" · ").trim(), hint].filter(Boolean).join(" · "),
      inputKey: first.key,
      list,
      characterKey: character?.key ?? null,
      ready,
    }];
  });
  return [...rows.filter((r) => r.ready), ...rows.filter((r) => !r.ready)];
}

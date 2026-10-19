// The worker's live progress, as the UI draws it (slice PG1, 2026-10-19 — Daniel: "we're sending the state of the
// generation from RunPod, so we know exactly where the generation is … I don't see it anymore" → "yeah, do that").
// CLIENT-SAFE, pure: no React, no fetch. One view for every place that draws a running job:
//   progressOf(row | job | progress | { done, total }) → { pct, sweep, words, elapsed }
//     · the Qwen 2.1 swap (docs/SWAP_QWEN21.md "The one-click flow"): "writing prompt" (the row-level phase — pct 0, the
//       fast sweep: an indeterminate 2 px shimmer), then the worker's own phases; "sampling {done} of {total}" with
//       "stage 2 of 3" when the worker samples in more than one stage; pct = the worker's (clamped 0–100, rounded). A swap
//       row in flight that has heard nothing yet reads "queued" at 0 (a real 0: nothing sampled).
//     · the carousel: "{done} of {total} slides", pct = done / total.
//     · Wan, Seedance and every other row: pct null — NO bar (never a bar that pretends) — and the time words as today.
//   elapsed = the caller's clock (`{ now, startedAt }`, the card's one-second tick) when given, else the worker's own
//   `elapsed` seconds; "" when neither has one.
// The bar itself is src/components/ui/ProgressBar.tsx; scripts/progress-golden.mts pins all of it.

import { SWAP_WRITING_PHASE, type SwapProgress } from "@/lib/swapProgress";

export type { SwapProgress };

/** What a running card shows. */
export type ProgressView = {
  /** 0–100 (integer); null = no real number — draw no bar, only the words */
  pct: number | null;
  /** no number yet but work is under way (the prompt being written): the bar shimmers instead of filling */
  sweep: boolean;
  /** "writing prompt" · "queued" · "sampling 42 of 80 · stage 2 of 3" · "3 of 8 slides" · "usually 2–3 min" */
  words: string;
  /** "0:48" · "" */
  elapsed: string;
};

/** A carousel's count: the slides made of the slides planned. */
export type SlideCount = { done: number; total: number };
/** The card's own clock (both in ms). */
export type ProgressClock = { now: number; startedAt: number };

/** The time words a Wan / Seedance card keeps (studioView STUDIO_COPY.runningTime's — the golden pins they match). */
export const TIME_USUAL = "usually 2–3 min";
/** A swap row in flight that has heard nothing from the worker yet. */
export const QUEUED_WORDS = "queued";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** 0–100, rounded; anything unreadable is 0. */
export const clampPct = (v: unknown): number => {
  const n = num(v);
  return n === null ? 0 : Math.round(Math.max(0, Math.min(100, n)));
};

/** "m:ss" (the Studio's clock); negative / unreadable → "0:00". */
export function clockOf(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** params.progress (or a status answer's `progress`) as the worker's shape, or null — read like the server's
 *  readSwapProgress (src/lib/runpod.ts): a phase is required, every number optional. */
export function readProgress(v: unknown): SwapProgress | null {
  if (!isObj(v) || typeof v.phase !== "string" || !v.phase) return null;
  return {
    phase: v.phase,
    stage: num(v.stage),
    stages: num(v.stages),
    step: num(v.step),
    stage_steps: num(v.stage_steps),
    steps_done: num(v.steps_done) ?? 0,
    steps_total: num(v.steps_total) ?? 0,
    pct: clampPct(v.pct),
    elapsed: num(v.elapsed) ?? 0,
  };
}

const isSlideCount = (v: unknown): v is SlideCount => isObj(v) && num(v.done) !== null && num(v.total) !== null && !("phase" in v);
/** a generations row (or a feed Job): it has params / a mode / a status, and no `phase` of its own */
const isRowLike = (v: unknown): v is Obj => isObj(v) && !("phase" in v) && ("params" in v || "mode" in v || "status" in v);
const isSwapRowLike = (r: Obj): boolean => r.mode === "swap" || isObj(isObj(r.params) ? r.params.swap : null);
const IN_FLIGHT = new Set(["pending", "processing", "submitting", "queued", "generating", "running"]);
const DONE = new Set(["completed", "done"]);

function elapsedOf(clock: ProgressClock | undefined, workerSeconds: number | null): string {
  if (clock && Number.isFinite(clock.now) && Number.isFinite(clock.startedAt)) return clockOf((clock.now - clock.startedAt) / 1000);
  return workerSeconds !== null && workerSeconds > 0 ? clockOf(workerSeconds) : "";
}

/** the worker's words for one progress payload */
export function swapWords(p: SwapProgress): string {
  if (p.phase === SWAP_WRITING_PHASE) return SWAP_WRITING_PHASE;
  if (p.phase === "sampling") {
    const total = Math.max(0, Math.round(p.steps_total));
    const done = Math.max(0, Math.min(total || Infinity, Math.round(p.steps_done)));
    const stage = p.stages !== null && p.stages > 1 && p.stage !== null ? ` · stage ${p.stage} of ${p.stages}` : "";
    return `sampling ${done} of ${total}${stage}`;
  }
  return p.phase;
}

function ofSwap(p: SwapProgress, clock?: ProgressClock): ProgressView {
  const writing = p.phase === SWAP_WRITING_PHASE;
  return { pct: writing ? 0 : clampPct(p.pct), sweep: writing, words: swapWords(p), elapsed: elapsedOf(clock, p.elapsed) };
}

/** See the header. `x` = a swap progress payload, a carousel count, a generations row / feed Job, or nothing. */
export function progressOf(x: unknown, clock?: ProgressClock): ProgressView {
  if (isSlideCount(x)) {
    const total = Math.max(0, Math.round(x.total));
    const done = Math.max(0, Math.min(total, Math.round(x.done)));
    return { pct: total > 0 ? clampPct((done / total) * 100) : 0, sweep: false, words: `${done} of ${total} slides`, elapsed: elapsedOf(clock, null) };
  }
  const direct = readProgress(x);
  if (direct) return ofSwap(direct, clock);
  if (isRowLike(x) && isSwapRowLike(x)) {
    const status = String(x.status ?? "");
    if (DONE.has(status)) return { pct: 100, sweep: false, words: "done", elapsed: elapsedOf(clock, null) };
    if (IN_FLIGHT.has(status)) {
      const p = readProgress(isObj(x.params) ? x.params.progress : null);
      return p ? ofSwap(p, clock) : { pct: 0, sweep: false, words: QUEUED_WORDS, elapsed: elapsedOf(clock, null) };
    }
    return { pct: null, sweep: false, words: "", elapsed: "" };
  }
  // Wan, Seedance, anything without a worker's number: no bar, the time words as today
  return { pct: null, sweep: false, words: TIME_USUAL, elapsed: elapsedOf(clock, null) };
}

/** "Qwen 2.1 · sampling 42 of 80 · 0:48" — a model's name, the words, the clock (the empty parts left out). */
export function progressLine(model: string, v: ProgressView): string {
  return [model, v.words, v.elapsed].filter((s) => !!s).join(" · ");
}

/** "42 %" — History's step row while the gpu step runs (pct null → ""). */
export function pctText(v: Pick<ProgressView, "pct">): string {
  return v.pct === null ? "" : `${v.pct} %`;
}

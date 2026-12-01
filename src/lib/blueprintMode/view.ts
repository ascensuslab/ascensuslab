// The Blueprints page, worked out from a batch as read (CS4 Blueprint mode; CSW5 — the handoff's README 13). A batch is
// a workflow run with a child run per reel (the engine's batch); each child stops at the cut-out check and goes on when
// Make N videos is pressed for the reels ticked there. This file turns the batch (its reels, their steps' states,
// outputs and times, the ticks) into the page: a band per step that makes something (a tile per reel, the same column
// in every band), the chips between them, what is out of date after a step ran again, and the one black button. Pure.

import { bandsBefore, bandsOf, checkBefore, checksOf, pressSteps, spanOf, stopOf, type BandGroup, type BlueprintSpec, type ChipGroup } from "./spec";

export type RunState = "queued" | "running" | "paused" | "done" | "failed" | "cancelled";
export type StepState = "pending" | "ready" | "running" | "done" | "failed" | "skipped" | "cancelled";

/** one step of one reel, as the page needs it */
export type StepRead = {
  status: StepState;
  url: string | null;
  text: string | null;
  error: string | null;
  /** when it finished (what is out of date is read from these) */
  finishedAt?: string | null;
  /** a second of the reel the step names (the keyframe Neon picked: sceneCheck's `t`) */
  at?: number | null;
};
/** one reel of a batch (its child run) */
export type ReelRead = {
  id: string;
  index: number;
  label: string;
  clip: string;
  status: RunState;
  /** the step its run pauses after (null = runs to the end) */
  stopAfter: string | null;
  error: string | null;
  /** the checks you ticked for this reel (their keys) */
  ok: readonly string[];
  steps: Readonly<Record<string, StepRead>>;
};
/** a batch as the page reads it (GET /api/blueprints/batches/<id>); `id` null = not started (the reels you put in) */
export type BatchRead = {
  id: string | null;
  blueprint: string;
  status: RunState | "draft";
  createdAt: string | null;
  characterId: string | null;
  settings: Readonly<Record<string, string>>;
  /** what each step costs, for one reel (≈, the price list) */
  stepUsd: Readonly<Record<string, number>>;
  reels: readonly ReelRead[];
};

/** a batch in the batch menu (GET /api/blueprints/batches): its reels, its date, her, where they wait */
export type BatchSummary = { id: string; createdAt: string; reels: number; status: string; characterId?: string | null; waits: { check: string; label: string; n: number }[]; running: number };

export type TileState = "waiting" | "running" | "ready" | "ok" | "failed" | "out";
export type Tile = {
  reel: string;
  index: number;
  label: string;
  state: TileState;
  /** the picture or video (made; a left-out reel's last one, dimmed) */
  url: string | null;
  /** running: the share of its press's steps done (0–100) */
  pct: number | null;
  error: string | null;
  /** made before a band above it ran again: dimmed, its band offers to run it again */
  stale: boolean;
};
export type BandView = {
  type: "band";
  band: BandGroup;
  tiles: Tile[];
  /** ticked, made (to tick), running, failed — of the reels still in */
  ok: number;
  ready: number;
  running: number;
  failed: number;
  of: number;
  /** the reels whose tile here is out of date and can run again (paused), and what that costs */
  stale: { reels: string[]; usd: number };
  /** nothing made or running here yet: the next step is a slot, not a band */
  slot: boolean;
};
export type ChipView = { type: "chip"; chip: ChipGroup; done: number; of: number; running: boolean };
export type BatchView = {
  items: (BandView | ChipView)[];
  /** the press the page's one black button makes: a check, its reels and price; null = nothing to press */
  next: { check: string; reels: string[]; usd: number } | null;
  /** reels in flight now */
  running: number;
};

const DONE: readonly StepState[] = ["done", "skipped"];
const live = (r: ReelRead) => r.status !== "cancelled" && r.status !== "failed";
const flying = (r: ReelRead) => r.status === "running" || r.status === "queued";
export const round2 = (n: number) => Math.round(n * 100) / 100;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const ms = (s: string | null | undefined) => (s ? Date.parse(s) || 0 : 0);

/** the price of these steps for one reel */
export const stepsUsd = (stepUsd: Readonly<Record<string, number>>, keys: readonly string[]): number =>
  keys.reduce((s, k) => s + (Number.isFinite(stepUsd[k]) ? stepUsd[k] : 0), 0);

/** the step a reel is on now (the first in order not done), null = none / not in flight */
function current(b: BlueprintSpec, r: ReelRead, draft: boolean): string | null {
  if (draft || !flying(r)) return null;
  for (const g of b.groups) for (const k of g.steps) if (!DONE.includes(r.steps[k]?.status ?? "pending")) return k;
  return null;
}

/** a band of this reel was made before a band above it was made again (a keyframe taken anew, a swap made again) */
export function isStale(b: BlueprintSpec, r: ReelRead, band: BandGroup): boolean {
  const out = r.steps[band.out];
  if (out?.status !== "done") return false;
  const t = ms(out.finishedAt);
  return bandsBefore(b, band.key).some((x) => r.steps[x.out]?.status === "done" && ms(r.steps[x.out]?.finishedAt) > t);
}

/** the steps an again press runs for this reel at this band: its redo when out of date, else its again */
export const againSteps = (b: BlueprintSpec, r: ReelRead, band: BandGroup): readonly string[] => (isStale(b, r, band) ? band.redo : band.again);

/** the check a band belongs to (the press that runs it): itself, else the first check after it */
const pressOf = (b: BlueprintSpec, band: BandGroup): string | null => checksOf(b).find((c) => pressSteps(b, c.key).includes(stopOf(band)))?.key ?? null;

function tileOf(b: BlueprintSpec, band: BandGroup, r: ReelRead, draft: boolean): Tile {
  const base = { reel: r.id, index: r.index, label: r.label, url: null, pct: null, error: null, stale: false };
  const out = r.steps[band.out];
  const made = out?.status === "done" ? out.url : null;
  if (r.status === "cancelled") return { ...base, state: "out", url: made };
  const now = current(b, r, draft);
  if (now && spanOf(b, band.key).includes(now)) {
    const press = pressOf(b, band);
    const steps = press ? pressSteps(b, press) : spanOf(b, band.key);
    const done = steps.filter((k) => DONE.includes(r.steps[k]?.status ?? "pending")).length;
    return { ...base, state: "running", url: made, pct: Math.max(1, Math.min(99, Math.round((100 * done) / Math.max(1, steps.length)))) };
  }
  if (made) {
    const ticked = band.check ? r.ok.includes(band.key) : false;
    return { ...base, state: band.check ? (ticked ? "ok" : "ready") : "ok", url: made, stale: isStale(b, r, band) };
  }
  if (r.status === "failed") {
    // the reason shows on the first band it did not reach; the bands after stay empty
    const first = bandsOf(b).find((x) => r.steps[x.out]?.status !== "done");
    if (first?.key !== band.key) return { ...base, state: "out" };
    const failedStep = Object.values(r.steps).find((s) => s.status === "failed");
    return { ...base, state: "failed", error: failedStep?.error ?? r.error ?? "It stopped." };
  }
  return { ...base, state: "waiting" };
}

/** the reels a press of this check takes: waiting before it, ticked at the check before (when there is one), this one
 *  not made yet, the check before up to date */
export function runnable(b: BlueprintSpec, batch: BatchRead, check: string): string[] {
  const c = checksOf(b).find((x) => x.key === check);
  if (!c) return [];
  const before = checkBefore(b, check);
  // not started: the first check's press starts the batch with every reel in
  if (!batch.id) return before ? [] : batch.reels.map((r) => r.id);
  const order = b.groups.flatMap((g) => [...g.steps]);
  const stopAt = order.indexOf(stopOf(c));
  return batch.reels
    .filter((r) => {
      if (r.status !== "paused" || r.steps[c.out]?.status === "done") return false;
      if (!before) return r.stopAfter !== null && order.indexOf(r.stopAfter) < stopAt; // a reel of an older batch, stopped earlier
      return r.stopAfter === stopOf(before) && r.ok.includes(before.key) && !isStale(b, r, before);
    })
    .map((r) => r.id);
}

export function batchView(b: BlueprintSpec, batch: BatchRead): BatchView {
  const reels = [...batch.reels].sort((x, y) => x.index - y.index);
  const draft = !batch.id;
  const items: (BandView | ChipView)[] = b.groups.map((g) => {
    if (g.type === "chip") {
      const of = reels.filter(live);
      const done = of.filter((r) => g.steps.every((k) => DONE.includes(r.steps[k]?.status ?? "pending"))).length;
      const running = reels.some((r) => {
        const k = current(b, r, draft);
        return !!k && g.steps.includes(k);
      });
      return { type: "chip", chip: g, done, of: of.length, running };
    }
    const tiles = reels.map((r) => tileOf(b, g, r, draft));
    const count = (s: TileState) => tiles.filter((t) => t.state === s).length;
    const staleReels = reels.filter((r) => r.status === "paused" && isStale(b, r, g));
    const usd = round3(staleReels.reduce((s, r) => s + stepsUsd(batch.stepUsd, againSteps(b, r, g)), 0));
    return {
      type: "band", band: g, tiles, ok: count("ok"), ready: count("ready"), running: count("running"), failed: count("failed"),
      of: reels.filter(live).length, stale: { reels: staleReels.map((r) => r.id), usd }, slot: tiles.every((t) => t.state === "waiting" || (t.state === "out" && !t.url)),
    };
  });
  let next: BatchView["next"] = null;
  for (const c of checksOf(b)) {
    const ids = runnable(b, { ...batch, reels }, c.key);
    if (ids.length) {
      next = { check: c.key, reels: ids, usd: round2(ids.length * stepsUsd(batch.stepUsd, pressSteps(b, c.key))) };
      break;
    }
  }
  return { items, next, running: draft ? 0 : reels.filter(flying).length };
}

/** "7 of 8 OK · 2 running" · "1 failed" — a band's count (a check's ticks; any band's running and failed) */
export function bandWords(v: BandView): string {
  const parts: string[] = [];
  if (v.band.check && (v.ok || v.ready)) parts.push(`${v.ok} of ${v.ok + v.ready} OK`);
  if (v.running) parts.push(`${v.running} running`);
  if (v.failed) parts.push(`${v.failed} failed`);
  return parts.join(" · ");
}

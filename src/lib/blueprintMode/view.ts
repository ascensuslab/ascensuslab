// Blueprint mode's page, worked out from a batch as read (Create · Studio slice 4 — handoff 9a–9d). A batch is a
// workflow run with a child run per reel (the engine's batch); each child pauses after a step you check and goes on
// when you press that row's Run. This file turns the batch (its reels, their steps' states and outputs, the checks you
// OK'd) into the page: a row per step you check (a tile per reel, the same column in every row), a chip per group of
// steps that run by themselves, and the one Run button with how many and its price. Pure.

import { checkBefore, checksOf, pressSteps, stopOf, type BlueprintSpec, type CheckGroup, type ChipGroup } from "./spec";

export type RunState = "queued" | "running" | "paused" | "done" | "failed" | "cancelled";
export type StepState = "pending" | "ready" | "running" | "done" | "failed" | "skipped" | "cancelled";

/** one step of one reel, as the page needs it */
export type StepRead = { status: StepState; url: string | null; text: string | null; error: string | null };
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
  /** the checks you OK'd for this reel (their keys) */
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

/** a batch in the batch pick (GET /api/blueprints/batches): its reels, its date, where they wait */
export type BatchSummary = { id: string; createdAt: string; reels: number; status: string; waits: { check: string; label: string; n: number }[]; running: number };

export type TileState = "waiting" | "running" | "ready" | "ok" | "failed" | "out";
export type Tile = {
  reel: string;
  index: number;
  label: string;
  state: TileState;
  /** the picture or video (ready, OK'd; a left-out reel's last one, dimmed) */
  url: string | null;
  /** running: what it is doing ("Describe the frame") */
  doing: string | null;
  error: string | null;
};
export type RowView = {
  type: "check";
  check: CheckGroup;
  tiles: Tile[];
  ok: number;
  ready: number;
  /** the reels still in (not left out, not failed) */
  of: number;
  /** every reel still in is OK'd */
  done: boolean;
  /** what this row's Run would run: the reels (OK'd at the check before, waiting there) and the price */
  run: { reels: string[]; usd: number };
  /** something happened on this row (a tile is not waiting) */
  started: boolean;
};
export type ChipView = { type: "chip"; chip: ChipGroup; done: number; of: number; running: boolean };
export type BatchView = {
  items: (RowView | ChipView)[];
  /** the row the black Run button sits on (the first that has reels to run), null = none */
  next: string | null;
  /** reels in flight now */
  running: number;
  /** what one reel costs from start to end (≈) */
  perReel: number;
};

const DONE: readonly StepState[] = ["done", "skipped"];
const live = (r: ReelRead) => r.status !== "cancelled" && r.status !== "failed";
const flying = (r: ReelRead) => r.status === "running" || r.status === "queued";
export const round2 = (n: number) => Math.round(n * 100) / 100;

/** the price of these steps for one reel */
export const stepsUsd = (stepUsd: Readonly<Record<string, number>>, keys: readonly string[]): number =>
  keys.reduce((s, k) => s + (Number.isFinite(stepUsd[k]) ? stepUsd[k] : 0), 0);

/** the step a reel is on now (the first in order not done), null = none / not in flight (a reel of a batch not started
 *  yet is in nothing) */
function current(b: BlueprintSpec, r: ReelRead, draft: boolean): string | null {
  if (draft || !flying(r)) return null;
  for (const g of b.groups) for (const k of g.steps) if (!DONE.includes(r.steps[k]?.status ?? "pending")) return k;
  return null;
}
const groupLabel = (b: BlueprintSpec, step: string): string => b.groups.find((g) => g.steps.includes(step))?.label ?? step;

function tileOf(b: BlueprintSpec, c: CheckGroup, r: ReelRead, draft: boolean): Tile {
  const base = { reel: r.id, index: r.index, label: r.label, url: null, doing: null, error: null };
  const out = r.steps[c.out];
  const made = out?.status === "done" ? out.url : null;
  if (r.status === "cancelled") return { ...base, state: "out", url: made };
  if (made) return { ...base, state: r.ok.includes(c.key) ? "ok" : "ready", url: made };
  if (r.status === "failed") {
    // the reason shows on the first check it did not reach; the rows after stay empty
    const first = checksOf(b).find((x) => r.steps[x.out]?.status !== "done");
    if (first?.key !== c.key) return { ...base, state: "out" };
    const failedStep = Object.values(r.steps).find((s) => s.status === "failed");
    return { ...base, state: "failed", error: failedStep?.error ?? r.error ?? "It stopped." };
  }
  const now = current(b, r, draft);
  if (now && pressSteps(b, c.key).includes(now)) return { ...base, state: "running", doing: groupLabel(b, now) };
  return { ...base, state: "waiting" };
}

/** the reels a press of this check's Run takes: waiting at the check before, OK'd there, this one not made yet */
export function runnable(b: BlueprintSpec, batch: BatchRead, check: string): string[] {
  const c = checksOf(b).find((x) => x.key === check);
  if (!c) return [];
  const before = checkBefore(b, check);
  // not started: the first check's Run starts the batch with every reel in
  if (!batch.id) return before ? [] : batch.reels.map((r) => r.id);
  if (!before) return [];
  return batch.reels
    .filter((r) => r.status === "paused" && r.stopAfter === stopOf(before) && r.ok.includes(before.key) && r.steps[c.out]?.status !== "done")
    .map((r) => r.id);
}

export function batchView(b: BlueprintSpec, batch: BatchRead): BatchView {
  const reels = [...batch.reels].sort((x, y) => x.index - y.index);
  const draft = !batch.id;
  const items: (RowView | ChipView)[] = b.groups.map((g) => {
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
    const of = reels.filter(live).length;
    const ok = tiles.filter((t) => t.state === "ok").length;
    const ready = tiles.filter((t) => t.state === "ready").length;
    const ids = runnable(b, { ...batch, reels }, g.key);
    const usd = round2(ids.length * stepsUsd(batch.stepUsd, pressSteps(b, g.key)));
    return { type: "check", check: g, tiles, ok, ready, of, done: of > 0 && ok === of, run: { reels: ids, usd }, started: tiles.some((t) => t.state !== "waiting") };
  });
  const next = items.find((i): i is RowView => i.type === "check" && i.run.reels.length > 0)?.check.key ?? null;
  const perReel = round2(stepsUsd(batch.stepUsd, b.groups.flatMap((g) => [...g.steps])));
  return { items, next, running: draft ? 0 : reels.filter(flying).length, perReel };
}

/** "8 of 10 OK" · "10 OK" · "2 ready" — a row's state in words */
export function rowWords(r: RowView): string {
  if (!r.of) return "";
  if (r.done) return `${r.ok} OK`;
  if (r.ok) return `${r.ok} of ${r.of} OK`;
  if (r.ready) return `${r.ready} to check`;
  const running = r.tiles.filter((t) => t.state === "running").length;
  return running ? `${running} running` : "";
}

// Bulk › Photos monitor (bulk-k, 2026-09-29 — docs/BULK_SWAP.md "The monitor"): what a photo's row,
// its detail in the rail and the lightbox read off the engine snapshot (useBatchEngine: items +
// gens + transient). Pure; no React.
// A photo's life (bulk-i): the loop's transient "submitting" (≈ 25 s — Gemini writes the prompt on
// the server, then the RunPod submit) → its generations row, pending with params.progress "writing
// prompt" (heard by Realtime before the POST answers, not linked yet) → processing with no progress
// (queued at RunPod / a cold worker) → processing with the worker's progress → completed (the graded
// images) or failed (gen.error; a refusal before any row: item.error "submit: …").
// The Studio reads the same row as a feed Job (lib/jobs rowToJob), so photoJob() makes one — the
// batch's snapshot filling what an optimistic engine row lacks — and the Studio's own helpers do
// the rest: tickState / swapTooltip / swapFailedAt (studioJobs), swapTintStage / TicksRow / BatchPic
// (SwapTile), SwapRail / SwapFoot (SwapRailParts), SwapCompare.
// "failed at <stage>": a settled row has its progress dropped, so the last phase seen while it ran
// is kept here per generation (notePhases, from the monitor's effect) — the Studio's lastPhase rule.
// Per-photo overrides (bulk-l): a photo's own notes / clothing (item params.overrides) — photoLook()
// says what it runs with; the snapshot a row is completed from uses them (swapDefaults).

import type { GenRow, ItemRow } from "@/components/bulk/batchEngineCore";
import type { SwapBatchView } from "@/components/bulk/batchData";
import type { SlotView, SourceGroup } from "@/components/bulk/bulkDerive";
import { swapFailedAt, type StudioJob } from "@/components/studio/studioJobs";
import { swapItemEffective } from "@/lib/bulkSwap";
import { rowToJob } from "@/lib/jobs";
import { SWAP_WRITING_PHASE, swapWritingProgress } from "@/lib/swapProgress";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const posNum = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const inFlight = (g: GenRow | undefined): g is GenRow => !!g && (g.status === "pending" || g.status === "processing");
/** params.progress's phase, "" when there is none */
const phaseOf = (g: GenRow | undefined): string => str(obj(obj(g?.params).progress).phase);

/** Where a photo is, as its row says it:
 *    unsent  — no generation yet, nothing in flight (waiting for the loop; "never sent" once cancelled)
 *    writing — the loop's submit is in flight / the row writes its prompt (Gemini, on the server)
 *    queued  — on RunPod, nothing heard from the worker yet (the queue, a cold worker)
 *    running — the worker's phases (loading … sampling … saving)
 *    done · failed */
export type PhotoState = "unsent" | "writing" | "queued" | "running" | "done" | "failed";

/** A photo's newest live generation that is not linked to it yet: a submit in flight writes the link
 *  only when it answers, but the row (params.bulk.itemId) lands by Realtime before that — the engine's
 *  liveItemIds rule. */
export function unlinkedLive(itemId: string, gens: Record<string, GenRow>): GenRow | undefined {
  let best: GenRow | undefined;
  for (const g of Object.values(gens)) {
    if (!inFlight(g) || str(obj(obj(g.params).bulk).itemId) !== itemId) continue;
    if (!best || g.created_at > best.created_at) best = g;
  }
  return best;
}

/** The generation a photo's row shows: its linked one, else its unlinked live one. */
export function photoGen(slot: SlotView, gens: Record<string, GenRow>): GenRow | undefined {
  return slot.gen ?? unlinkedLive(slot.item.id, gens);
}

export function photoState(slot: SlotView, gen: GenRow | undefined): PhotoState {
  if (slot.state === "done") return "done";
  if (slot.state === "failed") return "failed";
  if (inFlight(gen)) {
    const phase = phaseOf(gen);
    if (phase === SWAP_WRITING_PHASE) return "writing";
    return phase ? "running" : "queued";
  }
  if (slot.state === "submitting") return "writing";
  return "unsent";
}

/** The row's status word and tone (the Wan monitor's "● done / generating / queued / failed"). */
export function photoStatus(st: PhotoState, cancelled: boolean): { word: string; tone: "ok" | "run" | "wait" | "bad" } {
  switch (st) {
    case "done":
      return { word: "done", tone: "ok" };
    case "failed":
      return { word: "failed", tone: "bad" };
    case "writing":
      return { word: "writing prompt", tone: "run" };
    case "running":
      return { word: "generating", tone: "run" };
    case "queued":
      return { word: "queued at RunPod", tone: "wait" };
    default:
      return { word: cancelled ? "never sent" : "queued", tone: "wait" };
  }
}

/** The monitor's four counts over the photos: running = sent and not settled (writing its prompt, on
 *  RunPod's queue, or generating), queued = not sent yet (the loop's; "never sent" once cancelled).
 *  `unsent` = the queued ones Resume would send (no live generation, linked or not). */
export type PhotoCounts = { total: number; done: number; running: number; queued: number; failed: number; unsent: number };
export function photoCounts(groups: readonly SourceGroup[], gens: Record<string, GenRow>): PhotoCounts {
  const c: PhotoCounts = { total: groups.length, done: 0, running: 0, queued: 0, failed: 0, unsent: 0 };
  for (const g of groups) {
    const slot = g.slots[0];
    if (!slot) continue;
    const st = photoState(slot, photoGen(slot, gens));
    if (st === "done") c.done++;
    else if (st === "failed") c.failed++;
    else if (st === "unsent") {
      c.queued++;
      c.unsent++;
    } else c.running++;
  }
  return c;
}

/** What a photo runs with (bulk-l): its own notes, else the batch's; its own clothing — a picture,
 *  or none — else the batch's (the snapshot's). `taskOwn` / `clothingOwn` = the photo overrides it. */
export type PhotoLook = { task: string; taskOwn: boolean; clothing: string | null; outfitId: string | null; clothingOwn: boolean };
export function photoLook(it: Pick<ItemRow, "params">, v: SwapBatchView): PhotoLook {
  return swapItemEffective(it.params, { task: v.task, clothing: v.refs.clothing ?? null, outfitId: v.outfitId });
}

/** The pictures a photo runs as the row carries them (params.swap), with the snapshot — and the
 *  photo's own notes / clothing — filling the gaps. */
function swapDefaults(it: ItemRow, v: SwapBatchView): Obj {
  const own = Number(obj(it.params).seed);
  const seed = Number.isInteger(own) && own >= 0 ? own : v.seed;
  const look = photoLook(it, v);
  const refs: Obj = { ...v.refs };
  if (look.clothing) refs.clothing = look.clothing;
  else delete refs.clothing;
  return {
    canvasUrl: it.source_url,
    refs,
    refAssets: v.refAssets,
    steps: v.steps,
    batch: v.batch,
    task: look.task,
    characterName: v.characterName,
    lutStrength: v.lutStrength,
    ...(seed != null ? { seed } : {}),
    ...(look.outfitId ? { outfitId: look.outfitId } : {}),
  };
}

/** A photo as the Studio's feed Job (the card's, the lightbox's): its generation row through rowToJob
 *  (mode "swap": the graded images only), params.swap completed from the batch snapshot (an engine's
 *  optimistic row carries only seed / batch / steps); `lastPhase` = the last phase seen while it ran.
 *  No generation: the loop's submit in flight → a "submitting" card writing its prompt; a refusal
 *  before any row → a failed card with the item's error; not sent → null. */
export function photoJob(
  slot: SlotView,
  gen: GenRow | undefined,
  v: SwapBatchView,
  now: number,
  lastPhase?: string,
): StudioJob | null {
  const it = slot.item;
  const swap = swapDefaults(it, v);
  if (gen) {
    const gp = obj(gen.params);
    const job = rowToJob({
      id: gen.id,
      provider_job_id: null,
      status: gen.status,
      prompt: gen.prompt,
      mode: "swap",
      model: null,
      params: { ...gp, swap: { ...swap, ...obj(gp.swap) } },
      image_urls: gen.image_urls,
      error: gen.error,
      created_at: gen.created_at,
      completed_at: gen.completed_at,
      character_id: v.characterId,
    });
    return lastPhase ? { ...job, lastPhase } : job;
  }
  const base = { id: it.id, seed: 0, prompt: "", width: 0, height: 0, mode: "swap", characterId: v.characterId, startedAt: now };
  if (slot.state === "submitting") {
    return { ...base, status: "submitting", params: { swap, progress: swapWritingProgress(v.steps) } };
  }
  if (slot.state === "failed") {
    return { ...base, status: "error", error: it.error ?? "failed", params: { swap } };
  }
  return null;
}

/** photoJob, else — a photo not sent yet — a "queued" Job of the batch's snapshot (what it will run
 *  with: the detail's inputs, the lightbox rail). */
export function photoJobOrSnapshot(
  slot: SlotView,
  gen: GenRow | undefined,
  v: SwapBatchView,
  now: number,
  lastPhase?: string,
): StudioJob {
  return (
    photoJob(slot, gen, v, now, lastPhase) ?? {
      id: slot.item.id,
      seed: 0,
      prompt: "",
      width: 0,
      height: 0,
      mode: "swap",
      characterId: v.characterId,
      startedAt: now,
      status: "queued",
      params: { swap: swapDefaults(slot.item, v) },
    }
  );
}

/** "failed at <stage>" of a failed photo: the Studio's rule on its row (the last phase seen, else
 *  "writing prompt" for a row with no prompt written); none when it failed before any row existed. */
export function photoFailedAt(job: StudioJob | null, gen: GenRow | undefined): string | null {
  return job && gen ? swapFailedAt(job) : null;
}

// ── the last phase seen per generation (see the header) ──
const lastPhases = new Map<string, string>();
/** Note every running row's phase (the monitor calls this from an effect on each new snapshot). */
export function notePhases(gens: Record<string, GenRow>): void {
  for (const g of Object.values(gens)) {
    const phase = inFlight(g) ? phaseOf(g) : "";
    if (phase) lastPhases.set(g.id, phase);
  }
}
export const lastPhaseOf = (genId: string | undefined): string | undefined => (genId ? lastPhases.get(genId) : undefined);

/** A photo's name (the staged file's), else its URL's file name. */
export function photoName(it: ItemRow): string {
  const own = str(obj(it.params).name);
  if (own) return own;
  const last = it.source_url.split("?")[0].split("/").pop() || "photo";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
}

/** "1080×1350" (the item's columns, else the client's measure in its params), "" when unknown. */
export function photoSize(it: ItemRow): string {
  const ip = obj(it.params);
  const w = posNum(it.width) || posNum(ip.width);
  const h = posNum(it.height) || posNum(ip.height);
  return w && h ? `${w}×${h}` : "";
}

/** The seed a photo ran (its row's, else the item's), null when none is known yet. */
export function photoSeed(it: ItemRow, gen: GenRow | undefined): number | null {
  const s = Number(obj(obj(gen?.params).swap).seed);
  if (Number.isInteger(s) && s >= 0) return s;
  const own = Number(obj(it.params).seed);
  return Number.isInteger(own) && own >= 0 ? own : null;
}

/** m:ss */
export const clock = (sec: number): string => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

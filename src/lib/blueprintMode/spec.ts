// The Blueprints page's recipes (CS4 Blueprint mode, 2026-12-01; restyled as its own page in CSW5 — the character-swap
// handoff, README 13). A blueprint = a workflow the worker runs (its recipe) + how the page draws it: its steps in run
// order, grouped into BANDS (a step that makes something to look at: a header and a 9:16 tile per reel) and CHIPS (steps
// that run by themselves, between the bands; hidden ones draw nothing). A band that is a CHECK is where the run stops
// for ticks (the first check is where a new batch stops; the one after it is the next press). Every step of the
// workflow belongs to exactly one group, in order (blueprint-mode golden). Pure.
//
// The first blueprint is the approved reel recipe (RL1, src/lib/reels/definition.ts + src/lib/recipes/reel.ts), for
// any character: (Read the reel) → Keyframe → (Neon's paragraph · Clean clip · Motion script · Depth map) → Swap →
// Cut-out ✓ → Video ✓ → (1×4 export). One check before the video (README 13: "one check instead of two"): the cut-outs.

import { REEL_CUTOUT, REEL_SWAP, REEL_VIDEO } from "@/lib/reels/definition";

export type ChipIcon = "read" | "spark" | "clip" | "depth" | "export";

/** a step that makes something to look at: a band of tiles (its `out` step's picture or video) */
export type BandGroup = {
  type: "band";
  key: string;
  label: string;
  /** the steps this band runs, in order; the last is its stop */
  steps: readonly string[];
  /** the step whose output is the tile */
  out: string;
  kind: "image" | "video";
  /** the model the header names (mark + name); none = a tool of ours (`note` says who picks) */
  model?: { id: string; name: string; mark: string };
  note?: string;
  /** a check: the run stops after it, a tick box per tile, OK all */
  check?: true;
  /** her pictures this band's steps send (the batch's input keys, pictures.ts): asked for at its press, not before */
  pictures?: readonly string[];
  /** the steps "{verb} again" re-runs for a reel whose band is up to date (the same inputs: the model only) */
  again: readonly string[];
  /** the steps it re-runs for a reel whose band is out of date (a band before it ran again: what reads it too) */
  redo: readonly string[];
  /** the verb of its again button ("Swap again", "Cut out again for 1") */
  verb: string;
  /** a band whose magnifying glass opens a tool of ours instead of a model's bar */
  tool?: "keyframe";
};
/** steps that run by themselves: a chip between the bands (`hidden`: none drawn) */
export type ChipGroup = { type: "chip"; key: string; label: string; steps: readonly string[]; icon: ChipIcon; hidden?: true };
export type Group = BandGroup | ChipGroup;
/** kept for the readers of this morning's name: a check is a band with `check` */
export type CheckGroup = BandGroup;

export type BlueprintSetting = { key: string; label: string; options: readonly string[]; default: string };

export type BlueprintSpec = {
  id: string;
  /** the workflow it runs (its slug; the recipe of the same slug) */
  workflow: string;
  /** the engine's name in the bar and the batch menu */
  name: string;
  line: string;
  /** the input every reel fills (one child run per reel) */
  reelInput: string;
  groups: readonly Group[];
  settings: readonly BlueprintSetting[];
};

const SWAP_STEPS = ["swaps", "judge", "picked"] as const;

export const REEL_BLUEPRINT: BlueprintSpec = {
  id: "reel",
  workflow: "reel",
  name: "Character swap",
  line: "Her, in your reels: the keyframe, the swap, her cut-out, then Wan copies each reel's motion.",
  reelInput: "clip",
  groups: [
    { type: "chip", key: "read", label: "Read the reel", steps: ["trim", "scene", "sceneCheck"], icon: "read", hidden: true },
    { type: "band", key: "keyframe", label: "Keyframe", steps: ["keyframe"], out: "keyframe", kind: "image", note: "picked by Neon", again: ["scene", "sceneCheck", "keyframe"], redo: ["scene", "sceneCheck", "keyframe"], verb: "Pick again", tool: "keyframe" },
    { type: "chip", key: "describe", label: "Neon's paragraph", steps: ["describe", "descCheck"], icon: "spark" },
    { type: "chip", key: "clean", label: "Clean clip", steps: ["clip"], icon: "clip", hidden: true },
    { type: "chip", key: "motion", label: "Motion script", steps: ["motion", "motionCheck"], icon: "spark", hidden: true },
    { type: "chip", key: "depth", label: "Depth map", steps: ["depth"], icon: "depth" },
    {
      type: "band", key: "swap", label: "Swap", steps: ["swapPrompt", ...SWAP_STEPS], out: "picked", kind: "image",
      model: { id: REEL_SWAP, name: "Seedream 5.5 Edit", mark: "" }, pictures: ["face", "bodyRefs"],
      again: SWAP_STEPS, redo: ["describe", "descCheck", "depth", "swapPrompt", ...SWAP_STEPS], verb: "Swap again",
    },
    { type: "band", key: "cutout", label: "Cut-out", steps: ["cutout"], out: "cutout", kind: "image", model: { id: REEL_CUTOUT, name: "Bria RMBG 2.0", mark: "" }, check: true, again: ["cutout"], redo: ["cutout"], verb: "Cut out again" },
    { type: "band", key: "video", label: "Video", steps: ["videoPrompt", "video"], out: "video", kind: "video", model: { id: REEL_VIDEO, name: "Wan 3.0 Prime", mark: "wan.png" }, check: true, pictures: ["face", "expressions"], again: [], redo: [], verb: "Make again" },
    { type: "chip", key: "export", label: "1×4 export", steps: ["export"], icon: "export", hidden: true },
  ],
  settings: [{ key: "resolution", label: "Quality", options: ["480p", "720p"], default: "720p" }],
};

export const BLUEPRINTS: readonly BlueprintSpec[] = [REEL_BLUEPRINT];
export const blueprintOf = (id: unknown): BlueprintSpec | null => BLUEPRINTS.find((b) => b.id === id) ?? null;

export const bandsOf = (b: BlueprintSpec): BandGroup[] => b.groups.filter((g): g is BandGroup => g.type === "band");
export const bandOf = (b: BlueprintSpec, key: string): BandGroup | null => bandsOf(b).find((g) => g.key === key) ?? null;
export const checksOf = (b: BlueprintSpec): BandGroup[] => bandsOf(b).filter((g) => g.check);
/** every step key, in run order */
export const stepOrder = (b: BlueprintSpec): string[] => b.groups.flatMap((g) => [...g.steps]);
/** the step a band's run stops after */
export const stopOf = (c: BandGroup): string => c.steps[c.steps.length - 1];

/** the steps one press of a check runs for a reel: from after the check before it up to this check; the last check
 *  runs on to the end (the chips after it run by themselves) */
export function pressSteps(b: BlueprintSpec, check: string): string[] {
  const checks = checksOf(b);
  const i = checks.findIndex((x) => x.key === check);
  if (i < 0) return [];
  const order = stepOrder(b);
  const from = i > 0 ? order.indexOf(stopOf(checks[i - 1])) + 1 : 0;
  const to = i === checks.length - 1 ? order.length : order.indexOf(stopOf(checks[i])) + 1;
  return order.slice(from, to);
}
/** the steps a band's tiles stand for while they run: after the band before it, up to its own stop */
export function spanOf(b: BlueprintSpec, band: string): string[] {
  const bands = bandsOf(b);
  const i = bands.findIndex((x) => x.key === band);
  if (i < 0) return [];
  const order = stepOrder(b);
  const from = i > 0 ? order.indexOf(stopOf(bands[i - 1])) + 1 : 0;
  return order.slice(from, order.indexOf(stopOf(bands[i])) + 1);
}
/** the stop_after a press of this check sets: its own last step; the last check none (the run ends) */
export function pressStop(b: BlueprintSpec, check: string): string | null {
  const checks = checksOf(b);
  const c = checks.find((x) => x.key === check);
  if (!c) return null;
  return checks.at(-1) === c ? null : stopOf(c);
}
/** the check before this one (null = the first) */
export function checkBefore(b: BlueprintSpec, check: string): BandGroup | null {
  const checks = checksOf(b);
  const i = checks.findIndex((x) => x.key === check);
  return i > 0 ? checks[i - 1] : null;
}
/** the bands before this one, nearest last */
export const bandsBefore = (b: BlueprintSpec, band: string): BandGroup[] => {
  const bands = bandsOf(b);
  return bands.slice(0, Math.max(0, bands.findIndex((x) => x.key === band)));
};

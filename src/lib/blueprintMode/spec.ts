// Blueprint mode's blueprints (Create · Studio slice 4, 2026-12-01 — handoff section 9). A blueprint = a workflow the
// worker runs (its recipe) + how the page draws it: its steps in run order, grouped into the steps you check (a row
// each: the run pauses after it until you OK it and press Run) and the steps that run by themselves (chips between the
// rows). Every step of the workflow belongs to exactly one group, in order (blueprint-mode golden). Pure.
//
// The first blueprint is the approved reel recipe (RL1, src/lib/reels/definition.ts + src/lib/recipes/reel.ts), for
// any character: Reels → (Read the reel) → Frame → (Describe the frame · Clean clip · Motion script · Depth map) → Swap
// → Cut-out → Video → (1×4 export).

import { REEL_CUTOUT, REEL_SWAP, REEL_VIDEO } from "@/lib/reels/definition";

export type ChipIcon = "read" | "spark" | "clip" | "depth" | "export";

/** a step you check: the run stops after `stop` (its tile = `out`'s picture or video) until you OK it */
export type CheckGroup = {
  type: "check";
  key: string;
  label: string;
  /** the steps this group runs, in order; the last is the one the run pauses after */
  steps: readonly string[];
  /** the step whose output is the tile */
  out: string;
  kind: "image" | "video";
  /** the model the header names (mark + name); none = a tool of ours (the frame is cut by ffmpeg) */
  model?: { id: string; name: string };
  /** her pictures this check's steps send (the batch's input keys, pictures.ts): asked for at its press, not before */
  pictures?: readonly string[];
};
/** steps that run by themselves: a chip between the rows */
export type ChipGroup = { type: "chip"; key: string; label: string; steps: readonly string[]; icon: ChipIcon };
export type Group = CheckGroup | ChipGroup;

export type BlueprintSetting = { key: string; label: string; options: readonly string[]; default: string };

export type BlueprintSpec = {
  id: string;
  /** the workflow it runs (its slug; the recipe of the same slug) */
  workflow: string;
  name: string;
  line: string;
  /** what it needs, numbered */
  needs: readonly string[];
  /** the input every reel fills (one child run per reel) */
  reelInput: string;
  groups: readonly Group[];
  settings: readonly BlueprintSetting[];
};

export const REEL_BLUEPRINT: BlueprintSpec = {
  id: "reel",
  workflow: "reel",
  name: "Video reel",
  line: "Her in the reel: the frame, the swap, her cut-out, then Wan copies the reel's motion.",
  needs: ["Reels", "A character"],
  reelInput: "clip",
  groups: [
    { type: "chip", key: "read", label: "Read the reel", steps: ["trim", "scene", "sceneCheck"], icon: "read" },
    { type: "check", key: "frame", label: "Frame", steps: ["keyframe"], out: "keyframe", kind: "image" },
    { type: "chip", key: "describe", label: "Describe the frame", steps: ["describe", "descCheck"], icon: "spark" },
    { type: "chip", key: "clean", label: "Clean clip", steps: ["clip"], icon: "clip" },
    { type: "chip", key: "motion", label: "Motion script", steps: ["motion", "motionCheck"], icon: "spark" },
    { type: "chip", key: "depth", label: "Depth map", steps: ["depth"], icon: "depth" },
    { type: "check", key: "swap", label: "Swap", steps: ["swapPrompt", "swaps", "judge", "picked"], out: "picked", kind: "image", model: { id: REEL_SWAP, name: "Seedream 5.5" }, pictures: ["face", "bodyRefs"] },
    { type: "check", key: "cutout", label: "Cut-out", steps: ["cutout"], out: "cutout", kind: "image", model: { id: REEL_CUTOUT, name: "Bria RMBG 2.0" } },
    { type: "check", key: "video", label: "Video", steps: ["videoPrompt", "video"], out: "video", kind: "video", model: { id: REEL_VIDEO, name: "Wan 3.0 Prime" }, pictures: ["face", "expressions"] },
    { type: "chip", key: "export", label: "1×4 export", steps: ["export"], icon: "export" },
  ],
  settings: [{ key: "resolution", label: "Video", options: ["480p", "720p"], default: "480p" }],
};

export const BLUEPRINTS: readonly BlueprintSpec[] = [REEL_BLUEPRINT];
export const blueprintOf = (id: unknown): BlueprintSpec | null => BLUEPRINTS.find((b) => b.id === id) ?? null;

export const checksOf = (b: BlueprintSpec): CheckGroup[] => b.groups.filter((g): g is CheckGroup => g.type === "check");
/** every step key, in run order */
export const stepOrder = (b: BlueprintSpec): string[] => b.groups.flatMap((g) => [...g.steps]);
/** the step a check's run pauses after */
export const stopOf = (c: CheckGroup): string => c.steps[c.steps.length - 1];

/** the steps one press of a check's Run runs for a reel: from after the check before it up to this check; the last
 *  check runs on to the end (the chips after it run by themselves) */
export function pressSteps(b: BlueprintSpec, check: string): string[] {
  const i = b.groups.findIndex((g) => g.type === "check" && g.key === check);
  if (i < 0) return [];
  let from = i;
  while (from > 0 && b.groups[from - 1].type === "chip") from--;
  const last = checksOf(b).at(-1)?.key === check;
  return b.groups.slice(from, last ? b.groups.length : i + 1).flatMap((g) => [...g.steps]);
}
/** the stop_after a press of this check sets: its own last step; the last check none (the run ends) */
export function pressStop(b: BlueprintSpec, check: string): string | null {
  const checks = checksOf(b);
  const c = checks.find((x) => x.key === check);
  if (!c) return null;
  return checks.at(-1) === c ? null : stopOf(c);
}
/** the check before this one (null = the first) */
export function checkBefore(b: BlueprintSpec, check: string): CheckGroup | null {
  const checks = checksOf(b);
  const i = checks.findIndex((x) => x.key === check);
  return i > 0 ? checks[i - 1] : null;
}

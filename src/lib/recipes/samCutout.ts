// Recipe · Cut-out · SAM 3 (src/lib/studio/samCutout.ts): SAM 3's mask of what the prompt names, then the free maskcut.
import { samFields } from "@/lib/characterSwap/templates";
import { SAM_CUTOUT_MODEL, SAM_CUTOUT_SLUG, SAM_CUTOUT_STEP } from "@/lib/studio/samCutout";
import type { Recipe } from "./runtime";

const str = (v: unknown) => (typeof v === "string" ? v : "");

export const samCutout: Recipe = {
  slug: SAM_CUTOUT_SLUG,
  name: "Cut-out · SAM 3",
  settings: { model: SAM_CUTOUT_MODEL },
  outline: { slug: SAM_CUTOUT_SLUG, version: 1 },
  finals: [],
  async run({ input, node }) {
    const image = input("image");
    const mask = str((await node("mask", { model: SAM_CUTOUT_MODEL, image, ...samFields(input("samPrompt")) })).url);
    if (!mask) throw new Error("SAM 3 gave no mask.");
    const url = str((await node(SAM_CUTOUT_STEP, { op: "maskcut", image, mask })).url);
    return { url: url || null };
  },
};

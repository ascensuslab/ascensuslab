// Recipe · Reel · change outfit (RP1, 2026-11-30): a reel's swap made again with other clothes — Seedream 5.5 with the
// reel's depth map, her face and body pictures (+ an outfit picture), the prompt as the Reels page wrote it (the reel's
// swap prompt + the outfit: src/lib/reels/outfit.ts outfitPrompt), then Bria RMBG 2.0's cut-out. Two paid steps, no
// Neon. The outline is src/lib/reels/outfit.ts; the Reels page starts it (src/lib/reels/server.ts startOutfit).
import { SETTINGS } from "./reel";
import type { Recipe } from "./runtime";

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);

export const reelOutfit: Recipe = {
  slug: "reel-outfit",
  name: "Reel · change outfit",
  settings: { swapModel: SETTINGS.swapModel, swapSize: SETTINGS.swapSize, cutoutModel: SETTINGS.cutoutModel },
  outline: { slug: "reel-outfit", version: 1 },
  async run({ input, node }) {
    const picture = str(input("outfitPicture"));
    const swap = await node("swap", {
      model: SETTINGS.swapModel,
      reference_images: [str(input("depth")), str(input("face")), ...strs(input("bodyRefs")), ...(picture ? [picture] : [])],
      prompt: str(input("prompt")),
      size: SETTINGS.swapSize,
    });
    const cutout = await node("cutout", { model: SETTINGS.cutoutModel, image: swap.url });
    return { swap: swap.url ?? null, cutout: cutout.url ?? null };
  },
};

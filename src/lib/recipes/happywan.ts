// Recipe · HappyWan swap (HW1, 2026-12-12 — src/lib/happywan/model.ts): the owner's round-3 recipe on the worker. The
// reel's first 10 s → her points on its first frame → SAM 3's mask video of her → the driver (her area darkened, her
// skeleton inside, over the real room) → the prompt (Alibaba's wording + her description) → ONE HappyWan
// Reference-to-video call with her pictures and the driver. The video is the run's output, a Studio try like any
// model's. The free steps run on this task's machine (MediaPipe + OpenCV: medium-1x).
import { isOwnStorageUrl } from "@/lib/media";
import { HW_GROW_PX, HW_MODEL, HW_SAM, HW_SLUG, HW_STEP, HW_VERSION, HW_CLIP_MAX_S, HW_CLIP_MIN_S, HW_FPS_MAX, hwImagesOf, hwPrompt, readHwAsk, type HwRefs } from "@/lib/happywan/model";
import type { Recipe } from "./runtime";

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** the prompt step: the pictures in order (图1 …) and HappyWan's prompt for them. Pure. */
export function hwPromptOf(i: { refs?: unknown; description?: unknown; outfitWords?: unknown }): { prompt: string; images: string[] } {
  const refs = (i.refs ?? {}) as HwRefs;
  return {
    prompt: hwPrompt({ refs, description: str(i.description), outfitWords: str(i.outfitWords) }),
    images: hwImagesOf(refs).map((x) => x.url),
  };
}

export const happywan: Recipe = {
  slug: HW_SLUG,
  name: "HappyWan swap",
  settings: { model: HW_MODEL, mask: HW_SAM, clipSeconds: HW_CLIP_MAX_S, fps: HW_FPS_MAX, growPx: HW_GROW_PX },
  outline: { slug: HW_SLUG, version: HW_VERSION },
  finals: [HW_STEP.video],
  machine: "medium-1x",
  async run({ input, node, code }) {
    const raw: Record<string, unknown> = {};
    for (const k of ["reel", "face", "angle", "expressions", "bust", "body", "outfit", "description", "outfitWords", "samPrompt", "resolution", "params"]) raw[k] = input(k);
    const ask = readHwAsk(raw, isOwnStorageUrl);
    if ("error" in ask) throw new Error(ask.error);
    const characterId = input("characterId") ?? null;

    const clip = await node(HW_STEP.clip, { op: "trim", video: ask.reel, seconds: HW_CLIP_MAX_S, fps: HW_FPS_MAX });
    const clipUrl = str(clip.url);
    const seconds = typeof clip.cut === "number" ? clip.cut : 0;
    if (!clipUrl) throw new Error("The reel could not be cut.");
    if (seconds < HW_CLIP_MIN_S) throw new Error(`The reel is shorter than ${HW_CLIP_MIN_S} s; HappyWan needs at least ${HW_CLIP_MIN_S} s of movement.`);

    const pts = await node(HW_STEP.points, { op: "points", video: clipUrl });
    const points = Array.isArray(pts.points) ? pts.points : [];
    // her words, and her points when the pose found her (round 3: both; a box gave SAM an empty mask)
    const mask = await node(HW_STEP.mask, { model: HW_SAM, video: clipUrl, prompt: ask.samPrompt, ...(points.length ? { point_prompts: points } : {}), apply_mask: false, characterId });
    const maskUrl = str(mask.video) || str(mask.url);
    if (!maskUrl) throw new Error("SAM 3 gave no mask.");

    const driver = await node(HW_STEP.driver, { op: "driver", video: clipUrl, mask: maskUrl, grow: HW_GROW_PX });
    const driverUrl = str(driver.url);
    if (!driverUrl) throw new Error("The driver video was not made.");

    const p = await code(HW_STEP.prompt, hwPromptOf, { refs: ask.refs, description: ask.description, outfitWords: ask.outfitWords });
    const out = await node(HW_STEP.video, {
      ...ask.params,
      model: HW_MODEL,
      prompt: p.prompt,
      reference_images: p.images,
      reference_videos: [driverUrl],
      duration: seconds,
      resolution: ask.resolution,
      characterId,
    });
    return { video: out.video ?? out.url ?? null };
  },
};

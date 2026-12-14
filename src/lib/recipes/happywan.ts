// Recipe · Motion control (HW1/HW2, 2026-12-12 — src/lib/happywan/model.ts): the owner's round-3 recipe on the worker.
// The reel's first seconds → what drives her: the skeleton (her points on the first frame → SAM 3's mask video of her →
// the driver: her area darkened, her skeleton inside, over the real room), the depth map (Depth Anything V3 → fitted to
// the clip with its sound — HFD1: with her face marks drawn on it for "Depth map + face"; with either depth map, a scene
// description by Gemini 3.8 Flash, skipped when it can't run) or the clip itself → the prompt (Alibaba's wording + her
// description) → ONE HappyWan
// Reference-to-video call with her pictures and that video. The video is the run's output, a Studio try like any
// model's. The free steps run on this task's machine (MediaPipe + OpenCV, OF1: DWPose on onnxruntime: medium-1x, ≈ 3.5 min
// for a 10 s skeleton on its one CPU). Steps not taken are skipped.
// HFD4: her 360° videos go after the driver (@Video2 …) and the prompt is the video one (lib/happywan/model.ts).
// HFD7: the 3D previs — Wan 3.0 Reference-to-video at 480p on Atlas (the clip as @Video1, no sound) → fitted to the clip
// with its sound → the scene description → HappyWan with the clay as @Video1.
// OF1: before the prompt, Gemini 3.8 Flash reads her pictures (her bust / body places, the pictures added to her list, the
// outfits without words) — her body graded, the added pictures sorted, the outfits worded; the prompt follows its read.
// OF3: the props go to the read too (what each replaces in the frame) and into the PROPS line; the bar's Notes into NOTES.
// MP1: the video call is HappyWan or HappyWan Prime, as the press picked (the same body).
import { isOwnStorageUrl } from "@/lib/media";
import {
  HW_CLAY_MODEL, HW_GROW_PX, HW_MODEL, HW_SAM, HW_SCENE_ASK, HW_SCENE_MODEL, HW_SCENE_SYSTEM, HW_SLUG, HW_SORT_FORMAT, HW_SORT_MODEL, HW_SORT_SYSTEM, HW_STEP, HW_VERSION, HW_CLIP_MIN_S, HW_FPS_MAX, HW_REEL_MAX_S,
  hwClayPrompt, hwClaySecondsOf, hwControlOf, hwFillScene, hwHasScene, hwImagesOf, hwIsDepth, hwMaxSecondsOf, hwPrompt, hwReadAsk, hwSortList, hwSortPics, hwSortedOf, readHwAsk,
  type HwGrey, type HwOutfit, type HwProp, type HwRefs, type HwSorted, type HwVideo,
} from "@/lib/happywan/model";
import type { Recipe } from "./runtime";

const str = (v: unknown) => (typeof v === "string" ? v : "");

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** the prompt step: the pictures in order (@Image1 …) and HappyWan's prompt for them (OF1: with Gemini's read). Pure. */
export function hwPromptOf(i: { refs?: unknown; extras?: unknown; outfits?: unknown; props?: unknown; videos?: unknown; sorted?: unknown; grey?: unknown; description?: unknown; control?: unknown; scene?: unknown; notes?: unknown; prompt?: unknown }): { prompt: string; images: string[] } {
  const refs = (i.refs ?? {}) as HwRefs;
  const extras = Array.isArray(i.extras) ? i.extras.filter((u): u is string => typeof u === "string" && !!u) : [];
  // OF1: the outfits as the press read them ({ url, words }); Gemini's read (HwSorted) and the grey places, else none
  const seen = new Set<string>();
  const outfits = (Array.isArray(i.outfits) ? i.outfits : []).filter(
    (o): o is HwOutfit => isObj(o) && typeof o.url === "string" && !!o.url && typeof o.words === "string" && !seen.has(o.url) && !!seen.add(o.url),
  );
  // OF3: the props the same way (a picture already sent is not sent twice)
  const props = (Array.isArray(i.props) ? i.props : []).filter(
    (o): o is HwProp => isObj(o) && typeof o.url === "string" && !!o.url && typeof o.words === "string" && !seen.has(o.url) && !!seen.add(o.url),
  );
  const sorted = isObj(i.sorted) && isObj(i.sorted.her) && isObj(i.sorted.outfits) ? (i.sorted as HwSorted) : null;
  const grey = isObj(i.grey) ? ({ bust: i.grey.bust === true, body: i.grey.body === true } satisfies HwGrey) : null;
  // HFD4: her videos as the press read them ({ url, role }); anything else left out
  const videos = (Array.isArray(i.videos) ? i.videos : []).filter(
    (v): v is HwVideo => !!v && typeof v === "object" && typeof (v as HwVideo).url === "string" && ["face", "body", "her"].includes((v as HwVideo).role),
  );
  const control = hwControlOf(i.control);
  const scene = hwHasScene(control) ? str(i.scene) : "";
  // HFD2: the bar's own prompt as typed (the scene written in where it says {scene}), else the engine's
  const own = str(i.prompt).trim();
  return {
    prompt: own ? hwFillScene(own, scene) : hwPrompt({ refs, extras, outfits, props, videos, sorted, grey, description: str(i.description), control, scene, notes: str(i.notes) }),
    images: hwImagesOf(refs, extras, outfits, props).map((x) => x.url),
  };
}

export const happywan: Recipe = {
  slug: HW_SLUG,
  name: "Motion control",
  settings: { model: HW_MODEL, mask: HW_SAM, clipSeconds: HW_REEL_MAX_S, fps: HW_FPS_MAX, growPx: HW_GROW_PX },
  outline: { slug: HW_SLUG, version: HW_VERSION },
  finals: [HW_STEP.video],
  machine: "medium-1x",
  async run({ input, node, code, skip, outline }) {
    // HFD1: a run started before the face marks / scene steps were added has no rows for them — skip only what it has
    const skipOwn = async (key: string) => { if (outline.steps.some((s) => s.key === key)) await skip(key); };
    const raw: Record<string, unknown> = {};
    for (const k of ["reel", "face", "angle", "expressions", "bust", "body", "outfit", "outfits", "props", "grey", "sort", "extras", "videos", "prompt", "description", "notes", "outfitWords", "samPrompt", "resolution", "model", "control", "scene", "params"]) raw[k] = input(k);
    const ask = readHwAsk(raw, isOwnStorageUrl);
    if ("error" in ask) throw new Error(ask.error);
    const characterId = input("characterId") ?? null;

    const clip = await node(HW_STEP.clip, { op: "trim", video: ask.reel, seconds: hwMaxSecondsOf(ask.control), fps: HW_FPS_MAX });
    const clipUrl = str(clip.url);
    const seconds = typeof clip.cut === "number" ? clip.cut : 0;
    if (!clipUrl) throw new Error("The reel could not be cut.");
    if (seconds < HW_CLIP_MIN_S) throw new Error(`The reel is shorter than ${HW_CLIP_MIN_S} s; HappyWan needs at least ${HW_CLIP_MIN_S} s of movement.`);

    // what HappyWan watches as @Video1
    let driverUrl = clipUrl;
    if (ask.control === "skeleton") {
      const pts = await node(HW_STEP.points, { op: "points", video: clipUrl });
      const points = Array.isArray(pts.points) ? pts.points : [];
      // her words, and her points when the pose found her (round 3: both; a box gave SAM an empty mask)
      const mask = await node(HW_STEP.mask, { model: HW_SAM, video: clipUrl, prompt: ask.samPrompt, ...(points.length ? { point_prompts: points } : {}), apply_mask: false, characterId });
      const maskUrl = str(mask.video) || str(mask.url);
      if (!maskUrl) throw new Error("SAM 3 gave no mask.");
      const driver = await node(HW_STEP.driver, { op: "driver", video: clipUrl, mask: maskUrl, grow: HW_GROW_PX });
      driverUrl = str(driver.url);
      if (!driverUrl) throw new Error("The driver video was not made.");
    } else for (const k of [HW_STEP.points, HW_STEP.mask, HW_STEP.driver]) await skip(k);
    let scene = "";
    if (hwIsDepth(ask.control)) {
      const depth = await node(HW_STEP.depth, { video: clipUrl });
      const depthUrl = str(depth.url) || str(depth.video);
      if (!depthUrl) throw new Error("The depth map was not made.");
      // the depth test's: the clip's own size, 30 fps, the clip's sound
      const fit = await node(HW_STEP.fit, { op: "fit", video: depthUrl, like: clipUrl });
      driverUrl = str(fit.url);
      if (!driverUrl) throw new Error("The depth map could not be fitted to the clip.");
      if (ask.control === "depthFace") {
        // HFD1: her face marks from the clip, drawn on the fitted depth map (no face on a frame = plain depth there)
        const marks = await node(HW_STEP.marks, { op: "face", video: driverUrl, like: clipUrl });
        driverUrl = str(marks.url);
        if (!driverUrl) throw new Error("Her face marks were not drawn.");
      } else await skipOwn(HW_STEP.marks);
    } else for (const k of [HW_STEP.depth, HW_STEP.fit, HW_STEP.marks]) await skipOwn(k);
    if (ask.control === "clay") {
      // HFD7: the 3D previs on the account's key (Wan 3.0, 480p, the clip's seconds, no sound made), then the clip's
      // size, 30 fps and its sound
      const clay = await node(HW_STEP.clay, {
        model: HW_CLAY_MODEL, prompt: hwClayPrompt(seconds), refers: [{ url: clipUrl, type: "video" }],
        resolution: "480p", duration: hwClaySecondsOf(seconds), ratio: "adaptive", audio: false, characterId,
      });
      const clayUrl = str(clay.url) || str(clay.video);
      if (!clayUrl) throw new Error("The 3D previs was not made.");
      const fit = await node(HW_STEP.clayFit, { op: "fit", video: clayUrl, like: clipUrl });
      driverUrl = str(fit.url);
      if (!driverUrl) throw new Error("The 3D previs could not be fitted to the clip.");
    } else for (const k of [HW_STEP.clay, HW_STEP.clayFit]) await skipOwn(k);
    // HFD1: what the depth map (HFD7: or the clay) can't carry — the place, its colours, the light; its outline skips it
    // on a failure → {}
    if (hwHasScene(ask.control) && ask.scene) {
      const sc = await node(HW_STEP.scene, { model: HW_SCENE_MODEL, system: HW_SCENE_SYSTEM, user: HW_SCENE_ASK, video: clipUrl, maxSeconds: HW_REEL_MAX_S, max_tokens: 2000 });
      scene = str(sc.text);
    } else await skipOwn(HW_STEP.scene);
    // OF1: Gemini reads her pictures (her own prompt typed into the API skips it: nothing would read its answer); a failure
    // or a refusal skips it → {} → no read
    let sorted: HwSorted | null = null;
    if (ask.sort && !ask.prompt) {
      // the owner 12-14 04:29Z: one frame from the middle of the clip, so the outfit's words fit what is in view (context
      // only: the reader is told the woman in it is not her); a run outlined before it, or a failed frame, reads without
      const hasFrame = outline.steps.some((s) => s.key === HW_STEP.frame);
      const shot = hasFrame ? await node(HW_STEP.frame, { op: "frame", video: clipUrl, at: Math.max(0, seconds / 2) }) : null;
      const pics = hwSortPics(ask.refs, ask.extras, ask.outfits, str(shot?.url) || null, ask.props);
      // OF8 (the owner 12-14 07:41Z "yes looks good lets do this"): the reader also sees the scene and the prompt as built
      // before its read, and may add a few reel-specific sentences (hwAddTo appends them; no word of the prompt changes)
      const draft = hwPrompt({ refs: ask.refs, extras: ask.extras, outfits: ask.outfits, props: ask.props, videos: ask.videos, grey: ask.grey, description: ask.description, control: ask.control, scene, notes: ask.notes });
      const user = hwReadAsk(pics, { images: hwImagesOf(ask.refs, ask.extras, ask.outfits, ask.props), scene, draft });
      const read = await node(HW_STEP.sort, { model: HW_SORT_MODEL, system: HW_SORT_SYSTEM, user, images: hwSortList(pics), response_format: HW_SORT_FORMAT, temperature: 0, max_tokens: 4000 });
      sorted = read.json ? hwSortedOf(read.json, pics) : null;
    } else for (const k of [HW_STEP.frame, HW_STEP.sort]) await skipOwn(k);

    const p = await code(HW_STEP.prompt, hwPromptOf, { refs: ask.refs, extras: ask.extras, outfits: ask.outfits, props: ask.props, videos: ask.videos, sorted, grey: ask.grey, description: ask.description, control: ask.control, scene, notes: ask.notes, prompt: ask.prompt });
    const out = await node(HW_STEP.video, {
      ...ask.params,
      // MP1: HappyWan or HappyWan Prime (the same body; a press from before MP1 = HappyWan)
      model: ask.model,
      prompt: p.prompt,
      reference_images: p.images,
      // HFD4: her videos after the driver (@Video2 …)
      reference_videos: [driverUrl, ...ask.videos.map((v) => v.url)],
      duration: seconds,
      resolution: ask.resolution,
      characterId,
    });
    return { video: out.video ?? out.url ?? null };
  },
};

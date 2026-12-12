// HW1 (2026-12-12, docs/changes/2026-12-12-happywan-swap-hw1.md): the HappyWan swap engine of the Video Studio — PURE,
// client-safe (scripts/happywan-golden.mts). The owner's round-3 recipe ("the happy one method", tested 12-12 in the
// thread "Test HappyWan on trending videos", files /mnt/project-files/happywan-test/round3/ + scripts/), as one run of
// the system workflow "HappyWan swap" (its recipe src/lib/recipes/happywan.ts):
//   clip     the reel's first whole seconds, at most 10 s and 30 fps (SAM 3 video tracks only the first 300 frames)
//   points   MediaPipe pose on its first frame → SAM 3's click points on her (free, the worker: lib/happywan/driver.py)
//   mask     SAM 3 video segmentation of her (Atlas, white = her)
//   driver   her area darkened (the mask grown ~10 px, a soft edge — the owner: 25 px made her bigger, no black box)
//            with her pose skeleton drawn inside, over the real room; the clip's sound kept (free, the worker)
//   prompt   Alibaba's own wording (use the pictures for her look and body, 视频1 only for the movement and the camera,
//            never the person in it; no "replace"), byte for byte round 3's, + her description (HW1: "her description …
//            added to the prompt naturally")
//   video    ONE HappyWan Reference-to-video call: her pictures (face, a second angle, expressions, grey bust, grey body)
//            + the outfit as 图1…, the driver as 视频1, as long as the clip; the rest of its settings from its Atlas schema
// A try like any engine's (the owner, 12-12: "you're just adding an engine"): Output, sessions, Lightbox and Save are the
// Studio's own.
import type { WorkflowDefinition } from "@/lib/workflows/types";

export const HW_SLUG = "happywan-swap";
export const HW_VERSION = 1;
export const HW_MODEL = "alibaba/happywan/reference-to-video";
export const HW_SAM = "meta/sam-3/video-segmentation";
/** SAM 3 video tracks the first 300 frames: the clip is at most 10 whole seconds at 30 fps */
export const HW_CLIP_MAX_S = 10;
export const HW_FPS_MAX = 30;
/** HappyWan's shortest reference video and output (its schema: 2–45 s) */
export const HW_CLIP_MIN_S = 2;
/** how far her area is grown around SAM's mask, px (the owner, 12-12 14:01Z: "only ~10 px" and a faded edge) */
export const HW_GROW_PX = 10;
/** SAM 3 video's price: $0.0055 for every 16 frames, rounded up (its Atlas readme, 12-12) */
export const HW_SAM_USD_PER_16_FRAMES = 0.0055;
/** what a new press starts at (round 3: 480p, 9:16); every other setting is HappyWan's schema default */
export const HW_STARTS = { resolution: "480p", aspect_ratio: "9:16" } as const;
/** HappyWan's fields the engine fills itself (never a setting row, never taken from the bar's settings) */
export const HW_OWN_FIELDS: readonly string[] = ["prompt", "reference_images", "reference_videos", "reference_audios", "duration", "model"];

export const HW_STEP = { clip: "clip", points: "points", mask: "mask", driver: "driver", prompt: "prompt", video: "video" } as const;
export const HW_DESCRIPTION_MAX = 1500;
export const HW_OUTFIT_WORDS_MAX = 300;

// ── her pictures, in the order HappyWan gets them (图1 …) ───────────────────────────────────────────────────────────
export type HwRefKey = "face" | "angle" | "expressions" | "bust" | "body" | "outfit";
export const HW_REF_KEYS: readonly HwRefKey[] = ["face", "angle", "expressions", "bust", "body", "outfit"];
export const HW_REF_NAMES: Readonly<Record<HwRefKey, string>> = {
  face: "Face",
  angle: "Angle",
  expressions: "Expression",
  bust: "Bust, grey",
  body: "Body, grey",
  outfit: "Outfit",
};
/** a press goes without these (round 3 always had them, the prompt is written for what is there) */
export const HW_OPTIONAL: readonly HwRefKey[] = ["angle", "expressions"];
export type HwRefs = Record<HwRefKey, string | null>;

/** the pictures sent, in order, each with its token (图1 …). Pure. */
export function hwImagesOf(refs: HwRefs): { key: HwRefKey; url: string; token: string }[] {
  return HW_REF_KEYS.filter((k) => !!refs[k]).map((k, i) => ({ key: k, url: refs[k]!, token: `图${i + 1}` }));
}

// ── the prompt (round 3's, /mnt/project-files/happywan-test/scripts/r3run.py prompt(), the generic body) ──────────────
const and = (xs: readonly string[]): string => (xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const oneLine = (s: string, max: number): string => s.replace(/\s+/g, " ").trim().slice(0, max).trim();
const sentence = (s: string): string => (!s || /[.!?]$/.test(s) ? s : `${s}.`);
/** a Library outfit's words: its description up to " · " (the vibe after it is not the clothes — round 3's split). Pure. */
export const outfitWordsOf = (label: string | null | undefined): string => oneLine((label ?? "").split(" · ")[0] ?? "", HW_OUTFIT_WORDS_MAX).replace(/[.;,:]+$/, "");

/** HappyWan's prompt for the pictures sent, her description (her page's "Her description"; "" = none) and the outfit's
 *  words ("" = none). With all six pictures and no description it is round 3's prompt byte for byte. Pure. */
export function hwPrompt(o: { refs: HwRefs; description?: string | null; outfitWords?: string | null }): string {
  const imgs = hwImagesOf(o.refs);
  const tok = (keys: readonly HwRefKey[]) => imgs.filter((i) => keys.includes(i.key)).map((i) => i.token);
  const face = tok(["face", "angle", "expressions"]);
  const body = tok(["bust", "body"]);
  const outfit = tok(["outfit"])[0] ?? "";
  const description = sentence(oneLine(o.description ?? "", HW_DESCRIPTION_MAX));
  const words = outfitWordsOf(o.outfitWords);
  return [
    `Create a new video. Use ${and(face)} for her face and identity, ${and(body)} for her body shape, and ${outfit} for her outfit. Use 视频1 only for the movement and the camera; do not reference the person in the video. In 视频1 she is marked by a dark area with a coloured pose skeleton inside it (body and arms as coloured lines, hands as small coloured lines, her face as thin white lines for the eyes, brows, nose and lips): she is where that dark area is, and the size and outline of the dark area say nothing about her body. The dark area and the skeleton lines never appear in the video.`,
    `FACE: she is the exact same person as in ${and(face)} in every frame, from every angle, in every expression. Her expressions, gaze, blinks and mouth movements follow the white face lines in 视频1 at the same moments. In every frame her hair is exactly as in ${face[0]}: the same colour, length and style.`,
    // HW1: her description, between her face and her body — the pictures stay the reference, the words fill in
    ...(description ? [`HER LOOK: ${description}`] : []),
    `BODY (most important): her body is exactly the body in ${and(body)}, 1 to 1, in every frame, NOT the body of the woman in 视频1: her bust, waist, hips, thighs and butt have the same size and proportions as in ${and(body)}. The clothes never make her smaller or flatter. The grey clothes in ${and(body)} are never worn and never appear; the white circle in ${body[body.length - 1]} only hides a face. Her bust moves naturally with her movements.`,
    `OUTFIT: she wears exactly the outfit in ${outfit} in every frame${words ? `: ${words}` : ""}, fitted to HER body from ${and(body)}, complete from every angle. Nothing of the clothes of the woman in 视频1 remains. She has no tattoos.`,
    "MOVEMENT: follow the skeleton in 视频1 frame by frame from its first frame to its last: the same pose, head turns, hand gestures, steps and lip-sync at the same moments, the same camera framing, distance and handheld moves. One continuous shot, no cuts. The video ends when 视频1 ends.",
    "SETTING: the place, light and sound of 视频1 around her.",
    "No captions, text, logos or writing anywhere. She is an adult woman in her early twenties. A real phone video.",
  ].join("\n");
}

// ── the clip and the price ───────────────────────────────────────────────────────────────────────────────────────
/** the whole seconds of the reel the clip keeps (≤ 10); null = too short for HappyWan or not known. Pure. */
export function clipSecondsOf(reelSeconds: number | null | undefined): number | null {
  if (typeof reelSeconds !== "number" || !Number.isFinite(reelSeconds)) return null;
  const n = Math.min(HW_CLIP_MAX_S, Math.floor(reelSeconds + 1e-6));
  return n >= HW_CLIP_MIN_S ? n : null;
}
/** SAM 3's price for a clip of `seconds` (at the 30 fps the clip is capped at). Pure. */
export const samUsdOf = (seconds: number): number => Math.ceil((seconds * HW_FPS_MAX) / 16) * HW_SAM_USD_PER_16_FRAMES;
/** a press's price: HappyWan bills the driver's seconds as well as the video's (both = the clip), at the output rate
 *  (`outUsd` = the catalog's / the quote's price of the output alone), + SAM 3. Pure. */
export const hwUsdOf = (seconds: number, outUsd: number): number => Math.round((outUsd * 2 + samUsdOf(seconds)) * 10000) / 10000;
/** HappyWan Reference-to-video at 480p on Atlas, a second of video (the catalog, 12-12: $0.045, -10 %) — the Engine
 *  menu's chip; a press reads the real quote on the account's key */
export const HW_480_USD_PER_S = 0.045;
/** the Engine menu row's chip and hover: a full 10 s reel at 480p, per second and in all (computed, never typed). Pure. */
export function hwMenuPrice(fmt: (usd: number) => string): { chip: string; tip: string; full: number } {
  const full = hwUsdOf(HW_CLIP_MAX_S, HW_480_USD_PER_S * HW_CLIP_MAX_S);
  return {
    chip: `480p ≈ ${fmt(full / HW_CLIP_MAX_S)}/s`,
    tip: `A ${HW_CLIP_MAX_S} s reel at 480p ≈ ${fmt(full)}: HappyWan ${fmt(HW_480_USD_PER_S)}/s for the video and again for the driver it watches, + SAM 3 ${fmt(samUsdOf(HW_CLIP_MAX_S))}. The skeleton is free.`,
    full,
  };
}

// ── the press, read on the worker (it trusts nothing it is handed) ─────────────────────────────────────────────────
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const s = (v: unknown): string => (typeof v === "string" ? v.trim() : "");
export type HwAsk = {
  reel: string;
  refs: HwRefs;
  description: string;
  outfitWords: string;
  samPrompt: string;
  resolution: string;
  /** HappyWan's other settings (its schema's), never one of the engine's own fields */
  params: Obj;
};
export function readHwAsk(raw: Obj, isOwnUrl: (u: unknown) => boolean): HwAsk | { error: string } {
  const reel = s(raw.reel);
  if (!reel || !isOwnUrl(reel)) return { error: "The reel must be one of your own files." };
  const refs = {} as HwRefs;
  for (const k of HW_REF_KEYS) {
    const u = s(raw[k]);
    if (u && !isOwnUrl(u)) return { error: `Her ${HW_REF_NAMES[k].toLowerCase()} picture must be one of your own files.` };
    refs[k] = u || null;
  }
  const missing = HW_REF_KEYS.filter((k) => !HW_OPTIONAL.includes(k) && !refs[k]);
  if (missing.length) return { error: `Add her ${missing.map((k) => HW_REF_NAMES[k].toLowerCase()).join(", ")} picture.` };
  const params: Obj = {};
  if (isObj(raw.params)) for (const [k, v] of Object.entries(raw.params)) if (!HW_OWN_FIELDS.includes(k) && k !== "resolution" && v !== null && v !== undefined && v !== "") params[k] = v;
  return {
    reel,
    refs,
    description: oneLine(s(raw.description), HW_DESCRIPTION_MAX),
    outfitWords: outfitWordsOf(s(raw.outfitWords)),
    samPrompt: s(raw.samPrompt).slice(0, 200) || "woman",
    resolution: s(raw.resolution) || HW_STARTS.resolution,
    params,
  };
}

// ── the system workflow ──────────────────────────────────────────────────────────────────────────────────────────
const RETRY = { on: "transient", times: 1 } as const;
const pic = (key: HwRefKey, required: boolean) => ({ key, type: "image" as const, widget: "upload" as const, label: HW_REF_NAMES[key], required });
export const hwDefinition: WorkflowDefinition = {
  name: "HappyWan swap",
  slug: HW_SLUG,
  version: HW_VERSION,
  description: "A reel and her pictures → her, moving like the reel: the reel's first 10 s, SAM 3's mask of the person, her area darkened with her pose skeleton drawn in over the real room (the driver), then one HappyWan Reference-to-video call with her face, a second angle, expressions, grey bust, grey body and the outfit, the driver as 视频1, and Alibaba's motion-only wording with her description.",
  inputs: [
    { key: "reel", type: "video", widget: "clip", label: "The reel", required: true, note: "its first 10 s at most (SAM 3 tracks 300 frames)" },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: false },
    pic("face", true),
    pic("angle", false),
    pic("expressions", false),
    pic("bust", true),
    pic("body", true),
    pic("outfit", true),
    { key: "outfitWords", type: "text", widget: "text", label: "The outfit, in words", required: false, maxLength: HW_OUTFIT_WORDS_MAX, note: "its Library description" },
    { key: "description", type: "text", widget: "textarea", label: "Her description", required: false, maxLength: HW_DESCRIPTION_MAX, note: "her page's description, as it was at the press" },
    { key: "samPrompt", type: "text", widget: "text", label: "What SAM 3 tracks", required: false, maxLength: 200, note: "none = woman" },
    { key: "resolution", type: "text", widget: "text", label: "Resolution", required: false, maxLength: 40, note: "HappyWan's (480p by default)" },
    { key: "params", type: "json", widget: "json", label: "HappyWan's other settings", required: false, note: "its Atlas schema's, as the bar set them" },
  ],
  steps: [
    { key: HW_STEP.clip, kind: "media", title: "The reel's first 10 s", with: { op: "trim", video: "$inputs.reel", seconds: HW_CLIP_MAX_S, fps: HW_FPS_MAX }, retry: RETRY },
    { key: HW_STEP.points, kind: "media", title: "Her points on the first frame", with: { op: "points", video: `$steps.${HW_STEP.clip}.outputs.url` }, retry: RETRY, timeoutS: 300 },
    { key: HW_STEP.mask, kind: "model", title: "SAM 3 · her mask", with: { model: HW_SAM, video: `$steps.${HW_STEP.clip}.outputs.url`, apply_mask: false }, retry: RETRY, timeoutS: 1800 },
    { key: HW_STEP.driver, kind: "media", title: "The driver: her skeleton over the room", with: { op: "driver", video: `$steps.${HW_STEP.clip}.outputs.url`, mask: `$steps.${HW_STEP.mask}.outputs.url`, grow: HW_GROW_PX }, retry: RETRY, timeoutS: 900 },
    {
      key: HW_STEP.prompt, kind: "script", title: "The prompt",
      with: {
        code: "// runs in src/lib/recipes/happywan.ts (lib/happywan/model.ts hwPrompt)",
        ports: {
          inputs: ["refs", "description", "outfitWords"].map((k) => ({ key: k, type: "any", optional: true })),
          outputs: ["prompt", "images"].map((k) => ({ key: k, type: "any" })),
        },
      },
    },
    {
      key: HW_STEP.video, kind: "model", title: "HappyWan Reference-to-video",
      // the estimate: the resolution asked, at the longest clip — billed twice (the driver's seconds and the video's)
      with: { model: HW_MODEL, resolution: "$inputs.resolution", budget: { duration: HW_CLIP_MAX_S * 2 } },
      retry: RETRY, timeoutS: 5400,
    },
  ],
  outputs: [{ key: "video", from: `$steps.${HW_STEP.video}.outputs.video` }],
};

// Recipe · Character swap · video (CSW4, 2026-12-01) — the Video Studio's custom engine: a reel and her pictures → her in
// the reel. The reel recipe's pieces (src/lib/recipes/reel.ts) in the handoff's order (section 5): Neon picks the keyframe
// (NEON_SCENE, sceneCheck) → the picture swap on that frame (Depth Anything V2, Neon's paragraph with her look, Seedream
// 5.5 Edit with [depth map, face, bust, body] and the swap prompt — src/lib/recipes/characterSwap.ts's parts) → the
// cut-out (Bria RMBG 2.0, or Midjourney V8.2) → [the gate: with "Stop at the swap to check" the run is made with
// stop_after = "cutout" and continued by Make the video] → Neon's motion script from the reel (NEON_MOTION, motionCheck)
// → Wan 3.0 Prime with [cut-out, face, expressions, the clip] and the video prompt, at the quality asked, as long as the
// clip. The captions are blurred as the reel recipe does. The words are src/lib/reels/prompts.ts, unchanged; the outline
// is src/lib/characterSwap/videoDefinition.ts.
// A changed step is a new run given what it reuses (`scene`, `keyframe`, `depth`, `paragraph`, `prompt`, `swap`, `cutout`,
// `motion`): the steps they stand for are skipped and nothing already paid runs twice.
// KP1 (2026-12-02, the owner: the keyframe is picked by hand by default; Neon picks it only when asked): `keyframeAt`
// alone = the time picked by hand — the frame is taken there and Neon's read only says where the captions are (its
// verdict is not checked: the person chose); `sceneAnswer` = Neon's read of the reel given back (a try whose Neon pick
// was refused, picked by hand after): the scene call is skipped, so it is not paid twice.
// VM1 (2026-12-02, version 2): the swap on the keyframe is the Image Studio's Character swap step for step — both maps are
// made (the depth map; SAM 3's mask and the room-only map), Neon gets the match's template (neonFields: Body match adds
// her bust and body), the swap prompt is the match's (promptOf with `match`), Seedream gets the match's map. One swap,
// one video: the other map is there to pick on the try. A version-1 run keeps the reel's words and its one depth map.
import { NEON_MOTION, NEON_SCENE, neonDescribe, readLook, videoPrompt } from "@/lib/reels/prompts";
import {
  SWAP_VIDEO_CUTOUTS, SWAP_VIDEO_GATE, SWAP_VIDEO_MAX_SECONDS, SWAP_VIDEO_NEON, SWAP_VIDEO_SIZE, SWAP_VIDEO_SLUG, SWAP_VIDEO_VERSION, SWAP_VIDEO_VIDEO, VIDEO_MATCH_DEFAULT, isCutoutKey,
} from "@/lib/characterSwap/videoDefinition";
import { SWAP_DEPTH, SWAP_MODEL, SWAP_SAM } from "@/lib/characterSwap/definition";
import { NEON_VIDEO_OFF } from "@/lib/reels/definition";
import { neonFields, readVideoMatch, samFields } from "@/lib/characterSwap/templates";
import { paragraphOf, promptOf, swapCheck } from "./characterSwap";
import { motionCheck, sceneCheck } from "./reel";
import type { Obj } from "./fields";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = {
  neon: SWAP_VIDEO_NEON,
  depthModel: SWAP_DEPTH,
  maskModel: SWAP_SAM,
  swapModel: SWAP_MODEL,
  swapSize: SWAP_VIDEO_SIZE,
  cutoutModels: { bria: SWAP_VIDEO_CUTOUTS.bria.id, midjourney: SWAP_VIDEO_CUTOUTS.midjourney.id },
  videoModel: SWAP_VIDEO_VIDEO,
  maxSeconds: SWAP_VIDEO_MAX_SECONDS,
  neonMaxSeconds: SWAP_VIDEO_MAX_SECONDS + 1,
  gate: SWAP_VIDEO_GATE,
} as const;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);

/** the reel's read given back (a changed step's new run): { t, clipSeconds, box, why, clip } — the clip is the reel as Neon
 *  and Wan get it (captions blurred); null = not given or not whole. Pure. */
export function givenScene(v: unknown): { t: number; clipSeconds: number; box: unknown; why: string; clip: string } | null {
  if (!isObj(v)) return null;
  const t = num(v.t);
  const clipSeconds = num(v.clipSeconds);
  const clip = str(v.clip);
  if (t === null || clipSeconds === null || !clip) return null;
  return { t, clipSeconds: Math.max(2, Math.min(SWAP_VIDEO_MAX_SECONDS, Math.round(clipSeconds))), box: v.box ?? null, why: str(v.why), clip };
}

/** KP3: Wan's inputs given back — [{ url, type }] with a URL each, at most 9; null = not given (or none usable). Pure. */
export function wanRefsOf(v: unknown): { url: string; type: "image" | "video" }[] | null {
  if (!Array.isArray(v)) return null;
  const list = v.filter(isObj).map((x) => ({ url: str(x.url), type: x.type === "video" ? ("video" as const) : ("image" as const) })).filter((x) => /^https?:\/\//.test(x.url)).slice(0, 9);
  return list.length ? list : null;
}

/** the cut-out model asked ("bria" · "midjourney"), Bria when none. Pure. */
export const cutoutModelOf = (v: unknown): string => SWAP_VIDEO_CUTOUTS[isCutoutKey(v) ? v : "bria"].id;

export const characterSwapVideo: Recipe = {
  slug: SWAP_VIDEO_SLUG,
  name: "Character swap · video",
  settings: SETTINGS,
  outline: { slug: SWAP_VIDEO_SLUG, version: SWAP_VIDEO_VERSION },
  finals: ["video"],
  // its ffmpeg steps re-encode the whole reel, as the reel recipe's do: 1 GB (RL1b)
  machine: "small-2x",
  // PR1: off while Neon may not watch reels (src/lib/reels/definition.ts)
  off: () => NEON_VIDEO_OFF,
  async run({ input, node, code, map, skip, outline }) {
    const look = readLook(input("look"));
    // VM1: version 2 makes both maps and runs the picture swap's templates; version 1 (no mask / room step) the reel's words
    const v2 = outline.steps.some((s) => s.key === "mask") && outline.steps.some((s) => s.key === "room");
    const match = readVideoMatch(input("match"), VIDEO_MATCH_DEFAULT);
    const bodyRefs = strs(input("bodyRefs"));
    const characterId = input("characterId") ?? null;
    const reel = input("reel");
    const face = input("face");
    const picked = num(input("keyframeAt"));
    const given = {
      scene: givenScene(input("scene")),
      sceneAnswer: str(input("sceneAnswer")).trim(),
      keyframe: str(input("keyframe")),
      depth: str(input("depth")),
      mask: str(input("mask")),
      room: str(input("room")),
      paragraph: str(input("paragraph")).trim(),
      prompt: str(input("prompt")).trim(),
      swap: str(input("swap")),
      cutout: str(input("cutout")),
      motion: str(input("motion")).trim(),
      videoPrompt: str(input("videoPrompt")).trim(),
      wanRefs: wanRefsOf(input("wanRefs")),
    };

    // ── the reel's read: Neon picks the keyframe, says where the captions are; the captions blurred ──
    let sc: Obj | null = null;
    let trimUrl = "";
    if (given.scene) for (const k of ["trim", "scene", "sceneCheck"]) await skip(k);
    else {
      const trim = await node("trim", { op: "trim", video: reel, seconds: SETTINGS.maxSeconds });
      let answer = given.sceneAnswer;
      // SK1 (12-02, the owner: "i manually pick, there should never be another neon call there"): a keyframe picked by
      // hand = no Neon call on the reel at all (sceneCheck only takes the time; no caption box without Neon's read)
      if (answer || picked !== null) await skip("scene");
      else {
        const scene = await node("scene", {
          model: SETTINGS.neon, parts: [{ text: NEON_SCENE }, { file: trim.url, kind: "video" }], reasoning: true, maxSeconds: SETTINGS.neonMaxSeconds,
        });
        answer = str(scene.text);
      }
      sc = await code("sceneCheck", sceneCheck, { answer, width: trim.width, height: trim.height, seconds: trim.cut ?? trim.seconds, ...(picked !== null ? { picked } : {}) });
      trimUrl = str(trim.url);
    }
    const clipSeconds = given.scene?.clipSeconds ?? num(sc?.clipSeconds) ?? SETTINGS.maxSeconds;
    // the time picked by hand wins over Neon's (sceneCheck took it in) and over a reused read's — inside the clip
    const at = num(sc?.t) ?? (picked !== null ? Math.max(0, Math.min(clipSeconds - 0.1, picked)) : null) ?? given.scene?.t ?? 0;
    let keyframeUrl = given.keyframe;
    if (given.keyframe) await skip("keyframe");
    else keyframeUrl = str((await node("keyframe", { op: "frame", video: reel, at })).url);
    let clipUrl = given.scene?.clip ?? trimUrl;
    if (sc?.box) clipUrl = str((await node("clip", { op: "trim", video: reel, seconds: sc.clipSeconds, box: sc.box })).url);
    else await skip("clip");

    // ── the picture swap on that frame (the Image Studio's Character swap, one take) ──
    let swapUrl = given.swap;
    if (given.swap) {
      for (const k of ["depth", ...(v2 ? ["mask", "room"] : []), "describe", "paragraph", "swapPrompt", "swaps", "swapCheck"]) await skip(k);
    } else {
      let depthUrl = given.depth;
      if (given.depth) await skip("depth");
      else depthUrl = str((await node("depth", { model: SETTINGS.depthModel, image: keyframeUrl })).url);
      // VM1: both maps, always — the room-only map stands only with the depth map it was made from
      let roomUrl = "";
      if (v2) {
        const givenRoom = given.depth ? given.room : "";
        let maskUrl = given.mask;
        if (maskUrl || givenRoom) await skip("mask");
        else maskUrl = str((await node("mask", { model: SETTINGS.maskModel, image: keyframeUrl, ...samFields(input("samPrompt")) })).url);
        if (givenRoom) {
          await skip("room");
          roomUrl = givenRoom;
        } else roomUrl = str((await node("room", { op: "room", depth: depthUrl, mask: maskUrl })).url);
      }
      let neonText = "";
      if (given.paragraph || given.prompt) await skip("describe");
      else if (v2) neonText = str((await node("describe", neonFields(match, keyframeUrl, bodyRefs))).text);
      else {
        const described = await node("describe", {
          model: SETTINGS.neon, parts: [{ text: neonDescribe(look) }, { file: keyframeUrl, kind: "image" }], reasoning: true,
        });
        neonText = str(described.text);
      }
      const para = await code("paragraph", paragraphOf, { text: neonText, given: given.paragraph, prompt: given.prompt });
      // version 2: the match's prompt (its look is the character's, as the Image Studio's); version 1: the reel's words
      const sp = await code("swapPrompt", promptOf, { ...(v2 ? { match } : {}), look: v2 ? input("look") ?? null : look, paragraph: para.paragraph, prompt: given.prompt, takes: 1 });
      const swaps = await map<number>("swaps", sp.takes, () => ({
        model: SETTINGS.swapModel,
        reference_images: [v2 && match === "body" ? roomUrl : depthUrl, face, ...bodyRefs],
        prompt: sp.prompt,
        size: SETTINGS.swapSize,
        ...(v2 ? { output_format: "png" } : {}),
        characterId,
      }));
      const got = await code("swapCheck", swapCheck, { urls: swaps.url, errors: swaps.skippedErrors });
      swapUrl = str((got.urls as unknown[])?.find((u) => typeof u === "string" && u));
    }

    // ── the cut-out (with the box ticked, the run stops here: stop_after = "cutout") ──
    // SAM 3 (12-02, the owner's pick; the default): her mask, then the free maskcut makes the cut-out — transparent,
    // plain white under the transparency. Bria / Midjourney: their cut-out, then the room they leave in the colour of
    // the transparent pixels erased to white (12-01) — Wan reads only the colour. A run made before cleanCut existed
    // sends the cut-out as it is.
    const hasClean = outline.steps.some((s) => s.key === "cleanCut");
    const cutModel = input("cutoutModel");
    let cutoutUrl = given.cutout;
    let wanCutout = "";
    if (given.cutout) await skip("cutout");
    else if (cutModel === "sam" && hasClean) {
      const mask = str((await node("cutout", { model: cutoutModelOf(cutModel), image: swapUrl, ...samFields(input("samPrompt")) })).url);
      cutoutUrl = str((await node("cleanCut", { op: "maskcut", image: swapUrl, mask })).url);
      wanCutout = cutoutUrl;
    } else cutoutUrl = str((await node("cutout", { model: cutoutModelOf(cutModel), image: swapUrl })).url);
    if (!wanCutout) wanCutout = hasClean ? str((await node("cleanCut", { op: "clean", image: cutoutUrl })).url) || cutoutUrl : cutoutUrl;

    // ── the video: Neon's motion script from the reel, then Wan 3.0 Prime as long as the clip ──
    let motion = given.motion;
    if (given.motion || given.videoPrompt) {
      await skip("motion");
      await skip("motionCheck");
    } else {
      const m = await node("motion", {
        model: SETTINGS.neon, parts: [{ text: NEON_MOTION }, { file: clipUrl, kind: "video" }], reasoning: true, maxSeconds: SETTINGS.neonMaxSeconds,
      });
      motion = str((await code("motionCheck", motionCheck, { text: m.text })).motion);
    }
    // KP3: Wan's prompt and inputs written here (the gate "Stop before the video" pauses after this step); an edited prompt
    // or inputs given back are sent as they are
    const refers = given.wanRefs ?? [
      { url: wanCutout, type: "image" },
      { url: face, type: "image" },
      { url: str(input("expressions")), type: "image" },
      { url: clipUrl, type: "video" },
    ];
    const vp = await code(
      "videoPrompt",
      (i: { look: unknown; motion: unknown; given: unknown; refers: unknown }) => ({ prompt: str(i.given) || videoPrompt(readLook(i.look), str(i.motion)), refers: i.refers }),
      { look, motion, given: given.videoPrompt, refers },
    );
    const resolution = input("resolution") === "480p" ? "480p" : "720p";
    const video = await node("video", {
      model: SETTINGS.videoModel,
      prompt: vp.prompt,
      refers,
      resolution,
      duration: clipSeconds,
      ratio: "9:16",
      audio: true,
      characterId,
      budget: { resolution, duration: SETTINGS.maxSeconds },
    });

    return {
      video: video.video ?? video.url ?? null,
      keyframe: keyframeUrl || null,
      swap: swapUrl || null,
      cutout: cutoutUrl || null,
      clip: clipUrl || null,
      motion: motion || null,
      videoPrompt: vp.prompt ?? null,
    };
  },
};

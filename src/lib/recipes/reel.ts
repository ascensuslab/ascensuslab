// Recipe · Reel · depth swap (RL1, 2026-11-30) — the approved Aria reel recipe for any character, every step on APIs or
// the worker (nothing on anyone's computer): ffmpeg trims the reel → Neon (Gemini 4 Neon) picks the keyframe, says
// whether the reel is usable and where its captions are → ffmpeg takes the keyframe → Neon describes it with her in it
// → ffmpeg blurs the captions → Neon writes the motion script → Depth Anything V2 → Seedream 5.5, one per take → Neon
// picks the take → Bria's cut-out → Wan 3.0 Prime, as long as the clip → ffmpeg's 1×4 export. One click by default; with
// review on, the run pauses after the motion script (approve the source) and after Neon's pick (change the take). The words are src/lib/reels/prompts.ts; the outline (steps, retries,
// timeouts, inputs) is src/lib/reels/definition.ts. Every request is stored on its step, so a run says exactly
// what went in, and a new run with the same inputs makes the same video.
import { samFields } from "@/lib/characterSwap/templates";
import { NEON_MOTION, NEON_SCENE, neonDescribe, neonJudge, readLook, swapPrompt, videoPrompt } from "@/lib/reels/prompts";
import {
  NEON_VIDEO_OFF, REEL_CUTOUT, REEL_DEPTH, REEL_SAM, REEL_GATES, REEL_MAX_SECONDS, REEL_NEON, REEL_SWAP, REEL_VIDEO,
} from "@/lib/reels/definition";
import { get, type Obj } from "./fields";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = {
  /** Neon: every read of the reel (OpenRouter's Gemini 4 Neon, reasoning on = its medium effort) */
  neon: REEL_NEON,
  depthModel: REEL_DEPTH,
  swapModel: REEL_SWAP,
  /** the swap's size (9:16, Seedream's 2k preset) */
  swapSize: "1152*2048",
  cutoutModel: REEL_CUTOUT,
  videoModel: REEL_VIDEO,
  /** whole seconds of the reel, from 0 s */
  maxSeconds: REEL_MAX_SECONDS,
  /** the longest clip Neon is sent: the trim's whole seconds plus the encoder's padding (a 14 s trim measures ≈ 14.02–14.07 s) */
  neonMaxSeconds: REEL_MAX_SECONDS + 1,
  /** the caption box's padding, pixels */
  captionPad: 20,
  gates: REEL_GATES,
} as const;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);

/** Neon's scene answer → the JSON object in it (it may wrap it in text or a code fence). Pure. */
export function sceneJson(text: string): Obj | null {
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    const v = JSON.parse(text.slice(a, b + 1));
    return isObj(v) ? v : null;
  } catch {
    return null;
  }
}

/** Neon's caption areas (fractions of the frame) → one box in pixels around all of them, padded; null = none. Pure. */
export function captionBox(captions: unknown, W: number, H: number, pad: number): { x: number; y: number; w: number; h: number } | null {
  if (!Array.isArray(captions) || !W || !H) return null;
  const boxes = captions.filter(isObj).map((c) => [num(c.x0), num(c.y0), num(c.x1), num(c.y1)]).filter((b): b is number[] => b.every((x) => x !== null));
  const ok = boxes.map(([x0, y0, x1, y1]) => [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]).filter(([x0, y0, x1, y1]) => x1 - x0 > 0.01 && y1 - y0 > 0.01);
  if (!ok.length) return null;
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  const x0 = Math.max(0, Math.round(clamp(Math.min(...ok.map((b) => b[0]))) * W) - pad);
  const y0 = Math.max(0, Math.round(clamp(Math.min(...ok.map((b) => b[1]))) * H) - pad);
  const x1 = Math.min(W, Math.round(clamp(Math.max(...ok.map((b) => b[2]))) * W) + pad);
  const y1 = Math.min(H, Math.round(clamp(Math.max(...ok.map((b) => b[3]))) * H) + pad);
  return x1 - x0 >= 8 && y1 - y0 >= 8 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/** the scene check: usable, one person, her face seen — else the run ends with Neon's reason ("Left out: …").
 *  KP1 (12-02): `picked` = the keyframe's time picked by hand — the person decided, so Neon's verdict (usable, people,
 *  face) and its time are not checked; only its caption areas are read (an answer without JSON = no blur). Pure. */
export function sceneCheck(i: { answer?: unknown; width?: unknown; height?: unknown; seconds?: unknown; picked?: unknown }): Obj {
  const picked = num(i.picked);
  const sc = sceneJson(str(i.answer));
  if (!sc && picked === null) throw new Error("Left out: Neon's answer had no JSON in it.");
  const why = str(sc?.why) || (picked !== null ? "picked by hand" : "no reason given");
  if (picked === null && sc) {
    const people = num(sc.people) ?? 1;
    if (sc.usable !== true) throw new Error(`Left out: ${why}`);
    if (people > 1) throw new Error(`Left out: Neon counted ${people} people. ${why}`);
    if (sc.face === false) throw new Error(`Left out: her face is not visible at the keyframe. ${why}`);
  }
  const clipSeconds = Math.max(2, Math.min(SETTINGS.maxSeconds, Math.round(num(i.seconds) ?? SETTINGS.maxSeconds)));
  const t = Math.max(0, Math.min(clipSeconds - 0.1, picked ?? num(sc?.t) ?? 0));
  return {
    t: Math.round(t * 100) / 100,
    keep: strs(sc?.keep),
    changes: strs(sc?.changes),
    box: captionBox(sc?.captions, num(i.width) ?? 0, num(i.height) ?? 0, SETTINGS.captionPad),
    clipSeconds,
    why,
  };
}

/** the description is a real paragraph (Neon sometimes stops short) */
export function descCheck(i: { text?: unknown }): Obj {
  const d = str(i.text).trim();
  if (d.split(/\s+/).length < 60) throw new Error("Neon's description came back too short; run it again.");
  return { description: d };
}

/** the motion script is whole (the batch asked Neon again without its closing "Overall:" line) */
export function motionCheck(i: { text?: unknown }): Obj {
  const t = str(i.text).trim();
  if (!t.includes("Overall:")) throw new Error("Neon's motion script came back without its \"Overall:\" line; run it again.");
  return { motion: t };
}

/** the take in use: a person's pick, else Neon's (its number counts the takes it was sent: `sent`), else the first take
 *  that came back. Pure. */
export function pickTake(i: { pick?: unknown; urls?: unknown; judge?: unknown; sent?: unknown }): Obj {
  const urls = Array.isArray(i.urls) ? i.urls.map((u) => (typeof u === "string" && u ? u : null)) : [];
  const sent = Array.isArray(i.sent) ? i.sent.map(num) : [];
  const ok = (n: number | null): n is number => n !== null && Number.isInteger(n) && n >= 1 && !!urls[n - 1];
  const person = num(i.pick) === null ? null : Math.round(num(i.pick)!);
  const n = num(sceneJson(str(i.judge))?.take);
  const neon = n !== null && Number.isInteger(n) && n >= 1 ? (sent[n - 1] ?? null) : null;
  const take = ok(person) ? person : ok(neon) ? neon : urls.findIndex((u) => u !== null) + 1;
  if (take < 1) throw new Error("Every swap take failed; there is nothing to animate.");
  return { url: urls[take - 1], take, by: ok(person) ? "you" : ok(neon) ? "neon" : "first" };
}

export const reel: Recipe = {
  slug: "reel",
  name: "Reel · depth swap",
  settings: SETTINGS,
  outline: { slug: "reel", version: 1 },
  finals: ["video"],
  // its ffmpeg steps re-encode the whole reel (often 1080×1920): 1 GB, not the default's 0.5 GB (RL1b)
  machine: "small-2x",
  // PR1: off while Neon may not watch reels (src/lib/reels/definition.ts)
  off: () => NEON_VIDEO_OFF,
  async run({ input, node, code, map, skip, outline }) {
    const look = readLook(input("look"));
    const characterId = input("characterId");
    const face = input("face");
    const bodyRefs = strs(input("bodyRefs"));

    // ── read the reel (free but Neon's few cents) ──
    const trim = await node("trim", { op: "trim", video: input("clip"), seconds: SETTINGS.maxSeconds });
    const scene = await node("scene", {
      model: SETTINGS.neon, parts: [{ text: NEON_SCENE }, { file: trim.url, kind: "video" }], reasoning: true, maxSeconds: SETTINGS.neonMaxSeconds,
    });
    const sc = await code("sceneCheck", sceneCheck, { answer: scene.text, width: trim.width, height: trim.height, seconds: trim.cut ?? trim.seconds });
    const keyframe = await node("keyframe", { op: "frame", video: input("clip"), at: sc.t });
    const described = await node("describe", {
      model: SETTINGS.neon, parts: [{ text: neonDescribe(look) }, { file: keyframe.url, kind: "image" }], reasoning: true,
    });
    const desc = await code("descCheck", descCheck, { text: described.text });
    let clipUrl = str(trim.url);
    if (sc.box) {
      const clip = await node("clip", { op: "trim", video: input("clip"), seconds: sc.clipSeconds, box: sc.box });
      clipUrl = str(clip.url);
    } else await skip("clip");
    // review on: the run pauses here to approve the source (stop_after = REEL_GATES.source)
    const motion = await node("motion", {
      model: SETTINGS.neon, parts: [{ text: NEON_MOTION }, { file: clipUrl, kind: "video" }], reasoning: true, maxSeconds: SETTINGS.neonMaxSeconds,
    });
    const mo = await code("motionCheck", motionCheck, { text: motion.text });

    // ── the swap: depth map + takes, Neon picks one (only the video is filed under her character: the depth map, the
    // takes and the cut-out are working files, kept on the run's steps) ──
    const depth = await node("depth", { model: SETTINGS.depthModel, image: keyframe.url });
    const takes = Math.max(1, Math.min(4, Math.round(num(input("takes")) ?? 1)));
    const sp = await code("swapPrompt", (i: { look: unknown; description: unknown; takes: unknown }) => ({
      prompt: swapPrompt(readLook(i.look), str(i.description)),
      takes: Array.from({ length: Math.max(1, Math.min(4, Math.round(num(i.takes) ?? 1))) }, (_, k) => k + 1),
    }), { look, description: desc.description, takes });
    const swaps = await map<number>("swaps", sp.takes, () => ({
      model: SETTINGS.swapModel,
      reference_images: [depth.url, face, ...bodyRefs],
      prompt: sp.prompt,
      size: SETTINGS.swapSize,
    }));
    const urls = Array.isArray(swaps.url) ? swaps.url : [];
    // the takes that came back, by their own number (a refused take is left out of what Neon sees). One take (the default
    // since RL1d) = no judge: three Neon calls a reel, the approved recipe's three.
    const sent = urls.flatMap((u, k) => (typeof u === "string" && u ? [k + 1] : []));
    // review on: the run pauses after the judge to change the take (stop_after = REEL_GATES.pick)
    let judge: Obj = {};
    if (sent.length >= 2) {
      judge = await node("judge", {
        model: SETTINGS.neon,
        parts: [
          { text: neonJudge(look, sent.length) },
          { file: keyframe.url, kind: "image" },
          { file: face, kind: "image" },
          ...sent.map((n) => ({ file: urls[n - 1], kind: "image" })),
        ],
        reasoning: true,
      });
    } else await skip("judge");

    // ── the video ──
    const picked = await code("picked", pickTake, { pick: input("pick"), urls, judge: judge.text ?? null, sent });
    // 12-02 (the owner: "make sam3 default"): SAM 3's mask of her, then the free maskcut (transparent, white under it).
    // A run whose outline still has Bria (made before): Bria, then the room it leaves under the transparency erased to
    // white (12-01); a run made before cleanCut existed sends Bria's cut-out as it is
    const cutStep = outline.steps.find((s) => s.key === "cutout");
    const viaSam = (cutStep?.with as { model?: unknown } | undefined)?.model === REEL_SAM && outline.steps.some((s) => s.key === "cleanCut");
    let wanCutout: string;
    if (viaSam) {
      const mask = str((await node("cutout", { model: REEL_SAM, image: picked.url, ...samFields(input("samPrompt")) })).url);
      wanCutout = str((await node("cleanCut", { op: "maskcut", image: picked.url, mask })).url);
    } else {
      const cutout = await node("cutout", { model: SETTINGS.cutoutModel, image: picked.url });
      wanCutout = outline.steps.some((s) => s.key === "cleanCut")
        ? str((await node("cleanCut", { op: "clean", image: cutout.url })).url) || str(cutout.url)
        : str(cutout.url);
    }
    const vp = await code("videoPrompt", (i: { look: unknown; motion: unknown }) => ({ prompt: videoPrompt(readLook(i.look), str(i.motion)) }), {
      look, motion: mo.motion,
    });
    const resolution = input("resolution") === "720p" ? "720p" : "480p";
    const video = await node("video", {
      model: SETTINGS.videoModel,
      prompt: vp.prompt,
      refers: [
        { url: wanCutout, type: "image" },
        { url: face, type: "image" },
        { url: input("expressions"), type: "image" },
        { url: clipUrl, type: "video" },
      ],
      resolution,
      duration: sc.clipSeconds,
      ratio: "9:16",
      audio: true,
      characterId,
      budget: { resolution, duration: SETTINGS.maxSeconds },
    });
    const exported = await node("export", { op: "export", clip: clipUrl, depth: depth.url, swap: picked.url, video: video.video ?? video.url });

    return {
      video: video.video ?? video.url ?? null,
      export: exported.url ?? null,
      keyframe: keyframe.url ?? null,
      swap: picked.url ?? null,
      take: picked.take ?? null,
      pickedBy: picked.by ?? null,
      clip: clipUrl,
      swapPrompt: sp.prompt ?? null,
      videoPrompt: vp.prompt ?? null,
      changes: get(sc, "changes") ?? null,
    };
  },
};

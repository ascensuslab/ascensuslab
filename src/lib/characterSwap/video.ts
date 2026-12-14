// Character swap in the Video Studio (CSW4, 2026-12-01 — the designer's handoff, sections 3, 5, 8, 9, 10): the engine's
// id, its prices, the bar's rules (the reel, Quality, "Stop at the swap to check"), the run it sends, and a try read back
// as its five steps (Keyframe · Swap · Cut-out · Motion prompt · Video), Swap's four inside it (the Image Studio's, read by
// src/lib/studio/characterSwap.ts swapTryOf), and the rule for a changed step: every later step is out of date, the black
// button runs what is out of date and says what that costs; nothing already paid runs twice. Pure: no React, no network —
// the Studio's components, the route and scripts/character-swap-video-golden.mts read it.
//
// One press = one run per try of the system workflow "Character swap · video" (videoDefinition.ts) through
// POST /api/studio/swap/video, stamped params.studio (the Studio's StudioStamp + `swapVideo`). Ticked, the run is made
// with stop_after = "cutout"; Make the video continues it. A changed step is a new run given what it reuses.

import { NEON_MOTION, readLook, neonDescribe } from "@/lib/reels/prompts";
import type { StoredLook } from "./look";
import type { StudioPic, StudioStamp } from "@/lib/studio/play";
import { pickAsset, type CharacterWithAssets } from "@/lib/characters";
import { handPrompt, herMissing, swapTryOf, usd, type HerThree, type SwapReuse, type SwapTryView } from "@/lib/studio/characterSwap";
import type { RunView, StepView, WorkflowDefinition } from "@/lib/workflows/types";
import { NEON_VIDEO_OFF, REEL_MAX_SECONDS, REEL_NEON } from "@/lib/reels/definition";
import { SWAP_VIDEO_REFUSAL } from "@/lib/studio/source";
import { DEFAULT_CUTOUT, SWAP_VIDEO_CUTOUTS, SWAP_VIDEO_GATE, SWAP_VIDEO_MAX_SECONDS, VIDEO_MATCH_DEFAULT, isCutoutKey, type CutoutKey } from "./videoDefinition";
import { MATCH_WORDS, SAM_PROMPT_MAX, readVideoMatch, samPromptOf, type SwapMatch, type VideoMatch } from "./templates";
import { studioHref } from "@/lib/studio/studioHref";

/** the engine's id in the Video Studio's draft and stamps (its "-video" ending files it in the Video Studio: studioKindOf) */
export const CHARACTER_SWAP_VIDEO = "custom:character-swap-video";
export const SWAP_VIDEO_NAME = "Character swap";
export const isCharacterSwapVideo = (id: string | null | undefined): boolean => id === CHARACTER_SWAP_VIDEO;

// ── prices (README 10): Neon ≈ $0.05 a call, Depth Anything V2 $0.002, Seedream 5.5 Edit $0.054, Bria RMBG 2.0 $0.02
// (Midjourney V8.2's cut-out $0.086, the catalog's), Wan 3.0 Prime $0.126 a second at 720p, $0.061 at 480p ──
export const VIDEO_QUALITIES = ["480p", "720p"] as const;
export type VideoQuality = (typeof VIDEO_QUALITIES)[number];
export const isVideoQuality = (v: unknown): v is VideoQuality => v === "480p" || v === "720p";
export const VIDEO_PRICES = {
  neon: 0.05,
  depth: 0.002,
  /** VM1: SAM 3's mask of the keyframe (the room-only map; made on every run) */
  sam: 0.0055,
  swap: 0.054,
  cutout: { sam: 0.0055, bria: 0.02, midjourney: 0.086 } as Record<CutoutKey, number>,
  wan: { "480p": 0.061, "720p": 0.126 } as Record<VideoQuality, number>,
} as const;
/** the reel's seconds as the run sends them: whole seconds, 2 to 14 (the reel recipe's sceneCheck). Pure. */
export const clipSecondsOf = (seconds: number): number => Math.max(2, Math.min(SWAP_VIDEO_MAX_SECONDS, Math.round(seconds)));
/** the swap of section 4 on the frame: Neon's paragraph + both maps (VM1: the depth map, SAM 3's room-only map) + Seedream (≈ $0.11) */
export const swapPartUsd = (): number => VIDEO_PRICES.neon + VIDEO_PRICES.depth + VIDEO_PRICES.sam + VIDEO_PRICES.swap;
/** Generate with the box ticked: the keyframe (Neon, only when Neon picks it — SK1: none for a hand pick) + the swap + the cut-out */
export const toSwapUsd = (cutout: CutoutKey = DEFAULT_CUTOUT, neonPicks = true): number => (neonPicks ? VIDEO_PRICES.neon : 0) + swapPartUsd() + VIDEO_PRICES.cutout[cutout];
/** the video alone: the seconds × the rate */
export const wanUsd = (seconds: number, q: VideoQuality): number => clipSecondsOf(seconds) * VIDEO_PRICES.wan[q];
/** Make the video: Neon's motion prompt + Wan */
export const makeVideoUsd = (seconds: number, q: VideoQuality): number => VIDEO_PRICES.neon + wanUsd(seconds, q);
/** Generate's price: ticked = up to the cut-out; unticked = the whole reel (null = no reel or its length not read yet). Pure. */
export function generateUsd(o: { stop: boolean; seconds: number | null; quality: VideoQuality; tries: number; cutout?: CutoutKey; neonPicks?: boolean }): number | null {
  if (o.seconds === null) return null;
  // KP3: stopped before the video = up to Wan's prompt (Neon's motion script in it); else the whole reel
  const one = toSwapUsd(o.cutout, o.neonPicks ?? true) + (o.stop ? VIDEO_PRICES.neon : makeVideoUsd(o.seconds, o.quality));
  return one * Math.max(1, o.tries);
}
/** BK1: a bulk press's price — each reel its own length, summed, × tries (null = a reel's length not read yet). Pure. */
export function bulkVideoUsd(o: { stop: boolean; seconds: readonly (number | null)[]; quality: VideoQuality; tries: number; cutout?: CutoutKey; neonPicks?: boolean }): number | null {
  if (!o.seconds.length) return null;
  let sum = 0;
  for (const s of o.seconds) {
    const one = generateUsd({ stop: o.stop, seconds: s, quality: o.quality, tries: o.tries, cutout: o.cutout, neonPicks: o.neonPicks });
    if (one === null) return null;
    sum += one;
  }
  return sum;
}
/** "0:08" · "0:00.50" (two decimals when asked). Pure. */
export function clock(s: number, decimals = false): string {
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${decimals ? r.toFixed(2).padStart(5, "0") : String(Math.floor(r)).padStart(2, "0")}`;
}

// ── the bar ──
/** VM1: `match` = which map (and meta prompt) the swap uses; both maps are made either way, one video */
export type VideoSwapSettings = { quality: VideoQuality; match: VideoMatch };
export const VIDEO_SWAP_DEFAULTS: VideoSwapSettings = { quality: "720p", match: VIDEO_MATCH_DEFAULT };
export const readVideoSwapSettings = (v: Record<string, unknown> | undefined): VideoSwapSettings => ({
  quality: isVideoQuality(v?.quality) ? v.quality : VIDEO_SWAP_DEFAULTS.quality,
  match: readVideoMatch(v?.match, VIDEO_SWAP_DEFAULTS.match),
});
/** the tick, kept per person (localStorage, as the prompt's height is): its key */
export const stopKey = (who: string) => `studio-play:v1:video:swap-stop:${who || "me"}`;
/** KP1: the tick "Neon picks the keyframe" (off by default: a press asks for each reel's keyframe first), kept per person */
export const autoKeyframeKey = (who: string) => `studio-play:v1:video:swap-neon-keyframe:${who || "me"}`;
/** KP1: a time picked by hand, inside what the run uses of the reel (its first SWAP_VIDEO_MAX_SECONDS, to a hundredth). Pure. */
export const pickedAt = (at: number, seconds: number | null): number =>
  Math.round(Math.max(0, Math.min(at, clipSecondsOf(seconds ?? SWAP_VIDEO_MAX_SECONDS) - 0.1)) * 100) / 100;
/** the reel in the place: the draft's first video in use */
export const reelOf = (pics: readonly StudioPic[]): StudioPic | null => pics.find((p) => !p.off && p.kind === "video") ?? null;
/** BK1: Trending's and Saved's Select → Character swap (and the old /blueprints?reels= links): the Video Studio with the
 *  engine picked, the reels' Trending ids and her */
export function swapHandoffHref(reelIds: readonly string[], forId: string | null = null): string {
  const q = new URLSearchParams({ engine: "character-swap" });
  if (reelIds.length) q.set("reels", reelIds.join(","));
  if (forId) q.set("for", forId);
  return studioHref("video", q);
}
/** Select's black button (Trending, Saved): the set's reels by swapHandoffHref. HR1: while the engine is off
 *  (NEON_VIDEO_OFF) they go into the Video Studio's drop box, on the model or engine it was left on, and the button says so */
export const SWAP_DO: { readonly label: string; readonly tip: string } = NEON_VIDEO_OFF
  ? { label: "Open in the Studio", tip: "Its reels go into the Video Studio's drop box, on the model you used there last. Nothing is spent until you press Generate" }
  : { label: "Open in Character swap", tip: "Its reels go to the Video Studio's Character swap: one run per reel, each its own try, stopping at the swap to check if you like" };
/** the reels handed over (?reels=): their Trending ids (at most 100 read; the place takes SWAP_BULK_MAX and says the rest stayed out). Pure. */
export const handedReels = (v: string | null): string[] =>
  (v ?? "").split(",").map((x) => x.trim()).filter((x) => /^[A-Za-z0-9_:.-]{1,120}$/.test(x)).slice(0, 100);
/** BK1: the reels in the place — every video of the draft in use, in order (one run per reel per try) */
export const reelsOf = (pics: readonly StudioPic[]): StudioPic[] => pics.filter((p) => !p.off && p.kind === "video");
/** what the place takes (the drop contract): a reel. Pure. */
export const swapVideoAccepts = (item: { kind: "image" | "video" }): boolean => item.kind === "video";
export const NOT_A_REEL = SWAP_VIDEO_REFUSAL;
/** her picture for Wan's @Image3 (the owner, 12-01 14:10Z: "my models have no expression pictures yet??" — Generate was
 *  off for every character without one): her Expressions picture, else her Faces template (the 2×2 of her face her
 *  reference set makes — the rule Blueprints had, blueprintMode/pictures.ts reelPictures), else her face again. `from`
 *  says which; the bar's note says it when it is not her own. No new wording: the video prompt is the approved one. */
export function expressionsOf(c: CharacterWithAssets | null, face: string | null): { url: string | null; from: "expressions" | "faces" | "face" | null } {
  const own = c ? (pickAsset(c, "expressions")?.asset.url ?? null) : null;
  if (own) return { url: own, from: "expressions" };
  const sheet = typeof c?.templates?.faces === "string" && c.templates.faces ? c.templates.faces : null;
  if (sheet) return { url: sheet, from: "faces" };
  return face ? { url: face, from: "face" } : { url: null, from: null };
}
/** the bar's note when her own Expressions picture is not there (null = it is) */
export function expressionsNote(from: ReturnType<typeof expressionsOf>["from"], name: string | null): string | null {
  const who = name ?? "She";
  if (from === "faces") return `${who} has no Expressions picture: her Faces sheet goes to Wan in its place.`;
  if (from === "face") return `${who} has no Expressions picture: her face goes to Wan in its place.`;
  return null;
}

/** why Generate is off (null = it can go) */
export function videoBlocked(reel: StudioPic | null, characterId: string | null, her: HerThree, expressions: string | null, name: string | null): string | null {
  if (!reel) return "Add the reel to reproduce";
  if (!characterId) return "Pick her";
  const miss = (["face", "bust", "body"] as const).filter((k) => !her[k]);
  if (miss.length) return herMissing(miss);
  if (!expressions) return `${name ?? "She"} has no expressions picture yet (Characters)`;
  return null;
}

// ── the run ──
/** what a new try reuses from the try it starts from (absent = that step runs) */
export type VideoReuse = SwapReuse & {
  scene?: { t: number; clipSeconds: number; box: unknown; why: string; clip: string };
  /** KP1: Neon's read of the reel as it answered (a try whose Neon pick was refused): the scene call is not paid again */
  sceneAnswer?: string;
  /** KP3: Wan's prompt and inputs as edited before the video */
  videoPrompt?: string;
  wanRefs?: { url: string; type: "image" | "video" }[];
  keyframe?: string;
  keyframeAt?: number;
  swap?: string;
  cutout?: string;
  motion?: string;
};
/** params.studio.swapVideo: the press (stopped at the swap or not; the try it came from and what it reused; Keep) */
export type VideoStampPart = {
  stop: boolean;
  seconds: number | null;
  from?: { runId: string; no: number } | null;
  reused?: string[];
  kept?: { at: string; by: string | null } | null;
};
export type VideoSwapRequest = {
  id: string;
  reel: StudioPic;
  characterId: string;
  her: HerThree;
  expressions: string;
  quality: VideoQuality;
  /** VM1: the map the swap uses (both are made); none = Pose */
  match?: SwapMatch;
  cutout: CutoutKey;
  /** what SAM 3 cuts out (sent with the SAM cut-out only): her gender's word by default, edited on the try */
  samPrompt?: string;
  stop: boolean;
  /** the reel's length as read in the browser (the try's Video row before the run reads it) */
  seconds: number | null;
  /** KP1: the keyframe's time picked by hand (absent = Neon picks it) */
  keyframeAt?: number | null;
  /** her look (the character's settings.look, from her page); none = no look words in the prompts */
  look?: StoredLook | null;
  reuse?: VideoReuse;
  from?: VideoStampPart["from"];
};
/** the POST /api/studio/swap/video body: the inputs, her, the note, the gate, the Studio's stamp. Pure. */
export function videoSwapBody(r: VideoSwapRequest): { id: string; inputs: Record<string, unknown>; characterId: string; note: string; stopAfter?: string; studio: StudioStamp & { swapVideo: VideoStampPart } } {
  const reuse = r.reuse ?? {};
  const reused = (Object.keys(reuse) as (keyof VideoReuse)[]).filter((k) => reuse[k] !== undefined && reuse[k] !== "");
  return {
    id: r.id,
    characterId: r.characterId,
    note: `Studio · ${SWAP_VIDEO_NAME} · video${r.from ? ` · again from try ${r.from.no}` : ""}`,
    ...(r.stop ? { stopAfter: SWAP_VIDEO_GATE } : {}),
    inputs: {
      reel: r.reel.url,
      characterId: r.characterId,
      face: r.her.face,
      bodyRefs: [r.her.bust, r.her.body].filter(Boolean),
      expressions: r.expressions,
      resolution: r.quality,
      match: r.match ?? VIDEO_MATCH_DEFAULT,
      cutoutModel: r.cutout,
      // VM1: SAM 3 also finds the woman in the keyframe for the room-only map — the same words
      ...(r.samPrompt?.trim() ? { samPrompt: r.samPrompt.trim().slice(0, SAM_PROMPT_MAX) } : {}),
      ...(r.look ? { look: r.look } : {}),
      ...(typeof r.keyframeAt === "number" ? { keyframeAt: r.keyframeAt } : {}),
      ...Object.fromEntries(reused.map((k) => [k, reuse[k]])),
    },
    studio: {
      v: 1,
      model: CHARACTER_SWAP_VIDEO,
      prompt: "",
      pictures: [{ url: r.reel.url, kind: "video", label: r.reel.label, from: r.reel.from, ...(r.reel.origin ? { origin: r.reel.origin } : {}) }], // AM1
      settings: { quality: r.quality, match: r.match ?? VIDEO_MATCH_DEFAULT },
      characterId: r.characterId,
      template: null,
      edited: false,
      swapVideo: { stop: r.stop, seconds: r.seconds, ...(r.from ? { from: r.from } : {}), ...(reused.length ? { reused } : {}) },
    },
  };
}
/** BK1: a bulk press's bodies — one run per reel per try, the reels in order, each reel's tries together (its own
 *  length in its stamp); `id` gives each its run id. Pure. */
export function videoPressBodies(
  reels: readonly { reel: StudioPic; seconds: number | null; keyframeAt?: number | null }[],
  base: Omit<VideoSwapRequest, "id" | "reel" | "seconds" | "reuse" | "from">,
  tries: number,
  id: () => string,
): ReturnType<typeof videoSwapBody>[] {
  const out: ReturnType<typeof videoSwapBody>[] = [];
  for (const r of reels) for (let i = 0; i < Math.max(1, tries); i++) out.push(videoSwapBody({ ...base, id: id(), reel: r.reel, seconds: r.seconds, keyframeAt: r.keyframeAt ?? null }));
  return out;
}
/** a run's params.studio.swapVideo read back; anything else → null. Pure. */
export function readVideoStamp(v: unknown): VideoStampPart | null {
  const s = v && typeof v === "object" ? (v as { swapVideo?: unknown }).swapVideo : null;
  if (!s || typeof s !== "object") return null;
  const o = s as Record<string, unknown>;
  const f = o.from && typeof o.from === "object" ? (o.from as Record<string, unknown>) : null;
  const k = o.kept && typeof o.kept === "object" ? (o.kept as Record<string, unknown>) : null;
  return {
    stop: o.stop === true,
    seconds: typeof o.seconds === "number" && o.seconds > 0 ? o.seconds : null,
    from: f && typeof f.runId === "string" ? { runId: f.runId, no: Number(f.no) || 0 } : null,
    reused: Array.isArray(o.reused) ? o.reused.filter((x): x is string => typeof x === "string") : [],
    kept: k && typeof k.at === "string" ? { at: k.at, by: typeof k.by === "string" ? k.by : null } : null,
  };
}

// ── a try read back: its five steps ──
export type VideoStepKey = "keyframe" | "swap" | "cutout" | "motion" | "video";
export type VideoStepState = "done" | "running" | "waiting" | "failed" | "reused" | "check" | "pick";
export type VideoStep = { key: VideoStepKey; name: string; line: string; state: VideoStepState; url: string | null; text: string | null; usd: number };
export type VideoTryView = {
  /** KP1 "pick": the run ended at the Keyframe step (Neon's pick refused, or its read failed) — it waits for a keyframe
   *  picked by hand; the later steps are not started, not failed */
  status: "running" | "stopped" | "pick" | "done" | "failed" | "cancelled";
  /** KP1: why the keyframe waits for a hand pick, in plain words; null = it does not */
  pick: string | null;
  steps: VideoStep[];
  /** Swap's four steps (the Image Studio's try, on the keyframe; VM1: five — the Room only row — in a version-2 run) */
  inner: SwapTryView;
  /** VM1: the map (and meta prompt) its swap used — a version-1 run's is Pose */
  match: SwapMatch;
  /** VM1: a version-2 run — both maps made, Body or Pose to pick on the Depth map / Room only rows */
  bothMaps: boolean;
  total: number;
  progress: number;
  failed: { step: VideoStep; reason: string } | null;
  quality: VideoQuality;
  cutoutKey: CutoutKey;
  /** what SAM 3 was asked to cut out ("woman" for a try sent before it was editable) */
  samPrompt: string;
  /** its outline has the cleanCut step (made after 12-01 ~14:53Z): continued, Wan gets the clean cut-out */
  clean: boolean;
  /** the clip's seconds (the run's read, else the bar's), null = not known yet */
  seconds: number | null;
  /** the keyframe's time, seconds; null = not read yet */
  at: number | null;
  reel: string;
  keyframe: string | null;
  swap: string | null;
  cutout: string | null;
  motion: string;
  /** what Neon was asked for the motion script (the motion step's call as sent, else today's NEON_MOTION) */
  motionAsked: string;
  /** the clip Neon watched for the motion script (its call's video, else the run's clip); null = not cut yet */
  motionClip: string | null;
  video: string | null;
  /** what went to Wan, in order (the cut-out, her face, her expressions, the clip) */
  sent: { url: string; kind: "image" | "video"; name: string }[];
  /** 12-02: Wan's prompt word for word and its settings, as the run sent them (null = the video step not sent yet) */
  wan: { prompt: string; settings: { k: string; v: string }[] } | null;
  /** KP3: stopped right before the video — Wan's prompt and inputs written, to check (and edit) before it runs */
  beforeVideo: boolean;
  /** the try was made to stop at the swap */
  stop: boolean;
  /** what a new try may reuse from this one (the steps that finished) */
  reuse: VideoReuse;
};

export const VIDEO_STEP_NAMES: Record<VideoStepKey, string> = { keyframe: "Keyframe", swap: "Swap", cutout: "Cut-out", motion: "Motion prompt", video: "Video" };
const isObjV = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const s = (v: unknown): string => (typeof v === "string" ? v : "");
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** the run's own steps in order: the share done is the real share (up to the gate when it stops there) */
const ORDER = ["trim", "scene", "sceneCheck", "keyframe", "clip", "depth", "mask", "room", "describe", "paragraph", "swapPrompt", "swaps", "swapCheck", "cutout", "cleanCut", "motion", "motionCheck", "videoPrompt", "video"];

/** a run of Character swap · video as the try's steps. Pure. */
export function videoTryOf(view: Pick<RunView, "status" | "steps" | "inputs" | "error" | "stopAfter" | "studio">): VideoTryView {
  const step = (key: string): StepView | undefined => view.steps.find((x) => x.key === key && x.mapIndex === null);
  const inputs = isObjV(view.inputs) ? view.inputs : {};
  const stamp = readVideoStamp(view.studio);
  const ended = view.status === "done" || view.status === "failed" || view.status === "cancelled";
  const paused = view.status === "paused";
  const quality: VideoQuality = isVideoQuality(inputs.resolution) ? inputs.resolution : "720p";
  const cutoutKey: CutoutKey = isCutoutKey(inputs.cutoutModel) ? inputs.cutoutModel : "bria";
  const reasonOf = (st: StepView | undefined) => ((st?.error ?? "").trim() || view.error || "It did not run.").replace(/^Step "[^"]*":\s*/, "");
  // only the step that failed is red: the rows the run cancelled after it (a failure, or Cancel) were not started
  const st = (x: StepView | undefined): VideoStepState =>
    !x ? "waiting" : x.status === "done" ? "done" : x.status === "skipped" ? "reused" : x.status === "running" ? "running" : x.status === "failed" ? "failed" : "waiting";
  // a run that ended: a done run's rows not run were reused; a failed one's stay waiting — only the step that failed is red
  const afterEnd = (x: VideoStepState): VideoStepState => (ended && (x === "waiting" || x === "running") ? (view.status === "done" ? "reused" : "waiting") : x);
  /** several run steps as one row: failed if one failed, running if one runs, done when the last is done or reused */
  const joint = (keys: string[]): { state: VideoStepState; failed: StepView | undefined } => {
    const rows = keys.map(step);
    const failed = rows.find((r) => r && r.status === "failed");
    if (failed) return { state: "failed", failed };
    if (rows.some((r) => r?.status === "running")) return { state: "running", failed: undefined };
    const done = rows.every((r) => r && (r.status === "done" || r.status === "skipped"));
    if (done) return { state: rows.every((r) => r!.status === "skipped") ? "reused" : "done", failed: undefined };
    return { state: rows.some((r) => r && (r.status === "done" || r.status === "skipped")) ? "running" : "waiting", failed: undefined };
  };

  // the reel's read and the keyframe
  const sceneIn = isObjV(inputs.scene) ? inputs.scene : null;
  const scOut = step("sceneCheck")?.outputs ?? null;
  const at = n(inputs.keyframeAt) ?? n(scOut?.t) ?? n(sceneIn?.t);
  const clipSeconds = n(scOut?.clipSeconds) ?? n(sceneIn?.clipSeconds);
  const seconds = clipSeconds ?? (stamp?.seconds ? clipSecondsOf(stamp.seconds) : null);
  const clipUrl = s(step("clip")?.outputs?.url) || (step("clip")?.status === "skipped" ? s(step("trim")?.outputs?.url) : "") || s(sceneIn?.clip);
  const keyframeUrl = s(step("keyframe")?.outputs?.url) || s(inputs.keyframe) || null;
  const kf = s(inputs.keyframe) ? { state: "reused" as VideoStepState, failed: undefined } : sceneIn ? joint(["keyframe"]) : joint(["trim", "scene", "sceneCheck", "keyframe"]);
  // KP1: the Keyframe step failed (Neon refused the reel, or its read did not come back) → it waits for a hand pick
  const byHand = n(inputs.keyframeAt) !== null || !!s(inputs.keyframe);
  // SK1: a hand-picked keyframe is never Neon's to refuse (a failure there is the frame's, shown as a failure)
  const pick = view.status === "failed" && kf.state === "failed" && !byHand ? keyframeTrouble(reasonOf(kf.failed)) : null;
  const kfState = pick ? "pick" : afterEnd(kf.state);
  const sceneUsd = step("scene")?.status === "done" ? step("scene")!.usd || VIDEO_PRICES.neon : 0;

  // the swap: the Image Studio's four steps, on the keyframe
  const swapGiven = s(inputs.swap);
  // VM1: a version-2 run has its `match` (Pose by default) and both maps (the Room only row shows whatever the match)
  const v2 = typeof inputs.match === "string";
  const swap0 = swapTryOf({ status: view.status === "paused" ? "done" : view.status, steps: view.steps, inputs: { ...inputs, place: keyframeUrl ?? "" }, error: view.error }, 1, { label: at !== null ? `At ${clock(at, true)}` : "The keyframe", from: "" }, { bothMaps: v2, video: true });
  // MP1: a version-1 run's Meta prompt as the reel's describe step sent it (the reel's words with her look, the frame, no
  // instructions); a version-2 run's is the Image Studio's (the match's template, read by swapTryOf)
  const described = step("describe")?.inputs;
  const reelCall = isObjV(described) && Array.isArray(described.parts) ? described : null;
  const reelAsked = (reelCall ? (reelCall.parts as unknown[]).filter(isObjV).map((x) => s(x.text)).filter(Boolean).join("\n") : "") || neonDescribe(readLook(inputs.look));
  const inner0: SwapTryView = v2 ? swap0 : { ...swap0, asked: reelAsked, system: "", neon: reelCall ?? swap0.neon, neonSaw: keyframeUrl ? [keyframeUrl] : [] };
  // a swap given back (the cut-out or the video made again): its four steps were not run here
  const inner: SwapTryView = swapGiven
    ? { ...inner0, status: "done", result: swapGiven, failed: null, progress: 1, steps: inner0.steps.map((x) => (x.key === "source" ? x : x.key === "swap" ? { ...x, state: "reused", url: swapGiven, line: "Seedream 5.5 Edit · reused" } : { ...x, state: "reused", line: `${x.key === "depth" ? "Depth Anything V2" : x.key === "room" ? "SAM 3" : "Gemini 4 Neon"} · reused` })) }
    : inner0;
  const swapUrl = swapGiven || s(step("swapCheck")?.outputs?.urls && (step("swapCheck")!.outputs!.urls as unknown[]).find((u) => typeof u === "string")) || inner.result || null;
  const sw = swapGiven ? { state: "reused" as VideoStepState, failed: undefined } : joint(["depth", ...(v2 ? ["mask", "room"] : []), "describe", "paragraph", "swapPrompt", "swaps", "swapCheck"]);
  const swState = afterEnd(sw.state);
  const swUsd = swapGiven ? 0 : inner.total;

  // the cut-out (to check, when the run stopped there)
  const cutStep = step("cutout");
  const cutGiven = s(inputs.cutout);
  // SAM 3 (12-02): its step gives her mask; the cut-out is the free maskcut after it (cleanCut), and the row is both
  const viaMask = cutoutKey === "sam" && !cutGiven;
  const cutoutUrl = (viaMask ? s(step("cleanCut")?.outputs?.url) : s(cutStep?.outputs?.url)) || cutGiven || null;
  let cutState = afterEnd(cutGiven ? "reused" : viaMask ? joint(["cutout", "cleanCut"]).state : st(cutStep));
  // KP3: stopped before the video (Wan's prompt written): the Video step is the one to check; a run stopped at the swap
  // (made before 12-02 KP3) checks its cut-out
  const beforeVideo = paused && step("videoPrompt")?.status === "done";
  if (paused && !beforeVideo && cutoutUrl) cutState = "check";
  const cutUsd = cutStep?.status === "done" ? cutStep.usd || VIDEO_PRICES.cutout[cutoutKey] : 0;

  // the motion prompt and the video
  const motionGiven = s(inputs.motion).trim();
  const mo = motionGiven ? { state: "reused" as VideoStepState, failed: undefined } : joint(["motion", "motionCheck"]);
  const moState = paused && !beforeVideo ? "waiting" : afterEnd(mo.state);
  const motionCall = step("motion")?.inputs;
  const motionAsked = (isObjV(motionCall) && Array.isArray(motionCall.parts) ? (motionCall.parts as unknown[]).filter(isObjV).map((x) => s(x.text)).filter(Boolean).join("\n") : "") || NEON_MOTION;
  const motionClip = (isObjV(motionCall) && Array.isArray(motionCall.parts) ? (motionCall.parts as unknown[]).filter(isObjV).map((x) => s(x.file)).find((f) => /^https?:/.test(f)) : "") || clipUrl || null;
  const motionText = s(step("motionCheck")?.outputs?.motion) || motionGiven || s(step("motion")?.outputs?.text);
  const moUsd = step("motion")?.status === "done" ? step("motion")!.usd || VIDEO_PRICES.neon : 0;
  const vidStep = step("video");
  const vid = joint(["videoPrompt", "video"]);
  const vidState: VideoStepState = beforeVideo ? "check" : paused ? "waiting" : afterEnd(vid.state === "reused" ? "waiting" : vid.state);
  const videoUrl = s(vidStep?.outputs?.video) || s(vidStep?.outputs?.url) || null;
  const vidUsd = vidStep?.status === "done" ? vidStep.usd || (seconds ? wanUsd(seconds, quality) : 0) : 0;

  const line = (state: VideoStepState, ok: string, failed: StepView | undefined, waiting: string, reused: string) =>
    state === "failed" ? reasonOf(failed) : state === "reused" ? reused : state === "running" ? "Running" : state === "waiting" ? waiting : ok;
  const len = seconds !== null ? ` · ${clock(seconds)}` : "";
  const swapLine = v2 ? `${SWAP_VIDEO_NAME} · ${MATCH_WORDS[inner.match].name}` : `${SWAP_VIDEO_NAME} · 4 steps`;
  const cutName = SWAP_VIDEO_CUTOUTS[cutoutKey].name;
  const steps: VideoStep[] = [
    {
      key: "keyframe", name: VIDEO_STEP_NAMES.keyframe, state: kfState, url: keyframeUrl, text: null, usd: sceneUsd,
      line: pick ?? line(kfState, at !== null ? `At ${clock(at, true)} · ${byHand ? "picked by you" : "picked by Neon"}` : byHand ? "Picked by you" : "Picked by Neon", kf.failed, byHand && at !== null ? `At ${clock(at, true)} · picked by you` : "Neon picks it from the reel", at !== null ? `At ${clock(at, true)} · ${byHand ? "picked by you" : "picked by Neon"}` : "Reused"),
    },
    { key: "swap", name: VIDEO_STEP_NAMES.swap, state: swState, url: swapUrl, text: null, usd: swUsd, line: line(swState, swapLine, sw.failed, swapLine, `${SWAP_VIDEO_NAME} · reused`) },
    {
      key: "cutout", name: VIDEO_STEP_NAMES.cutout, state: cutState, url: cutoutUrl, text: null, usd: cutUsd,
      line: line(cutState === "check" ? "done" : cutState, `${cutName} · ${usd(cutUsd || VIDEO_PRICES.cutout[cutoutKey])}`, cutStep, cutName, `${cutName} · reused`),
    },
    {
      key: "motion", name: VIDEO_STEP_NAMES.motion, state: moState, url: null, text: motionText || null, usd: moUsd,
      line: line(moState, `Gemini 4 Neon · ≈ ${usd(moUsd || VIDEO_PRICES.neon)}`, mo.failed, "Neon writes it from the reel", "Gemini 4 Neon · reused"),
    },
    {
      key: "video", name: VIDEO_STEP_NAMES.video, state: vidState, url: videoUrl, text: null, usd: vidUsd,
      line: beforeVideo ? `Wan 3.0 Prime · ${quality}${len} · ready` : line(vidState, `Wan 3.0 Prime · ${quality}${len} · ${usd(vidUsd)}`, vid.failed ?? vidStep, `Wan 3.0 Prime · ${quality}${len}`, ""),
    },
  ];

  // failed or cancelled with no step marked: the first row not done carries the reason (README 9)
  // KP2: cancelled is not a failure — the first row not done says "Cancelled" (no red), the rest are not started
  if (view.status === "cancelled") {
    const i = steps.findIndex((x) => x.state !== "done" && x.state !== "reused");
    if (i >= 0) steps[i] = { ...steps[i], state: "waiting", line: "Cancelled" };
  } else if (view.status === "failed" && !pick && !steps.some((x) => x.state === "failed")) {
    const i = steps.findIndex((x) => x.state !== "done" && x.state !== "reused");
    if (i >= 0) steps[i] = { ...steps[i], state: "failed", line: reasonOf(undefined) };
  }
  const failedStep = steps.find((x) => x.state === "failed") ?? null;
  const status: VideoTryView["status"] =
    view.status === "cancelled" ? "cancelled" : paused ? "stopped" : pick ? "pick" : view.status === "done" && videoUrl ? "done" : failedStep || view.status === "failed" ? "failed" : "running";
  // the real share of the run's steps done (up to the gate when it stops there)
  const gate = view.stopAfter && ORDER.includes(view.stopAfter) ? view.stopAfter : SWAP_VIDEO_GATE;
  const stop = !!stamp?.stop || !!view.stopAfter;
  const order = v2 ? ORDER : ORDER.filter((k) => k !== "mask" && k !== "room");
  const want = stop && status !== "done" ? order.slice(0, order.indexOf(gate) + 1) : order;
  const doneKeys = want.filter((k) => {
    const r = step(k);
    return r && (r.status === "done" || r.status === "skipped");
  });
  // what Wan is sent: the video step's own request, else (stopped before it) what its prompt step wrote
  const vpOut = step("videoPrompt")?.outputs ?? null;
  const wanRefs = isObjV(vidStep?.inputs) && Array.isArray(vidStep.inputs.refers) ? (vidStep.inputs.refers as unknown[]) : Array.isArray(vpOut?.refers) ? (vpOut.refers as unknown[]) : null;
  const sentNames = ["The cut-out", "Her face", "Her expressions", "The reel"];
  const sent = wanRefs
    ? wanRefs.flatMap((r, i) => (isObjV(r) && s(r.url) ? [{ url: s(r.url), kind: (r.type === "video" ? "video" : "image") as "image" | "video", name: sentNames[i] ?? "" }] : []))
    : [cutoutUrl, s(inputs.face), s(inputs.expressions), clipUrl || s(inputs.reel)].flatMap((u, i) => (u ? [{ url: u, kind: (i === 3 ? "video" : "image") as "image" | "video", name: sentNames[i] }] : []));

  // what Wan was told and given, read from the video step's own request (its prompt, else the videoPrompt step's)
  // stopped before it: the settings the run will send (the quality asked, the clip's length, 9:16, sound)
  const wanIn = isObjV(vidStep?.inputs) ? vidStep.inputs : beforeVideo ? { resolution: quality, duration: seconds, ratio: "9:16", audio: true } : null;
  const wanPrompt = s(isObjV(vidStep?.inputs) ? vidStep.inputs.prompt : "") || s(vpOut?.prompt);
  const wan = wanIn && wanPrompt
    ? {
        prompt: wanPrompt,
        settings: [
          { k: "Model", v: "Wan 3.0 Prime" },
          ...(s(wanIn.resolution) ? [{ k: "Quality", v: s(wanIn.resolution) }] : []),
          ...(n(wanIn.duration) !== null ? [{ k: "Length", v: `${n(wanIn.duration)} s` }] : []),
          ...(s(wanIn.ratio) ? [{ k: "Ratio", v: s(wanIn.ratio) }] : []),
          ...(typeof wanIn.audio === "boolean" ? [{ k: "Sound", v: wanIn.audio ? "On" : "Off" }] : []),
          ...(n(wanIn.seed) !== null ? [{ k: "Seed", v: String(n(wanIn.seed)) }] : []),
        ],
      }
    : null;
  const sceneDone = !!sceneIn || step("sceneCheck")?.status === "done";
  // Neon's read that came back (paid) though its check refused the reel: a hand pick reuses it
  const sceneAnswer = !sceneDone ? s(step("scene")?.outputs?.text).trim() || s(inputs.sceneAnswer).trim() : "";
  const reuse: VideoReuse = {
    ...(sceneDone && at !== null && clipSeconds !== null && clipUrl ? { scene: { t: n(sceneIn?.t) ?? n(scOut?.t) ?? at, clipSeconds, box: scOut?.box ?? sceneIn?.box ?? null, why: s(scOut?.why) || s(sceneIn?.why), clip: clipUrl } } : {}),
    ...(sceneAnswer ? { sceneAnswer } : {}),
    ...(keyframeUrl && (kfState === "done" || kfState === "reused")
      ? { keyframe: keyframeUrl, ...(n(inputs.keyframeAt) !== null ? { keyframeAt: n(inputs.keyframeAt)! } : {}) }
      // a time picked by hand goes on with the try even when its frame was not taken yet (cancelled or failed before)
      : n(inputs.keyframeAt) !== null ? { keyframeAt: n(inputs.keyframeAt)! } : {}),
    ...(swapUrl && (swState === "done" || swState === "reused") ? { swap: swapUrl } : {}),
    ...(cutoutUrl && (cutState === "done" || cutState === "reused" || cutState === "check") ? { cutout: cutoutUrl } : {}),
    ...(motionText && (moState === "done" || moState === "reused") ? { motion: motionText } : {}),
  };
  return {
    status,
    pick,
    steps,
    inner,
    match: inner.match,
    bothMaps: v2,
    total: sceneUsd + swUsd + cutUsd + moUsd + vidUsd,
    progress: doneKeys.length / want.length,
    failed: pick || view.status === "cancelled" ? null : failedStep ? { step: failedStep, reason: failedStep.line } : status === "failed" ? { step: steps[4], reason: view.error ?? "The run failed." } : null,
    quality,
    cutoutKey,
    samPrompt: samPromptOf(inputs.samPrompt),
    clean: !!step("cleanCut"),
    seconds,
    at,
    reel: s(inputs.reel),
    keyframe: keyframeUrl,
    swap: swapUrl,
    cutout: cutoutUrl,
    motion: motionText,
    motionAsked,
    motionClip,
    video: status === "done" ? videoUrl : null,
    sent,
    wan,
    beforeVideo,
    stop,
    reuse,
  };
}

// ── KP1: the keyframe picked by hand ──
/** why the Keyframe step waits for a hand pick, in plain words (the run's own reason is Neon's verdict, or a step's
 *  error with its "Step "sceneCheck": " prefix). Pure. */
export function keyframeTrouble(reason: string): string {
  const r = reason.replace(/^Step "[^"]*":\s*/, "").trim();
  const people = /Neon counted (\d+) people/.exec(r);
  // short and quiet (12-02, the owner: the long line was noise): Neon's reason in a few words
  if (people) return `Neon skipped it: ${people[1]} people`;
  if (/face is not visible/.test(r)) return "Neon skipped it: no clear face";
  if (/had no JSON/.test(r)) return "Neon's answer was unreadable";
  const left = /^Left out:\s*(.+)$/.exec(r);
  if (left) return `Neon skipped it: ${left[1].replace(/\.$/, "")}`;
  return "Neon could not pick one";
}

/** the black button for a keyframe picked by hand on a try: waiting for it (KP1 "pick": Use this frame — the try goes on
 *  from there, Neon's read reused) or Pick another frame on a finished one (Swap again: the swap and the cut-out run
 *  again, then the video once one was made). Pure. */
export function pickNext(t: VideoTryView, at: number): VideoNext {
  const made = t.status === "done";
  const waiting = t.status === "pick";
  const time = pickedAt(at, t.seconds);
  const read: VideoReuse = t.reuse.scene ? { scene: t.reuse.scene } : t.reuse.sceneAnswer ? { sceneAnswer: t.reuse.sceneAnswer } : {};
  const reuse: VideoReuse = { ...read, keyframeAt: time, ...(made && t.reuse.motion ? { motion: t.reuse.motion } : {}) };
  // waiting: the stop as the try was made; another frame on a try not made yet stops at the swap again
  const stop = made ? false : waiting ? t.stop : true;
  const wan = t.seconds !== null ? wanUsd(t.seconds, t.quality) : 0;
  // SK1: a hand pick never calls Neon on the reel
  const usdV = swapPartUsd() + VIDEO_PRICES.cutout[DEFAULT_CUTOUT] + (made ? wan : stop ? 0 : VIDEO_PRICES.neon + wan);
  return {
    button: waiting ? "Use this frame" : "Swap again",
    usd: usdV,
    approx: true,
    line: `Keyframe at ${clock(time, true)}, picked by you. The swap and the cut-out run${made || !stop ? ", then the video" : ""}.`,
    reuse,
    quality: t.quality,
    match: t.match,
    cutout: DEFAULT_CUTOUT,
    samPrompt: t.samPrompt,
    stop,
    resume: false,
  };
}

/** KP1: the tries waiting for a keyframe picked by hand (bulk: "Pick N keyframes"), in the order given. Pure. */
export function waitingPicksOf(views: readonly (Pick<RunView, "id" | "status" | "steps" | "inputs" | "error" | "stopAfter" | "studio"> | undefined)[]): string[] {
  return views.flatMap((v) => (v && v.status === "failed" && videoTryOf(v).status === "pick" ? [v.id] : []));
}

// ── changing a step (README 5, "Make the video"; README 4's rule) ──
/** what was changed on a video try: Swap's inner draft (paragraph, prompt, the depth map again), the cut-out (again, or
 *  another model), the motion prompt, the quality */
export type VideoEdit = {
  /** a new keyframe, from the Keyframe tool (its time when known) */
  keyframe?: { url: string; at: number | null };
  paragraph?: string;
  prompt?: string;
  depthAgain?: true;
  /** SA1: the swap again with the same pictures and prompt, a new take (the cut-out after it, the video once one was made) */
  swapAgain?: true;
  /** VM1: the other map picked (Use this map) */
  match?: SwapMatch;
  cutoutAgain?: true;
  cutout?: CutoutKey;
  /** what SAM 3 cuts out */
  samPrompt?: string;
  motion?: string;
  quality?: VideoQuality;
  /** KP3: Wan's prompt and inputs edited (stopped before the video, or after it to make it again) */
  wanPrompt?: string;
  wanRefs?: { url: string; type: "image" | "video" }[];
};
export type VideoNext = {
  /** what the black button reads and costs */
  button: string;
  usd: number;
  approx: boolean;
  /** what changed, for the Next row ("Neon's paragraph changed. The swap and the cut-out run again.") */
  line: string;
  /** the new try's reuse, its quality and cut-out model, and whether it stops at the swap */
  reuse: VideoReuse;
  quality: VideoQuality;
  /** VM1: the new try's match (the try's own unless the other map was picked) */
  match: SwapMatch;
  cutout: CutoutKey;
  samPrompt: string;
  stop: boolean;
  /** Make the video on a stopped try with nothing changed: continue its run (no new try) */
  resume: boolean;
};

/** the black button for a try and its draft: what is out of date, what runs, what it costs. Pure. */
export function videoNext(t: VideoTryView, edit: VideoEdit): VideoNext | null {
  const quality = edit.quality ?? t.quality;
  // 12-02 (the owner: "make sam3 default"): a cut-out made again is SAM 3's unless another model is picked — a Bria
  // try's Cut out again too; picking the try's own model again is no change
  const cutout = edit.cutout ?? DEFAULT_CUTOUT;
  const cutPicked = edit.cutout !== undefined && edit.cutout !== t.cutoutKey;
  const secs = t.seconds;
  const made = t.status === "done";
  const wan = secs !== null ? wanUsd(secs, quality) : 0;
  const base: VideoReuse = { ...(t.reuse.scene ? { scene: t.reuse.scene } : {}), ...(t.reuse.keyframe ? { keyframe: t.reuse.keyframe, ...(t.reuse.keyframeAt !== undefined ? { keyframeAt: t.reuse.keyframeAt } : {}) } : {}) };
  const para = edit.paragraph !== undefined && edit.paragraph.trim() !== t.inner.paragraph.trim();
  const prompt = edit.prompt !== undefined && edit.prompt.trim() !== t.inner.prompt.trim();
  const motion = edit.motion !== undefined && edit.motion.trim() !== t.motion.trim();
  const samPrompt = edit.samPrompt?.trim().slice(0, SAM_PROMPT_MAX) || t.samPrompt;
  const samChanged = cutout === "sam" && samPrompt !== t.samPrompt;
  const match = edit.match ?? t.match;
  const out = (o: Omit<VideoNext, "quality" | "cutout" | "samPrompt" | "resume" | "match"> & { resume?: boolean }): VideoNext => ({ quality, match, cutout, samPrompt, resume: false, ...o });
  // VM1: the maps a new swap on the same keyframe reuses (the room-only map only with its depth map; the mask either way)
  const depthOf = t.inner.steps.find((x) => x.key === "depth");
  const roomOf = t.inner.steps.find((x) => x.key === "room");
  const made2 = (x: typeof depthOf) => !!x?.url && (x.state === "done" || x.state === "reused");
  const maps = (again: boolean): VideoReuse => ({
    ...(made2(depthOf) && !again ? { depth: depthOf!.url! } : {}),
    ...(t.bothMaps && t.inner.mask ? { mask: t.inner.mask } : {}),
    ...(t.bothMaps && made2(depthOf) && made2(roomOf) && !again ? { room: roomOf!.url! } : {}),
  });
  // a new keyframe (the Keyframe tool's "Put it in Try n"): the swap on it from the start (its depth map, Neon's
  // paragraph, Seedream) and the cut-out run again; the reel's read is kept
  if (edit.keyframe && edit.keyframe.url !== t.keyframe) {
    const reuse: VideoReuse = {
      ...(t.reuse.scene ? { scene: t.reuse.scene } : {}),
      keyframe: edit.keyframe.url,
      ...(edit.keyframe.at !== null ? { keyframeAt: edit.keyframe.at } : {}),
      ...(made && t.reuse.motion ? { motion: t.reuse.motion } : {}),
    };
    return out({
      button: "Swap again", usd: swapPartUsd() + VIDEO_PRICES.cutout[cutout] + (made ? wan : 0), approx: true, reuse, stop: !made,
      line: `A new keyframe. The swap and the cut-out run again${made ? ", then the video" : ""}.`,
    });
  }
  // VM1: the other map picked — both maps are reused; Neon writes again with that match's meta prompt (Body match: her
  // bust and body too), then the swap and the cut-out (and the video, once one was made)
  if (edit.match && edit.match !== t.match) {
    const reuse: VideoReuse = { ...base, ...maps(false), ...(made && t.reuse.motion ? { motion: t.reuse.motion } : {}) };
    return out({
      button: "Swap again", usd: VIDEO_PRICES.neon + VIDEO_PRICES.swap + VIDEO_PRICES.cutout[cutout] + (made ? wan : 0), approx: true, reuse, stop: !made,
      line: `${edit.match === "body" ? "The room-only map" : "The depth map"} (${MATCH_WORDS[edit.match].name}). The meta prompt, the swap and the cut-out run again${made ? ", then the video" : ""}.`,
    });
  }
  // a change inside the swap: the swap and the cut-out run again (and the video, once one was made; the motion prompt is
  // the reel's and is kept)
  if (edit.depthAgain || para || prompt || edit.swapAgain) {
    // SA1: a hand-written prompt goes again as it is
    const given = prompt ? edit.prompt!.trim() : !para && handPrompt(t.inner) && t.inner.prompt.trim() ? t.inner.prompt.trim() : null;
    const reuse: VideoReuse = {
      ...base,
      ...maps(!!edit.depthAgain),
      ...(given ? { prompt: given } : { paragraph: (edit.paragraph ?? t.inner.paragraph).trim() || undefined }),
      ...(made && t.reuse.motion ? { motion: t.reuse.motion } : {}),
    };
    const what = edit.depthAgain ? "The depth map, the swap and the cut-out run again" : "The swap and the cut-out run again";
    // the depth map again: the room-only map is made again from it (SAM 3's mask is reused)
    const usdV = (edit.depthAgain ? VIDEO_PRICES.depth : 0) + VIDEO_PRICES.swap + VIDEO_PRICES.cutout[cutout] + (made ? wan : 0);
    return out({
      button: "Swap again", usd: usdV, approx: false, reuse, stop: !made,
      line: `${edit.depthAgain ? "Depth map to make again" : prompt ? "The prompt changed" : para ? "The meta prompt's result changed" : "The same pictures and prompt, a new take"}. ${what}${made ? ", then the video" : ""}.`,
    });
  }
  // the cut-out again, or with another model
  if (edit.cutoutAgain || cutPicked || samChanged) {
    const reuse: VideoReuse = { ...base, ...(t.reuse.swap ? { swap: t.reuse.swap } : {}), ...(made && t.reuse.motion ? { motion: t.reuse.motion } : {}) };
    return out({
      button: "Cut out again", usd: VIDEO_PRICES.cutout[cutout] + (made ? wan : 0), approx: false, reuse, stop: !made,
      line: `${cutout !== t.cutoutKey ? `Cut out with ${SWAP_VIDEO_CUTOUTS[cutout].name}${cutout === "sam" ? `, looking for “${samPrompt}”` : ""}` : samChanged ? `SAM 3 looks for “${samPrompt}”` : "The cut-out runs again"}${made ? ", then the video" : ""}.`,
    });
  }
  const upToCut: VideoReuse = { ...base, ...(t.reuse.swap ? { swap: t.reuse.swap } : {}), ...(t.reuse.cutout ? { cutout: t.reuse.cutout } : {}) };
  // after the video exists: a changed motion prompt or quality → Make the video again (Wan only)
  if (made && (motion || quality !== t.quality)) {
    return out({
      button: "Make the video again", usd: wan, approx: false, stop: false,
      reuse: { ...upToCut, motion: motion ? edit.motion!.trim() : t.motion },
      line: `${motion ? "The motion prompt changed" : `Quality ${quality}`}. Only the video runs again.`,
    });
  }
  // KP3: Wan's prompt or inputs edited — a new try that reuses everything before the video and sends them as they are
  const wanText = edit.wanPrompt !== undefined && t.wan && edit.wanPrompt.trim() !== t.wan.prompt.trim();
  const wanList = edit.wanRefs !== undefined && JSON.stringify(edit.wanRefs) !== JSON.stringify(t.sent.map((x) => ({ url: x.url, type: x.kind })));
  if ((made || t.beforeVideo) && (wanText || wanList)) {
    const reuse: VideoReuse = {
      ...upToCut,
      ...(t.reuse.motion ? { motion: t.reuse.motion } : {}),
      videoPrompt: (wanText ? edit.wanPrompt! : t.wan!.prompt).trim(),
      ...(wanList ? { wanRefs: edit.wanRefs } : { wanRefs: t.sent.map((x) => ({ url: x.url, type: x.kind })) }),
    };
    return out({
      button: made ? "Make the video again" : "Make the video", usd: wan, approx: false, stop: false, reuse,
      line: `${wanText && wanList ? "The prompt and the inputs changed" : wanText ? "The prompt changed" : "The inputs changed"}. Only the video runs${made ? " again" : ""}.`,
    });
  }
  if (t.status === "stopped" && t.beforeVideo) {
    // KP3: everything up to Wan is made — Make the video continues the run (Wan only); another quality = a new try
    return out({ button: "Make the video", usd: wan, approx: false, stop: false, reuse: { ...upToCut, ...(t.reuse.motion ? { motion: t.reuse.motion } : {}) }, resume: quality === t.quality, line: "Check the prompt and what Wan is sent" });
  }
  if (t.status === "stopped") {
    // Make the video: the run goes on past its stop; another quality = a new try that reuses everything to the cut-out
    // a try made before the clean cut-out existed is made as a new try (the same paid steps reused) so Wan gets it clean
    const same = quality === t.quality && t.clean;
    return out({ button: "Make the video", usd: makeVideoUsd(secs ?? 0, quality), approx: true, stop: false, reuse: upToCut, resume: same, line: "Check the swap and its cut-out" });
  }
  // a finished video has no Next of its own (the owner, 12-01 14:28Z: "make it again is kinda redundant … the keep button
  // is kinda useless"): a step changed on it is the way to make it again (Make the video again, Swap again, Cut out again)
  if (made) return null;
  if (t.status === "failed" || t.status === "cancelled") {
    // Try it again: every finished step is reused; the rest runs (the stop as it was)
    const r = t.reuse;
    const stop = t.stop && !t.wan;
    const usdV = (r.scene || r.sceneAnswer || r.keyframeAt !== undefined ? 0 : VIDEO_PRICES.neon) + (r.swap ? 0 : swapPartUsd()) + (r.cutout ? 0 : VIDEO_PRICES.cutout[cutout]) + (r.motion ? 0 : VIDEO_PRICES.neon) + (stop ? 0 : wan);
    // KP2: a cancelled try carries on from where it stopped, in plain words
    const at = t.steps.find((x) => x.line === "Cancelled");
    const line = t.status === "cancelled" ? (at ? `Cancelled at ${at.name}. Nothing after it ran.` : "Cancelled.") : t.failed ? `${t.failed.step.name} didn't work: ${t.failed.reason}` : "This try didn't work.";
    return out({ button: t.status === "cancelled" ? "Carry on" : "Try again", usd: usdV, approx: !(r.scene || r.sceneAnswer) || !r.swap || (!stop && !r.motion), stop, reuse: r, line });
  }
  return null;
}

/** "$1.06" with its ≈ when Neon is in the sum. Pure. */
export const priceText = (v: number, approx: boolean): string => `${approx ? "≈ " : ""}${usd(v)}`;

/** what Neon was asked for the paragraph (the try's Write again), on the keyframe */
export const askedOf = (t: VideoTryView, look: unknown): string => t.inner.asked || neonDescribe(readLook(look));

/** MO2 · Write with this on the Motion prompt: Neon alone on the clip, as the run's motion step calls it (the text, the
 *  clip, reasoning on) — the Instructions as its text, then the Ask when one is written (the step has no system prompt,
 *  so an unchanged meta prompt is the run's own call). Pure. */
export function motionAgainDefinition(instructions: string, ask: string, clip: string): WorkflowDefinition {
  const parts = [{ text: instructions }, ...(ask.trim() ? [{ text: ask }] : []), { file: clip, kind: "video" }];
  return {
    name: "Character swap · Motion prompt",
    version: 1,
    inputs: [],
    steps: [{ key: "run", kind: "llm", title: "LLM · Gemini 4 Neon", with: { model: REEL_NEON, parts, reasoning: true, maxSeconds: REEL_MAX_SECONDS + 1 }, retry: { on: "transient", times: 1 }, timeoutS: 300 }],
    outputs: [{ key: "text", from: "$steps.run.outputs.text" }],
  };
}

// HW1 (2026-12-12, docs/changes/2026-12-12-happywan-swap-hw1.md): the Video Studio's "Motion control" engine (HW2: the
// owner's name for it, 12-12 15:34Z) — its id, words, the bar's settings (kept in the draft as primitives,
// draft.settings[HW_ENGINE]), what drives her (HW2: Skeleton · Depth map · None, a pick open to more), her pictures (hers
// by default, the bar's picks over them), why Generate can't go, and the run's inputs. PURE.
// HFD4 (the owner 12-13: "instead of the image references, we're gonna use video references"): a character with 360°
// videos on her page (characters.turn.videos) gets them as her suggested references in place of her pictures; × takes
// one out, ↶ puts hers back, pictures can still be added; the prompt is the video one (lib/happywan/model.ts).
// HFD8 (12-13 09:56Z): her defaults are her pictures again, never videos; a character switch starts her from hers.
// A press = one run of the system workflow "Motion control" (lib/happywan/model.ts): the reel's first seconds, what
// drives her, one HappyWan Reference-to-video call — a Studio try like any engine's.
import { pickAsset, slotOfAsset, type CharacterWithAssets } from "@/lib/characters";
import { SWAP_BODY_LABEL, SWAP_BUST_LABEL } from "@/lib/characterSwap/herBody";
import { pressLook, readStoredLook } from "@/lib/characterSwap/look";
import { samPromptFor } from "@/lib/characterSwap/templates";
import { readKrea2Config } from "@/lib/krea2/loras";
import {
  HW_CLIP_MIN_S, HW_CONTROL_DEFAULT, HW_EXTRAS_MAX, HW_MODEL, HW_NO_HER, HW_OWN_FIELDS, HW_PROMPT_MAX, HW_REF_KEYS, HW_SCENE_TOKEN, HW_VIDEO_TOTAL_S, HW_VIDEOS_MAX,
  HW_CONTROLS, hwControlOf, hwHasScene, hwImagesOf, hwMaxSecondsOf, hwNoHer, hwPrompt, hwVideoOrder, hwVideoRoleOf, hwVideosOf,
  type HwControl, type HwRefKey, type HwRefs, type HwVideo,
} from "@/lib/happywan/model";
import type { StudioTemplateRef, StudioValue } from "@/lib/studio/play";
import { appTagOf, normalizeTags, toModelPrompt } from "@/lib/studio/tags";
import { fieldWords, sentValueOf, settingValueOf, type SentView } from "@/lib/studio/sentView";

/** the "-video" ending makes it a Video Studio engine (lib/studio/play.ts studioKindOf) */
export const HW_ENGINE = "custom:happywan-video";
export const HW_NAME = "Motion control";
export const isHwEngine = (id: string | null | undefined): boolean => id === HW_ENGINE;

export const HW_WORDS = {
  tag: "Her, moving like the reel: HappyWan from her pictures",
  pane: "HappyWan makes her from her pictures and the outfit, moving like the reel. Control = what it watches: her skeleton over the room, a depth map of the reel (alone or with her face marks for lip-sync), or the reel itself. Her description from her page goes into the prompt.",
  reelNote: (c: HwControl) => `its first ${hwMaxSecondsOf(c)} s drive the movement`,
} as const;

/** HFD5 (the owner 12-13 06:08Z: "it should show the previews … a small preview"): a control's clip in the Control
 *  dropdown — one Isa reel (the round-3 test's, Trending 7450) beside what the control makes of it (None = the reel);
 *  public/previews/motion-control/. Pure. */
// HFD7: the 3D previs's = the same Isa reel's first 6 s by Wan 3.0 480p on Atlas with the engine's clay prompt (12-13, $0.24)
const PREVIEW_FILE: Record<HwControl, string> = { skeleton: "skeleton", depth: "depth", depthFace: "depth-face", clay: "clay", none: "none" };
export const hwControlPreview = (key: HwControl): { src: string; poster: string } => ({
  src: `/previews/motion-control/${PREVIEW_FILE[key]}.mp4`,
  poster: `/previews/motion-control/${PREVIEW_FILE[key]}.jpg`,
});

// ── her pictures ───────────────────────────────────────────────────────────────────────────────────────────────────
const same = (a: string | null | undefined, b: string) => (a ?? "").trim().toLowerCase() === b.toLowerCase();
const THREE_QUARTER = /three[- ]?quarter/i;

/** her own, as round 3 sent them (Aria, Elena, Isa 12-12): her face ★; a second angle (an extra named three-quarter,
 *  else slot 02 / 03, the profiles); her Expressions picture, else slot 14 (Soft smile); her grey bust and grey body
 *  (the swap extras; the body falls back to her body ★); no outfit (one from the Library). Pure. */
export function hwHerDefaults(c: CharacterWithAssets | null): HwRefs {
  if (!c) return { face: null, angle: null, expressions: null, bust: null, body: null, outfit: null };
  const extras = c.assets?.extra ?? [];
  const slot = (n: number) => extras.find((a) => slotOfAsset(a) === n)?.url ?? null;
  const angle = extras.find((a) => slotOfAsset(a) === null && THREE_QUARTER.test(a.label?.trim() || a.name || ""))?.url ?? slot(2) ?? slot(3);
  return {
    face: pickAsset(c, "face")?.asset.url ?? null,
    angle,
    expressions: pickAsset(c, "expressions")?.asset.url ?? slot(14),
    bust: extras.find((a) => same(a.label, SWAP_BUST_LABEL))?.url ?? null,
    body: extras.find((a) => same(a.label, SWAP_BODY_LABEL))?.url ?? pickAsset(c, "body")?.asset.url ?? null,
    outfit: null,
  };
}

/** HFD4: her 360° videos (her page's, characters.turn.videos) as HappyWan gets them: the H.264 copy when there is one
 *  (the 12-13 test sent those), her face first, then her body; at most HW_VIDEOS_MAX. Pure. */
export function hwHerVideos(c: Pick<CharacterWithAssets, "turn"> | null): HwVideo[] {
  const list = c?.turn?.videos ?? [];
  return hwVideoOrder(list.map((v) => ({ url: v.h264 || v.url, role: hwVideoRoleOf(v.label, v.url) }))).slice(0, HW_VIDEOS_MAX);
}
/** what she starts with in the bar. HFD8 (the owner 12-13 09:56Z: "make sure the defaults that get added are always images
 *  not videos"): always her pictures (the outfit is the bar's pick) — her 360° videos (HFD4, hwHerVideos) are no longer
 *  added by default; a draft that kept some still sends them (hwVidsOf). Pure. */
export function hwOwnOf(c: CharacterWithAssets | null): { refs: HwRefs; videos: HwVideo[] } {
  return { refs: hwHerDefaults(c), videos: [] };
}

// ── the bar's settings ─────────────────────────────────────────────────────────────────────────────────────────────
export type HwSettings = {
  /** her pictures picked for this bar, by the character they were picked for (another character → hers again);
   *  "" = taken out */
  her: Partial<Record<HwRefKey, string>>;
  herFor: string;
  /** the outfit's Library description (its words go into the prompt); "" = a picture not from the Library */
  outfitLabel: string;
  /** HFD2: more pictures of her, picked for `herFor` (after her six places) */
  extras: string[];
  /** HFD2: the prompt box as typed ("" = the engine's, written from what is sent). EP1: in the app's tags, as the box
   *  shows them (@img1 / @vid1; an older draft's @Image1 is read the same) — HappyWan's own only at the press */
  prompt: string;
  /** EP1: the template picked in the prompt's Template button (the box holds its text, maybe edited); null = none */
  tpl: StudioTemplateRef | null;
  /** HFD4: her videos sent, picked for `herFor` (null = hers, her page's 360° videos; [] = none) */
  vids: string[] | null;
  /** HW2: what drives her movement (the bar's Control) */
  control: HwControl;
  /** HappyWan's own settings (its Atlas schema's: resolution, ratio, sound …) */
  params: Record<string, StudioValue>;
};
export const HW_DEFAULTS: HwSettings = { her: {}, herFor: "", outfitLabel: "", extras: [], prompt: "", tpl: null, vids: null, control: HW_CONTROL_DEFAULT, params: {} };

const str = (v: unknown): string => (typeof v === "string" ? v : "");
export function readHwSettings(raw: Record<string, StudioValue> | undefined): HwSettings {
  const r = raw ?? {};
  const her: HwSettings["her"] = {};
  for (const k of HW_REF_KEYS) if (typeof r[`her.${k}`] === "string") her[k] = r[`her.${k}`] as string;
  const params: Record<string, StudioValue> = {};
  for (const [k, v] of Object.entries(r)) if (k.startsWith("p.") && !HW_OWN_FIELDS.includes(k.slice(2))) params[k.slice(2)] = v;
  const extras = [...new Set(str(r.extras).split("\n").map((u) => u.trim()).filter(Boolean))].slice(0, HW_EXTRAS_MAX);
  const vids = typeof r.vids === "string" ? [...new Set(r.vids.split("\n").map((u) => u.trim()).filter(Boolean))].slice(0, HW_VIDEOS_MAX) : null;
  const tpl = str(r.tpl) ? { id: str(r.tpl), name: str(r.tplName) } : null;
  return { her, herFor: str(r.herFor), outfitLabel: str(r.outfitLabel), extras, prompt: str(r.prompt).slice(0, HW_PROMPT_MAX), tpl, vids, control: hwControlOf(r.control), params };
}
export function hwSettingsValue(s: HwSettings): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = {};
  if (s.herFor) out.herFor = s.herFor;
  for (const k of HW_REF_KEYS) if (s.her[k] !== undefined) out[`her.${k}`] = s.her[k]!;
  if (s.outfitLabel) out.outfitLabel = s.outfitLabel;
  if (s.extras.length) out.extras = s.extras.join("\n");
  if (s.prompt) out.prompt = s.prompt;
  if (s.tpl) {
    out.tpl = s.tpl.id;
    out.tplName = s.tpl.name;
  }
  if (s.vids) out.vids = s.vids.join("\n");
  if (s.control !== HW_CONTROL_DEFAULT) out.control = s.control;
  for (const [k, v] of Object.entries(s.params)) out[`p.${k}`] = v;
  return out;
}

/** her pictures as the bar sends them: hers, with the bar's picks for HER (picked for another character = hers). Pure. */
export function hwHerOf(s: Pick<HwSettings, "her" | "herFor">, characterId: string | null, own: HwRefs): HwRefs {
  const mine = !!characterId && s.herFor === characterId;
  const out = {} as HwRefs;
  for (const k of HW_REF_KEYS) out[k] = mine && s.her[k] !== undefined ? s.her[k] || null : own[k];
  return out;
}
/** one of her pictures for this bar: a url, null (taken out), undefined (hers back); an outfit with its Library
 *  description (`label`, "" = a picture not from the Library). Pure. */
export function hwSetHer(s: HwSettings, characterId: string | null, k: HwRefKey, v: string | null | undefined, label = ""): HwSettings {
  const mine = s.herFor === (characterId ?? "");
  const her = mine ? { ...s.her } : {};
  if (v === undefined) delete her[k];
  else her[k] = v ?? "";
  const outfitLabel = k === "outfit" ? (v ? label : "") : mine ? s.outfitLabel : "";
  return { ...s, her, herFor: characterId ?? "", outfitLabel, extras: mine ? s.extras : [], vids: mine ? s.vids : null };
}
/** HFD2: her other pictures for this bar (picked for another character = none). Pure. */
export const hwExtrasOf = (s: Pick<HwSettings, "extras" | "herFor">, characterId: string | null): string[] => (!!characterId && s.herFor === characterId ? s.extras : []);
/** HFD2: one more picture of her (once; at most HW_EXTRAS_MAX), or one taken out. Pure. */
export function hwSetExtra(s: HwSettings, characterId: string | null, url: string, on: boolean): HwSettings {
  const mine = s.herFor === (characterId ?? "");
  const now = mine ? s.extras.filter((u) => u !== url) : [];
  const extras = on ? [...now, url].slice(0, HW_EXTRAS_MAX) : now;
  return mine ? { ...s, extras } : { ...s, her: {}, herFor: characterId ?? "", outfitLabel: "", extras, vids: null };
}
/** HFD4: her videos for this bar: the bar's pick for HER (a url it no longer knows keeps the role its file's name says),
 *  else hers. Pure. */
export function hwVidsOf(s: Pick<HwSettings, "vids" | "herFor">, characterId: string | null, own: readonly HwVideo[]): HwVideo[] {
  if (!characterId || s.herFor !== characterId || s.vids === null) return [...own];
  return s.vids.map((url) => own.find((v) => v.url === url) ?? { url, role: hwVideoRoleOf("", url) });
}
/** HFD4: her videos picked for this bar (null = hers again). Pure. */
export function hwSetVids(s: HwSettings, characterId: string | null, vids: readonly string[] | null): HwSettings {
  const mine = s.herFor === (characterId ?? "");
  const v = vids === null ? null : [...new Set(vids)].slice(0, HW_VIDEOS_MAX);
  return mine ? { ...s, vids: v } : { ...s, her: {}, herFor: characterId ?? "", outfitLabel: "", extras: [], vids: v };
}
/** HFD8 (the owner 12-13 09:56Z: "the defaults dont get replaced for aria??"): the character switched in the bar
 *  (keep/followHer) — what was picked or taken out for another character goes, so each character starts from her own
 *  suggested pictures, a character picked again too (her ones taken out earlier came back as gaps). Pure. */
export function hwForHer(s: HwSettings, characterId: string | null): HwSettings {
  return s.herFor === "" || s.herFor === (characterId ?? "") ? s : { ...s, her: {}, herFor: "", outfitLabel: "", extras: [], vids: null };
}
/** HFD4: a video's token (@Video2 …) in the order HappyWan gets them. Pure. */
export const hwVideoTagOf = (videos: readonly HwVideo[], url: string | null | undefined): string => (url ? (hwVideosOf(videos).find((v) => v.url === url)?.token ?? "") : "");

/** the tag each picture has (@Image1 …) in the order HappyWan gets them. Pure. */
export function hwTagOf(refs: HwRefs, url: string | null | undefined, extras: readonly string[] = []): string {
  return url ? (hwImagesOf(refs, extras).find((i) => i.url === url)?.token ?? "") : "";
}

/** EP1 (the owner 12-13: "the prompt actually has the mechanic to track the references … it should be working on Motion
 *  Control"): every reference's tag as the tiles, the @ menu and the prompt's chips show it, in the order HappyWan gets
 *  them — the reel = vid1 (what Control makes of it is HappyWan's 视频1), her videos vid2 …, her pictures img1 …. Pure. */
export function hwTagRefs(o: { reel: string | null; videos: readonly HwVideo[]; refs: HwRefs; extras: readonly string[] }): { tag: string; url: string; kind: "image" | "video" }[] {
  return [
    ...(o.reel ? [{ tag: "vid1", url: o.reel, kind: "video" as const }] : []),
    ...hwVideosOf(o.videos).map((v) => ({ tag: appTagOf(v.token), url: v.url, kind: "video" as const })),
    ...hwImagesOf(o.refs, o.extras).map((i) => ({ tag: appTagOf(i.token), url: i.url, kind: "image" as const })),
  ];
}
/** EP1: the engine's prompt as the box shows it — the app's tags (@img1 / @vid1), the same words. Pure. */
export const hwBoxPrompt = (o: Parameters<typeof hwBarPrompt>[0]): string => normalizeTags(hwBarPrompt(o));
/** EP1: the box's prompt as the run gets it — the video models' @Image1 / @Video1 (HappyWan's 图1 / 视频1 only on the
 *  wire, lib/models/promptWire.ts). Pure. */
export const hwSentPrompt = (box: string): string => toModelPrompt(box, HW_MODEL, "video");

/** HFD2: the engine's prompt for what the bar sends, as the prompt box shows it (the depth maps: {scene} where Gemini's
 *  description goes). Pure. */
export function hwBarPrompt(o: { refs: HwRefs; extras: readonly string[]; videos?: readonly HwVideo[]; s: Pick<HwSettings, "outfitLabel" | "control">; description: string }): string {
  return hwPrompt({ refs: o.refs, extras: o.extras, videos: o.videos, description: o.description, outfitWords: o.refs.outfit ? o.s.outfitLabel : "", control: o.s.control, scene: hwHasScene(o.s.control) ? HW_SCENE_TOKEN : "" });
}

// ── Generate ───────────────────────────────────────────────────────────────────────────────────────────────────────
export type HwReel = { url: string; seconds: number | null };

/** why Generate can't go (null: it can). Pure. */
export function hwBlocked(o: { reel: HwReel | null; reading: boolean; characterId: string | null; refs: HwRefs; extras?: readonly string[]; videos?: readonly HwVideo[]; clipSeconds?: number | null; videoSeconds?: number | null }): string | null {
  if (!o.reel) return "Put the reel in the bar: its movement drives her.";
  if (o.reel.seconds === null) return o.reading ? "Reading the reel's length." : "The reel's length could not be read. Try another reel.";
  if (o.reel.seconds < HW_CLIP_MIN_S) return `The reel is shorter than ${HW_CLIP_MIN_S} s.`;
  if (!o.characterId) return "Pick her.";
  // HFD2: her places are suggestions — one picture of her is enough
  if (hwNoHer(o.refs, o.extras, o.videos)) return HW_NO_HER;
  // HFD4: HappyWan takes 45 s of videos in all — the reel's clip and her videos together
  const total = (o.clipSeconds ?? 0) + Math.ceil((o.videoSeconds ?? 0) - 1e-6);
  if (o.videos?.length && o.clipSeconds && o.videoSeconds && total > HW_VIDEO_TOTAL_S)
    return `HappyWan takes ${HW_VIDEO_TOTAL_S} s of videos in all: the reel's ${o.clipSeconds} s and her videos' ${Math.ceil(o.videoSeconds - 1e-6)} s are ${total} s. Take one of her videos out.`;
  return null;
}

/** her description for this engine (her page's "Her description", unless switched off there for Motion control). Pure. */
export const hwDescriptionOf = (c: Pick<CharacterWithAssets, "settings"> | null): string =>
  c ? (pressLook(readStoredLook(c.settings?.look), "happywan", readKrea2Config(c.settings?.krea2)?.details)?.description ?? "") : "";

/** the run's inputs (the system workflow "Motion control" — lib/happywan/model.ts hwDefinition). Pure. */
export function hwRunInputs(o: { reel: string; characterId: string | null; refs: HwRefs; extras?: readonly string[]; videos?: readonly HwVideo[]; s: HwSettings; description: string; gender: unknown; sent: Record<string, unknown> }): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o.sent)) if (!HW_OWN_FIELDS.includes(k) && k !== "resolution" && v !== null && v !== undefined && v !== "") params[k] = v;
  const refs: Record<string, string> = {};
  for (const k of HW_REF_KEYS) if (o.refs[k]) refs[k] = o.refs[k]!;
  // EP1: the box's tags (@img1 / @vid1) as HappyWan's run reads them (@Image1 / @Video1)
  const prompt = hwSentPrompt(o.s.prompt.trim());
  return {
    reel: o.reel,
    ...(o.characterId ? { characterId: o.characterId } : {}),
    ...refs,
    ...(o.extras?.length ? { extras: [...o.extras] } : {}),
    // HFD4: her videos after the reel (@Video2 …)
    ...(o.videos?.length ? { videos: o.videos.map((v) => ({ url: v.url, role: v.role })) } : {}),
    ...(prompt ? { prompt } : {}),
    ...(o.s.outfitLabel && o.refs.outfit ? { outfitWords: o.s.outfitLabel } : {}),
    ...(o.description ? { description: o.description } : {}),
    control: o.s.control,
    // HFD1: a depth map carries no colour — Gemini describes the place (the account's OpenRouter key); HFD2: with the
    // bar's own prompt, only when it says where ({scene})
    ...(hwHasScene(o.s.control) && (!prompt || prompt.includes(HW_SCENE_TOKEN)) ? { scene: true } : {}),
    ...(o.s.control === "skeleton" ? { samPrompt: samPromptFor(o.gender) } : {}),
    ...(typeof o.sent.resolution === "string" && o.sent.resolution ? { resolution: o.sent.resolution } : {}),
    params,
  };
}

// ── EP2: what Generate sends HappyWan, for the Studio's "Inputs" popup (lib/studio/sentView.ts) ───────────────────────
/** what HappyWan gets for one press — as the run's recipe sends it (src/lib/recipes/happywan.ts): her pictures as
 *  reference_images (img1 …), the driver first in reference_videos (vid1 — made from the reel during the run, unless
 *  Control is None), her videos after it (vid2 …), the prompt (the box's, or the engine's for what is sent; {scene} =
 *  Gemini's words, written during the run), as long as the clip, at the resolution picked, the rest of its settings. Pure. */
export function hwSentView(o: {
  reel: string | null;
  videos: readonly HwVideo[];
  refs: HwRefs;
  extras: readonly string[];
  /** the prompt box as it shows (app tags) */
  box: string;
  control: HwControl;
  /** the clip's whole seconds (null: not read yet) */
  seconds: number | null;
  /** HappyWan's settings as the bar sends them (sentSettings) */
  sent: Record<string, unknown>;
  fields?: readonly { name: string; label?: string }[];
  preview?: { src: string; poster: string } | null;
}): SentView {
  const c = HW_CONTROLS.find((x) => x.key === o.control) ?? HW_CONTROLS[0];
  const made = o.control === "none" ? "" : `${c.label}, made from the reel during the run`;
  const refs: SentView["refs"] = [
    ...hwImagesOf(o.refs, o.extras).map((i) => ({ tag: appTagOf(i.token), url: i.url, kind: "image" as const })),
    ...(o.reel ? [{ tag: "vid1", url: o.reel, kind: "video" as const, ...(made ? { made } : { label: `The reel's first ${o.seconds ?? hwMaxSecondsOf(o.control)} s` }) }] : []),
    ...hwVideosOf(o.videos).map((v) => ({ tag: appTagOf(v.token), url: v.url, kind: "video" as const })),
  ];
  const prompt = hwSentPrompt(o.box);
  const scene = hwHasScene(o.control) && prompt.includes(HW_SCENE_TOKEN);
  const label = (k: string) => o.fields?.find((f) => f.name === k)?.label?.trim() || fieldWords(k);
  const settings: SentView["settings"] = [
    { label: label("resolution"), value: sentValueOf(o.sent.resolution) || "480p" },
    { label: label("duration"), value: o.seconds ? `${o.seconds} s (the clip)` : "the clip's length" },
    ...Object.entries(o.sent).flatMap(([k, v]) => (HW_OWN_FIELDS.includes(k) || k === "resolution" || !settingValueOf(k, v) ? [] : [{ label: label(k), value: settingValueOf(k, v) }])),
  ];
  return {
    model: "HappyWan Reference-to-video",
    control: { label: c.label, says: c.says, preview: o.preview ?? null },
    refs,
    prompt,
    later: scene ? [{ token: HW_SCENE_TOKEN, says: "Gemini 3.8 Flash watches the reel and writes its place, colours and light here during the run" }] : [],
    settings,
    notes: [],
  };
}

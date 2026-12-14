// HW1 (2026-12-12, docs/changes/2026-12-12-happywan-swap-hw1.md): the Video Studio's "Motion control" engine (HW2: the
// owner's name for it, 12-12 15:34Z) — its id, words, the bar's settings (kept in the draft as primitives,
// draft.settings[HW_ENGINE]), what drives her (HW2: Skeleton · Depth map · None, a pick open to more), her pictures (hers
// by default, the bar's picks over them), why Generate can't go, and the run's inputs. PURE.
// HFD4 (the owner 12-13: "instead of the image references, we're gonna use video references"): a character with 360°
// videos on her page (characters.turn.videos) gets them as her suggested references in place of her pictures; × takes
// one out, ↶ puts hers back, pictures can still be added; the prompt is the video one (lib/happywan/model.ts).
// HFD8 (12-13 09:56Z): her defaults are her pictures again, never videos; a character switch starts her from hers.
// OF1 (12-14, docs/changes/2026-12-14-motion-picture-jobs-of1.md): an Outfits group of its own (several pictures, a Library
// outfit lands there by itself; her clothes come only from there), her grey pictures known as grey, and Gemini 3.8 Flash
// reads her pictures on every press (the run's "sort" step) — the bar sends what it should read.
// OF3 (12-14 06:17–06:19Z): a Props group (up to 3; a Library Props picture lands there by itself; kept across a character
// switch — they are the scene's, not hers) and a Notes box whose words the prompt's NOTES line says as written.
// MP1 (12-14 08:17Z: "make sure i can select which one i want in motion control"): the Model pick — HappyWan (the
// default, what every press called before) or HappyWan Prime; the bar reads the picked one's Atlas schema and quote.
// A press = one run of the system workflow "Motion control" (lib/happywan/model.ts): the reel's first seconds, what
// drives her, one HappyWan Reference-to-video call — a Studio try like any engine's.
import { pickAsset, slotOfAsset, type CharacterWithAssets } from "@/lib/characters";
import { BODY_SLOT, BUST_UP_SLOT } from "@/lib/characterSlots";
import { SWAP_BODY_LABEL, SWAP_BUST_LABEL } from "@/lib/characterSwap/herBody";
import { pressLook, readStoredLook } from "@/lib/characterSwap/look";
import { samPromptFor } from "@/lib/characterSwap/templates";
import { readKrea2Config } from "@/lib/krea2/loras";
import {
  HW_CLIP_MIN_S, HW_CONTROL_DEFAULT, HW_EXTRAS_MAX, HW_MODEL, HW_NO_HER, HW_NOTES_MAX, HW_OUTFITS_MAX, HW_OWN_FIELDS, HW_PROPS_MAX, HW_REF_KEYS, HW_SCENE_TOKEN, HW_VIDEO_TOTAL_S, HW_VIDEOS_MAX,
  HW_CONTROLS, hwControlOf, hwHasScene, hwImagesOf, hwMaxSecondsOf, hwModelName, hwModelOf, hwNeedsSort, hwNoHer, hwPrompt, hwVideoOrder, hwVideoRoleOf, hwVideosOf, outfitWordsOf,
  type HwControl, type HwGrey, type HwOutfit, type HwProp, type HwRefKey, type HwRefs, type HwVideo,
} from "@/lib/happywan/model";
import type { StudioValue } from "@/lib/studio/play";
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
  /** OF1: the Inputs popup's note — the prompt there is before Gemini's read */
  readNote: "During the run Gemini 3.8 Flash reads her pictures (a small call on your OpenRouter key): it grades her body into the BODY line, writes how she wears the outfit into the OUTFIT line, sorts each picture you added (face, bust, body, back or other), puts an outfit without a Library description in words and says what each prop replaces in the reel. The FACE, BODY, OUTFIT, PROPS and OTHER lines then follow what it read.",
  /** ET2: the Scene description's ? (Depth map, Depth map + face, 3D previs) */
  sceneTip: "On: Gemini 3.8 Flash watches the reel during the run and writes its place, colours and light into the prompt, each place in order when the reel moves to another (a small call on your OpenRouter key). The grey drivers need it most: HappyWan can't see the room's colours or light in them. Off: no Gemini.",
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
/** her own: her face ★ (01), her bust-up (06) and her body front (08) from her References page — OF9 (the owner 12-14
 *  08:48Z: "i rather have the references from the references page be used"); an empty 06 / 08 falls back to her grey swap
 *  extra ("Bust, clothes grey" / "Body, no face, clothes grey"), then the body to her body ★. The outfits are the Outfits
 *  group's (OF1). OF6 (07:27Z): the second angle and the expressions places start empty — a picture picked or dropped
 *  there still goes in, after her face. Pure. */
export function hwHerDefaults(c: CharacterWithAssets | null): HwRefs {
  if (!c) return { face: null, angle: null, expressions: null, bust: null, body: null };
  const extras = c.assets?.extra ?? [];
  const grey = (label: string) => extras.find((a) => same(a.label, label))?.url ?? null;
  return {
    face: pickAsset(c, "face")?.asset.url ?? null,
    angle: null,
    expressions: null,
    bust: extras.find((a) => slotOfAsset(a) === BUST_UP_SLOT)?.url ?? grey(SWAP_BUST_LABEL),
    body: (c.assets?.body ?? []).find((a) => slotOfAsset(a) === BODY_SLOT)?.url ?? grey(SWAP_BODY_LABEL) ?? pickAsset(c, "body")?.asset.url ?? null,
  };
}
/** OF1: which of the bust / body places hold her grey swap pictures ("Bust, clothes grey", "Body, no face, clothes grey" —
 *  the prompt names their grey clothes and the white circle); another picture there (her body ★, one dropped on it) is
 *  not grey. Pure. */
export function hwGreyOf(c: CharacterWithAssets | null, refs: Pick<HwRefs, "bust" | "body">): HwGrey {
  const extras = c?.assets?.extra ?? [];
  const greyUrl = (label: string) => extras.find((a) => same(a.label, label))?.url ?? null;
  return { bust: !!refs.bust && refs.bust === greyUrl(SWAP_BUST_LABEL), body: !!refs.body && refs.body === greyUrl(SWAP_BODY_LABEL) };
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
  /** OF1: the Outfits group, picked for `herFor`: each picture with its Library description ("" = not from the Library:
   *  Gemini words it during the run) */
  outfits: HwOutfitPick[];
  /** HFD2: more pictures of her, picked for `herFor` (after her six places) */
  extras: string[];
  /** OF3: the Props group (not hers: kept across a character switch), each with its Library name ("" = Gemini words it) */
  props: HwOutfitPick[];
  /** OF3: the Notes box ("" = none): the prompt's NOTES line */
  note: string;
  // ET2 (the owner 12-13 10:18Z: "there should not be a need to write the prompt in motion control we already have our
  // predefined structure"): no prompt box and no template any more — the prompt is always the engine's, written for the
  // Control (an older draft's typed prompt / template is not read, so nothing unseen is sent)
  /** HFD4: her videos sent, picked for `herFor` (null = hers, her page's 360° videos; [] = none) */
  vids: string[] | null;
  /** HW2: what drives her movement (the bar's Control) */
  control: HwControl;
  /** ET2 (the owner 12-13 10:11Z, his card pick "Add a Scene description tick"): the Scene description ticked off — a
   *  control whose driver is grey (hwHasScene) then gets no Gemini sentence; false (default) = on */
  noScene: boolean;
  /** MP1: the HappyWan the press calls (hwModelOf: HappyWan unless HappyWan Prime was picked) */
  model: string;
  /** HappyWan's own settings (its Atlas schema's: resolution, ratio, sound …) */
  params: Record<string, StudioValue>;
};
/** OF1: one picture of the Outfits group and its Library description ("" = not from the Library) */
export type HwOutfitPick = { url: string; label: string };
export const HW_DEFAULTS: HwSettings = { her: {}, herFor: "", outfits: [], extras: [], props: [], note: "", vids: null, control: HW_CONTROL_DEFAULT, noScene: false, model: HW_MODEL, params: {} };

const str = (v: unknown): string => (typeof v === "string" ? v : "");
/** OF1: the Outfits group as the draft keeps it (JSON of { url, label }); a draft from before OF1 kept one outfit as
 *  her.outfit + outfitLabel. Pure. */
function picksOf(r: Record<string, StudioValue>, key: "outfits" | "props", max: number): HwOutfitPick[] {
  let list: unknown = [];
  try {
    list = typeof r[key] === "string" ? JSON.parse(r[key] as string) : [];
  } catch {
    list = [];
  }
  const out: HwOutfitPick[] = [];
  const one = key === "outfits" ? str(r["her.outfit"]) : "";
  for (const v of [...(one ? [{ url: one, label: str(r.outfitLabel) }] : []), ...(Array.isArray(list) ? list : [])]) {
    const url = v && typeof v === "object" ? str((v as { url?: unknown }).url).trim() : "";
    if (url && !out.some((o) => o.url === url)) out.push({ url, label: str((v as { label?: unknown }).label) });
  }
  return out.slice(0, max);
}
const outfitsOf = (r: Record<string, StudioValue>): HwOutfitPick[] => picksOf(r, "outfits", HW_OUTFITS_MAX);
export function readHwSettings(raw: Record<string, StudioValue> | undefined): HwSettings {
  const r = raw ?? {};
  const her: HwSettings["her"] = {};
  for (const k of HW_REF_KEYS) if (typeof r[`her.${k}`] === "string") her[k] = r[`her.${k}`] as string;
  const params: Record<string, StudioValue> = {};
  for (const [k, v] of Object.entries(r)) if (k.startsWith("p.") && !HW_OWN_FIELDS.includes(k.slice(2))) params[k.slice(2)] = v;
  const extras = [...new Set(str(r.extras).split("\n").map((u) => u.trim()).filter(Boolean))].slice(0, HW_EXTRAS_MAX);
  const vids = typeof r.vids === "string" ? [...new Set(r.vids.split("\n").map((u) => u.trim()).filter(Boolean))].slice(0, HW_VIDEOS_MAX) : null;
  return { her, herFor: str(r.herFor), outfits: outfitsOf(r), extras, props: picksOf(r, "props", HW_PROPS_MAX), note: str(r.note).slice(0, HW_NOTES_MAX), vids, control: hwControlOf(r.control), noScene: r.noScene === true, model: hwModelOf(r.model), params };
}
export function hwSettingsValue(s: HwSettings): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = {};
  if (s.herFor) out.herFor = s.herFor;
  for (const k of HW_REF_KEYS) if (s.her[k] !== undefined) out[`her.${k}`] = s.her[k]!;
  if (s.outfits.length) out.outfits = JSON.stringify(s.outfits.map((o) => ({ url: o.url, label: o.label })));
  if (s.extras.length) out.extras = s.extras.join("\n");
  if (s.props.length) out.props = JSON.stringify(s.props.map((o) => ({ url: o.url, label: o.label })));
  if (s.note.trim()) out.note = s.note;
  if (s.vids) out.vids = s.vids.join("\n");
  if (s.control !== HW_CONTROL_DEFAULT) out.control = s.control;
  if (s.noScene) out.noScene = true;
  // MP1: kept only when another than the default (a draft without it = HappyWan)
  if (s.model !== HW_MODEL) out.model = s.model;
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
/** one of her pictures for this bar: a url, null (taken out), undefined (hers back). Pure. */
export function hwSetHer(s: HwSettings, characterId: string | null, k: HwRefKey, v: string | null | undefined): HwSettings {
  const mine = s.herFor === (characterId ?? "");
  const her = mine ? { ...s.her } : {};
  if (v === undefined) delete her[k];
  else her[k] = v ?? "";
  return { ...s, her, herFor: characterId ?? "", outfits: mine ? s.outfits : [], extras: mine ? s.extras : [], vids: mine ? s.vids : null };
}
/** OF1: the Outfits group for this bar (picked for another character = none). Pure. */
export const hwOutfitPicksOf = (s: Pick<HwSettings, "outfits" | "herFor">, characterId: string | null): HwOutfitPick[] => (!!characterId && s.herFor === characterId ? s.outfits : []);
/** OF1: the outfits as the prompt and the run take them: each with its Library words (before " · "). Pure. */
export const hwOutfitsOf = (picks: readonly HwOutfitPick[]): HwOutfit[] => picks.map((o) => ({ url: o.url, words: outfitWordsOf(o.label) }));
/** OF1: one outfit picture added (once; at most HW_OUTFITS_MAX; its Library description) or taken out. Pure. */
export function hwSetOutfit(s: HwSettings, characterId: string | null, url: string, on: boolean, label = ""): HwSettings {
  const mine = s.herFor === (characterId ?? "");
  const now = mine ? s.outfits.filter((o) => o.url !== url) : [];
  const outfits = on ? [...now, { url, label }].slice(0, HW_OUTFITS_MAX) : now;
  return mine ? { ...s, outfits } : { ...s, her: {}, herFor: characterId ?? "", outfits, extras: [], vids: null };
}
/** OF1: a picture that goes to Outfits by itself: a Library outfit (its kind, else its file under wardrobe/…/outfit/).
 *  Anything else lands with her pictures; Outfits takes it only when it is dropped there. Pure. */
export const hwIsOutfitPic = (p: { from: string; url: string; lib?: string }): boolean =>
  p.from === "Library" && (p.lib ? p.lib === "outfit" : /\/wardrobe\/[^/]+\/outfit\//.test(p.url));
/** OF3: the props as the prompt and the run take them: each with its Library name (before " · "). Pure. */
export const hwPropsOf = (picks: readonly HwOutfitPick[]): HwProp[] => picks.map((o) => ({ url: o.url, words: outfitWordsOf(o.label) }));
/** OF3: one prop picture added (once; at most HW_PROPS_MAX; its Library name) or taken out — the scene's, for any
 *  character. Pure. */
export function hwSetProp(s: HwSettings, url: string, on: boolean, label = ""): HwSettings {
  const now = s.props.filter((o) => o.url !== url);
  return { ...s, props: on ? [...now, { url, label }].slice(0, HW_PROPS_MAX) : now };
}
/** OF3: a picture that goes to Props by itself: a Library Props picture (kind "misc", else its file under
 *  wardrobe/…/misc/). Pure. */
export const hwIsPropPic = (p: { from: string; url: string; lib?: string }): boolean =>
  p.from === "Library" && (p.lib ? p.lib === "misc" : /\/wardrobe\/[^/]+\/misc\//.test(p.url));
/** HFD2: her other pictures for this bar (picked for another character = none). Pure. */
export const hwExtrasOf = (s: Pick<HwSettings, "extras" | "herFor">, characterId: string | null): string[] => (!!characterId && s.herFor === characterId ? s.extras : []);
/** HFD2: one more picture of her (once; at most HW_EXTRAS_MAX), or one taken out. Pure. */
export function hwSetExtra(s: HwSettings, characterId: string | null, url: string, on: boolean): HwSettings {
  const mine = s.herFor === (characterId ?? "");
  const now = mine ? s.extras.filter((u) => u !== url) : [];
  const extras = on ? [...now, url].slice(0, HW_EXTRAS_MAX) : now;
  return mine ? { ...s, extras } : { ...s, her: {}, herFor: characterId ?? "", outfits: [], extras, vids: null };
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
  return mine ? { ...s, vids: v } : { ...s, her: {}, herFor: characterId ?? "", outfits: [], extras: [], vids: v };
}
/** HFD8 (the owner 12-13 09:56Z: "the defaults dont get replaced for aria??"): the character switched in the bar
 *  (keep/followHer) — what was picked or taken out for another character goes, so each character starts from her own
 *  suggested pictures, a character picked again too (her ones taken out earlier came back as gaps). Pure. */
export function hwForHer(s: HwSettings, characterId: string | null): HwSettings {
  return s.herFor === "" || s.herFor === (characterId ?? "") ? s : { ...s, her: {}, herFor: "", outfits: [], extras: [], vids: null };
}
/** HFD4: a video's token (@Video2 …) in the order HappyWan gets them. Pure. */
export const hwVideoTagOf = (videos: readonly HwVideo[], url: string | null | undefined): string => (url ? (hwVideosOf(videos).find((v) => v.url === url)?.token ?? "") : "");

/** the tag each picture has (@Image1 …) in the order HappyWan gets them. Pure. */
export function hwTagOf(refs: HwRefs, url: string | null | undefined, extras: readonly string[] = [], outfits: readonly HwOutfit[] = [], props: readonly HwProp[] = []): string {
  return url ? (hwImagesOf(refs, extras, outfits, props).find((i) => i.url === url)?.token ?? "") : "";
}

/** EP1 (the owner 12-13: "the prompt actually has the mechanic to track the references … it should be working on Motion
 *  Control"): every reference's tag as the tiles, the @ menu and the prompt's chips show it, in the order HappyWan gets
 *  them — the reel = vid1 (what Control makes of it is HappyWan's 视频1), her videos vid2 …, her pictures img1 …. Pure. */
export function hwTagRefs(o: { reel: string | null; videos: readonly HwVideo[]; refs: HwRefs; extras: readonly string[]; outfits?: readonly HwOutfit[]; props?: readonly HwProp[] }): { tag: string; url: string; kind: "image" | "video" }[] {
  return [
    ...(o.reel ? [{ tag: "vid1", url: o.reel, kind: "video" as const }] : []),
    ...hwVideosOf(o.videos).map((v) => ({ tag: appTagOf(v.token), url: v.url, kind: "video" as const })),
    ...hwImagesOf(o.refs, o.extras, o.outfits, o.props).map((i) => ({ tag: appTagOf(i.token), url: i.url, kind: "image" as const })),
  ];
}
/** EP1: the engine's prompt as the box shows it — the app's tags (@img1 / @vid1), the same words. Pure. */
export const hwBoxPrompt = (o: Parameters<typeof hwBarPrompt>[0]): string => normalizeTags(hwBarPrompt(o));
/** EP1: the box's prompt as the run gets it — the video models' @Image1 / @Video1 (HappyWan's 图1 / 视频1 only on the
 *  wire, lib/models/promptWire.ts; MP1: HappyWan Prime's the same). Pure. */
export const hwSentPrompt = (box: string, model: string = HW_MODEL): string => toModelPrompt(box, hwModelOf(model), "video");

/** HFD2: the engine's prompt for what the bar sends, as the Inputs popup shows it before the run (the depth maps: {scene}
 *  where Gemini's description goes; OF1: before Gemini's read — no body words, an added picture with her face pictures,
 *  an outfit with its Library words). Pure. */
export function hwBarPrompt(o: { refs: HwRefs; extras: readonly string[]; outfits: readonly HwOutfit[]; props?: readonly HwProp[]; videos?: readonly HwVideo[]; grey: HwGrey; s: Pick<HwSettings, "control"> & { noScene?: boolean; note?: string }; description: string }): string {
  return hwPrompt({ refs: o.refs, extras: o.extras, outfits: o.outfits, props: o.props, videos: o.videos, grey: o.grey, description: o.description, control: o.s.control, scene: hwSceneOn(o.s) ? HW_SCENE_TOKEN : "", notes: o.s.note ?? "" });
}
/** ET2: the Scene description runs — a grey driver (the depth maps, the 3D previs) with its tick on. Pure. */
export const hwSceneOn = (s: { control: HwControl; noScene?: boolean }): boolean => hwHasScene(s.control) && !s.noScene;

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
  // OF1: her list takes 5 more (a draft from before kept up to 6)
  if ((o.extras?.length ?? 0) > HW_EXTRAS_MAX) return `Her list takes ${HW_EXTRAS_MAX} more pictures. Take one out.`;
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
export function hwRunInputs(o: { reel: string; characterId: string | null; refs: HwRefs; extras?: readonly string[]; outfits?: readonly HwOutfit[]; props?: readonly HwProp[]; grey: HwGrey; videos?: readonly HwVideo[]; s: HwSettings; description: string; gender: unknown; sent: Record<string, unknown> }): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o.sent)) if (!HW_OWN_FIELDS.includes(k) && k !== "resolution" && v !== null && v !== undefined && v !== "") params[k] = v;
  const refs: Record<string, string> = {};
  for (const k of HW_REF_KEYS) if (o.refs[k]) refs[k] = o.refs[k]!;
  return {
    reel: o.reel,
    ...(o.characterId ? { characterId: o.characterId } : {}),
    ...refs,
    ...(o.extras?.length ? { extras: [...o.extras] } : {}),
    // HFD4: her videos after the reel (@Video2 …)
    ...(o.videos?.length ? { videos: o.videos.map((v) => ({ url: v.url, role: v.role })) } : {}),
    // OF1: the Outfits group (each with its Library words), her grey places, and Gemini's read of her pictures
    ...(o.outfits?.length ? { outfits: o.outfits.map((x) => ({ url: x.url, words: x.words })) } : {}),
    // OF3: the Props group (each with its Library name) and the Notes box
    ...(o.props?.length ? { props: o.props.map((x) => ({ url: x.url, words: x.words })) } : {}),
    ...(o.s.note.trim() ? { notes: o.s.note.trim() } : {}),
    grey: (["bust", "body"] as const).filter((k) => o.grey[k]),
    ...(hwNeedsSort(o.refs, o.extras ?? [], o.outfits ?? [], o.props ?? []) ? { sort: true } : {}),
    // ET2: no prompt — the run writes the engine's (src/lib/recipes/happywan.ts hwPromptOf), the bar's very words
    ...(o.description ? { description: o.description } : {}),
    control: o.s.control,
    // HFD1: a depth map carries no colour — Gemini describes the place (the account's OpenRouter key); ET2: whenever the
    // Scene description is ticked
    ...(hwSceneOn(o.s) ? { scene: true } : {}),
    ...(o.s.control === "skeleton" ? { samPrompt: samPromptFor(o.gender) } : {}),
    ...(typeof o.sent.resolution === "string" && o.sent.resolution ? { resolution: o.sent.resolution } : {}),
    // MP1: the HappyWan it calls (always said, so the run's record names it)
    model: hwModelOf(o.s.model),
    params,
  };
}

// ── EP2: what Generate sends HappyWan, for the Studio's "Inputs" popup (lib/studio/sentView.ts) ───────────────────────
/** what HappyWan gets for one press — as the run's recipe sends it (src/lib/recipes/happywan.ts): her pictures as
 *  reference_images (img1 …), the driver first in reference_videos (vid1 — made from the reel during the run, unless
 *  Control is None), her videos after it (vid2 …), the prompt (ET2: always the engine's for what is sent; {scene} =
 *  Gemini's words, written during the run), as long as the clip, at the resolution picked, the rest of its settings. Pure. */
export function hwSentView(o: {
  reel: string | null;
  videos: readonly HwVideo[];
  refs: HwRefs;
  extras: readonly string[];
  outfits?: readonly HwOutfit[];
  props?: readonly HwProp[];
  /** the engine's prompt in the app's tags (hwBoxPrompt) */
  box: string;
  control: HwControl;
  /** ET2: the Scene description ticked off */
  noScene?: boolean;
  /** MP1: the HappyWan it calls (none = HappyWan) */
  model?: string;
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
    ...hwImagesOf(o.refs, o.extras, o.outfits, o.props).map((i) => ({ tag: appTagOf(i.token), url: i.url, kind: "image" as const })),
    ...(o.reel ? [{ tag: "vid1", url: o.reel, kind: "video" as const, ...(made ? { made } : { label: `The reel's first ${o.seconds ?? hwMaxSecondsOf(o.control)} s` }) }] : []),
    ...hwVideosOf(o.videos).map((v) => ({ tag: appTagOf(v.token), url: v.url, kind: "video" as const })),
  ];
  const prompt = hwSentPrompt(o.box, o.model);
  // ET2: the Scene description's tick decides (the engine's prompt then says {scene})
  const scene = hwSceneOn({ control: o.control, noScene: o.noScene }) && prompt.includes(HW_SCENE_TOKEN);
  const label = (k: string) => o.fields?.find((f) => f.name === k)?.label?.trim() || fieldWords(k);
  const settings: SentView["settings"] = [
    { label: label("resolution"), value: sentValueOf(o.sent.resolution) || "480p" },
    { label: label("duration"), value: o.seconds ? `${o.seconds} s (the clip)` : "the clip's length" },
    ...Object.entries(o.sent).flatMap(([k, v]) => (HW_OWN_FIELDS.includes(k) || k === "resolution" || !settingValueOf(k, v) ? [] : [{ label: label(k), value: settingValueOf(k, v) }])),
  ];
  return {
    model: `${hwModelName(o.model)} Reference-to-video`,
    control: { label: c.label, says: c.says, preview: o.preview ?? null },
    refs,
    prompt,
    later: scene ? [{ token: HW_SCENE_TOKEN, says: "Gemini 3.8 Flash watches the reel and writes its place, colours and light here during the run" }] : [],
    settings,
    // OF1: what changes once Gemini has read her pictures
    notes: hwNeedsSort(o.refs, o.extras, o.outfits ?? [], o.props ?? []) ? [HW_WORDS.readNote] : [],
  };
}

// HW1 (2026-12-12, docs/changes/2026-12-12-happywan-swap-hw1.md): the Video Studio's "Motion control" engine (HW2: the
// owner's name for it, 12-12 15:34Z) — its id, words, the bar's settings (kept in the draft as primitives,
// draft.settings[HW_ENGINE]), what drives her (HW2: Skeleton · Depth map · None, a pick open to more), her pictures (hers
// by default, the bar's picks over them), why Generate can't go, and the run's inputs. PURE.
// A press = one run of the system workflow "Motion control" (lib/happywan/model.ts): the reel's first seconds, what
// drives her, one HappyWan Reference-to-video call — a Studio try like any engine's.
import { pickAsset, slotOfAsset, type CharacterWithAssets } from "@/lib/characters";
import { SWAP_BODY_LABEL, SWAP_BUST_LABEL } from "@/lib/characterSwap/herBody";
import { pressLook, readStoredLook } from "@/lib/characterSwap/look";
import { samPromptFor } from "@/lib/characterSwap/templates";
import { readKrea2Config } from "@/lib/krea2/loras";
import {
  HW_CLIP_MIN_S, HW_CONTROL_DEFAULT, HW_EXTRAS_MAX, HW_NO_HER, HW_OWN_FIELDS, HW_PROMPT_MAX, HW_REF_KEYS, HW_SCENE_TOKEN, hwControlOf, hwImagesOf, hwIsDepth, hwMaxSecondsOf, hwNoHer, hwPrompt,
  type HwControl, type HwRefKey, type HwRefs,
} from "@/lib/happywan/model";
import type { StudioValue } from "@/lib/studio/play";

/** the "-video" ending makes it a Video Studio engine (lib/studio/play.ts studioKindOf) */
export const HW_ENGINE = "custom:happywan-video";
export const HW_NAME = "Motion control";
export const isHwEngine = (id: string | null | undefined): boolean => id === HW_ENGINE;

export const HW_WORDS = {
  tag: "Her, moving like the reel: HappyWan from her pictures",
  pane: "HappyWan makes her from her pictures and the outfit, moving like the reel. Control = what it watches: her skeleton over the room, a depth map of the reel (alone or with her face marks for lip-sync), or the reel itself. Her description from her page goes into the prompt.",
  reelNote: (c: HwControl) => `its first ${hwMaxSecondsOf(c)} s drive the movement`,
} as const;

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
  /** HFD2: the prompt box as typed ("" = the engine's, written from what is sent) */
  prompt: string;
  /** HW2: what drives her movement (the bar's Control) */
  control: HwControl;
  /** HappyWan's own settings (its Atlas schema's: resolution, ratio, sound …) */
  params: Record<string, StudioValue>;
};
export const HW_DEFAULTS: HwSettings = { her: {}, herFor: "", outfitLabel: "", extras: [], prompt: "", control: HW_CONTROL_DEFAULT, params: {} };

const str = (v: unknown): string => (typeof v === "string" ? v : "");
export function readHwSettings(raw: Record<string, StudioValue> | undefined): HwSettings {
  const r = raw ?? {};
  const her: HwSettings["her"] = {};
  for (const k of HW_REF_KEYS) if (typeof r[`her.${k}`] === "string") her[k] = r[`her.${k}`] as string;
  const params: Record<string, StudioValue> = {};
  for (const [k, v] of Object.entries(r)) if (k.startsWith("p.") && !HW_OWN_FIELDS.includes(k.slice(2))) params[k.slice(2)] = v;
  const extras = [...new Set(str(r.extras).split("\n").map((u) => u.trim()).filter(Boolean))].slice(0, HW_EXTRAS_MAX);
  return { her, herFor: str(r.herFor), outfitLabel: str(r.outfitLabel), extras, prompt: str(r.prompt).slice(0, HW_PROMPT_MAX), control: hwControlOf(r.control), params };
}
export function hwSettingsValue(s: HwSettings): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = {};
  if (s.herFor) out.herFor = s.herFor;
  for (const k of HW_REF_KEYS) if (s.her[k] !== undefined) out[`her.${k}`] = s.her[k]!;
  if (s.outfitLabel) out.outfitLabel = s.outfitLabel;
  if (s.extras.length) out.extras = s.extras.join("\n");
  if (s.prompt) out.prompt = s.prompt;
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
  return { ...s, her, herFor: characterId ?? "", outfitLabel, extras: mine ? s.extras : [] };
}
/** HFD2: her other pictures for this bar (picked for another character = none). Pure. */
export const hwExtrasOf = (s: Pick<HwSettings, "extras" | "herFor">, characterId: string | null): string[] => (!!characterId && s.herFor === characterId ? s.extras : []);
/** HFD2: one more picture of her (once; at most HW_EXTRAS_MAX), or one taken out. Pure. */
export function hwSetExtra(s: HwSettings, characterId: string | null, url: string, on: boolean): HwSettings {
  const mine = s.herFor === (characterId ?? "");
  const now = mine ? s.extras.filter((u) => u !== url) : [];
  const extras = on ? [...now, url].slice(0, HW_EXTRAS_MAX) : now;
  return mine ? { ...s, extras } : { ...s, her: {}, herFor: characterId ?? "", outfitLabel: "", extras };
}

/** the tag each picture has (图1 …) in the order HappyWan gets them. Pure. */
export function hwTagOf(refs: HwRefs, url: string | null | undefined, extras: readonly string[] = []): string {
  return url ? (hwImagesOf(refs, extras).find((i) => i.url === url)?.token ?? "") : "";
}

/** HFD2: the engine's prompt for what the bar sends, as the prompt box shows it (the depth maps: {scene} where Gemini's
 *  description goes). Pure. */
export function hwBarPrompt(o: { refs: HwRefs; extras: readonly string[]; s: Pick<HwSettings, "outfitLabel" | "control">; description: string }): string {
  return hwPrompt({ refs: o.refs, extras: o.extras, description: o.description, outfitWords: o.refs.outfit ? o.s.outfitLabel : "", control: o.s.control, scene: hwIsDepth(o.s.control) ? HW_SCENE_TOKEN : "" });
}

// ── Generate ───────────────────────────────────────────────────────────────────────────────────────────────────────
export type HwReel = { url: string; seconds: number | null };

/** why Generate can't go (null: it can). Pure. */
export function hwBlocked(o: { reel: HwReel | null; reading: boolean; characterId: string | null; refs: HwRefs; extras?: readonly string[] }): string | null {
  if (!o.reel) return "Put the reel in the bar: its movement drives her.";
  if (o.reel.seconds === null) return o.reading ? "Reading the reel's length." : "The reel's length could not be read. Try another reel.";
  if (o.reel.seconds < HW_CLIP_MIN_S) return `The reel is shorter than ${HW_CLIP_MIN_S} s.`;
  if (!o.characterId) return "Pick her.";
  // HFD2: her places are suggestions — one picture of her is enough
  if (hwNoHer(o.refs, o.extras)) return HW_NO_HER;
  return null;
}

/** her description for this engine (her page's "Her description", unless switched off there for Motion control). Pure. */
export const hwDescriptionOf = (c: Pick<CharacterWithAssets, "settings"> | null): string =>
  c ? (pressLook(readStoredLook(c.settings?.look), "happywan", readKrea2Config(c.settings?.krea2)?.details)?.description ?? "") : "";

/** the run's inputs (the system workflow "Motion control" — lib/happywan/model.ts hwDefinition). Pure. */
export function hwRunInputs(o: { reel: string; characterId: string | null; refs: HwRefs; extras?: readonly string[]; s: HwSettings; description: string; gender: unknown; sent: Record<string, unknown> }): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o.sent)) if (!HW_OWN_FIELDS.includes(k) && k !== "resolution" && v !== null && v !== undefined && v !== "") params[k] = v;
  const refs: Record<string, string> = {};
  for (const k of HW_REF_KEYS) if (o.refs[k]) refs[k] = o.refs[k]!;
  const prompt = o.s.prompt.trim();
  return {
    reel: o.reel,
    ...(o.characterId ? { characterId: o.characterId } : {}),
    ...refs,
    ...(o.extras?.length ? { extras: [...o.extras] } : {}),
    ...(prompt ? { prompt } : {}),
    ...(o.s.outfitLabel && o.refs.outfit ? { outfitWords: o.s.outfitLabel } : {}),
    ...(o.description ? { description: o.description } : {}),
    control: o.s.control,
    // HFD1: a depth map carries no colour — Gemini describes the place (the account's OpenRouter key); HFD2: with the
    // bar's own prompt, only when it says where ({scene})
    ...(hwIsDepth(o.s.control) && (!prompt || prompt.includes(HW_SCENE_TOKEN)) ? { scene: true } : {}),
    ...(o.s.control === "skeleton" ? { samPrompt: samPromptFor(o.gender) } : {}),
    ...(typeof o.sent.resolution === "string" && o.sent.resolution ? { resolution: o.sent.resolution } : {}),
    params,
  };
}

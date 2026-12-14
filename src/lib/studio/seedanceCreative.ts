// SC1 (2026-12-12, docs/changes/2026-12-12-seedance-creative-sc1.md): the Video Studio's "Seedance creative" engine — its
// id, words, the bar's settings (kept in the draft as primitives, draft.settings[SC_ENGINE]), her references (hers by
// default, the bar's picks over them), the labelled products / props / scene, the Creative Engine request the "Write the
// prompt" run is sent, and the Generate try's pictures (his manifest's order). PURE.
// ET2 (2026-12-13, the owner: "seedance prompt is fully written with neon right so we just have to add stuff that neon
// needs to take into consideration and the style"): no prompt box, no Write press — Generate = ONE run of the system
// workflow "Seedance creative" (lib/seedanceCreative/model.ts scVideoDefinition): Neon watches the clip and writes the
// prompt, his checker checks it, Seedance 2.5 Reference-to-video makes the video with @Image1..N in his manifest's order.
// What the bar gives Neon: her references, the labelled pictures, Appeal, Physics, the Length and the note.
// The clip goes to Neon only, never to Seedance.
// SC-1L (2026-12-14, the owner: "in seedance because we use neon we dont have to have all those special extra stuff cause
// neon is smart enough to know whats up right and we just have a note for neon" · "yes please add also audio and video
// references"): no products / props / scene and no names — every file added besides hers is a plain reference (a
// picture, a video or a sound) in her References list; Neon works out what each is, and the note says anything more.
// Seedance gets the pictures, videos and sounds as @Image / @Video / @Audio. The clip stays Neon's alone.

import { pickAsset, type CharacterWithAssets } from "@/lib/characters";
import { descriptionOf, readStoredLook } from "@/lib/characterSwap/look";
import {
  buildAssetManifest, SEEDANCE_MAX_AUDIOS, SEEDANCE_MAX_DURATION_S, SEEDANCE_MAX_VIDEOS, SEEDANCE_MIN_DURATION_S, SEEDANCE_REF_MAX_S, SEEDANCE_REF_MIN_S, SEEDANCE_REF_TOTAL_S,
} from "@/lib/seedance/creativeEngine/manifest";
import type { AppealPreset, AssetManifest, BoundImageSlot, EngineRequest, PhysicsPreset } from "@/lib/seedance/creativeEngine/types";
import { APPEAL_PRESETS, PHYSICS_PRESETS, SC_CLIP_MAX_S, SC_LIMITS, SC_MAX_IMAGES, isCondensed, scSoundOk } from "@/lib/seedanceCreative/model";
import type { RangeAuto, StudioValue } from "@/lib/studio/play";
import { appTagOf } from "@/lib/studio/tags";

/** the "-video" ending makes it a Video Studio engine (lib/studio/play.ts studioKindOf) */
export const SC_ENGINE = "custom:seedance-creative-video";
export const SC_NAME = "Seedance creative";
export const isScEngine = (id: string | null | undefined): boolean => id === SC_ENGINE;

export const SC_WORDS = {
  tag: "An original video: Neon watches a clip, Seedance makes her",
  pane: "Neon watches the clip and sees every reference, then writes the Seedance 2.5 prompt with every reference's tag, and Seedance makes an original video, all in one Generate. The clip is never sent to Seedance.",
  clipNote: "Neon watches it · never sent to Seedance",
} as const;

/** his presets' names in the bar's menus (the defaults first: pronounced, flirty) */
export const PHYSICS_NAMES: Readonly<Record<PhysicsPreset, string>> = { pronounced: "Pronounced", natural: "Natural", subtle: "Subtle" };
export const APPEAL_NAMES: Readonly<Record<AppealPreset, string>> = { flirty: "Flirty", sultry: "Sultry", natural: "Natural", candid: "Candid" };
// ET2 (the owner 12-13 10:09Z: "it should show the difference on hover … a small question mark near it"): each option in
// a line, for the ? beside Appeal and Physics — in short what his block for it (creativeEngine/prompt-builder.ts
// appealGuidance / physicsGuidance) tells Neon; Neon gets the whole block
export const APPEAL_SAYS: Readonly<Record<AppealPreset, string>> = {
  flirty: "Playful and teasing, a creator who knows she looks great: direct eye contact, warm smiles, smirks, lip bites, over-the-shoulder peeks, slight lean-ins, hand and hair touches.",
  sultry: "Slow, confident allure: a lingering gaze into the lens, soft half-smiles, chin tilts, slow head turns, unhurried body language that shows her silhouette.",
  natural: "Photogenic and lively, matching the clip's own mood and expressions: real eye contact, genuine smiles, relaxed confidence.",
  candid: "Unposed and spontaneous, focused on the action; no extra posing for the camera.",
};
export const PHYSICS_SAYS: Readonly<Record<PhysicsPreset, string>> = {
  pronounced: "Weight, gravity and soft-tissue movement on every step, lean and turn: bounce, sway and jiggle on her bust, hips, glutes and thighs, settling after she stops.",
  natural: "Gentle bounce and sway, matched to how fast she really moves.",
  subtle: "Understated, everyday movement: fabric tension and hair movement, little body bounce.",
};

// ── her references ─────────────────────────────────────────────────────────────────────────────────────────────────
export type ScHerKey = "face" | "expressions" | "body" | "outfit";
export const SC_HER_KEYS: readonly ScHerKey[] = ["face", "expressions", "body", "outfit"];
export const SC_HER_NAMES: Readonly<Record<ScHerKey, string>> = { face: "Face", expressions: "Expressions", body: "Body", outfit: "Outfit" };
export type ScHer = Record<ScHerKey, string | null>;

/** her own, as the package wants them: her face ★; her Expressions picture, else her Faces sheet; her Bodies sheet (front ·
 *  side · back — his "3-view body turnaround"), else her body ★; no outfit (one from the Library, when wanted). Pure. */
export function herDefaults(c: CharacterWithAssets | null): ScHer {
  if (!c) return { face: null, expressions: null, body: null, outfit: null };
  const t = c.templates ?? {};
  return {
    face: pickAsset(c, "face")?.asset.url ?? null,
    expressions: pickAsset(c, "expressions")?.asset.url ?? (t.faces || null),
    body: t.bodies || (pickAsset(c, "body")?.asset.url ?? null),
    outfit: null,
  };
}

// ── the bar's settings ─────────────────────────────────────────────────────────────────────────────────────────────
/** an added file: "extra" = another picture of her (from her photos), "reference" = any other picture or a video (SC-1L:
 *  Neon works out what it is). The sounds are the draft's own (draft.sounds, the Studio's sound tiles). */
export type ScItem = { url: string; role: "extra" | "reference"; kind: "image" | "video" };
export type ScSettings = {
  physics: PhysicsPreset;
  appeal: AppealPreset;
  /** what Neon is told besides the clip ("Fun, flirty pasta cooking reel…") */
  note: string;
  // ET2: no prompt, no template, no write in flight any more — Neon writes the prompt in the Generate run (an older
  // draft's prompt / template / write is not read)
  /** her pictures picked for this bar, by the character they were picked for (another character → hers again);
   *  "" = taken out */
  her: Partial<Record<ScHerKey, string>>;
  herFor: string;
  /** the added files in order: her extras, then the references */
  items: ScItem[];
  /** Seedance's own settings (its Atlas schema's: duration, resolution, ratio, sound …) */
  params: Record<string, StudioValue>;
};
export const SC_DEFAULTS: ScSettings = { physics: "pronounced", appeal: "flirty", note: "", her: {}, herFor: "", items: [], params: {} };

const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
/** a stored item's role: SC-1L — an older draft's product / prop / scene is a plain reference now */
const roleOf = (r: string | undefined): ScItem["role"] | null => (r === "extra" ? "extra" : r === "reference" || r === "product" || r === "prop" || r === "scene" ? "reference" : null);

export function readScSettings(raw: Record<string, StudioValue> | undefined): ScSettings {
  const r = raw ?? {};
  const her: ScSettings["her"] = {};
  for (const k of SC_HER_KEYS) if (typeof r[`her.${k}`] === "string") her[k] = r[`her.${k}`] as string;
  // "role \t url \t kind" (an older draft's third field was a name: a picture)
  const items: ScItem[] = [];
  for (const [r0, url, k] of str(r.items).split("\n").map((l) => l.split("\t"))) {
    const role = roleOf(r0);
    if (!role || !/^https?:\/\//.test(url ?? "")) continue;
    const kind = k === "video" && role === "reference" ? "video" : "image";
    if (!items.some((i) => i.url === url && i.role === role)) items.push({ role, url, kind });
  }
  const params: Record<string, StudioValue> = {};
  for (const [k, v] of Object.entries(r)) if (k.startsWith("p.")) params[k.slice(2)] = v;
  return {
    physics: PHYSICS_PRESETS.includes(r.physics as PhysicsPreset) ? (r.physics as PhysicsPreset) : SC_DEFAULTS.physics,
    appeal: APPEAL_PRESETS.includes(r.appeal as AppealPreset) ? (r.appeal as AppealPreset) : SC_DEFAULTS.appeal,
    note: str(r.note),
    her,
    herFor: str(r.herFor),
    items,
    params,
  };
}
export function scSettingsValue(s: ScSettings): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = { physics: s.physics, appeal: s.appeal };
  if (s.note) out.note = s.note;
  if (s.herFor) out.herFor = s.herFor;
  for (const k of SC_HER_KEYS) if (s.her[k] !== undefined) out[`her.${k}`] = s.her[k]!;
  if (s.items.length) out.items = s.items.map((i) => `${i.role}\t${i.url}\t${i.kind}`).join("\n");
  for (const [k, v] of Object.entries(s.params)) out[`p.${k}`] = v;
  return out;
}

/** her references as the bar sends them: hers, with the bar's picks for HER (picked for another character = hers). Pure. */
export function herOf(s: Pick<ScSettings, "her" | "herFor">, characterId: string | null, own: ScHer): ScHer {
  const mine = !!characterId && s.herFor === characterId;
  const pick = (k: ScHerKey) => (mine && s.her[k] !== undefined ? s.her[k] || null : own[k]);
  return { face: pick("face"), expressions: pick("expressions"), body: pick("body"), outfit: pick("outfit") };
}
/** one of her pictures for this bar: a url, null (taken out), undefined (hers back). Pure. */
export function setHerPick(s: ScSettings, characterId: string | null, k: ScHerKey, v: string | null | undefined): ScSettings {
  const her = s.herFor === (characterId ?? "") ? { ...s.her } : {};
  if (v === undefined) delete her[k];
  else her[k] = v ?? "";
  return { ...s, her, herFor: characterId ?? "" };
}
/** HFD8 (the owner 12-13 09:56Z: "the defaults dont get replaced"): the character switched in the bar (keep/followHer) —
 *  her picks and extras made for another character go, so each character starts from her own suggested references, a
 *  character picked again too; the other references stay. Pure. */
export function scForHer(s: ScSettings, characterId: string | null): ScSettings {
  return s.herFor === "" || s.herFor === (characterId ?? "") ? s : { ...s, her: {}, herFor: "", items: s.items.filter((i) => i.role !== "extra") };
}
/** her extras are hers: they stay only while she is the one picked. Pure. */
export const itemsFor = (s: Pick<ScSettings, "items" | "herFor">, characterId: string | null): ScItem[] =>
  s.items.filter((i) => i.role !== "extra" || (!!characterId && s.herFor === characterId));

// ── what Neon is sent and what Seedance gets ───────────────────────────────────────────────────────────────────────
export type ScClip = { url: string; seconds: number | null; width?: number; height?: number };

/** HFD2 (the owner 12-13: "it really expects these three image references … these are the recommended ones, but it
 *  shouldn't be like that"): her places are suggestions — the package's face (@Image1, always there) is her face, else
 *  her first other picture, else her expressions, else her body, taken from where it was. Pure. */
function faceFirst(her: ScHer, extras: readonly ScItem[]): { her: ScHer; extras: readonly ScItem[] } | null {
  if (her.face) return { her, extras };
  if (extras[0]) return { her: { ...her, face: extras[0].url }, extras: extras.slice(1) };
  if (her.expressions) return { her: { ...her, face: her.expressions, expressions: null }, extras };
  if (her.body) return { her: { ...her, face: her.body, body: null }, extras };
  return null;
}
/** her pictures and the other references as his request names them (model + assets: the pictures and videos, then the
 *  sounds); null without any picture of her. Pure. */
export function scBindingOf(o: { her: ScHer; items: readonly ScItem[]; sounds?: readonly { url: string }[]; look?: string }): Pick<EngineRequest, "model" | "assets"> | null {
  const f = faceFirst(o.her, o.items.filter((i) => i.role === "extra"));
  if (!f) return null;
  const look = (o.look ?? "").trim().slice(0, SC_LIMITS.look);
  return {
    model: {
      face: f.her.face!,
      expressions: f.her.expressions,
      body: f.her.body,
      outfit: o.her.outfit,
      extras: f.extras.map((i) => ({ uri: i.url, label: "", role: "character_extra" as const })),
      ...(look ? { look } : {}),
    },
    assets: [
      ...o.items.filter((i) => i.role === "reference").map((i) => ({ uri: i.url, label: "", role: "reference" as const, ...(i.kind === "video" ? { kind: "video" as const } : {}) })),
      ...(o.sounds ?? []).map((x) => ({ uri: x.url, label: "", role: "reference" as const, kind: "audio" as const })),
    ],
  };
}

/** the Creative Engine request (his EngineRequest) the write run is sent; null without the clip or a picture of her. Pure. */
export function scRequestOf(o: { clip: ScClip | null; her: ScHer; items: readonly ScItem[]; sounds?: readonly { url: string }[]; s: ScSettings; look?: string; duration?: number | null; ratio?: string | null }): EngineRequest | null {
  const bound = scBindingOf(o);
  if (!o.clip || !bound) return null;
  const note = o.s.note.trim().slice(0, SC_LIMITS.note);
  return {
    sourceVideo: o.clip.url,
    sourceMeta: { durationSeconds: o.clip.seconds ?? 0, ...(o.clip.width && o.clip.height ? { width: o.clip.width, height: o.clip.height } : {}) },
    ...bound,
    options: {
      physics: o.s.physics,
      appeal: o.s.appeal,
      ...(note ? { note } : {}),
      duration: typeof o.duration === "number" && o.duration > 0 ? o.duration : "auto",
      ratio: o.ratio && o.ratio !== "adaptive" ? (o.ratio as NonNullable<EngineRequest["options"]>["ratio"]) : "auto",
    },
  };
}

/** his manifest for the bar (the tags on the tiles, the order Seedance gets): null when there is no picture of her yet. Pure. */
export function scManifestOf(bound: Pick<EngineRequest, "model" | "assets"> | null): AssetManifest | null {
  if (!bound) return null;
  try {
    // the clip is never one of Seedance's references (includeSourceVideoRef false): the manifest does not read it
    return buildAssetManifest({ ...bound, sourceVideo: "", options: { includeSourceVideoRef: false } });
  } catch {
    return null;
  }
}
/** the tag a file has in the manifest ("@Image3", "@Video1", "@Audio2"), "" when it has none. Pure. */
export const tagOfUrl = (m: AssetManifest | null, url: string | null | undefined): string =>
  url && m ? ([...m.images, ...m.videos, ...m.audios].find((i) => i.uri === url)?.tag ?? "") : "";

// ── EP1 (2026-12-13): the app's tags on the tiles ───────────────────────────────────────────────────────────────────
/** every picture Seedance gets with its tag as the tiles and the Inputs popup show it (img1 … in his manifest's order;
 *  the clip has none: Seedance never gets it). Pure. */
export const scTagRefs = (m: AssetManifest | null): { tag: string; url: string; kind: "image" | "video" | "audio" }[] =>
  m ? sentMedia(m).flatMap((x) => (appTagOf(x.tag) ? [{ tag: appTagOf(x.tag), url: x.url, kind: x.kind }] : [])) : [];

// ── LS1: the Length — Seedance's duration on the bar, Auto = the clip's length ────────────────────────────────────
/** the Length slider: its span, its Auto (the button beside it; null = no clip to be as long as), and the seconds it
 *  sends (null while the clip's length is read). */
export type ScLength = { min: number; max: number; auto: RangeAuto | null; seconds: number | null; waiting: boolean };
/** the Length (LS1, the owner 12-12: "it should be automatic on the video length, but then if we slide it down, then Neon
 *  will summarize this video into like a more compact version"): Seedance's duration, 4 s up to the clip's length
 *  (Seedance makes 30 s at most, so a longer clip starts at 30 and is condensed). Auto (nothing picked, or the Auto
 *  button) = the clip's length; a picked length is kept, never above the clip's. `own` = params.duration; `clip`: its
 *  seconds, undefined while read, null / false = none to read (the slider spans Seedance's 4–30, starting at
 *  `fallback`). Pure. */
export function scLengthOf(own: StudioValue | undefined, clip: number | null | undefined | false, fallback: number): ScLength {
  const min = SEEDANCE_MIN_DURATION_S;
  const clamp = (n: number) => Math.min(SEEDANCE_MAX_DURATION_S, Math.max(min, Math.round(n)));
  const full = typeof clip === "number" && clip > 0 ? clamp(clip) : null;
  const max = full === null ? SEEDANCE_MAX_DURATION_S : Math.max(full, min + 1);
  const hand = typeof own === "number" && own > 0 ? Math.min(max, clamp(own)) : null;
  const offered = clip !== false && clip !== null;
  const on = offered && hand === null;
  return { min, max, auto: offered ? { on, seconds: full } : null, seconds: on ? full : (hand ?? clamp(fallback)), waiting: on && full === null };
}

/** LS2 (the owner 12-12: "this should warn us that this is not the actual length of the video; this is the length that
 *  neon will try to summarize the video to" · "and this is only recommended to lower cost"): the tag under the Length
 *  while Neon condenses the clip, and its hover tip. Below Auto's length it is the owner's pick (to lower the cost); at
 *  it, Seedance's 30 s cap makes it. null = the clip's own length (or none read yet). Pure. */
export function scCondenseOf(clipSeconds: number | null | undefined, l: Pick<ScLength, "seconds" | "auto"> | null): { text: string; name: string; say: string } | null {
  const t = l?.seconds;
  if (typeof clipSeconds !== "number" || typeof t !== "number" || !isCondensed(clipSeconds, t)) return null;
  const clip = Math.round(clipSeconds);
  const picked = t < (l?.auto?.seconds ?? t);
  return {
    text: `Neon summarizes ${clip} s → ${t} s`,
    name: "Not the clip's length",
    say: picked
      ? `Your clip is ${clip} s. Neon summarizes it into ${t} s and Seedance makes a ${t} s video. Only recommended to lower the cost.`
      : `Your clip is ${clip} s and Seedance makes ${t} s at most, so Neon summarizes it into a ${t} s video.`,
  };
}

/** her description (her page's "Her description"), as his model.look. Pure. */
export const lookOf = (c: Pick<CharacterWithAssets, "settings"> | null): string => (c ? descriptionOf(readStoredLook(c.settings?.look)) : "");

/** why Generate can't go (null: it can) — ET2: the one press (Neon writes, then Seedance). Pure. */
export const SC_NO_HER = "Add a picture of her: her face, expressions, body or any other picture of her.";
/** SC-1L: a reference video's or sound's length (undefined while read, null when it could not be read) */
export type ScTimed = { url: string; seconds: number | null | undefined };
export function scBlocked(o: { clip: ScClip | null; reading?: boolean; her: ScHer; images: number; extras?: number; videos?: readonly ScTimed[]; sounds?: readonly ScTimed[] }): string | null {
  if (!o.clip) return "Put the clip in the bar: Neon watches it to write the prompt.";
  if (o.clip.seconds === null) return o.reading ? "Reading the clip's length." : "The clip's length could not be read. Try another clip.";
  if (o.clip.seconds > SC_CLIP_MAX_S + 0.5) return `The clip is ${Math.round(o.clip.seconds)} s: Neon watches at most ${SC_CLIP_MAX_S} s. Use a shorter clip.`;
  if (!o.her.face && !o.her.expressions && !o.her.body && !o.extras) return SC_NO_HER;
  if (o.images > SC_MAX_IMAGES) return `${o.images} pictures: Neon sees at most ${SC_MAX_IMAGES}. Take some out.`;
  return timedBlocked(o.videos ?? [], "video", SEEDANCE_MAX_VIDEOS) ?? timedBlocked(o.sounds ?? [], "sound", SEEDANCE_MAX_AUDIOS);
}
/** SC-1L: Seedance 2.5's rule for reference videos and sounds — at most 10 of a kind, each 2–30 s, 30 s in all; a
 *  sound WAV or MP3. Pure. */
function timedBlocked(list: readonly ScTimed[], what: "video" | "sound", max: number): string | null {
  if (!list.length) return null;
  if (list.length > max) return `${list.length} reference ${what}s: Seedance takes at most ${max}. Take some out.`;
  if (what === "sound" && list.some((x) => !scSoundOk(x.url))) return "Seedance takes WAV or MP3 sounds only. Take the other sound out, or convert it first.";
  if (list.some((x) => x.seconds === undefined)) return `Reading the reference ${what}s' lengths.`;
  if (list.some((x) => x.seconds === null)) return `A reference ${what}'s length could not be read. Take it out, or try another.`;
  const secs = list.map((x) => x.seconds as number);
  const short = secs.find((s) => s < SEEDANCE_REF_MIN_S - 0.05);
  if (short !== undefined) return `A reference ${what} is ${short.toFixed(1)} s: Seedance takes ${SEEDANCE_REF_MIN_S}–${SEEDANCE_REF_MAX_S} s each.`;
  const long = secs.find((s) => s > SEEDANCE_REF_MAX_S + 0.05);
  if (long !== undefined) return `A reference ${what} is ${Math.round(long)} s: Seedance takes ${SEEDANCE_REF_MIN_S}–${SEEDANCE_REF_MAX_S} s each.`;
  const all = secs.reduce((a, b) => a + b, 0);
  if (all > SEEDANCE_REF_TOTAL_S + 0.05) return `The reference ${what}s run ${Math.round(all)} s together: Seedance takes ${SEEDANCE_REF_TOTAL_S} s in all. Take one out.`;
  return null;
}

/** everything Seedance gets, in his manifest's order — the pictures, the videos, the sounds (Generate's media). Pure. */
export const sentMedia = (m: AssetManifest): { url: string; kind: "image" | "video" | "audio"; tag: string; label: string }[] => [
  ...m.images.map((im: BoundImageSlot) => ({ url: im.uri, kind: "image" as const, tag: im.tag, label: `${im.tag} · ${im.label}` })),
  ...m.videos.map((v) => ({ url: v.uri, kind: "video" as const, tag: v.tag, label: `${v.tag} · ${v.label}` })),
  ...m.audios.map((a) => ({ url: a.uri, kind: "audio" as const, tag: a.tag, label: `${a.tag} · ${a.label}` })),
];

// SC1 (2026-12-12, docs/changes/2026-12-12-seedance-creative-sc1.md): the Video Studio's "Seedance creative" engine — its
// id, words, the bar's settings (kept in the draft as primitives, draft.settings[SC_ENGINE]), her references (hers by
// default, the bar's picks over them), the labelled products / props / scene, the Creative Engine request the "Write the
// prompt" run is sent, and the Generate try's pictures (his manifest's order). PURE.
// Write = one run of the system workflow "Seedance creative · prompt" (Neon watches the clip; lib/seedanceCreative).
// Generate = one plain Seedance 2.5 Reference-to-video try: the prompt in the bar, @Image1..N in his manifest's order.
// The clip goes to Neon only, never to Seedance.

import { pickAsset, type CharacterWithAssets } from "@/lib/characters";
import { descriptionOf, readStoredLook } from "@/lib/characterSwap/look";
import { buildAssetManifest, SEEDANCE_MAX_DURATION_S, SEEDANCE_MIN_DURATION_S } from "@/lib/seedance/creativeEngine/manifest";
import { validateSeedancePrompt } from "@/lib/seedance/creativeEngine/validator";
import type { AppealPreset, AssetManifest, BoundImageSlot, EngineRequest, PhysicsPreset, ValidationReport } from "@/lib/seedance/creativeEngine/types";
import { APPEAL_PRESETS, PHYSICS_PRESETS, SC_CLIP_MAX_S, SC_LIMITS, SC_MAX_IMAGES, SC_VIDEO_MODEL, isCondensed, type ScItemRole } from "@/lib/seedanceCreative/model";
import type { RangeAuto, StudioTemplateRef, StudioValue } from "@/lib/studio/play";
import { appTagOf, normalizeTags, toModelPrompt } from "@/lib/studio/tags";

/** the "-video" ending makes it a Video Studio engine (lib/studio/play.ts studioKindOf) */
export const SC_ENGINE = "custom:seedance-creative-video";
export const SC_NAME = "Seedance creative";
export const isScEngine = (id: string | null | undefined): boolean => id === SC_ENGINE;

export const SC_WORDS = {
  tag: "An original video: Neon watches a clip, Seedance makes her",
  pane: "Neon watches the clip and sees her references and your products, then writes the Seedance 2.5 prompt with every picture's tag. You read and edit it, then Generate makes an original video. The clip is never sent to Seedance.",
  clipNote: "Neon watches it · never sent to Seedance",
} as const;

/** his presets' names in the bar's menus (the defaults first: pronounced, flirty) */
export const PHYSICS_NAMES: Readonly<Record<PhysicsPreset, string>> = { pronounced: "Pronounced", natural: "Natural", subtle: "Subtle" };
export const APPEAL_NAMES: Readonly<Record<AppealPreset, string>> = { flirty: "Flirty", sultry: "Sultry", natural: "Natural", candid: "Candid" };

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
export type ScItem = { url: string; label: string; role: ScItemRole | "extra" };
export type ScSettings = {
  physics: PhysicsPreset;
  appeal: AppealPreset;
  /** what Neon is told besides the clip ("Fun, flirty pasta cooking reel…") */
  note: string;
  /** the Seedance prompt: Neon's, as edited in the bar. EP1: in the app's tags, as the box shows them (@img1; an
   *  older draft's @Image1 is read the same) — his @Image1..N only for his checker and Seedance */
  prompt: string;
  /** EP1: the template picked in the prompt's Template button (the box holds its text, maybe edited); null = none */
  tpl: StudioTemplateRef | null;
  /** her pictures picked for this bar, by the character they were picked for (another character → hers again);
   *  "" = taken out */
  her: Partial<Record<ScHerKey, string>>;
  herFor: string;
  /** the labelled pictures in order: her extras, products, props, the scene */
  items: ScItem[];
  /** the write run in flight (its id), "" = none */
  writing: string;
  /** Seedance's own settings (its Atlas schema's: duration, resolution, ratio, sound …) */
  params: Record<string, StudioValue>;
};
export const SC_DEFAULTS: ScSettings = { physics: "pronounced", appeal: "flirty", note: "", prompt: "", tpl: null, her: {}, herFor: "", items: [], writing: "", params: {} };

const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const ROLES: readonly ScItem["role"][] = ["extra", "product", "prop", "scene"];
const clean = (s: string, max: number) => s.replace(/[\t\n\r]+/g, " ").trim().slice(0, max);

export function readScSettings(raw: Record<string, StudioValue> | undefined): ScSettings {
  const r = raw ?? {};
  const her: ScSettings["her"] = {};
  for (const k of SC_HER_KEYS) if (typeof r[`her.${k}`] === "string") her[k] = r[`her.${k}`] as string;
  const items = str(r.items)
    .split("\n")
    .map((l) => l.split("\t"))
    .flatMap(([role, url, label]) => (ROLES.includes(role as ScItem["role"]) && /^https?:\/\//.test(url ?? "") ? [{ role: role as ScItem["role"], url, label: label ?? "" }] : []));
  const params: Record<string, StudioValue> = {};
  for (const [k, v] of Object.entries(r)) if (k.startsWith("p.")) params[k.slice(2)] = v;
  return {
    physics: PHYSICS_PRESETS.includes(r.physics as PhysicsPreset) ? (r.physics as PhysicsPreset) : SC_DEFAULTS.physics,
    appeal: APPEAL_PRESETS.includes(r.appeal as AppealPreset) ? (r.appeal as AppealPreset) : SC_DEFAULTS.appeal,
    note: str(r.note),
    prompt: str(r.prompt),
    tpl: str(r.tpl) ? { id: str(r.tpl), name: str(r.tplName) } : null,
    her,
    herFor: str(r.herFor),
    items,
    writing: str(r.writing),
    params,
  };
}
export function scSettingsValue(s: ScSettings): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = { physics: s.physics, appeal: s.appeal };
  if (s.note) out.note = s.note;
  if (s.prompt) out.prompt = s.prompt;
  if (s.tpl) {
    out.tpl = s.tpl.id;
    out.tplName = s.tpl.name;
  }
  if (s.herFor) out.herFor = s.herFor;
  for (const k of SC_HER_KEYS) if (s.her[k] !== undefined) out[`her.${k}`] = s.her[k]!;
  if (s.items.length) out.items = s.items.map((i) => `${i.role}\t${i.url}\t${clean(i.label, SC_LIMITS.label)}`).join("\n");
  if (s.writing) out.writing = s.writing;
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
 *  character picked again too; products, props and the scene stay. Pure. */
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
/** her pictures and the labelled ones as his request names them (model + assets); null without any picture of her. Pure. */
export function scBindingOf(o: { her: ScHer; items: readonly ScItem[]; look?: string }): Pick<EngineRequest, "model" | "assets"> | null {
  const f = faceFirst(o.her, o.items.filter((i) => i.role === "extra"));
  if (!f) return null;
  const label = (i: ScItem) => clean(i.label, SC_LIMITS.label);
  const look = (o.look ?? "").trim().slice(0, SC_LIMITS.look);
  return {
    model: {
      face: f.her.face!,
      expressions: f.her.expressions,
      body: f.her.body,
      outfit: o.her.outfit,
      extras: f.extras.map((i) => ({ uri: i.url, label: label(i), role: "character_extra" as const })),
      ...(look ? { look } : {}),
    },
    assets: o.items.filter((i) => i.role !== "extra").map((i) => ({ uri: i.url, label: label(i), role: i.role as ScItemRole })),
  };
}

/** the Creative Engine request (his EngineRequest) the write run is sent; null without the clip or a picture of her. Pure. */
export function scRequestOf(o: { clip: ScClip | null; her: ScHer; items: readonly ScItem[]; s: ScSettings; look?: string; duration?: number | null; ratio?: string | null }): EngineRequest | null {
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
/** the tag a picture has in the manifest ("@Image3"), "" when it has none. Pure. */
export const tagOfUrl = (m: AssetManifest | null, url: string | null | undefined): string => (url && m ? (m.images.find((i) => i.uri === url)?.tag ?? "") : "");

// ── EP1 (2026-12-13): the prompt box is the Studio's own — the app's tags on the tiles and in the box ────────────────
/** every picture Seedance gets with its tag as the tiles, the @ menu and the prompt's chips show it (img1 … in his
 *  manifest's order; the clip has none: Seedance never gets it). Pure. */
export const scTagRefs = (m: AssetManifest | null): { tag: string; url: string; kind: "image" }[] =>
  (m?.images ?? []).flatMap((i) => (appTagOf(i.tag) ? [{ tag: appTagOf(i.tag), url: i.uri, kind: "image" as const }] : []));
/** a prompt as the box shows it (Neon's @Image1 → @img1; idempotent). Pure. */
export const scBoxPrompt = (prompt: string): string => normalizeTags(prompt);
/** the box's prompt as his checker and Seedance read it (@img1 → @Image1). Pure. */
export const scSentPrompt = (box: string): string => toModelPrompt(box, SC_VIDEO_MODEL, "video");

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

/** why Write can't go (null: it can). Pure. */
export const SC_NO_HER = "Add a picture of her: her face, expressions, body or any other picture of her.";
export function writeBlocked(o: { clip: ScClip | null; reading?: boolean; her: ScHer; images: number; writing: boolean; extras?: number }): string | null {
  if (o.writing) return "Neon is writing the prompt.";
  if (!o.clip) return "Put the clip in the bar: Neon watches it to write the prompt.";
  if (o.clip.seconds === null) return o.reading ? "Reading the clip's length." : "The clip's length could not be read. Try another clip.";
  if (o.clip.seconds > SC_CLIP_MAX_S + 0.5) return `The clip is ${Math.round(o.clip.seconds)} s: Neon watches at most ${SC_CLIP_MAX_S} s. Use a shorter clip.`;
  if (!o.her.face && !o.her.expressions && !o.her.body && !o.extras) return SC_NO_HER;
  if (o.images > SC_MAX_IMAGES) return `${o.images} pictures: Neon sees at most ${SC_MAX_IMAGES}. Take some out.`;
  return null;
}

/** his validator on the prompt in the bar (as Neon wrote it or as edited). Pure. */
export const checkPrompt = (prompt: string, m: AssetManifest | null): ValidationReport | null => (m && prompt.trim() ? validateSeedancePrompt(prompt, m) : null);

/** why Generate can't go (null: it can): the prompt, and tags Seedance has no picture for. Pure. */
export function generateBlocked(o: { prompt: string; manifest: AssetManifest | null; writing: boolean; report: ValidationReport | null }): string | null {
  if (o.writing) return "Neon is writing the prompt.";
  if (!o.manifest) return SC_NO_HER;
  if (!o.prompt.trim()) return "Write the prompt first: Neon writes it from the clip, or type your own.";
  if (o.manifest.images.length > SC_MAX_IMAGES) return `At most ${SC_MAX_IMAGES} pictures.`;
  const unknown = o.report?.unknownSlots ?? [];
  if (unknown.length) return `The prompt names ${unknown.join(", ")}, which ${unknown.length > 1 ? "are" : "is"} not in the bar.`;
  return null;
}
/** the check's line under the prompt: the pictures the prompt never names (a warning; his validator calls it an
 *  error, but the prompt is the owner's to send). Pure. */
export function missingLine(report: ValidationReport | null, m: AssetManifest | null): string | null {
  if (!report || !m || !report.missingSlots.length) return null;
  const named = report.missingSlots.map((t) => {
    const im = m.images.find((i) => i.tag === t);
    return im ? `${t} (${im.label})` : t;
  });
  return `Not in the prompt: ${named.join(", ")}.`;
}

/** the pictures Seedance gets, in his manifest's order (Generate's media). Pure. */
export const sentImages = (m: AssetManifest): { url: string; kind: "image"; label: string }[] =>
  m.images.map((im: BoundImageSlot) => ({ url: im.uri, kind: "image" as const, label: `${im.tag} · ${im.label}` }));

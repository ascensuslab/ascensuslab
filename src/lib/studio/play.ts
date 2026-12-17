// The Studio page (2026-11-26, Bartolic: "redesign studio to basically be playground but with easily selectable stuff
// from trending and our models"): one model, the pictures in order, one prompt sent exactly as typed, the model's
// settings, Generate. A Generate is the Playground's one-step run (/api/workflows/run-definition) carrying the page as
// it was set (params.studio, this file's stamp) and the note "Studio · <model>", so its results open here again
// ("Open in Studio", studio/fromRow.ts). Pure: no fetch, no React.

import { classicSize, offeredSizeField, offeredSizeValue } from "@/lib/models/sizeClass";
import { isOwnStorageUrl } from "@/lib/media";
import { readOrigin, type Origin } from "@/lib/originals";
import type { WardrobeKind } from "@/lib/wardrobe";
import { stampCounts, templateGroupOf, templateStampOf, templateStanding, type PastPrompt, type TemplateTexts } from "@/lib/studio/templatePrompts";
import { readHerVoiceDraft, type HerVoiceDraft } from "@/lib/voice/herVoice";
import { isSoundUrl, readSounds, usedSounds, type StudioSound } from "@/lib/studio/sounds";

/** a picture (or a reference video) as the model gets it, with where it came from. `off` (UR1, the page's pictures
 *  only): kept in the page's pictures but left out of the try — not sent, not numbered, not in a run's stamp. `her`
 *  (CSW7): one of a character's reference pictures — whose, and its place among hers (lib/studio/herSwitch.ts). `origin`
 *  (OG1): the Trending original it is, or was made from (a reel's frame, a cut) — lib/originals.ts. `poster` (VT1): a
 *  reel's still when it is not its file's own `<file>.poster.jpg` — a Trending reel's, as brought over (our storage only);
 *  the prompt's chip and the @ menu draw it. */
/** OF1: `lib` = a Library picture's kind (an outfit goes to Motion control's Outfits; not kept in the draft) */
export type StudioPic = { url: string; kind: "image" | "video"; label: string; from: string; off?: true; her?: HerOrigin; origin?: Origin; poster?: string; lib?: WardrobeKind };
/** CSW7: a picture that is one of her reference pictures — her id and its place among hers, as Her photos lists them
 *  (lib/blueprints/model.ts characterPictures' refs): "slot:4" (one of the 18 slots), "template:faces" (a made sheet),
 *  "url:<file>" (an extra). A picture without it is matched by its file against the previous character's pictures. */
export type HerOrigin = { id: string; ref: string };
export type StudioValue = string | number | boolean;
/** a saved prompt template a try was written from (ST2: its id and its name when it was picked) */
export type StudioTemplateRef = { id: string; name: string };

/** what the page keeps between visits, and what a Generate stamps on its run */
export type StudioDraft = {
  v: 1;
  model: string;
  prompt: string;
  pictures: StudioPic[];
  /** per model id: its settings (a model switch keeps each model's own) */
  settings: Record<string, Record<string, StudioValue>>;
  characterId: string | null;
  /** tries per Generate press */
  tries: number;
  /** ST2: the prompt template picked (the prompt is its text, maybe edited) — null = none */
  template: StudioTemplateRef | null;
  /** RV1c: "Use her voice" (lib/voice/herVoice.ts) — absent until the control is first touched */
  herVoice?: HerVoiceDraft;
  /** AU1: the sounds in the bar (lib/studio/sounds.ts), apart from the pictures — absent = none */
  sounds?: StudioSound[];
  /** ST6: the Studio's start rules this page's settings were kept under (STARTS_V); absent = kept before ST6 */
  starts?: number;
};

/** the run's stamp (params.studio): the page as it was for this try */
export type StudioStamp = {
  v: 1;
  model: string;
  prompt: string;
  pictures: StudioPic[];
  settings: Record<string, StudioValue>;
  characterId: string | null;
  /** ST2: the template the prompt came from, and whether the prompt was edited from it. TPR1 (2026-12-06): `template`
   *  only when the prompt is the template's text (current or past); a template picked but its text changed (or deleted,
   *  or not read yet) → `basedOn` it, never counted as its try (edited = changed from it). Older stamps: template +
   *  edited: true (the reading rules hide those, templatePrompts.ts). */
  template: StudioTemplateRef | null;
  edited: boolean;
  basedOn?: StudioTemplateRef;
  /** AU1: the sounds the try sent (absent = none) */
  sounds?: StudioSound[];
};

export const DEFAULT_MODEL = "bytedance/seedream-v5.5/edit";

// ── SP1 (2026-11-27 — Bartolic: "studio for video and studio for images seperately, same app same everything just
// organized better"): the one Studio page, twice — /studio/images (picture models) and /studio/videos (video models) ──
export type StudioKind = "image" | "video";
// (OP8 D5: the two addresses only redirect to /studio?kind=…; hand-offs are built by lib/studio/studioHref.ts)
/** the Studio used last (browser storage) — /studio opens it */
export const LAST_STUDIO_KEY = "studio-play:kind";
/** each Studio's starting model */
export const STUDIO_DEFAULT_MODEL: Readonly<Record<StudioKind, string>> = { image: DEFAULT_MODEL, video: "alibaba/wan-3.0-prime/reference-to-video" };
const VIDEO_MODEL_RE = /(?:^|[/-])(?:[a-z]+-to-video|video|i2v|t2v|v2v|r2v)(?:$|[/-])/i;
/** which Studio a model belongs in: the catalog's video models (`videoModels`, from the server) → video; a model the
 *  catalog does not hold, by its id ("…/reference-to-video", "…/image-to-video", "…-i2v" → video); the rest → image. Pure. */
export const studioKindOf = (modelId: string, videoModels?: ReadonlySet<string>): StudioKind =>
  videoModels?.has(modelId) || VIDEO_MODEL_RE.test(modelId) ? "video" : "image";
export const TRIES = [1, 2, 4] as const;
/** a reference video longer than this goes in as its first seconds (Wan / Seedance take ≤ 15 s) */
export const REF_VIDEO_MAX_S = 15;
export const NOTE_HEAD = "Studio · ";

// ── ST6 (2026-12-17, Adam: "please fix the quality thing for chatgpt because it creates in medium quality"; Bartolic: "yes
// go build" on Quality always on top, high by default on the GPT models, moderation low) ─────────────────────────────────
/** the Studio's start rules version a kept page carries (StudioDraft.starts) */
export const STARTS_V = 2;
/** OpenAI's picture models (GPT Image 1 mini … 2.6 Sunburst / Flare, edit and text-to-image, developer tiers) */
const GPT_IMAGE_RE = /^openai\/gpt-image-/;
/** a page kept before ST6: a GPT Image model's kept Quality "medium" is dropped once, so the new start (high) shows.
 *  "medium" is the model's own default and what Describe & generate fixed GPT at until ST6, so a page picks it up by
 *  opening such a try in the Studio (Use again / ?from=) — all of Adam's plain GPT tries on 12-17 went out at medium.
 *  A choice made after ST6 stays (the page then carries STARTS_V). Pure. */
function keptBeforeStarts(model: string, s: Record<string, StudioValue>): Record<string, StudioValue> {
  if (!GPT_IMAGE_RE.test(model) || s.quality !== "medium") return s;
  const { quality, ...rest } = s;
  void quality;
  return rest;
}

export const newDraft = (): StudioDraft => ({ v: 1, model: DEFAULT_MODEL, prompt: "", pictures: [], settings: {}, characterId: null, tries: 1, template: null, starts: STARTS_V });

// ── NR1 (2026-12-17, Adam: "the N should reset … every time i modify N and then switch back to gpt image is save the last
// number i put in N. this can be an issue and make multiple photos by mistake") ──────────────────────────────────────────
/** a model's pictures-per-request setting (GPT Image's N; the other names the schemas use for it) */
const COUNT_NAMES = /^(n|num_images|number_of_images|batch_size|max_images)$/;
const isCountSetting = (name: string): boolean => COUNT_NAMES.test(name);
/** one model's settings without its N (→ the Studio's start, 1); the same object when it has none. Pure. */
function withoutCount(s: Record<string, StudioValue>): Record<string, StudioValue> {
  if (!Object.keys(s).some(isCountSetting)) return s;
  return Object.fromEntries(Object.entries(s).filter(([k]) => !isCountSetting(k)));
}
/** NR1: N is never kept for later — only the model in use keeps the N set on it. After a change of the page that switched
 *  the model, every other model's N is dropped (switched back, it starts on 1 again); a page read back (a new visit,
 *  readDraft) starts every model on 1. A try opened again brings its own N for its model. The same draft when nothing
 *  changes. Pure. */
export function countsReset(prev: StudioDraft | null, next: StudioDraft | null): StudioDraft | null {
  if (!prev || !next || prev.model === next.model) return next;
  let changed = false;
  const settings: StudioDraft["settings"] = {};
  for (const [k, s] of Object.entries(next.settings)) {
    settings[k] = k === next.model ? s : withoutCount(s);
    if (settings[k] !== s) changed = true;
  }
  return changed ? { ...next, settings } : next;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const isValue = (v: unknown): v is StudioValue => typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v));
const VIDEO_RE = /\.(mp4|mov|webm|m4v)(?:[?#]|$)/i;
export const kindOfUrl = (url: string): "image" | "video" => (VIDEO_RE.test(url) ? "video" : "image");

function readPics(v: unknown): StudioPic[] {
  if (!Array.isArray(v)) return [];
  const out: StudioPic[] = [];
  for (const p of v) {
    if (!isObj(p) || !/^https?:\/\//.test(str(p.url))) continue;
    const url = str(p.url);
    if (out.some((x) => x.url === url)) continue;
    const her = readHerOrigin(p.her);
    const origin = readOrigin(p.origin);
    const kind = p.kind === "video" || p.kind === "image" ? p.kind : kindOfUrl(url);
    const poster = kind === "video" && isOwnStorageUrl(p.poster) ? p.poster : null;
    out.push({ url, kind, label: str(p.label), from: str(p.from), ...(p.off === true ? { off: true as const } : {}), ...(her ? { her } : {}), ...(origin ? { origin } : {}), ...(poster ? { poster } : {}) });
  }
  return out;
}
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HER_REF_RE = /^(?:slot:(?:[1-9]|1[0-8])|template:[a-z0-9-]{1,40}|url:https?:\/\/\S{1,1000})$/;
/** CSW7: a picture's origin read back; anything else → undefined. Pure. */
export function readHerOrigin(v: unknown): HerOrigin | undefined {
  if (!isObj(v) || !UUID_RE.test(str(v.id)) || !HER_REF_RE.test(str(v.ref))) return undefined;
  return { id: str(v.id).toLowerCase(), ref: str(v.ref) };
}
/** a template reference read back; anything else → null. Pure. */
export function readTemplateRef(v: unknown): StudioTemplateRef | null {
  if (!isObj(v) || !UUID_RE.test(str(v.id)) || !str(v.name).trim()) return null;
  return { id: str(v.id).toLowerCase(), name: str(v.name).trim().slice(0, 80) };
}

function readSettings(v: unknown): Record<string, StudioValue> {
  if (!isObj(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([, x]) => isValue(x))) as Record<string, StudioValue>;
}

/** the stored draft read back; anything else → a fresh one. Pure. */
export function readDraft(v: unknown): StudioDraft {
  if (!isObj(v) || v.v !== 1) return newDraft();
  const settings: StudioDraft["settings"] = {};
  const before = v.starts !== STARTS_V;
  // NR1: no model's N comes back on a later visit
  if (isObj(v.settings)) for (const [k, s] of Object.entries(v.settings)) settings[k] = withoutCount(before ? keptBeforeStarts(k, readSettings(s)) : readSettings(s));
  const tries = TRIES.includes(v.tries as (typeof TRIES)[number]) ? (v.tries as number) : 1;
  const hv = readHerVoiceDraft(v.herVoice);
  const sounds = readSounds(v.sounds);
  return {
    v: 1,
    model: str(v.model) || DEFAULT_MODEL,
    prompt: str(v.prompt),
    pictures: readPics(v.pictures),
    settings,
    characterId: str(v.characterId) || null,
    tries,
    template: readTemplateRef(v.template),
    ...(hv ? { herVoice: hv } : {}),
    ...(sounds.length ? { sounds } : {}),
    starts: STARTS_V,
  };
}

/** a picture added at the end (or `first`); one already in is not added twice; null = the model is full. Pure. */
export function withPicture(pics: readonly StudioPic[], pic: StudioPic, max: number | null, first = false): StudioPic[] | null {
  if (pics.some((p) => p.url === pic.url)) return [...pics];
  if (max !== null && pics.length >= max) return null;
  return first ? [pic, ...pics] : [...pics, pic];
}

/** the picture used in the try (true) or left out (false). Pure. */
export function picUsed(p: StudioPic, on: boolean): StudioPic {
  const { off, ...rest } = p;
  void off;
  return on ? rest : { ...rest, off: true };
}

/** the pictures a try sends: the ones not left out, in order. Pure. */
export const usedPictures = (pics: readonly StudioPic[]): StudioPic[] => pics.filter((p) => !p.off);

/** each picture's number as the Studio shows it on its tile — pictures 1, 2, 3…, videos "Video 1", "Video 2"… (the prompt's
 *  @Image / @Video order). Pure. */
export function picNumbers(pics: readonly { kind: "image" | "video" }[]): string[] {
  let img = 0;
  let vid = 0;
  return pics.map((p) => (p.kind === "video" ? `Video ${++vid}` : String(++img)));
}

/** the press's stamp; `tpl` = the picked template as read (its text and past texts — or its text alone), null = deleted
 *  or not read. TPR1: the template is stamped only when the prompt is one of its texts as the box shows it (TG1: its
 *  "image 1" is @img1 there; spaces folded); else the try is `basedOn` it (templatePrompts.ts templateStampOf). Pure. */
export const stampOf = (d: StudioDraft, tpl?: Pick<TemplateTexts, "prompt" | "prompts"> | string | null): StudioStamp => {
  const t = templateStampOf(d.prompt, d.template, tpl);
  const sounds = usedSounds(d.sounds ?? []);
  return {
    v: 1,
    model: d.model,
    prompt: d.prompt,
    pictures: usedPictures(d.pictures),
    settings: d.settings[d.model] ?? {},
    characterId: d.characterId,
    template: t.template,
    edited: t.edited,
    ...(t.basedOn ? { basedOn: t.basedOn } : {}),
    ...(sounds.length ? { sounds } : {}),
  };
};

/** a run's params.studio read back; anything else → null. Pure. */
export function readStudioStamp(v: unknown): StudioStamp | null {
  if (!isObj(v) || v.v !== 1 || !str(v.model) || typeof v.prompt !== "string") return null;
  const template = readTemplateRef(v.template);
  const basedOn = readTemplateRef(v.basedOn);
  const sounds = readSounds(v.sounds);
  return { v: 1, model: str(v.model), prompt: v.prompt, pictures: readPics(v.pictures), settings: readSettings(v.settings), characterId: str(v.characterId) || null, template, edited: !!(template || basedOn) && v.edited === true, ...(basedOn ? { basedOn } : {}), ...(sounds.length ? { sounds } : {}) };
}

const CHARACTER_PATH = /\/characters\/[0-9a-f-]{36}\/([0-9a-f-]{36})\//i;
/** The character whose pictures a try sends (storage path characters/<account>/<character>/…), when every such picture
 *  is one character's; none or several → null. A try without a character chip still lands on her in the Feed (ST1g,
 *  2026-11-26). Pure. */
export function characterOfMedia(urls: readonly string[]): string | null {
  const ids = new Set<string>();
  for (const u of urls) {
    const m = CHARACTER_PATH.exec(u);
    if (m) ids.add(m[1].toLowerCase());
  }
  return ids.size === 1 ? [...ids][0] : null;
}

/** "Studio · <model name>" (+ " · <template name>", ST2) — every Studio try's note (History's line; the Lightbox's and
 *  History's Open in Studio) */
export const studioNoteOf = (modelName: string, templateName?: string | null): string => `${NOTE_HEAD}${modelName}${templateName ? ` · ${templateName}` : ""}`.slice(0, 200);
export const isStudioNote = (note: unknown): boolean => str(note).startsWith(NOTE_HEAD);

/** a try opened again: its stamp, else what the model got (the prompt, the files in the first list, the settings it
 *  took) — for a run sent before stamps. TPR1: its template comes back only when the try counted for it (stampCounts:
 *  with `templates` read, the template still there and the prompt one of its texts; not read, not an edited try); else
 *  none. Pure. */
export function openedDraft(view: { studio?: unknown; inputs?: unknown; model?: string | null; characterId?: string | null }, base: StudioDraft, templates?: readonly TemplateTexts[] | null): StudioDraft | null {
  const s = readStudioStamp(view.studio);
  if (s) {
    const tpl = s.template && templates ? (templates.find((t) => t.id === s.template!.id) ?? null) : undefined;
    // EP1: an engine's template is its own (in its settings); the page's belongs to the plain models and stays
    const template = s.model.startsWith("custom:") ? base.template : stampCounts(s, tpl) ? s.template : null;
    return { ...base, model: s.model, prompt: s.prompt, pictures: s.pictures, sounds: s.sounds ?? [], settings: { ...base.settings, [s.model]: s.settings }, characterId: s.characterId ?? base.characterId, template };
  }
  const inputs = isObj(view.inputs) ? view.inputs : null;
  if (!inputs || !view.model) return null;
  const prompt = str(inputs.prompt);
  const urls: string[] = [];
  const settings: Record<string, StudioValue> = {};
  for (const [k, v] of Object.entries(inputs)) {
    if (k === "prompt") continue;
    if (Array.isArray(v)) for (const x of v) urls.push(str(isObj(x) ? x.url : x));
    else if (typeof v === "string" && /^https?:\/\//.test(v)) urls.push(v);
    else if (isValue(v)) settings[k] = v;
  }
  const pictures = readPics(urls.filter((u) => u && !isSoundUrl(u)).map((url) => ({ url, label: "From the run", from: "Run" })));
  const sounds = readSounds(urls.filter((u) => u && isSoundUrl(u)).map((url) => ({ url, label: "From the run", from: "Run" })));
  return { ...base, model: view.model, prompt, pictures, sounds, settings: { ...base.settings, [view.model]: settings }, characterId: view.characterId ?? base.characterId };
}

// ── the shape settings (2026-11-26, Bartolic: "the sizes should show rectangles and aspect ratio") ────────────────
// A shape setting (size / aspect_ratio / ratio) is drawn as rectangles in their shape with the ratio under each. One whose
// own default is a fixed shape — Seedream 5.5's is 2048*2048, a square — or none (Nano Banana's) reads "Like picture 1"
// until it is set by hand: the option nearest picture 1's shape, the largest of the equally near (a 9:16 reel frame gets
// 1584*2816). One whose default already adapts (Wan's and Seedance's "adaptive") keeps it.

/** "Like picture 1" — a shape setting's value until it is set by hand */
export const LIKE_PICTURE = "match";
export const SHAPE_FIELDS = ["size", "aspect_ratio", "ratio"];
const ADAPTS_RE = /^(adaptive|auto|match[\w-]*|default|keep[\w-]*)$/i;

type Opt = { value: string | number; label: string };
type Field = { name: string; default?: unknown; options?: Opt[]; ownTiers?: boolean };

// PL3 (2026-12-15, Bartolic: "seedream 5.5 still doesnt have 4k, 2k 1.5k 1k … like everywhere where seedream is used it
// must show all of this"): on a model with its own size tiers (FieldSpec.ownTiers — Seedream) "Like picture 1" can be
// kept to one tier, "match@1.5K": picture 1's shape at that tier's size. Plain "match" = the largest of the shape, as before.
/** "Like picture 1" kept to a tier ("match@1.5K"); none = the largest */
export const likePictureAt = (tier: string | null | undefined): string => (tier ? `${LIKE_PICTURE}@${tier}` : LIKE_PICTURE);
/** whether a value is "Like picture 1", kept to a tier or not */
export const isLikePicture = (v: unknown): boolean => v === LIKE_PICTURE || (typeof v === "string" && v.startsWith(`${LIKE_PICTURE}@`) && v.length > LIKE_PICTURE.length + 1);
/** the tier "Like picture 1" is kept to ("1.5K" of "match@1.5K"); null = none */
export const likeTierOf = (v: unknown): string | null => (isLikePicture(v) && v !== LIKE_PICTURE ? String(v).slice(LIKE_PICTURE.length + 1) : null);
/** an option's tier name ("4K", "2K", "1.5K", "1K"), by the field's own tiers; null = not a size */
export const tierNameOf = (f: Pick<Field, "name" | "ownTiers">, v: unknown): string | null => classicSize(v, "image", f.name, !!f.ownTiers)?.label ?? null;

/** an option's shape: "1584*2816", "1584x2816", "9:16" → width, height, width ÷ height; null = not a shape */
export function shapeOf(v: unknown): { w: number; h: number; r: number } | null {
  const m = /^(\d+(?:\.\d+)?)\s*[*x×:]\s*(\d+(?:\.\d+)?)$/i.exec(String(v).trim());
  if (!m) return null;
  const w = Number(m[1]);
  const h = Number(m[2]);
  return w > 0 && h > 0 ? { w, h, r: w / h } : null;
}

const RATIOS: [number, number][] = [[1, 1], [4, 5], [5, 4], [3, 4], [4, 3], [2, 3], [3, 2], [9, 16], [16, 9], [21, 9], [9, 21], [1, 2], [2, 1]];
/** the ratio a shape reads as: "9:16" for 1584*2816, "21:9" for 3136*1344; else its numbers reduced. Pure. */
export function ratioOf(w: number, h: number): string {
  const r = w / h;
  const near = RATIOS.find(([a, b]) => Math.abs(Math.log(a / b / r)) < 0.02);
  if (near) return `${near[0]}:${near[1]}`;
  const g = (x: number, y: number): number => (y ? g(y, x % y) : x);
  const d = g(Math.round(w), Math.round(h)) || 1;
  return `${Math.round(w) / d}:${Math.round(h) / d}`;
}

/** the option nearest w × h in shape, the largest of the equally near; null = no shape options. Pure. */
export function nearestShape(options: readonly Opt[], w: number, h: number): Opt | null {
  if (!(w > 0 && h > 0)) return null;
  const want = Math.log(w / h);
  let best: Opt | null = null;
  let bestD = Infinity;
  let bestA = 0;
  for (const o of options) {
    const s = shapeOf(o.value);
    if (!s) continue;
    const d = Math.abs(Math.log(s.r) - want);
    const a = s.w * s.h;
    if (d < bestD - 0.01 || (d <= bestD + 0.01 && a > bestA)) {
      best = o;
      bestD = Math.min(d, bestD);
      bestA = a;
    }
  }
  return best;
}

/** PL3: the option "Like picture 1" picks — the one nearest w × h in shape (nearestShape), at `tier` when that shape has
 *  it (else the largest of the shape); null = no shape options. Pure. */
export function likeShapeOf(options: readonly Opt[], w: number, h: number, tier: string | null, f: Pick<Field, "name" | "ownTiers">): Opt | null {
  const o = nearestShape(options, w, h);
  if (!o || !tier) return o;
  const s = shapeOf(o.value)!;
  const key = ratioOf(s.w, s.h);
  return options.find((x) => {
    const t = shapeOf(x.value);
    return !!t && ratioOf(t.w, t.h) === key && tierNameOf(f, x.value) === tier;
  }) ?? o;
}
/** PL3: the tiers of the shape "Like picture 1" lands on (of every shape while there is no picture), largest first — the
 *  Size row under Picture 1 on a model with its own tiers. Pure. */
export function likeTiersOf(options: readonly Opt[], first: { w: number; h: number } | null | undefined, f: Pick<Field, "name" | "ownTiers">): string[] {
  const near = first ? nearestShape(options, first.w, first.h) : null;
  const ns = near ? shapeOf(near.value) : null;
  const key = ns ? ratioOf(ns.w, ns.h) : null;
  const read = options
    .filter((o) => {
      const t = shapeOf(o.value);
      return !!t && (key === null || ratioOf(t.w, t.h) === key);
    })
    .map((o) => ({ name: tierNameOf(f, o.value), px: shapeOf(o.value)!.w * shapeOf(o.value)!.h }))
    .filter((x): x is { name: string; px: number } => !!x.name)
    .sort((a, b) => b.px - a.px);
  return [...new Set(read.map((x) => x.name))];
}

/** a shape setting: one with shape options */
export const isShapeField = (f: Field): boolean => SHAPE_FIELDS.includes(f.name) && (f.options ?? []).some((o) => shapeOf(o.value));
/** whether it reads "Like picture 1" when unset: a shape setting whose default does not adapt */
export const followsPicture = (f: Field): boolean => isShapeField(f) && !ADAPTS_RE.test(String(f.default ?? ""));

// AR1 (2026-11-29, Adam: "most-used first", a hover tip on each tile, 3:4 / 9:16 to start): the shapes the agency uses
// most come first — pictures 3:4, 9:16, 4:5, 1:1, 2:3; videos 9:16, 3:4, 1:1, 16:9 (auto first since AR2) — then the rest in the
// model's own order. The first of each list is where the Studio starts when the shape is not set by hand.
export type ShapeKind = "image" | "video";
/** the most-used shapes, first to last ("auto" = an option the engine picks by itself, e.g. auto / adaptive) */
// AR2 (2026-11-30, Adam: "la version adaptive doit toujours être en première, et ensuite on suit l'ordre qu'on a
// défini"): the tile the engine picks (auto / adaptive) always comes first, then "Picture 1", then the list below and
// the rest — so "auto" left the list; the list's first is still where the Studio starts (3:4 pictures, 9:16 videos).
export const SHAPE_ORDER: Readonly<Record<ShapeKind, readonly string[]>> = {
  image: ["3:4", "9:16", "4:5", "1:1", "2:3"],
  video: ["9:16", "3:4", "1:1", "16:9"],
};
/** a tile's short use, by ratio */
export const SHAPE_USES: Readonly<Record<string, string>> = {
  "3:4": "Carousels and feed posts",
  "9:16": "Stories, Reels and TikTok",
  "4:5": "Instagram feed, tall",
  "1:1": "Square posts and profile pictures",
  "2:3": "Tall photo, Pinterest",
  "3:2": "Classic landscape photo",
  "4:3": "Landscape, classic camera",
  "5:4": "Feed, slightly wide",
  "16:9": "YouTube and widescreen",
  "21:9": "Cinematic banner",
  "4:1": "Wide banner",
  "8:1": "Wide banner",
  "1:4": "Tall strip",
  "1:8": "Tall strip",
  auto: "The engine picks",
};
const ENGINE_PICKS_RE = /^(auto|adaptive)$/i;
/** an option's key in SHAPE_ORDER / SHAPE_USES: its ratio ("9:16" for 1584*2816), "auto" for auto / adaptive, else null. Pure. */
export function shapeKeyOf(v: unknown): string | null {
  const s = shapeOf(v);
  if (s) return ratioOf(s.w, s.h);
  return ENGINE_PICKS_RE.test(String(v).trim()) ? "auto" : null;
}
/** where a shape sits in the picker: the engine-picks tile ("auto") before all (AR2), then its place in the kind's
 *  most-used list, else after them all; no kind = the model's own order. Pure. */
export const shapeRank = (key: string | null, kind: ShapeKind | undefined): number => {
  if (kind && key === "auto") return -1;
  const i = kind && key ? SHAPE_ORDER[kind].indexOf(key) : -1;
  return i < 0 ? Infinity : i;
};
/** the picker's tiles in order (AR2): `tiles` sorted by rank (stable: the rest keep the model's order), "Picture 1"
 *  (when the setting follows picture 1) right after the engine-picks tile — first when there is none or no kind. Pure. */
export function orderShapeTiles<T extends { at: number }>(tiles: readonly T[], kind: ShapeKind | undefined, picture: boolean): (T | "picture-1")[] {
  const out: (T | "picture-1")[] = [...tiles].sort((a, b) => a.at - b.at);
  if (!picture) return out;
  const at = kind ? out.findIndex((t) => t !== "picture-1" && t.at >= 0) : 0;
  out.splice(at < 0 ? out.length : at, 0, "picture-1");
  return out;
}
/** the shape a Studio starts on when it is not set by hand: the largest option of the kind's first shape (3:4 for
 *  pictures, 9:16 for videos); undefined = the model has none (its own default stands). Pure. */
export function startShapeOf(f: Field, kind: ShapeKind | undefined): StudioValue | undefined {
  if (!kind || !isShapeField(f)) return undefined;
  const want = SHAPE_ORDER[kind][0];
  let best: Opt | null = null;
  for (const o of f.options ?? []) {
    const s = shapeOf(o.value);
    if (!s || ratioOf(s.w, s.h) !== want) continue;
    if (!best || s.w * s.h > shapeOf(best.value)!.w * shapeOf(best.value)!.h) best = o;
  }
  return best ? best.value : undefined;
}

/** the settings as sent: the hand-set ones; "Like picture 1" (set, or the default of a shape setting that follows the
 *  picture) turned into the nearest option — dropped when there is no picture, `waiting` while picture 1's size is still
 *  being read. `first`: picture 1's size — undefined = still reading, null = no picture. `start` (AR1, the Studios
 *  only): an unset shape starts on the kind's first shape when the model has it (startShapeOf). SZ1b: only the sizes
 *  offered are ever sent (lib/models/sizeClass — one per class in a shape): a hand-set hidden size (an old try, a
 *  template) goes as the kept one of its class, an unset size whose default is hidden goes as the kept one, and "Like
 *  picture 1" / the start shape pick among the offered sizes. `kind` = the model's (default: `start`). Pure. */
export function sentSettings(
  fields: readonly Field[],
  set: Readonly<Record<string, StudioValue>>,
  first: { w: number; h: number } | null | undefined,
  start?: ShapeKind,
  kind: ShapeKind | undefined = start,
): { settings: Record<string, StudioValue>; waiting: boolean } {
  const out: Record<string, StudioValue> = { ...set };
  let waiting = false;
  for (const f0 of fields) {
    const f = offeredSizeField(f0, kind);
    const own = set[f.name] === undefined ? undefined : offeredSizeValue(f0, set[f.name], kind);
    if (own !== undefined) out[f.name] = own;
    if (!isShapeField(f)) {
      if (own === undefined && f !== f0 && f.default !== f0.default && (typeof f.default === "string" || typeof f.default === "number")) out[f.name] = f.default;
      continue;
    }
    const begin = own === undefined ? startShapeOf(f, start) : undefined;
    if (begin !== undefined) {
      out[f.name] = begin;
      continue;
    }
    const v = own ?? (followsPicture(f) ? LIKE_PICTURE : undefined);
    if (!isLikePicture(v)) continue;
    delete out[f.name];
    if (first === undefined) waiting = true;
    // PL3: kept to a tier ("match@1.5K") on a model with its own tiers
    const o = first ? likeShapeOf(f.options ?? [], first.w, first.h, likeTierOf(v), f) : null;
    if (o) out[f.name] = o.value;
  }
  return { settings: out, waiting };
}

// ── OW1 (2026-12-14, Bartolic: "there were issues before with this when trying to input from a previous generation in a
// standalone model, make sure this doesn't happen") ──
/** the settings a model can take: a choice it does not offer (an old try's, a template's, a list the provider changed
 *  since) is dropped, so its row shows — and Generate sends — the model's own; "Like picture 1" and "Auto" stay. Pure. */
export function fittingSettings(fields: readonly Field[], set: Readonly<Record<string, StudioValue>>): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = { ...set };
  for (const f of fields) {
    const v = out[f.name];
    const opts = f.options ?? [];
    if (v === undefined || isLikePicture(v) || v === LIKE_VIDEO || !opts.length) continue;
    if (!opts.some((o) => String(o.value) === String(v))) delete out[f.name];
  }
  return out;
}

// ── the Studio's own starting values (2026-11-26, Bartolic: "by default the duration should be set as auto/smart") ──
/** a duration's Smart option: the model picks the length (billed for what it makes; the estimate is the most it can be) */
export const SMART_DURATION = -1;
/** the Studio's starting values over the model's own defaults: a duration that offers Smart starts on it. Pure. */
export function studioDefaults(fields: readonly { name: string; hidden?: boolean; options?: Opt[] }[]): Record<string, StudioValue> {
  const d = fields.find((f) => f.name === "duration" && !f.hidden && (f.options ?? []).some((o) => o.value === SMART_DURATION));
  return d ? { duration: SMART_DURATION } : {};
}

// ── DU1 (2026-11-30, Adam): "Auto" duration = the reference video's length ─────────────────────────────────────────
// With a reference video (@Video1) and a duration setting, the Duration menu offers "Auto": the allowed length nearest the
// video's real one (clamped to the model's range; a tie takes the longer). It is the starting value while the user has not
// picked a length for the try; a length picked by hand stays. What is sent is always the resolved number. Smart (−1, the
// model picks the length) is another option and is never an Auto candidate.
// AD1 (2026-12-03, Bartolic: "in video models where there's no auto mode, we can implement our own auto mode"): a
// duration given as a range (DR1's slider — MAGI 2 4–30, Kling 4.0 3–30, Vidu, Grok…) offers Auto too, as a button
// beside the slider: the video's length snapped to the range's step (a tie → the longer) and clamped to min–max.
/** "Auto" — a duration's value meaning "the reference video's length" (never sent) */
export const LIKE_VIDEO = "like-video";
type DurationField = { name: string; hidden?: boolean; options?: Opt[]; min?: number; max?: number; step?: number };
/** a duration given as a range with no list of lengths (DR1's slider): its min, max and step; null otherwise. Pure. */
export function durationRange(f: DurationField): { min: number; max: number; step: number } | null {
  if (durationLengths(f).length) return null;
  const { min, max } = f;
  if (typeof min !== "number" || typeof max !== "number" || !Number.isFinite(min) || !Number.isFinite(max) || min >= max) return null;
  return { min, max, step: f.step && f.step > 0 ? f.step : 1 };
}
/** `seconds` on a range: snapped to the step from min (a tie → the longer), clamped to min–max. Pure. */
export function rangeLength(r: { min: number; max: number; step: number }, seconds: number): number {
  const snapped = r.min + Math.round((seconds - r.min) / r.step) * r.step;
  const decimals = (String(r.step).split(".")[1] ?? "").length;
  return Math.min(r.max, Math.max(r.min, Number(snapped.toFixed(decimals))));
}
/** the lengths a duration offers as options, in order: its numeric options above 0 (Smart left out); [] = none (no
 *  duration, or one typed as a number — no menu to put "Auto" in). Pure. */
export function durationLengths(f: DurationField): number[] {
  const opts = (f.options ?? []).map((o) => Number(o.value)).filter((n) => Number.isFinite(n) && n > 0);
  return [...new Set(opts)].sort((a, b) => a - b);
}
/** the allowed length nearest `seconds` (a tie → the longer); null when the field has none. Pure. */
export function nearestLength(lengths: readonly number[], seconds: number): number | null {
  let best: number | null = null;
  for (const n of lengths) if (best === null || Math.abs(n - seconds) < Math.abs(best - seconds) || (Math.abs(n - seconds) === Math.abs(best - seconds) && n > best)) best = n;
  return best;
}
export type AutoDuration = {
  /** the menu offers "Auto" (a duration with length options + a reference video whose length is known or being read) */
  offered: boolean;
  /** "Auto" is the value in force (picked, or the starting value) */
  on: boolean;
  /** the length Auto sends; null while the video's length is still being read (or Auto is not offered) */
  seconds: number | null;
  /** Auto is on and the length is still being read: Generate waits */
  waiting: boolean;
  /** the settings the menu shows: a stale Auto dropped (→ the model's default), Auto put in as the starting value */
  shown: Record<string, StudioValue>;
  /** the settings as sent: Auto → its resolved number (left out while waiting) */
  sent: Record<string, StudioValue>;
};
/** the Duration's "Auto". `video`: false = no reference video, undefined = its length is still being read, null = it could
 *  not be read, a number = its seconds. Pure. */
export function autoDurationOf(fields: readonly DurationField[], set: Readonly<Record<string, StudioValue>>, video: number | null | undefined | false): AutoDuration {
  const f = fields.find((x) => x.name === "duration" && !x.hidden);
  const lengths = f ? durationLengths(f) : [];
  const range = f ? durationRange(f) : null;
  const offered = !!f && (lengths.length > 0 || !!range) && video !== false && video !== null;
  const own = set.duration;
  const on = offered && (own === undefined || own === LIKE_VIDEO);
  const seconds = offered && typeof video === "number" ? (range ? rangeLength(range, video) : nearestLength(lengths, video)) : null;
  const shown: Record<string, StudioValue> = { ...set };
  const sent: Record<string, StudioValue> = { ...set };
  if (own === LIKE_VIDEO && !offered) {
    delete shown.duration;
    delete sent.duration;
  }
  if (on) {
    shown.duration = LIKE_VIDEO;
    if (seconds === null) delete sent.duration;
    else sent.duration = seconds;
  }
  return { offered, on, seconds, waiting: on && seconds === null, shown, sent };
}
/** the "Auto" option's label: "Auto · 9 s", "Auto" alone while the length is read. Pure. */
export function autoDurationLabel(a: Pick<AutoDuration, "seconds">): string {
  return a.seconds === null ? "Auto" : `Auto · ${a.seconds} s`;
}
/** a range Duration's Auto (AD1): the button beside the slider — `on` = Auto in force, `seconds` = what it sends (null
 *  while the video's length is read) */
export type RangeAuto = { on: boolean; seconds: number | null };
/** the Studio's Duration options: "Auto" first when offered (and the only one on while it is), and Smart (−1) named
 *  "Smart" — the schema labels it "-1" — so the two never read alike. A range Duration (no options) gets `auto` instead:
 *  the slider's Auto button (AD1). Pure. */
export function withAutoDuration<O extends { value: string | number | boolean; label: string; on: boolean; title?: string }, R extends { field: { name: string }; options: O[]; control?: string; auto?: RangeAuto }>(rows: readonly R[], a: AutoDuration): R[] {
  return rows.map((r) => {
    if (r.field.name !== "duration") return r;
    if (r.control === "range") return a.offered ? { ...r, auto: { on: a.on, seconds: a.seconds } } : r;
    const own = r.options.map((o) => (o.value === SMART_DURATION ? { ...o, label: "Smart", title: "The model picks the length" } : o)).map((o) => (a.on ? { ...o, on: false } : o));
    return { ...r, options: a.offered ? [{ value: LIKE_VIDEO, label: autoDurationLabel(a), title: "The reference video's length", on: a.on } as O, ...own] : own };
  });
}

// ── prompt templates (ST2, 2026-11-26 — Bartolic: "a way to add prompt templates … they can even be edited a little
// bit as long as that prompt template is selected and we can add and delete any amount of prompt templates, and then
// it should be able to see what kind of prompt templates were outputed") ────────────────────────────────────────────

/** a saved template: a name and its prompt, word for word what fills the box; `characters` = the characters it is
 *  tagged with (ST2c — none = a general one) */
export type StudioTemplate = {
  id: string;
  name: string;
  prompt: string;
  characters: string[];
  /** TE1: the engine families it was written for (videoPicker.ts `familyOf(...).key`: "wan", "seedance"…; TE2: in an
   *  image template, imagePicker.ts `imageFamilyOf(...).key`: "seedream", "nano-banana"…) — none = any engine. */
  engines: string[];
  /** TE2: the Studio it was saved in — "image" (Image Studio, Edit) or "video"; null = saved before TE2 (templateKind.ts
   *  `templateKindOf` decides). The engine tags are that kind's families. */
  kind: TemplateKind | null;
  updatedAt: string;
  /** TPR1: the texts it had before an Edit prompt (the newest last) — tries made with them still count for it */
  prompts?: PastPrompt[];
  /** TPR1: the tries removed from it by hand (tile keys, like a session's SR2 `out`) */
  out?: string[];
  /** TN1 (2026-12-17, Adam: "a note section where we can add extra infos"): the team's own words about it — shown by the
   *  menu, under the Template button and on the Templates page; never put in the box, never sent to a model. */
  note?: string;
  /** TM2 (2026-12-17, Bartolic: "we have the prompt … and we assign that prompt a model … when someone makes a template,
   *  it should also attach a model to it"): the exact model it was written for (a catalog id, e.g.
   *  "google/nano-banana-3/edit") — picking the template switches the Studio to it (still changeable after); a new
   *  template is stamped with the Studio's model. None = saved before TM2 (its engine families decide, as before). */
  model?: string;
};
/** a template's media (TE2) */
export type TemplateKind = "image" | "video";
/** a template's kind read back (TE2): "image" | "video", anything else → null. Pure. */
export const readTemplateKind = (v: unknown): TemplateKind | null => (v === "image" || v === "video" ? v : null);
export const TEMPLATE_LIMITS = { nameMax: 80, promptMax: 20_000, noteMax: 2_000, count: 200, characters: 30, engines: 10 } as const;
/** a template's note read back (TN1): its text, trimmed, at most TEMPLATE_LIMITS.noteMax; none / blank / not text → "".
 *  Pure. */
export const readTemplateNote = (v: unknown): string => (typeof v === "string" ? v.trim().slice(0, TEMPLATE_LIMITS.noteMax) : "");

/** TM2: a catalog model id ("vendor/model/variant"): letters, digits and . _ : / - only */
const MODEL_ID_RE = /^[a-z0-9][a-z0-9._:/-]{0,118}[a-z0-9]$/i;
/** a template's model read back (TM2): a model id, trimmed; anything else → "". Pure. */
export const readTemplateModel = (v: unknown): string => {
  const id = typeof v === "string" ? v.trim() : "";
  return MODEL_ID_RE.test(id) ? id : "";
};
/** TM2: the model a picked template switches the Studio to — its own when it has one, it is not the one in use and it is
 *  listed in this Studio (`listed` = the Studio's catalog ids; null = not read yet: trusted); else null (no switch).
 *  `refused` = it has a model this Studio does not list (the caller says so). Pure. */
export function templateModelSwitch(t: { model?: string }, current: string, listed: ReadonlySet<string> | null): { to: string | null; refused: boolean } {
  const m = readTemplateModel(t.model);
  if (!m || m === current) return { to: null, refused: false };
  if (listed && !listed.has(m)) return { to: null, refused: true };
  return { to: m, refused: false };
}

/** TM2: the model a template without one starts on when /studio/templates' "Set a model" is tapped — the first team
 *  favourite of its family tags (any family when it has none), then the first listed model of those families, then the
 *  first favourite listed; null = nothing listed yet. The picker beside it changes it. Pure. */
export function templateModelFor(engines: readonly string[], favourites: readonly string[] | null, versions: ReadonlyMap<string, { family: { key: string } }> | null): string | null {
  if (!versions?.size) return null;
  const fits = (id: string) => {
    const v = versions.get(id);
    return !!v && (!engines.length || engines.includes(v.family.key));
  };
  const favs = favourites ?? [];
  return favs.find(fits) ?? [...versions.keys()].find(fits) ?? favs.find((id) => versions.has(id)) ?? [...versions.keys()][0] ?? null;
}

const ENGINE_KEY_RE = /^[a-z0-9](?:[a-z0-9:._ -]{0,46}[a-z0-9])?$/;
/** a template's engine tags read back (TE1): family keys, lowercased, once each, at most TEMPLATE_LIMITS.engines;
 *  anything else → []. Pure. */
export function readTemplateEngines(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    const k = typeof x === "string" ? x.trim().toLowerCase() : "";
    if (!ENGINE_KEY_RE.test(k) || out.includes(k)) continue;
    out.push(k);
    if (out.length >= TEMPLATE_LIMITS.engines) break;
  }
  return out;
}

/** Video Studio's menu (TE1 — Adam: a Wan template up front with Wan, not among Seedance's, still findable): `here` =
 *  the templates for this engine family or for any engine (untagged), the character's first (`templatesFor`'s order);
 *  `other` = those tagged only with other engines. No engine → all in `here`. TM2: with `model` (the exact model in
 *  use), a template that has its own model is `here` only when it is that model — a template of another model is in
 *  `other` (picking it switches to its model); one without a model goes by its families, as before. Pure. */
export function templatesByEngine<T extends { characters: readonly string[]; engines: readonly string[]; model?: string }>(list: readonly T[], engine: string | null, characterId: string | null, model?: string | null): { here: T[]; other: T[] } {
  const e = engine?.trim().toLowerCase() || null;
  const fits = (t: T) => (model && t.model ? t.model === model : !e || !t.engines.length || t.engines.includes(e));
  const { hers, rest } = templatesFor(list.filter(fits), characterId);
  return { here: [...hers, ...rest], other: list.filter((t) => !fits(t)) };
}

/** a template's character tags read back: ids, lowercased, once each, at most TEMPLATE_LIMITS.characters; anything
 *  else → []. Pure. */
export function readTemplateCharacters(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    const id = typeof x === "string" ? x.trim().toLowerCase() : "";
    if (!UUID_RE.test(id) || out.includes(id)) continue;
    out.push(id);
    if (out.length >= TEMPLATE_LIMITS.characters) break;
  }
  return out;
}

/** the tries a template made (ST2c — Bartolic, of his newest reel: "latest reel was generated with elena…"): a try
 *  stamped with a template belongs to it; a try with none whose prompt is a saved template's prompt word for word
 *  (made before templates existed, or typed by hand) belongs to each such template, marked `same`. TPR1: a try written
 *  from a template that does not count for it (edited, or `basedOn`) is listed `hidden` (shown by "Show edited"); a try
 *  removed from a template by hand (its `out`) is not listed under it. Pure. */
export function templateTries<R extends { id?: string; template: StudioTemplateRef | null; basedOn?: StudioTemplateRef | null; edited?: boolean; prompt: string }>(
  runs: readonly R[],
  templates: readonly (TemplateTexts & { name: string })[],
): (R & { template: StudioTemplateRef; same: boolean; hidden: boolean })[] {
  const out: (R & { template: StudioTemplateRef; same: boolean; hidden: boolean })[] = [];
  for (const r of runs) {
    if (r.template || r.basedOn) {
      const s = templateStanding(r, templates);
      if (s) out.push({ ...r, template: s.ref, same: false, hidden: !s.counts });
    } else if (r.prompt.trim()) {
      for (const t of templates) if (t.prompt === r.prompt && !(r.id !== undefined && t.out?.includes(r.id))) out.push({ ...r, template: { id: t.id, name: t.name }, same: true, hidden: false });
    }
  }
  return out;
}

/** the menu's order with a character picked (ST2c — Bartolic: "when a character is selected it should show the ones its
 *  tagged in first"): hers first, then the rest, each in the list's own order; no character → all in `rest`. Pure. */
export function templatesFor<T extends { characters: readonly string[] }>(list: readonly T[], characterId: string | null): { hers: T[]; rest: T[] } {
  if (!characterId) return { hers: [], rest: [...list] };
  const id = characterId.toLowerCase();
  return { hers: list.filter((t) => t.characters.includes(id)), rest: list.filter((t) => !t.characters.includes(id)) };
}

/** null when { name, prompt } can be saved, else the words. Pure. */
export function templateRefusal(name: unknown, prompt: unknown): string | null {
  const n = typeof name === "string" ? name.trim() : "";
  if (!n) return "Give the template a name.";
  if (n.length > TEMPLATE_LIMITS.nameMax) return `A template's name is at most ${TEMPLATE_LIMITS.nameMax} characters.`;
  if (typeof prompt !== "string" || !prompt.trim()) return "The template's prompt is empty.";
  if (prompt.length > TEMPLATE_LIMITS.promptMax) return `A template's prompt is at most ${TEMPLATE_LIMITS.promptMax.toLocaleString("en")} characters.`;
  return null;
}

/** the tries made from each template (by id), and those made with none — for "Your tries" filter. TPR1: a try counts
 *  for its template only by the reading rules (templatePrompts.ts templateGroupOf: not edited, its prompt one of the
 *  template's texts, not removed by hand) — else it is a "No template" try; `showEdited` lists the edited ones under
 *  their template too. Pure. */
export function triesByTemplate<T extends { id?: string; key?: string; template: StudioTemplateRef | null; basedOn?: StudioTemplateRef | null; edited?: boolean; prompt?: string | null }>(
  tries: readonly T[],
  templates?: readonly TemplateTexts[] | null,
  showEdited = false,
): { none: number; by: { id: string; name: string; n: number }[] } {
  const by = new Map<string, { id: string; name: string; n: number }>();
  let none = 0;
  for (const t of tries) {
    const ref = templateGroupOf(t, templates, showEdited);
    if (!ref) {
      none++;
      continue;
    }
    const g = by.get(ref.id);
    if (g) g.n++;
    else by.set(ref.id, { id: ref.id, name: ref.name, n: 1 });
  }
  return { none, by: [...by.values()] };
}

// ── AP1 (2026-12-04, Bartolic: "all models must have all parameters same from atlas") ──────────────────────────────────
// The Studios show EVERY setting of the model's own schema (the provider's, normalised by lib/models/schema.ts — the same
// rows the Playground draws), the Seed included; nothing is hidden or forced. ST1's rule table (2026-11-30: quality to the
// top, one picture per request, a random seed, no watermark, PNG) is kept as the Studio's STARTING values only: a value
// the person sets (or a try / template saved) wins, and every value is visible in its row.

type AutoField = { name: string; kind?: string; description?: string; default?: unknown; options?: Opt[]; min?: number; hidden?: boolean };

/** quality ladders, lowest → highest ("auto" / "default" are not on it) */
const LADDER = ["minimal", "low", "standard", "medium", "high", "xhigh", "max"];
/** ST6: a ladder starts at its top step up to "high" — the steps above (GPT Image 2.5 / 2.6's xhigh and max) cost up to
 *  three times high and are picked by hand */
const LADDER_TOP = LADDER.indexOf("high");
const LADDER_NAMES = /^(quality|thinking|thinking_mode|enable_thinking|thinking_level|bitrate|bitrate_mode|input_fidelity|media_resolution)$/;
/** a ladder is climbed only when the model's own schema says the higher step makes a better result; a "thinking" that
 *  parses files (Wan 3.0's enable_thinking: "Not recommended when no file/link is provided") or optimizes the prompt
 *  (Seedream 5.0 Pro's) keeps its default */
const BETTER_RE = /higher[- ]quality|improves? quality|preserves more detail|crisper|quality tier|quality of the generated/i;
const NOT_RE = /not recommended/i;

/** a setting's starting value by the rule table; undefined = the model's own default; "" = left empty (not sent). Pure. */
export function startValueOf(f: AutoField, kind: StudioKind): StudioValue | undefined {
  const opts = f.options ?? [];
  const has = (v: string | number) => opts.find((o) => String(o.value).toLowerCase() === String(v).toLowerCase())?.value;
  // 1. quality ladders → the top step
  if (LADDER_NAMES.test(f.name) && BETTER_RE.test(f.description ?? "") && !NOT_RE.test(f.description ?? "")) {
    if (f.kind === "boolean") return true;
    const on = has("enabled");
    if (on !== undefined) return on;
    let best: Opt | null = null;
    for (const o of opts) {
      const i = LADDER.indexOf(String(o.value).toLowerCase());
      if (i >= 0 && i <= LADDER_TOP && (!best || i > LADDER.indexOf(String(best.value).toLowerCase()))) best = o;
    }
    return best ? best.value : undefined;
  }
  // ST6: the provider's checks at their lightest where the model offers it (GPT Image 2.5 / 2.6: auto · low)
  if (f.name === "moderation") return has("low");
  // 2. pictures per request → 1 (Tries already makes more runs)
  if (isCountSetting(f.name)) return opts.length ? (has(1) ?? undefined) : 1;
  // 3. the seed → random: the model's own "random" value (-1), else not sent
  if (f.name === "seed") return f.default === -1 || (typeof f.min === "number" && f.min <= -1) ? -1 : "";
  // 4. no watermark
  if (f.name === "watermark") return f.kind === "boolean" ? false : undefined;
  // 5. pictures as PNG (lossless) when offered
  if (f.name === "output_format") return kind === "image" ? has("png") : undefined;
  // 6. the rest: the model default as sent today
  return undefined;
}

/** the Studio's starting values of a model's settings (the rule table over every setting the schema shows); a saved or
 *  picked value is spread over them. Pure. */
export function studioStarts(fields: readonly AutoField[], kind: StudioKind): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = {};
  for (const f of fields) {
    if (f.hidden) continue;
    const v = startValueOf(f, kind);
    if (v !== undefined) out[f.name] = v;
  }
  return out;
}

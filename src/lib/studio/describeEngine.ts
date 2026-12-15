// Describe & generate in the Image Studio (DG1, 2026-12-03 — the owner: "a new custom engine, which is just gonna be
// basically text to image, but with original image from trending or saved, that is gonna be described … we also have
// input of the character references … we should have freedom on which to pick … describe the image and generate the
// image using the references"). The engine's id, its prices, its settings, her references, the run it sends. Pure: no
// React, no network — the Studio's components and the route read it.
//
// One press = one run of the system workflow "Describe & generate" (lib/describeGenerate/definition.ts) per original in
// the bar (bulk, as Character swap: BK1), through POST /api/studio/describe, stamped params.studio (the Studio's stamp +
// `swap`, so the try is read, listed and changed exactly as a Character swap try — the step keys are the same).
// Her references (DG2, 2026-12-03 — the owner: "the references shouldnt already be there it should just be like a drop
// field like it is for seedream 5.5 … one for images we wanna describe and generate with bulk and then one for model
// references"): a plain drop field that starts empty; he fills it from the Library and Her photos. They go to Seedream in
// the field's order, named to Neon in that order. DG11 (12-14) supersedes "starts empty": she starts with her three, as
// in Motion control (describeRefsOf).
// The instructions are the engine's own (TM1, 2026-12-03 — the owner: templates are for manual work, "for the automatic
// character swap, or like describe … the thing is already predefined, so there is nothing to choose"): his picks from the
// describe test, A, or C when Neon also sees her references (lib/describeGenerate/template.ts). No template menu.
// DG7 (2026-12-03 — the owner: "instead of locking us into one model, in the settings, have which model to use and also
// which meta prompt to use, so we can quickly test different models"): Settings holds the Describe model (the picture
// readers of llm-models.ts PICTURE_READERS; Gemini 3.8 Flash by default since DG12, DeepSeek V4.1 Flash before) and the
// Meta prompt (Auto = A, or C when the reader sees her references, as before; or A, C, or one of his own templates'
// instructions by name), and (the owner: "we also want the actual generation model to be on different models") the
// Generation model (describeGenerate/generators.ts MAKERS; Seedream 5.5 Edit by default). All kept with the draft; left at the defaults, a press sends
// exactly what it sent before.

import { DESCRIBE_MAX_REFS, DESCRIBE_MAX_TAKES, DESCRIBE_NEON } from "@/lib/describeGenerate/definition";
import { DESCRIBE_INSTRUCTIONS, DESCRIBE_REFS_INSTRUCTIONS, describeAsk } from "@/lib/describeGenerate/template";
import { SWAP_PRICES, SWAP_QUALITIES, SWAP_SHAPES, SWAP_STOP_AFTER, type SwapQuality, type SwapReuse, type SwapShape, type SwapStampPart } from "@/lib/studio/characterSwap";
import type { StudioPic, StudioStamp, StudioValue } from "@/lib/studio/play";
import { PICTURE_READERS, pictureReaderOf } from "@/lib/llm-models";
import { MAKER_DEFAULT } from "@/lib/describeGenerate/generators";
import type { CharacterWithAssets } from "@/lib/characters";
import { hwHerDefaults } from "@/lib/studio/happywanEngine";
import { herPlaces } from "@/lib/studio/herSwitch";

/** the engine's id in the Studio's draft and stamps */
export const DESCRIBE_ENGINE = "custom:describe";
export const DESCRIBE_NAME = "Describe & generate";
export const isDescribeEngine = (id: string | null | undefined): boolean => id === DESCRIBE_ENGINE;
export const DESCRIBE_WORDS = {
  tag: "A new picture of her from yours",
  pane: "Two fields in the bar. To describe: a picture from Trending or Saved (or a whole carousel: one run per picture). References: drop in the ones you want from the Library or Her photos, in the order Seedream should get them. Gemini 3.8 Flash describes the original as the prompt; Seedream 5.5 Edit makes a new picture from her references and that prompt. The original itself is never sent to Seedream. Settings changes the describe model, the meta prompt and the generation model.",
  empty: "Pick her, put an original in the bar, then Generate.",
} as const;

// ── prices: one Neon call and one Seedream 5.5 Edit per try (Character swap's figures) ──
/** the default reader's name (DG12: Gemini 3.8 Flash) */
export const DESCRIBE_READER_NAME: string = pictureReaderOf(DESCRIBE_NEON).name;
export const DESCRIBE_PRICES = { neon: pictureReaderOf(DESCRIBE_NEON).usd, make: SWAP_PRICES.swap } as const;
/** one run: the reader once (DG7: the chosen one's estimate), Seedream per try. Pure. */
export const describePressUsd = (tries: number, readerUsd: number = DESCRIBE_PRICES.neon, makeUsd: number = DESCRIBE_PRICES.make): number =>
  readerUsd + Math.max(1, Math.min(DESCRIBE_MAX_TAKES, tries)) * makeUsd;
/** DG7c: ≈ one describe on a reader's per-million prices (≈ 4,200 tokens in with the pictures, 1,500 out); a reader of
 *  PICTURE_READERS keeps its own figure. Pure. */
export function readerUsdOf(id: string, pricing?: { prompt: number; completion: number } | null): number {
  const known = PICTURE_READERS.find((r) => r.id === (id || DESCRIBE_NEON));
  if (known) return known.usd;
  return pricing ? Math.max(0.001, (4200 * pricing.prompt + 1500 * pricing.completion) / 1e6) : DESCRIBE_PRICES.neon;
}

// ── her references ──
export type HerRef = { url: string; label: string };
/** an item that goes to the references field when it is not aimed at a field: a picture from the Library or one of
 *  hers (Her photos, Templates); everything else (Trending, Saved, tries, uploads) is an original to describe. Pure. */
/** DG4: the clothing's name in the ask, Seedream's list and the try */
export const CLOTHING_LABEL = "Outfit (she wears it)";
export const isReferencePic = (p: Pick<StudioPic, "from" | "her" | "kind">): boolean => p.kind === "image" && (!!p.her || p.from === "Library");
/** pictures added at the end of the field (one already in it stays where it is); never more than DESCRIBE_MAX_REFS. Pure. */
export function addRefs(refs: readonly HerRef[], add: readonly HerRef[]): HerRef[] {
  const out = [...refs];
  for (const r of add) if (out.length < DESCRIBE_MAX_REFS && !out.some((x) => x.url === r.url)) out.push(r);
  return out;
}

/** DG11 (the owner 12-14 09:44Z: "in describe and generate the default 3 pics should also be face front, bust up and knee
 *  up body like in motion control"): her three — Motion control's own defaults (hwHerDefaults: her face ★, her bust-up
 *  06, her knee-up 07 since KU1 (was her body front 08), each with its fallbacks), named as Her photos names them. Pure. */
export function describeHerRefs(c: CharacterWithAssets | null): HerRef[] {
  if (!c) return [];
  const d = hwHerDefaults(c);
  const places = herPlaces(c);
  return [d.face, d.bust, d.body].flatMap((url) => (url ? [{ url, label: places.find((p) => p.url === url)?.label ?? "Her picture" }] : []));
}
/** the references field as the bar shows and sends it: the kept one, else — empty and not emptied by hand for her —
 *  her three, as many as the picked model takes (`cap`: her face first). A draft with references keeps them; one
 *  emptied for her stays empty; a character switch (keep/followHer) moves the kept ones, and an empty field shows the
 *  new character's three. Pure. */
export function describeRefsOf(s: Pick<DescribeSettings, "refs" | "refsFor">, c: CharacterWithAssets | null, cap: number): HerRef[] {
  if (s.refs.length || !c || s.refsFor === c.id) return s.refs;
  return describeHerRefs(c).slice(0, Math.max(1, cap));
}

// ── the settings (kept in the draft under the engine's id) ──
export type DescribeSettings = {
  quality: SwapQuality;
  shape: SwapShape;
  /** pause once the prompt is written (the Generate step's pictures and prompt to check and change) */
  stop: boolean;
  /** DG3: the reader also sees her references (after the original). DG9 (the owner, 12-11: "we always … add the
   *  original image, and then we also have the option to add clothing and references"): its own switch, on by default,
   *  no longer tied to the meta prompt */
  neonRefs: boolean;
  /** DG9: the reader also sees the clothing (last), on by default; off = only the image model gets the outfit */
  neonClothing: boolean;
  /** DG9: the meta prompt as edited in the bar ("" = the picked template's own words) */
  metaText: string;
  /** the references field, in order (Seedream's Image 1, 2 …) */
  refs: HerRef[];
  /** DG11: the character the field was last changed for ("" = never): an empty field of hers stays empty; any other
   *  empty field shows her three (describeRefsOf) */
  refsFor: string;
  /** DG4: the clothing per picture to describe, by the picture's url (none = that picture runs as it is) */
  clothing: Record<string, HerRef>;
  /** DG7: the picture reader's model id ("" = the default, DESCRIBE_NEON = Gemini 3.8 Flash since DG12) */
  reader: string;
  /** DG7c: the meta prompt, the ONE control for whether the reader sees her references: "A" (the photo only), "C" (sees
   *  her references) or "own:<template id>" (his template; the reader sees her references) */
  meta: string;
  /** DG7: the picture maker's model id ("" = the default, Seedream 5.5 Edit) */
  maker: string;
};
export const DESCRIBE_DEFAULTS: DescribeSettings = { quality: "2K", shape: "picture", stop: false, neonRefs: true, neonClothing: true, metaText: "", refs: [], refsFor: "", clothing: {}, reader: "", meta: "A", maker: "" };
/** DG9: the edited meta prompt's longest (the run's `system` input takes 30,000) */
export const META_TEXT_MAX = 30000;
/** the instructions the reader is told (TM1: the engine's own): A, or C when it also sees her references. Pure. */
export const describeInstructions = (neonRefs: boolean): string => (neonRefs ? DESCRIBE_REFS_INSTRUCTIONS : DESCRIBE_INSTRUCTIONS);

// ── DG7: the reader and the meta prompt ──
/** the built-in meta prompts as the Settings menu lists them */
export const DESCRIBE_METAS = [
  { value: "A", label: "A · the photo only", line: "Built in: describes the photo" },
  { value: "C", label: "C · sees her references", line: "Built in: written for a reader that sees her references" },
] as const;
/** DG7c: does the reader see her references (C and his own templates do; A does not). Pure. */
export const seesRefsOf = (meta: string): boolean => meta !== "A";
/** one of his own templates in the menu */
export const ownMeta = (id: string): string => `own:${id}`;
/** a model id kept only when it is one of the readers, not the default ("" = the default). Pure. */
const MODEL_ID = /^[\w.~-]+\/[\w.:/~-]{1,150}$/;
const readerValue = (v: unknown): string => (typeof v === "string" && v !== DESCRIBE_NEON && MODEL_ID.test(v) ? v : "");
const makerValue = (v: unknown): string => (typeof v === "string" && v !== MAKER_DEFAULT.id && MODEL_ID.test(v) ? v : "");
/** DG7c: an older draft's Auto ("" ) reads as its tick said: C when the reader saw her references, else A */
const metaValue = (v: unknown, sawRefs: boolean): string => (v === "A" || v === "C" || (typeof v === "string" && /^own:[\w-]{1,64}$/.test(v)) ? v : sawRefs ? "C" : "A");
/** what the reader is told and the meta prompt's name (null = Auto, the name stays off the run): A / C / his own
 *  template's instructions; an own template that is gone (or not loaded yet) = Auto. Pure. */
export function describeSystemOf(s: Pick<DescribeSettings, "meta" | "neonRefs"> & Partial<Pick<DescribeSettings, "metaText">>, own: readonly { id: string; name: string; text: string }[]): { system: string; name: string | null } {
  const base = templateSystemOf(s, own);
  // DG9: his edit in the bar wins over the template's words (the run is named "<template> · edited")
  return s.metaText?.trim() ? { system: s.metaText, name: `${base.name ?? "A"} · edited` } : base;
}
/** the picked template's own words (no edit). Pure. */
export function templateSystemOf(s: Pick<DescribeSettings, "meta" | "neonRefs">, own: readonly { id: string; name: string; text: string }[]): { system: string; name: string | null } {
  if (s.meta === "A") return { system: DESCRIBE_INSTRUCTIONS, name: "A" };
  if (s.meta === "C") return { system: DESCRIBE_REFS_INSTRUCTIONS, name: "C" };
  const t = s.meta.startsWith("own:") ? own.find((x) => ownMeta(x.id) === s.meta && x.text.trim()) : null;
  return t ? { system: t.text, name: t.name } : { system: describeInstructions(s.neonRefs), name: s.neonRefs ? "C" : "A" };
}

export function readDescribeSettings(v: Record<string, StudioValue> | undefined): DescribeSettings {
  const q = SWAP_QUALITIES.find((x) => x === v?.quality);
  const s = SWAP_SHAPES.find((x) => x.value === v?.shape)?.value;
  // one line each, "url<TAB>label"
  const refs = typeof v?.refs === "string"
    ? v.refs.split("\n").map((l) => l.split("\t")).filter(([u]) => /^https?:\/\//.test(u)).map(([url, label]) => ({ url, label: label || "Her picture" })).slice(0, DESCRIBE_MAX_REFS)
    : [];
  return {
    quality: q ?? DESCRIBE_DEFAULTS.quality,
    shape: s ?? DESCRIBE_DEFAULTS.shape,
    stop: v?.stop === true,
    neonRefs: v?.neonRefs === undefined ? DESCRIBE_DEFAULTS.neonRefs : v.neonRefs === true,
    neonClothing: v?.neonClothing !== false,
    metaText: typeof v?.metaText === "string" ? v.metaText.slice(0, META_TEXT_MAX) : "",
    refs,
    refsFor: typeof v?.refsFor === "string" ? v.refsFor : "",
    clothing: readClothing(v?.clothing),
    reader: readerValue(v?.reader),
    meta: metaValue(v?.meta, v?.neonRefs === true),
    maker: makerValue(v?.maker),
  };
}
/** the settings as the draft keeps them (primitives) */
export const describeSettingsValue = (s: Omit<DescribeSettings, "refsFor"> & Partial<Pick<DescribeSettings, "refsFor">>): Record<string, StudioValue> => ({
  quality: s.quality, shape: s.shape, stop: s.stop, neonRefs: s.neonRefs, ...(s.neonClothing ? {} : { neonClothing: false }), ...(s.metaText ? { metaText: s.metaText } : {}), refs: s.refs.map((r) => `${r.url}\t${r.label.replace(/[\t\n]/g, " ")}`).join("\n"),
  clothing: Object.entries(s.clothing).map(([of, c]) => `${of}\t${c.url}\t${c.label.replace(/[\t\n]/g, " ")}`).join("\n"),
  ...(s.refsFor ? { refsFor: s.refsFor } : {}),
  ...(s.reader ? { reader: s.reader } : {}),
  ...(s.meta && s.meta !== "A" ? { meta: s.meta } : {}),
  ...(s.maker ? { maker: s.maker } : {}),
});
/** DG4: the clothing as kept, one line each "picture<TAB>clothing<TAB>label". Pure. */
function readClothing(v: unknown): Record<string, HerRef> {
  const out: Record<string, HerRef> = {};
  if (typeof v !== "string") return out;
  for (const l of v.split("\n")) {
    const [of, url, label] = l.split("\t");
    if (/^https?:\/\//.test(of ?? "") && /^https?:\/\//.test(url ?? "")) out[of] = { url, label: label || "Clothing" };
  }
  return out;
}
/** DG4: the clothing kept only for the pictures still in the bar. Pure. */
export const clothingOf = (s: Pick<DescribeSettings, "clothing">, places: readonly { url: string }[]): Record<string, HerRef> =>
  Object.fromEntries(places.flatMap((p) => (s.clothing[p.url] ? [[p.url, s.clothing[p.url]] as const] : [])));
/** why Generate is off (null = it can go) */
export function describeBlocked(place: StudioPic | null, characterId: string | null, refs: readonly unknown[]): string | null {
  if (!place) return "Add the original to describe";
  if (!characterId) return "Pick her";
  if (!refs.length) return "Add at least one reference";
  return null;
}

// ── the run ──
export type DescribeRequest = {
  id: string;
  place: StudioPic;
  characterId: string;
  refs: readonly HerRef[];
  /** the instructions as sent (describeInstructions, or a try's own on Generate again) */
  system: string;
  size: string;
  tries: number;
  settings: Pick<DescribeSettings, "quality" | "shape" | "stop" | "neonRefs"> & Partial<Pick<DescribeSettings, "reader" | "meta" | "maker" | "neonClothing">>;
  /** DG7c: a picked model outside MAKERS: its fields as read from its schema (makerSpecOf) */
  makerSpec?: string;
  /** DG13: the picked model's own name (the try's Generate line and its errors say it) */
  makerName?: string;
  /** DG7: the meta prompt's name ("A", "C" or his template's) */
  metaName?: string | null;
  /** what a Generate again reuses (the prompt, Neon's words, the pictures as changed) */
  reuse?: Pick<SwapReuse, "paragraph" | "prompt" | "refs">;
  from?: SwapStampPart["from"];
  /** a Generate again keeps what Neon was asked */
  ask?: string;
  /** DG4: the outfit she wears in this picture (Neon sees it last; Seedream's last reference) */
  clothing?: HerRef | null;
};
/** the POST /api/studio/describe body: the inputs, her, the note, the Studio's stamp (with `swap`: the try reads as a
 *  Character swap try). Pure. */
export function describeBody(r: DescribeRequest): { id: string; inputs: Record<string, unknown>; characterId: string; note: string; stopAfter?: string; studio: StudioStamp & { swap: SwapStampPart } } {
  const reuse = r.reuse ?? {};
  const reused = (["paragraph", "prompt", "refs"] as const).filter((k) => (k === "refs" ? !!reuse.refs?.length : !!reuse[k]));
  const cloth = r.clothing ?? null;
  const own = (reuse.refs?.length ? [...reuse.refs] : r.refs.map((x) => x.url)).filter((u) => u !== cloth?.url).slice(0, DESCRIBE_MAX_REFS);
  const refUrls = cloth ? [...own, cloth.url] : own;
  const labels = refUrls.map((u) => (u === cloth?.url ? CLOTHING_LABEL : (r.refs.find((x) => x.url === u)?.label ?? "Her picture")));
  return {
    id: r.id,
    ...(r.settings.stop ? { stopAfter: SWAP_STOP_AFTER } : {}),
    characterId: r.characterId,
    note: `Studio · ${DESCRIBE_NAME}${r.from ? ` · again from try ${r.from.no}` : ""}`,
    inputs: {
      place: r.place.url,
      characterId: r.characterId,
      refs: refUrls,
      refLabels: labels,
      system: r.system,
      ask: r.ask ?? describeAsk(labels, r.settings.neonRefs, !!cloth && r.settings.neonClothing !== false),
      ...(r.settings.neonRefs ? { neonRefs: true } : {}),
      ...(cloth && r.settings.neonClothing === false ? { neonClothing: false } : {}),
      ...(readerValue(r.settings.reader) ? { reader: r.settings.reader } : {}),
      ...(makerValue(r.settings.maker) ? { maker: r.settings.maker, ...(r.makerSpec ? { makerSpec: r.makerSpec } : {}), ...(r.makerName ? { makerName: r.makerName.slice(0, 120) } : {}) } : {}),
      ...(r.metaName ? { templateName: r.metaName.slice(0, 120) } : {}),
      ...(cloth ? { clothing: cloth.url } : {}),
      size: r.size,
      takes: Math.max(1, Math.min(DESCRIBE_MAX_TAKES, r.tries)),
      ...(reuse.paragraph ? { paragraph: reuse.paragraph } : {}),
      ...(reuse.prompt ? { prompt: reuse.prompt } : {}),
    },
    studio: {
      v: 1,
      model: DESCRIBE_ENGINE,
      prompt: "",
      pictures: [{ url: r.place.url, kind: "image", label: r.place.label, from: r.place.from, ...(r.place.origin ? { origin: r.place.origin } : {}) }],
      settings: describeSettingsValue({ reader: "", meta: "", maker: "", neonClothing: true, metaText: "", ...r.settings, refs: [...r.refs], clothing: cloth ? { [r.place.url]: cloth } : {} }),
      characterId: r.characterId,
      template: null,
      edited: false,
      swap: { tries: r.tries, ...(r.from ? { from: r.from } : {}), ...(reused.length ? { reused } : {}) },
    },
  };
}

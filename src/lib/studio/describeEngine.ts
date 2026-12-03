// Describe & generate in the Image Studio (DG1, 2026-12-03 — the owner: "a new custom engine, which is just gonna be
// basically text to image, but with original image from trending or saved, that is gonna be described … we also have
// input of the character references … we should have freedom on which to pick … describe the image and generate the
// image using the references"). The engine's id, its prices, its settings, her references, the run it sends. Pure: no
// React, no network — the Studio's components and the route read it.
//
// One press = one run of the system workflow "Describe & generate" (lib/describeGenerate/definition.ts) per original in
// the bar (bulk, as Character swap: BK1), through POST /api/studio/describe, stamped params.studio (the Studio's stamp +
// `swap`, so the try is read, listed and changed exactly as a Character swap try — the step keys are the same).
// Her references are the user's pick among all of hers (default: her face front, her Bodies sheet, her Expressions
// picture or else her Faces sheet — the a192 set); they go to Seedream in the order picked, named to Neon in that order.
// The instructions are a helper template (Templates, editable; the built-in starter lib/describeGenerate/template.ts).

import type { CharacterWithAssets } from "@/lib/characters";
import { characterPictures } from "@/lib/blueprints/model";
import { DESCRIBE_MAX_REFS, DESCRIBE_MAX_TAKES } from "@/lib/describeGenerate/definition";
import { describeAsk } from "@/lib/describeGenerate/template";
import { BUILTIN_IDS, DESCRIBE_TEMPLATE_NAME } from "@/lib/studio/helper";
import { SWAP_PRICES, SWAP_QUALITIES, SWAP_SHAPES, SWAP_STOP_AFTER, type SwapQuality, type SwapReuse, type SwapShape, type SwapStampPart } from "@/lib/studio/characterSwap";
import type { StudioPic, StudioStamp, StudioValue } from "@/lib/studio/play";

/** the engine's id in the Studio's draft and stamps */
export const DESCRIBE_ENGINE = "custom:describe";
export const DESCRIBE_NAME = "Describe & generate";
export const isDescribeEngine = (id: string | null | undefined): boolean => id === DESCRIBE_ENGINE;
export const DESCRIBE_WORDS = {
  tag: "A new picture of her from yours",
  pane: "Put an original from Trending or Saved in the bar (or a whole carousel: one run per picture), pick which of her references go in, pick the instructions. Gemini 4 Neon describes the original as the prompt; Seedream 5.5 Edit makes a new picture from her references and that prompt. The original itself is never sent to Seedream.",
  empty: "Pick her, put an original in the bar, then Generate.",
} as const;

// ── prices: one Neon call and one Seedream 5.5 Edit per try (Character swap's figures) ──
export const DESCRIBE_PRICES = { neon: SWAP_PRICES.neon, make: SWAP_PRICES.swap } as const;
/** one run: Neon once, Seedream per try. Pure. */
export const describePressUsd = (tries: number): number => DESCRIBE_PRICES.neon + Math.max(1, Math.min(DESCRIBE_MAX_TAKES, tries)) * DESCRIBE_PRICES.make;

// ── her references ──
export type HerRef = { url: string; label: string };
/** every picture of hers she can send, in Her photos' order (her slots, her other pictures, her sheets). Pure. */
export function herRefOptions(c: Pick<CharacterWithAssets, "assets" | "templates"> | null): HerRef[] {
  const list = characterPictures(c).map((p) => ({ url: p.url, label: p.label }));
  // her Expressions picture (a role of its own, not a slot) named as such
  const exp = c?.assets?.expressions?.map((a) => a.url) ?? [];
  return list.map((r) => (exp.includes(r.url) && r.label === "Her picture" ? { ...r, label: "Expressions" } : r));
}
/** the default pick (the a192 set): her face front, her Bodies sheet, her Expressions picture else her Faces sheet —
 *  those she has. Pure. */
export function defaultRefs(c: Pick<CharacterWithAssets, "assets" | "templates"> | null): string[] {
  if (!c) return [];
  const all = Object.values(c.assets ?? {}).flat();
  const face = all.find((a) => a.slot === 1)?.url ?? [...(c.assets?.face ?? [])].sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.sort - b.sort)[0]?.url ?? null;
  const bodies = c.templates?.bodies ?? null;
  const expressions = [...(c.assets?.expressions ?? [])].sort((a, b) => Number(b.is_default) - Number(a.is_default) || a.sort - b.sort)[0]?.url ?? c.templates?.faces ?? null;
  return [...new Set([face, bodies, expressions].filter((u): u is string => !!u))];
}
/** a reference's name, for the bar, Neon's ask and the try ("Face front", "Bodies sheet"). Pure. */
export const refLabel = (url: string, options: readonly HerRef[]): string => options.find((o) => o.url === url)?.label ?? "Her picture";

// ── the settings (kept in the draft under the engine's id) ──
export type DescribeSettings = {
  quality: SwapQuality;
  shape: SwapShape;
  /** pause once the prompt is written (the Generate step's pictures and prompt to check and change) */
  stop: boolean;
  /** the instructions: a helper template's id and name */
  template: { id: string; name: string };
  /** her references picked for this bar, in order; `refsFor` = whose (another character's pick is not hers: defaults) */
  refs: string[];
  refsFor: string | null;
};
export const DESCRIBE_TEMPLATE_DEFAULT = { id: BUILTIN_IDS.describe, name: DESCRIBE_TEMPLATE_NAME } as const;
export const DESCRIBE_DEFAULTS: DescribeSettings = { quality: "2K", shape: "picture", stop: false, template: DESCRIBE_TEMPLATE_DEFAULT, refs: [], refsFor: null };

export function readDescribeSettings(v: Record<string, StudioValue> | undefined): DescribeSettings {
  const q = SWAP_QUALITIES.find((x) => x === v?.quality);
  const s = SWAP_SHAPES.find((x) => x.value === v?.shape)?.value;
  const tid = typeof v?.templateId === "string" && v.templateId ? v.templateId : null;
  const tname = typeof v?.templateName === "string" && v.templateName ? v.templateName : null;
  const refs = typeof v?.refs === "string" ? v.refs.split("\n").filter((u) => /^https?:\/\//.test(u)).slice(0, DESCRIBE_MAX_REFS) : [];
  return {
    quality: q ?? DESCRIBE_DEFAULTS.quality,
    shape: s ?? DESCRIBE_DEFAULTS.shape,
    stop: v?.stop === true,
    template: tid && tname ? { id: tid, name: tname } : DESCRIBE_TEMPLATE_DEFAULT,
    refs,
    refsFor: typeof v?.refsFor === "string" && v.refsFor ? v.refsFor : null,
  };
}
/** the settings as the draft keeps them (primitives) */
export const describeSettingsValue = (s: DescribeSettings): Record<string, StudioValue> => ({
  quality: s.quality, shape: s.shape, stop: s.stop, templateId: s.template.id, templateName: s.template.name, refs: s.refs.join("\n"), refsFor: s.refsFor ?? "",
});
/** her references in use: the bar's pick when it is hers, else her defaults. Pure. */
export const refsInUse = (s: Pick<DescribeSettings, "refs" | "refsFor">, c: Pick<CharacterWithAssets, "id" | "assets" | "templates"> | null): string[] =>
  !c ? [] : s.refsFor === c.id ? s.refs : defaultRefs(c);
/** a reference switched on (added last) or off; never more than DESCRIBE_MAX_REFS. Pure. */
export function toggleRef(refs: readonly string[], url: string): string[] {
  if (refs.includes(url)) return refs.filter((u) => u !== url);
  return refs.length >= DESCRIBE_MAX_REFS ? [...refs] : [...refs, url];
}

/** why Generate is off (null = it can go) */
export function describeBlocked(place: StudioPic | null, characterId: string | null, refs: readonly string[]): string | null {
  if (!place) return "Add the original to describe";
  if (!characterId) return "Pick her";
  if (!refs.length) return "Pick at least one of her references";
  return null;
}

// ── the run ──
export type DescribeRequest = {
  id: string;
  place: StudioPic;
  characterId: string;
  refs: readonly HerRef[];
  /** the instructions as sent (the template's text) and the template */
  system: string;
  template: { id: string; name: string };
  size: string;
  tries: number;
  settings: Pick<DescribeSettings, "quality" | "shape" | "stop">;
  /** what a Generate again reuses (the prompt, Neon's words, the pictures as changed) */
  reuse?: Pick<SwapReuse, "paragraph" | "prompt" | "refs">;
  from?: SwapStampPart["from"];
  /** a Generate again keeps what Neon was asked */
  ask?: string;
};
/** the POST /api/studio/describe body: the inputs, her, the note, the Studio's stamp (with `swap`: the try reads as a
 *  Character swap try). Pure. */
export function describeBody(r: DescribeRequest): { id: string; inputs: Record<string, unknown>; characterId: string; note: string; stopAfter?: string; studio: StudioStamp & { swap: SwapStampPart } } {
  const reuse = r.reuse ?? {};
  const reused = (["paragraph", "prompt", "refs"] as const).filter((k) => (k === "refs" ? !!reuse.refs?.length : !!reuse[k]));
  const refUrls = reuse.refs?.length ? reuse.refs.slice(0, DESCRIBE_MAX_REFS) : r.refs.map((x) => x.url);
  const labels = refUrls.map((u) => r.refs.find((x) => x.url === u)?.label ?? "Her picture");
  return {
    id: r.id,
    ...(r.settings.stop ? { stopAfter: SWAP_STOP_AFTER } : {}),
    characterId: r.characterId,
    note: `Studio · ${DESCRIBE_NAME} · ${r.template.name}${r.from ? ` · again from try ${r.from.no}` : ""}`,
    inputs: {
      place: r.place.url,
      characterId: r.characterId,
      refs: refUrls,
      refLabels: labels,
      system: r.system,
      ask: r.ask ?? describeAsk(labels),
      templateName: r.template.name.slice(0, 120),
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
      settings: describeSettingsValue({ ...r.settings, template: r.template, refs: r.refs.map((x) => x.url), refsFor: r.characterId }),
      characterId: r.characterId,
      template: null,
      edited: false,
      swap: { tries: r.tries, ...(r.from ? { from: r.from } : {}), ...(reused.length ? { reused } : {}) },
    },
  };
}

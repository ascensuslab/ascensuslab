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
// the field's order, named to Neon in that order.
// The instructions are a helper template (Templates, editable; the built-ins A and C, the owner's picks: lib/describeGenerate/template.ts).

import { DESCRIBE_MAX_REFS, DESCRIBE_MAX_TAKES } from "@/lib/describeGenerate/definition";
import { describeAsk } from "@/lib/describeGenerate/template";
import { BUILTIN_IDS, DESCRIBE_REFS_TEMPLATE_NAME, DESCRIBE_TEMPLATE_NAME } from "@/lib/studio/helper";
import { SWAP_PRICES, SWAP_QUALITIES, SWAP_SHAPES, SWAP_STOP_AFTER, type SwapQuality, type SwapReuse, type SwapShape, type SwapStampPart } from "@/lib/studio/characterSwap";
import type { StudioPic, StudioStamp, StudioValue } from "@/lib/studio/play";

/** the engine's id in the Studio's draft and stamps */
export const DESCRIBE_ENGINE = "custom:describe";
export const DESCRIBE_NAME = "Describe & generate";
export const isDescribeEngine = (id: string | null | undefined): boolean => id === DESCRIBE_ENGINE;
export const DESCRIBE_WORDS = {
  tag: "A new picture of her from yours",
  pane: "Two fields in the bar. To describe: a picture from Trending or Saved (or a whole carousel: one run per picture). References: drop in the ones you want from the Library or Her photos, in the order Seedream should get them. Pick the instructions. Gemini 4 Neon describes the original as the prompt; Seedream 5.5 Edit makes a new picture from her references and that prompt. The original itself is never sent to Seedream.",
  empty: "Pick her, put an original in the bar, then Generate.",
} as const;

// ── prices: one Neon call and one Seedream 5.5 Edit per try (Character swap's figures) ──
export const DESCRIBE_PRICES = { neon: SWAP_PRICES.neon, make: SWAP_PRICES.swap } as const;
/** one run: Neon once, Seedream per try. Pure. */
export const describePressUsd = (tries: number): number => DESCRIBE_PRICES.neon + Math.max(1, Math.min(DESCRIBE_MAX_TAKES, tries)) * DESCRIBE_PRICES.make;

// ── her references ──
export type HerRef = { url: string; label: string };
/** an item that goes to the references field when it is not aimed at a field: a picture from the Library or one of
 *  hers (Her photos, Templates); everything else (Trending, Saved, tries, uploads) is an original to describe. Pure. */
export const isReferencePic = (p: Pick<StudioPic, "from" | "her" | "kind">): boolean => p.kind === "image" && (!!p.her || p.from === "Library");
/** pictures added at the end of the field (one already in it stays where it is); never more than DESCRIBE_MAX_REFS. Pure. */
export function addRefs(refs: readonly HerRef[], add: readonly HerRef[]): HerRef[] {
  const out = [...refs];
  for (const r of add) if (out.length < DESCRIBE_MAX_REFS && !out.some((x) => x.url === r.url)) out.push(r);
  return out;
}

// ── the settings (kept in the draft under the engine's id) ──
export type DescribeSettings = {
  quality: SwapQuality;
  shape: SwapShape;
  /** pause once the prompt is written (the Generate step's pictures and prompt to check and change) */
  stop: boolean;
  /** the instructions: a helper template's id and name */
  template: { id: string; name: string };
  /** DG3: Neon also sees her references (after the original) — picking A or C sets it to theirs */
  neonRefs: boolean;
  /** the references field, in order (Seedream's Image 1, 2 …) */
  refs: HerRef[];
};
export const DESCRIBE_TEMPLATE_DEFAULT = { id: BUILTIN_IDS.describe, name: DESCRIBE_TEMPLATE_NAME } as const;
export const DESCRIBE_DEFAULTS: DescribeSettings = { quality: "2K", shape: "picture", stop: false, template: DESCRIBE_TEMPLATE_DEFAULT, neonRefs: false, refs: [] };
/** DG3: a template picked — the instructions, and whether Neon sees her references (A: off, C: on; any other
 *  template keeps the bar's choice). Pure. */
export function pickTemplate(s: DescribeSettings, t: { id: string; name: string } | null): DescribeSettings {
  const template = t ?? DESCRIBE_TEMPLATE_DEFAULT;
  const neonRefs = template.id === BUILTIN_IDS.describeRefs ? true : template.id === BUILTIN_IDS.describe ? false : s.neonRefs;
  return { ...s, template, neonRefs };
}
export const DESCRIBE_REFS_TEMPLATE = { id: BUILTIN_IDS.describeRefs, name: DESCRIBE_REFS_TEMPLATE_NAME } as const;

export function readDescribeSettings(v: Record<string, StudioValue> | undefined): DescribeSettings {
  const q = SWAP_QUALITIES.find((x) => x === v?.quality);
  const s = SWAP_SHAPES.find((x) => x.value === v?.shape)?.value;
  const tid = typeof v?.templateId === "string" && v.templateId ? v.templateId : null;
  const tname = typeof v?.templateName === "string" && v.templateName ? v.templateName : null;
  // one line each, "url<TAB>label"
  const refs = typeof v?.refs === "string"
    ? v.refs.split("\n").map((l) => l.split("\t")).filter(([u]) => /^https?:\/\//.test(u)).map(([url, label]) => ({ url, label: label || "Her picture" })).slice(0, DESCRIBE_MAX_REFS)
    : [];
  return {
    quality: q ?? DESCRIBE_DEFAULTS.quality,
    shape: s ?? DESCRIBE_DEFAULTS.shape,
    stop: v?.stop === true,
    template: tid && tname ? { id: tid, name: tname } : DESCRIBE_TEMPLATE_DEFAULT,
    neonRefs: v?.neonRefs === true,
    refs,
  };
}
/** the settings as the draft keeps them (primitives) */
export const describeSettingsValue = (s: DescribeSettings): Record<string, StudioValue> => ({
  quality: s.quality, shape: s.shape, stop: s.stop, templateId: s.template.id, templateName: s.template.name, neonRefs: s.neonRefs, refs: s.refs.map((r) => `${r.url}\t${r.label.replace(/[\t\n]/g, " ")}`).join("\n"),
});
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
  /** the instructions as sent (the template's text) and the template */
  system: string;
  template: { id: string; name: string };
  size: string;
  tries: number;
  settings: Pick<DescribeSettings, "quality" | "shape" | "stop" | "neonRefs">;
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
      ask: r.ask ?? describeAsk(labels, r.settings.neonRefs),
      ...(r.settings.neonRefs ? { neonRefs: true } : {}),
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
      settings: describeSettingsValue({ ...r.settings, template: r.template, refs: [...r.refs] }),
      characterId: r.characterId,
      template: null,
      edited: false,
      swap: { tries: r.tries, ...(r.from ? { from: r.from } : {}), ...(reused.length ? { reused } : {}) },
    },
  };
}

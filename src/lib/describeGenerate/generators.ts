// Describe & generate's picture makers (DG7, 2026-12-03 — the owner: "we also want the actual generation model to be on
// different models", besides the describe model and the meta prompt). The Studio's daily picture models that take a
// prompt and her reference pictures (blueprints DAILY_MODELS.image, the edit versions), Seedream 5.5 Edit first = the
// default. Each model names its fields its own way, so one table says, per model: where her pictures go and how many
// fit, how the size is said (Seedream / GPT Image: one "W*H" of the schema's own sizes; Nano Banana / Grok: an aspect
// ratio and a resolution), which qualities it has, and ≈ a picture's price (the catalog's rows, 12-03).
//   The Studio computes the run's `size` for the picked model (sizeFor: "2368*1776", "1536x1024", or "3:4@2k"); the
//   recipe turns refs + prompt + size into the model's own fields (makerFields). Seedream 5.5 Edit's fields are exactly
//   what they were before DG7. Pure and client-safe.

// no imports: the worker's recipe reads this file too

/** "3:4" / "1584*2816" / "1024x1536" → width ÷ height; null = not a shape */
const ratioNum = (v: string): number | null => {
  const m = /^(\d+(?:\.\d+)?)\s*[*x×:]\s*(\d+(?:\.\d+)?)$/i.exec(v.trim());
  return m && Number(m[1]) > 0 && Number(m[2]) > 0 ? Number(m[1]) / Number(m[2]) : null;
};
/** the ratio of the list nearest r (in log terms). Pure. */
const nearestRatio = (list: readonly string[], r: number): string | null => {
  let best: string | null = null;
  let d = Infinity;
  for (const x of list) {
    const xr = ratioNum(x);
    if (xr && Math.abs(Math.log(xr / r)) < d) { d = Math.abs(Math.log(xr / r)); best = x; }
  }
  return best;
};

/** how the size is said: "wh" = one "W*H" of its sizes; "ratio" = an aspect ratio + a resolution; "none" = the model
 *  takes no size we can set (it picks its own: the run sends no size field) */
export type MakerSize = "wh" | "ratio" | "none";
export type Maker = {
  id: string;
  name: string;
  /** the field her pictures go in */
  images: string;
  /** pictures it takes at most (her references + the outfit) */
  max: number;
  size: MakerSize;
  /** "ratio" models: the aspect ratios and resolutions it offers */
  ratios?: readonly string[];
  resolutions?: readonly string[];
  /** "ratio" models: the field the resolution goes in (default "resolution"; Tencent Vega says it in "size"; "none" =
   *  the model has no resolution: only the ratio is sent) */
  resField?: string;
  /** the pictures field takes ONE picture (a string, not a list): max is 1 */
  one?: true;
  /** a required one-picture field that comes before the list (Tencent Vega: `image` = the first, `images` = the rest) */
  lead?: string;
  /** ≈ one picture at a quality ("1K" | "2K" | "4K") */
  usd: Partial<Record<"1K" | "2K" | "4K", number>>;
  /** fields always sent besides the pictures, prompt and size */
  fixed: Record<string, unknown>;
};

const NANO_RATIOS = ["1:1", "3:2", "2:3", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9"] as const;
const GROK_RATIOS = ["1:1", "3:4", "4:3", "9:16", "16:9", "2:3", "3:2", "1:2", "2:1"] as const;

export const MAKERS: readonly Maker[] = [
  // the default: exactly the fields the recipe sent before DG7 (output_format png); $0.054 = Character swap's figure as sent
  { id: "bytedance/seedream-v5.5/edit", name: "Seedream 5.5 Edit", images: "reference_images", max: 10, size: "wh", usd: { "1K": 0.054, "2K": 0.054, "4K": 0.054 }, fixed: { output_format: "png" } },
  { id: "bytedance/seedream-v5.0-pro/edit", name: "Seedream 5.0 Pro", images: "images", max: 10, size: "wh", usd: { "1K": 0.045, "2K": 0.085 }, fixed: { output_format: "png" } },
  { id: "google/nano-banana-2/edit-developer", name: "Nano Banana 2 Dev", images: "images", max: 14, size: "ratio", ratios: NANO_RATIOS, resolutions: ["1k", "2k", "4k"], usd: { "1K": 0.028, "2K": 0.042, "4K": 0.056 }, fixed: {} },
  { id: "google/nano-banana-pro/edit-developer", name: "Nano Banana Pro Dev", images: "images", max: 10, size: "ratio", ratios: NANO_RATIOS, resolutions: ["1k", "2k", "4k"], usd: { "1K": 0.049, "2K": 0.049, "4K": 0.084 }, fixed: {} },
  // ST6 (2026-12-17, Bartolic: GPT at high by default — Adam's pictures came out at medium): quality high, priced at the
  // catalog's High row (1024² $0.26; 2K twice that)
  { id: "openai/gpt-image-2.6-sunburst/edit", name: "GPT Image 2.6 Sunburst", images: "images", max: 16, size: "wh", usd: { "1K": 0.26, "2K": 0.52 }, fixed: { quality: "high", moderation: "low", output_format: "png" } },
  { id: "openai/gpt-image-2.6-flare/edit", name: "GPT Image 2.6 Flare", images: "images", max: 16, size: "wh", usd: { "1K": 0.26, "2K": 0.52 }, fixed: { quality: "high", moderation: "low", output_format: "png" } },
  { id: "xai/grok-imagine-image-2.0-developer/edit", name: "Grok Image 2.0 Dev", images: "image_urls", max: 3, size: "ratio", ratios: GROK_RATIOS, resolutions: ["1k", "2k"], usd: { "1K": 0.0245, "2K": 0.0315 }, fixed: { quality: "medium", num_images: 1 } },
];
export const MAKER_DEFAULT = MAKERS[0];
/** a maker of the list, else the default (null / unknown ids). Pure. */
export const makerOf = (id: unknown): Maker => MAKERS.find((m) => m.id === id) ?? MAKER_DEFAULT;
/** ≈ one picture at the quality (the nearest quality it has when it lacks that one). Pure. */
export const makerUsd = (m: Maker, quality: string): number =>
  m.usd[quality as "2K"] ?? m.usd["2K"] ?? m.usd["1K"] ?? m.usd["4K"] ?? MAKER_DEFAULT.usd["2K"]!;
/** the qualities a "ratio" model offers (a "wh" model's come from its schema's sizes). Pure. */
export const ratioQualities = (m: Maker): ("1K" | "2K" | "4K")[] => (m.resolutions ?? []).map((r) => r.toUpperCase() as "1K");

/** a "ratio" model's size for the settings: "3:4@2k" — the picture's nearest ratio (or the shape asked, else its
 *  nearest), at the quality; null = the model has no such quality (or the picture's size is not read yet). Pure. */
export function ratioSize(m: Maker, s: { quality: string; shape: string }, picture: { w: number; h: number } | null): string | null {
  const res = s.quality.toLowerCase();
  if (!m.ratios || !m.resolutions?.includes(res)) return null;
  let ratio: string | null;
  if (s.shape === "picture") ratio = picture && picture.w > 0 && picture.h > 0 ? nearestRatio(m.ratios, picture.w / picture.h) : null;
  else {
    const r = ratioNum(s.shape);
    ratio = m.ratios.includes(s.shape) ? s.shape : r ? nearestRatio(m.ratios, r) : null;
  }
  return ratio ? `${ratio}@${res}` : null;
}

/** the model's own fields for one take: her pictures (at most what it takes), the prompt, the size. Seedream 5.5 Edit's
 *  are the fields of before DG7. Pure. */
export function makerFields(m: Maker, r: { refs: readonly string[]; prompt: unknown; size: unknown; characterId: unknown }): Record<string, unknown> {
  const size = typeof r.size === "string" ? r.size : "";
  const sized: Record<string, unknown> = {};
  if (m.size === "ratio") {
    const [ratio, res] = size.split("@");
    if (ratio) sized.aspect_ratio = ratio;
    if (res && m.resField !== "none") sized[m.resField ?? "resolution"] = m.resField === "size" ? res.toUpperCase() : res;
  } else if (m.size === "wh") sized.size = size;
  if (m.id === MAKER_DEFAULT.id) {
    // key order as before: model, reference_images, prompt, size, output_format, characterId
    return { model: m.id, [m.images]: r.refs.slice(0, m.max), prompt: r.prompt, size, ...m.fixed, characterId: r.characterId ?? null };
  }
  const refs = r.refs.slice(0, m.max);
  const pictures: Record<string, unknown> = m.one ? { [m.images]: refs[0] ?? null } : m.lead ? { [m.lead]: refs[0] ?? null, ...(refs.length > 1 ? { [m.images]: refs.slice(1) } : {}) } : { [m.images]: refs };
  return { model: m.id, ...pictures, prompt: r.prompt, ...sized, ...m.fixed, characterId: r.characterId ?? null };
}

/** why the picked model cannot take this press (too many pictures for it); null = it can. Pure. */
export function makerRefused(m: Maker, pictures: number): string | null {
  return pictures > m.max ? `${m.name} takes at most ${m.max} picture${m.max > 1 ? "s" : ""} (references + outfit), ${pictures} are set: remove ${pictures - m.max} or pick another model` : null;
}

// ── DG7c (the owner, 12-03: "it should show more models … all the favorite models we have added"): any picture model
//    that takes reference pictures, read from its own schema (the Studio's model info) ──
type FieldLike = { name: string; kind: string; required?: boolean; accept?: string; maxItems?: number; hidden?: true; itemObject?: unknown; options?: { value: string | number }[] };
type ModelLike = { id: string; name: string; fields: readonly FieldLike[]; price?: { rows?: readonly { usd: number }[] } | null };
/** a model's maker spec from its fields AS THE IMAGE STUDIO OFFERS THEM (lib/studio/freeSize studioFieldsOf: a free-text
 *  "W*H" size — Qwen Image 3.0 / 2.0, Flux 2, MiniMax H3, Seedream 4 — and Wan 2.7's 1K / 2K become lists of "W*H");
 *  null = it takes no picture at all. The size is read in this order: a list of "W*H" sizes → "wh"; an aspect ratio
 *  (+ a resolution, in "resolution" or Vega's "size") → "ratio"; anything else (no size, "auto" only, free text with no
 *  rule) → "none": the model picks its own size. A list of pictures is preferred to one picture field (MAI 2.5, Luma
 *  Uni, Flux Kontext take one). A model of MAKERS keeps its table entry. Pure. */
export function makerFromModel(m: ModelLike): Maker | null {
  const known = MAKERS.find((x) => x.id === m.id);
  if (known) return known;
  const shown = m.fields.filter((f) => !f.hidden);
  const isPic = (f: FieldLike) => f.accept === undefined || f.accept === "image" || f.accept === "any";
  const list = shown.find((f) => f.kind === "uploads" && isPic(f) && !f.itemObject);
  const firstOne = shown.find((f) => f.kind === "upload" && isPic(f));
  const single = list ? undefined : firstOne;
  const lead = list && firstOne?.required ? firstOne : undefined;
  const pics = list ?? single;
  if (!pics) return null;
  const opts = (name: string) => (shown.find((f) => f.name === name)?.options ?? []).map((o) => String(o.value));
  const sizes = opts("size").filter((v) => ratioNum(v) !== null && /[*x×]/i.test(v));
  const ratios = opts("aspect_ratio").filter((v) => ratioNum(v) !== null);
  const tier = (v: string) => /^[124]k$/.test(v);
  const resolutions = opts("resolution").map((v) => v.toLowerCase()).filter(tier);
  const sizeTiers = opts("size").map((v) => v.toLowerCase()).filter(tier);
  const low = Math.min(...(m.price?.rows ?? []).map((r) => r.usd).filter((u) => u > 0));
  const usd = Number.isFinite(low) ? { "1K": low, "2K": low, "4K": low } : {};
  const max = single ? 1 : (pics.maxItems ?? 10) + (lead ? 1 : 0);
  const base = { id: m.id, name: m.name, images: pics.name, max, usd, fixed: {}, ...(single ? { one: true as const } : {}), ...(lead ? { lead: lead.name } : {}) };
  if (sizes.length) return { ...base, size: "wh" };
  if (ratios.length) {
    if (resolutions.length) return { ...base, size: "ratio", ratios, resolutions };
    if (sizeTiers.length) return { ...base, size: "ratio", ratios, resolutions: sizeTiers, resField: "size" };
    return { ...base, size: "ratio", ratios, resolutions: ["1k"], resField: "none" };
  }
  return { ...base, size: "none" };
}
/** a picked model that is not in MAKERS, as the run carries it: "images field|max|wh, ratio or none[|resolution
 *  field|1 = one picture|lead field]" (the tail only when set). Pure. */
export const makerSpecOf = (m: Maker): string => {
  const extra = m.resField || m.one || m.lead ? `|${m.resField ?? ""}|${m.one ? "1" : ""}|${m.lead ?? ""}` : "";
  return `${m.images}|${m.max}|${m.size}${extra}`;
};
/** the recipe's maker: one of MAKERS, else the picked model with the spec the Studio read from its schema (`spec`);
 *  no valid spec = the default. Pure. */
export function makerForRun(id: unknown, spec: unknown): Maker {
  const known = MAKERS.find((m) => m.id === id);
  if (known) return known;
  const [images, max, size, resField, one, lead] = typeof spec === "string" ? spec.split("|") : [];
  if (typeof id !== "string" || !/^[\w.-]+\/[\w./-]+$/.test(id) || !/^\w{1,40}$/.test(images ?? "") || !(size === "wh" || size === "ratio" || size === "none")) return MAKER_DEFAULT;
  return {
    id, name: id, images, size, usd: {}, fixed: {},
    max: one === "1" ? 1 : Math.max(1, Math.min(16, Number(max) || 10)),
    ...(resField && /^\w{1,40}$/.test(resField) ? { resField } : {}),
    ...(one === "1" ? { one: true as const } : {}),
    ...(lead && /^\w{1,40}$/.test(lead) ? { lead } : {}),
  };
}
/** the name a try shows for the model it called: the name the run carries (DG13: the catalog's, sent by the Studio),
 *  else the table's, else from its id — every part after the vendor ("qwen-image-3.0-pro/edit" has none: all of it →
 *  "Qwen image 3.0 pro edit", not "edit"); none = the default. Pure. */
export const makerNameOf = (id: unknown, name?: unknown): string => {
  if (typeof name === "string" && name.trim()) return name.trim().slice(0, 120);
  if (typeof id !== "string" || !id) return MAKER_DEFAULT.name;
  const known = MAKERS.find((m) => m.id === id)?.name;
  if (known) return known;
  const parts = id.split("/");
  const words = (parts.length > 2 ? parts.slice(1) : parts).join(" ").replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};

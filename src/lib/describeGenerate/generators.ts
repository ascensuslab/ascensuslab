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

export type MakerSize = "wh" | "ratio";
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
  { id: "openai/gpt-image-2.6-sunburst/edit", name: "GPT Image 2.6 Sunburst", images: "images", max: 16, size: "wh", usd: { "1K": 0.13, "2K": 0.26 }, fixed: { quality: "medium", moderation: "low", output_format: "png" } },
  { id: "openai/gpt-image-2.6-flare/edit", name: "GPT Image 2.6 Flare", images: "images", max: 16, size: "wh", usd: { "1K": 0.13, "2K": 0.26 }, fixed: { quality: "medium", moderation: "low", output_format: "png" } },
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
    if (res) sized.resolution = res;
  } else sized.size = size;
  if (m.id === MAKER_DEFAULT.id) {
    // key order as before: model, reference_images, prompt, size, output_format, characterId
    return { model: m.id, [m.images]: r.refs.slice(0, m.max), prompt: r.prompt, size, ...m.fixed, characterId: r.characterId ?? null };
  }
  return { model: m.id, [m.images]: r.refs.slice(0, m.max), prompt: r.prompt, ...sized, ...m.fixed, characterId: r.characterId ?? null };
}

/** why the picked model cannot take this press (too many pictures for it); null = it can. Pure. */
export function makerRefused(m: Maker, pictures: number): string | null {
  return pictures > m.max ? `${m.name} takes at most ${m.max} pictures (her references and the outfit): ${pictures} are set` : null;
}

// ── DG7c (the owner, 12-03: "it should show more models … all the favorite models we have added"): any picture model
//    that takes reference pictures, read from its own schema (the Studio's model info) ──
type FieldLike = { name: string; kind: string; accept?: string; maxItems?: number; hidden?: true; options?: { value: string | number }[] };
type ModelLike = { id: string; name: string; fields: readonly FieldLike[]; price?: { rows?: readonly { usd: number }[] } | null };
/** a model's maker spec from its schema; null = it takes no list of pictures or has no size we can set. A model of
 *  MAKERS keeps its table entry. Pure. */
export function makerFromModel(m: ModelLike): Maker | null {
  const known = MAKERS.find((x) => x.id === m.id);
  if (known) return known;
  const shown = m.fields.filter((f) => !f.hidden);
  const pics = shown.find((f) => f.kind === "uploads" && (f.accept === undefined || f.accept === "image" || f.accept === "any"));
  if (!pics) return null;
  const opts = (name: string) => (shown.find((f) => f.name === name)?.options ?? []).map((o) => String(o.value));
  const sizes = opts("size").filter((v) => ratioNum(v) !== null && /[*x×]/i.test(v));
  const ratios = opts("aspect_ratio").filter((v) => ratioNum(v) !== null);
  const resolutions = opts("resolution").map((v) => v.toLowerCase()).filter((v) => /^[124]k$/.test(v));
  const low = Math.min(...(m.price?.rows ?? []).map((r) => r.usd).filter((u) => u > 0));
  const usd = Number.isFinite(low) ? { "1K": low, "2K": low, "4K": low } : {};
  const base = { id: m.id, name: m.name, images: pics.name, max: pics.maxItems ?? 10, usd, fixed: {} };
  if (sizes.length) return { ...base, size: "wh" };
  if (ratios.length) return { ...base, size: "ratio", ratios, resolutions: resolutions.length ? resolutions : ["1k"] };
  return null;
}
/** a picked model that is not in MAKERS, as the run carries it: "id|images field|max|wh or ratio". Pure. */
export const makerSpecOf = (m: Maker): string => `${m.images}|${m.max}|${m.size}`;
/** the recipe's maker: one of MAKERS, else the picked model with the spec the Studio read from its schema (`spec`);
 *  no valid spec = the default. Pure. */
export function makerForRun(id: unknown, spec: unknown): Maker {
  const known = MAKERS.find((m) => m.id === id);
  if (known) return known;
  const [images, max, size] = typeof spec === "string" ? spec.split("|") : [];
  if (typeof id !== "string" || !/^[\w.-]+\/[\w./-]+$/.test(id) || !/^\w{1,40}$/.test(images ?? "") || !(size === "wh" || size === "ratio")) return MAKER_DEFAULT;
  return { id, name: id, images, max: Math.max(1, Math.min(16, Number(max) || 10)), size, usd: {}, fixed: {} };
}
/** the name a try shows for the model it called: the table's, else the id's model part ("nano-banana-2.1-developer
 *  edit"); none = the default. Pure. */
export const makerNameOf = (id: unknown): string =>
  typeof id === "string" && id ? (MAKERS.find((m) => m.id === id)?.name ?? id.split("/").slice(1).join(" ").replace(/-/g, " ")) : MAKER_DEFAULT.name;

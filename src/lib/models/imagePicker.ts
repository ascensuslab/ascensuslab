// Image Studio's engine picker (IP1, 2026-11-29) — its pure parts, the image counterpart of videoPicker.ts. No React, no
// network: the picker (components/studio/play/EnginePicker.tsx, through lib/models/enginePicker.ts) and the specs route
// (/api/models/specs?kind=image, lib/models/pickerSpecs.ts) read these.
//   the set      — imageListed: the picture models Image Studio lists (Blueprints' ModelMenu rule: the daily image models +
//                  every image-to-image one)
//   Featured     — IMAGE_FEATURED: the families of DAILY_MODELS.image, in that order, each with ALL its listed versions
//                  (IP1b), newest release first like every family
//   the families — imageFamilyOf (curated: name, maker, mark; else a fallback from the catalog's family / vendor)
//   the chips    — imageSpecOf (a model's input fields → output size range, reference pictures), imageChipsOf (→ labels)
// Every chip is read from the model's own inputs (or, for the size alone, its price tiers when no input names it); a
// value we cannot read is left out, never guessed.

import { DAILY_MODELS } from "@/lib/blueprints";
import { mediaFieldsOf } from "@/lib/blueprints/model";
import type { CatalogEntry, FieldSpec, ModelPrice } from "@/lib/models/types";
import type { FamilyGroup, VideoFamily, VideoVersion } from "@/lib/models/videoPicker";

/** the same shapes as the video picker's (one picker draws both) */
export type ImageFamily = VideoFamily;
export type ImageVersion = VideoVersion;
export type ImageGroup = FamilyGroup;

/** a picture model the Studio lists — ModelMenu's rule for images, unchanged */
export const imageListed = (e: Pick<CatalogEntry, "id" | "kind" | "task">): boolean =>
  e.kind === "image" && (DAILY_MODELS.image.some((m) => m.id === e.id) || e.task === "image-to-image");

// ── the families ──

type Rule = Omit<ImageFamily, "order"> & { test: RegExp };
/** first match wins, on `<id> <family>` lower-cased */
const RULES: Rule[] = [
  { key: "seedream", name: "Seedream", maker: "ByteDance", mark: "seedance.svg", test: /seedream/ },
  { key: "nano-banana", name: "Nano Banana", maker: "Google", mark: "google.svg", test: /nano-?banana/ },
  { key: "gpt-image", name: "GPT Image", maker: "OpenAI", mark: "openai.svg", mono: true, test: /gpt-image/ },
  { key: "grok", name: "Grok Imagine", maker: "xAI", mark: "xai.svg", mono: true, test: /grok/ },
  { key: "flux", name: "FLUX", maker: "Black Forest Labs", mark: "bfl.svg", mono: true, test: /flux/ },
  { key: "qwen", name: "Qwen Image", maker: "Alibaba", mark: "qwen.svg", test: /qwen/ },
  { key: "wan", name: "Wan", maker: "Alibaba", mark: "wan.png", test: /\/wan-|^wan-|\bwan[\d.]/ },
  { key: "vega", name: "Vega", maker: "Tencent", mark: "tencent.svg", test: /vega-image|wand-vega/ },
  { key: "midjourney", name: "Midjourney", maker: "Midjourney", test: /midjourney/ },
  { key: "minimax", name: "MiniMax Image", maker: "MiniMax", mark: "minimax.svg", test: /^minimax\// },
  { key: "mai", name: "MAI Image", maker: "Microsoft", mark: "microsoft.svg", test: /mai-image/ },
  { key: "luma", name: "Luma Uni", maker: "Luma", mark: "luma.svg", test: /^luma\/|uni-1/ },
  { key: "hidream", name: "HiDream", maker: "HiDream.ai", test: /hidream/ },
  { key: "apps", name: "Ready-made", maker: "Ads, product and listing pictures", test: /\/studio\// },
];

const words = (s: string) =>
  s
    .split(/[-_\s/]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

/** a picture model's family: the curated one, else one named after the catalog's family (its version digits dropped) or vendor */
export function imageFamilyOf(e: Pick<CatalogEntry, "id" | "family" | "vendor">): ImageFamily {
  const hay = `${e.id} ${e.family}`.toLowerCase();
  const i = RULES.findIndex((r) => r.test.test(hay));
  if (i >= 0) {
    const r = RULES[i];
    return { key: r.key, name: r.name, maker: r.maker, ...(r.mark ? { mark: r.mark } : {}), ...(r.mono ? { mono: true as const } : {}), order: i };
  }
  const base = (e.family || "").trim().replace(/[-_\s]*v?\d[\w.]*$/i, "") || e.vendor || e.id.split("/")[0];
  return { key: `x:${base.toLowerCase()}`, name: words(base), maker: words(e.vendor || ""), order: RULES.length };
}

/** an image family from its key (TE2: Image Studio's template engine tags are image family keys): the curated one, else
 *  a fallback named after the key ("x:van" → "Van"); junk → null */
export function imageFamilyByKey(key: string): ImageFamily | null {
  const k = key.trim().toLowerCase();
  const i = RULES.findIndex((r) => r.key === k);
  if (i >= 0) {
    const r = RULES[i];
    return { key: r.key, name: r.name, maker: r.maker, ...(r.mark ? { mark: r.mark } : {}), ...(r.mono ? { mono: true as const } : {}), order: i };
  }
  const base = k.startsWith("x:") ? k.slice(2).trim() : "";
  return base ? { key: k, name: words(base), maker: "", order: RULES.length } : null;
}

/** Featured (IP1, Adam 2026-11-29): the families of the daily image models, in the order DAILY_MODELS.image first names
 *  them — today Seedream, Nano Banana, GPT Image, Grok Imagine. IP1b (Adam 2026-11-29): each lists ALL its listed
 *  versions (not only the daily ones), in the same release order as every other family (groupImageFamilies). `ids` =
 *  the daily versions, kept as the record of what made the family featured. */
export const IMAGE_FEATURED: readonly { key: string; ids: readonly string[] }[] = DAILY_MODELS.image.reduce<{ key: string; ids: string[] }[]>((out, m) => {
  const key = imageFamilyOf({ id: m.id, family: "", vendor: "" }).key;
  const f = out.find((x) => x.key === key);
  if (f) f.ids.push(m.id);
  else out.push({ key, ids: [m.id] });
  return out;
}, []);

/** what a version does with the pictures, from its id (the row's small tag) */
export function imageModeOf(e: Pick<CatalogEntry, "id">): string {
  const id = e.id.toLowerCase();
  if (/\/studio\//.test(id)) return "Product";
  if (/reference-to-image/.test(id)) return "References";
  if (/edit-sequential/.test(id)) return "Sequence";
  if (/layer-decomposition/.test(id)) return "Layers";
  if (/\/blend$/.test(id)) return "Blend";
  if (/style-transfer/.test(id)) return "Style transfer";
  if (/remove-background/.test(id)) return "Remove background";
  return "Edit";
}

const MODE_WORDS =
  /\b(?:edit[\s-]image|image[\s-]edit|edit|sequential|layer[\s-]decomposition|reference[\s-]+to[\s-]+image|image[\s-]+to[\s-]+image|blend|style[\s-]transfer|remove[\s-]background)\b/gi;
const MAKER_PREFIX = /^(openai|blackforestlabs|tencent wand|microsoft|luma|minimax)\s+/i;

/** the version's short name: the daily label, else the catalog name without its maker prefix and its mode words */
export function imageVersionName(e: Pick<CatalogEntry, "id" | "name">, family: Pick<ImageFamily, "name">): string {
  const daily = DAILY_MODELS.image.find((m) => m.id === e.id)?.label;
  if (daily) return daily;
  let s = e.name
    .replace(/(?<=[A-Za-z0-9.])-(?=[A-Za-z0-9])/g, " ")
    .replace(MAKER_PREFIX, "")
    .replace(/\b([A-Za-z]{3,})(?=\d)/g, "$1 ")
    .replace(/\bV(?=\d)/g, "v")
    .replace(MODE_WORDS, " ")
    .replace(/\bDeveloper\b/g, "Dev")
    .replace(/\b([a-z])(?=[a-z]{2,}\b)/g, (c) => c.toUpperCase())
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!s || /^[\d.]/.test(s)) s = `${family.name} ${s}`.trim();
  // IP1c (Adam 2026-11-29): Seedream reads "Seedream 5.5" everywhere, as its daily labels do — no "v" before the number
  if (family.name === "Seedream") s = s.replace(/\bv(?=\d)/g, "");
  return s;
}

/** IP1c (Adam 2026-11-29): where a version's name carries no number, its place in the release order. Nano Banana,
 *  newest first: 2 (2.1, 2, 2 Lite and their builds) → Pro (and its builds: Dev, Ultra) → the first one, plain "Nano
 *  Banana" (1). First match wins, on the plain sibling's name. The other featured families need none: Seedream and GPT
 *  Image name a number on every version; Grok Imagine's unnumbered ones ("Grok Imagine", "… Quality") came before 2.0. */
const UNNUMBERED: readonly [RegExp, number][] = [
  [/^Nano Banana Pro\b/, 1.5],
  [/^Nano Banana\b/, 1],
];

/** the first version number in a name ("Seedream 4.5" → 4.5, "H3 Image" → 3) — never a size ("4K"); no number → its
 *  UNNUMBERED rank, else -1 (last). Exported for the Playground's families (lib/models/families.ts, PG1). */
export const versionNumber = (s: string): number => {
  const m = /(?:^|\s)[vqoh]?(\d+(?:\.\d+)?)(?![\d.]*[kp]\b)/i.exec(s);
  return m ? Number(m[1]) : (UNNUMBERED.find(([re]) => re.test(s))?.[1] ?? -1);
};
/** a developer build (a variant: after the plain version of the same number) */
const isDev = (v: ImageVersion): boolean => v.entry.developer || /developer/.test(v.id);
/** a version's id without its developer mark: "google/nano-banana-2/edit-developer" → "google/nano-banana-2/edit" */
const plainIdOf = (id: string): string => id.replace(/-developer(?=\/|$)/g, "");
const MODE_ORDER = ["Edit", "References", "Sequence", "Layers", "Blend", "Style transfer", "Remove background", "Product"];

export const imageVersionOf = (e: CatalogEntry): ImageVersion => {
  const family = imageFamilyOf(e);
  return { id: e.id, name: imageVersionName(e, family), mode: imageModeOf(e), family, entry: e };
};

/** Image Studio's picture models: `versions` = every listed one (what Search reads and the trigger names), `groups` = the
 *  family rows — curated families first in their order, then the rest by name. IP1b (Adam 2026-11-29): every family,
 *  featured or not, holds all its listed versions, newest release first. The catalog carries no release date (neither
 *  the snapshot nor the provider's public list), so the release order is the version number in the name (GPT Image
 *  2.6 > 2.5 > 2 > 1.5 > 1 mini; a name without one last), then the plain one before its variants (shorter name
 *  first; a developer build right after its plain sibling), then by name, then by mode */
export function groupImageFamilies(entries: CatalogEntry[]): { groups: ImageGroup[]; versions: ImageVersion[] } {
  const versions = entries.filter(imageListed).map(imageVersionOf);
  const by = new Map<string, ImageGroup>();
  for (const v of versions) {
    const g = by.get(v.family.key) ?? { family: v.family, versions: [] };
    g.versions.push(v);
    by.set(v.family.key, g);
  }
  const groups = [...by.values()];
  for (const g of groups) {
    // a developer build sorts as its plain sibling (the same id without "developer"), right after it
    const plain = new Map<string, string>();
    for (const v of g.versions) if (!isDev(v)) plain.set(v.id, v.name);
    const base = (v: ImageVersion) => plain.get(plainIdOf(v.id)) ?? v.name.replace(/\s+Dev\b/, "");
    g.versions.sort(
      (a, b) =>
        versionNumber(base(b)) - versionNumber(base(a)) ||
        base(a).length - base(b).length ||
        base(a).localeCompare(base(b)) ||
        Number(isDev(a)) - Number(isDev(b)) ||
        MODE_ORDER.indexOf(a.mode) - MODE_ORDER.indexOf(b.mode),
    );
  }
  groups.sort((a, b) => a.family.order - b.family.order || a.family.name.localeCompare(b.family.name));
  // Search lists the rows' versions as they read (every listed version is in a row since IP1b; the tail is a safety net)
  const shown = groups.flatMap((g) => g.versions);
  const ids = new Set(shown.map((v) => v.id));
  return { groups, versions: [...shown, ...versions.filter((v) => !ids.has(v.id))] };
}

/** Featured = the daily models' families in their order; the rest = All models, without them (no duplicates) */
export function splitImageFeatured(groups: ImageGroup[]): { featured: ImageGroup[]; rest: ImageGroup[] } {
  const keys = IMAGE_FEATURED.map((f) => f.key);
  const featured = keys.map((k) => groups.find((g) => g.family.key === k)).filter((g): g is ImageGroup => g !== undefined);
  return { featured, rest: groups.filter((g) => !keys.includes(g.family.key)) };
}

// ── the chips ──

/** what a picture model's inputs say: `size` = the output's long side in pixels, min–max of the native options (`k` when
 *  every option was named in K: "1k", "2K"); `refs` = how many pictures the Studio can send it (its picture fields: a list's
 *  maxItems, 1 per single slot) */
export type ImageSpec = {
  size?: { min: number; max: number; k?: true };
  refs?: { min: number; max: number };
};

/** "1k" → 1024 (named) · "1.5K" → 1536 · "2048*2048" / "1024x1536" → the long side · "768sq" → 768 — null for "auto",
 *  "default", "square_hd", a ratio */
export function readEdge(v: unknown): { px: number; named: boolean } | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  let m = /^(\d+(?:\.\d+)?)k$/.exec(s);
  if (m) {
    const px = Math.round(Number(m[1]) * 1024);
    return px > 0 ? { px, named: true } : null;
  }
  m = /^(\d{3,5})\s*[x*×]\s*(\d{3,5})$/.exec(s);
  if (m) return { px: Math.max(Number(m[1]), Number(m[2])), named: false };
  m = /^(\d{3,4})sq$/.exec(s);
  if (m) return { px: Number(m[1]), named: false };
  return null;
}

/** a long side as people write it: 1024 → "1K", 1536 → "1.5K", 3840 → "4K" (to the nearest half K); under 1,000 → "768 px" */
export const edgeLabel = (px: number): string => (px < 1000 ? `${px} px` : `${Math.round((px / 1024) * 2) / 2}K`);

const SIZE_FIELDS = ["resolution", "size"];
const valuesOf = (f: FieldSpec): unknown[] => (f.forced !== undefined ? [f.forced] : (f.options ?? []).map((o) => o.value));

function sizeOf(values: unknown[]): ImageSpec["size"] {
  let min = Infinity;
  let max = -Infinity;
  let named = true;
  for (const v of values) {
    const r = readEdge(v);
    if (!r) continue;
    min = Math.min(min, r.px);
    max = Math.max(max, r.px);
    if (!r.named) named = false;
  }
  if (!Number.isFinite(min)) return undefined;
  return { min, max, ...(named ? { k: true as const } : {}) };
}

/** The chips' facts from a picture model's normalised input fields (+ its price tiers for the size when no input names one). */
export function imageSpecOf(fields: FieldSpec[], price?: Pick<ModelPrice, "rows"> | null): ImageSpec {
  const spec: ImageSpec = {};
  const sf = SIZE_FIELDS.map((n) => fields.find((f) => f.name === n)).find((f) => f !== undefined);
  const size = sf ? sizeOf(valuesOf(sf)) : undefined;
  if (size) spec.size = size;
  else if (!sf && price) {
    const fromTiers = sizeOf(price.rows.flatMap((r) => SIZE_FIELDS.map((k) => r.quoteDefaults?.[k]).filter((v) => v !== undefined)));
    if (fromTiers) spec.size = fromTiers;
  }

  // the picture slots the Studio fills (Blueprints' mediaFieldsOf): an open-ended list → unknown → no chip
  const slots = mediaFieldsOf(fields).filter((f) => f.accept === undefined || f.accept === "any" || f.accept === "image");
  if (slots.length && slots.every((f) => f.kind === "upload" || typeof f.maxItems === "number")) {
    const max = slots.reduce((a, f) => a + (f.kind === "upload" ? 1 : (f.maxItems as number)), 0);
    const min = slots.reduce((a, f) => a + (f.kind === "upload" ? (f.required ? 1 : 0) : (f.minItems ?? 0)), 0);
    if (max > 0) spec.refs = { min: Math.min(min, max), max };
  }
  return spec;
}

/** GET /api/models/specs?kind=image */
export type ImageSpecsAnswer = { specs: Record<string, ImageSpec> };

export type ImageChip = { key: "size" | "refs"; label: string; title: string };

/** the version row's chips: "1K–4K" · "up to 14 refs" (absent facts → no chip) */
export function imageChipsOf(spec: ImageSpec | undefined): ImageChip[] {
  if (!spec) return [];
  const out: ImageChip[] = [];
  if (spec.size) {
    const { min, max } = spec.size;
    const label = min === max ? edgeLabel(max) : `${edgeLabel(min)}–${edgeLabel(max)}`;
    const px = spec.size.k ? "" : ` · ${min === max ? max : `${min}–${max}`} px on the long side`;
    out.push({ key: "size", label, title: `Output ${label}${px}` });
  }
  if (spec.refs) {
    const { min, max } = spec.refs;
    const n = min === max || max === 1 ? `${max}` : min > 1 ? `${min}–${max}` : `up to ${max}`;
    const label = `${n} ${max === 1 ? "ref" : "refs"}`;
    out.push({ key: "refs", label, title: `Takes ${n} reference ${max === 1 ? "picture" : "pictures"}` });
  }
  return out;
}

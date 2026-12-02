// Video Studio's model picker (VP1, 2026-11-29) — its pure parts. No React, no network: the picker
// (components/studio/play/EnginePicker.tsx, through lib/models/enginePicker.ts' video kit) and the specs route
// (/api/models/specs, lib/models/pickerSpecs.ts) read these. Image Studio's counterpart: imagePicker.ts (IP1).
//   the set      — videoListed: every video model (SA1, 2026-12-02)
//   the families — VIDEO_FAMILIES (curated: name, maker, mark), familyOf (curated, else a fallback from the catalog's own
//                  family / vendor), versionOf (the short name + how the pictures are used), groupFamilies
//   the chips    — specOf (a model's input fields → resolution range, duration range, sound), chipsOf (→ the labels)
// Every chip is read from the model's own inputs (or, for the resolution alone, its price tiers when no input names it);
// a value we cannot read is left out, never guessed.

import { videoClassOfHeight } from "@/lib/models/sizeClass";
import { DAILY_MODELS } from "@/lib/blueprints";
import type { CatalogEntry, FieldSpec, ModelPrice } from "@/lib/models/types";
import { modelKeyOf } from "@/lib/models/engineVariants";

/** Featured (VP1b, Adam 2026-11-29): two curated families, Seedance then Wan, these versions first in this order (all
 *  reference-to-video); since SA1 the family's other versions follow them. Wan: "on veut garder uniquement WAN 3.0
 *  et WAN 3.0 Prime", in references only. `test` runs on the id; `key` is the family's key in RULES. */
export const FEATURED_FAMILIES: readonly { key: string; test: RegExp; ids: readonly string[] }[] = [
  {
    key: "seedance",
    test: /seedance/i,
    ids: ["bytedance/seedance-2.5/reference-to-video", "bytedance/seedance-2.5-flash/reference-to-video", "bytedance/seedance-2.0/reference-to-video"],
  },
  { key: "wan", test: /^(alibaba|atlascloud)\/wan-/i, ids: ["alibaba/wan-3.0-prime/reference-to-video", "alibaba/wan-3.0/reference-to-video"] },
];

/** a video model the Studio lists: every video model (SA1, Bartolic 2026-12-02: "all models should be displayed in the
 *  show all models … the models we use are in favourites anyways" — overrides VP1b's references-only rule). The short
 *  menu is the ★ favourites; "Show all models" lists the whole catalog, a model's modes (References, Picture, Text…) as
 *  its variants (lib/models/engineVariants.ts). */
export const videoListed = (e: Pick<CatalogEntry, "id" | "kind" | "task">): boolean => e.kind === "video" && studioRuns(e);

/** a model the Studio can run: it takes a prompt — not a tool (upscaler, segmentation, clean-up: the catalog's task
 *  "tools") and not a lip-sync (a sound in, no prompt). Shared with imagePicker's imageListed. */
export const studioRuns = (e: Pick<CatalogEntry, "id" | "task">): boolean => e.task !== "tools" && !/lipsync/.test(e.id);

// ── the chips ──

/** what a model's inputs say about its output. `res` heights are the NATIVE ones (an "-sr" / "-esr" option is an upscale:
 *  `up` is the largest of those when it beats the native top). */
export type VideoSpec = {
  res?: { min: number; max: number; up?: number; k2?: true };
  dur?: { min: number; max: number };
  audio?: true;
};

/** "720p" → 720 · "1080P" → 1080 · "2K" → 1440 · "4k" → 2160 · "1080p-esr & 60fps" → 1080 (upscaled) — null for a value
 *  that is not a height ("portrait_9_16", "Standard") */
export function readHeight(v: unknown): { h: number; up: boolean } | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  const m = /^(\d{3,4})p(?![a-z0-9])(.*)$/.exec(s) ?? /^([248])k(?![a-z0-9])(.*)$/.exec(s);
  if (!m) return null;
  const n = Number(m[1]);
  const h = n < 10 ? ({ 2: 1440, 4: 2160, 8: 4320 } as Record<number, number>)[n] : n;
  if (!h) return null;
  return { h, up: /(^|[^a-z])e?sr\b/.test(m[2]) };
}

/** a height as people read it — SZ1: the classic name only (480p / 720p / 1080p / 1440p / 4K / 8K; "768P" → 720p,
 *  "2K" → 1440p — lib/models/sizeClass). The spec's `k2` no longer changes the name. */
export const heightLabel = (h: number): string => videoClassOfHeight(h);

const RES_FIELDS = ["resolution", "quality"];
const AUDIO_FIELDS = ["generate_audio", "audio", "sound"];
const valuesOf = (f: FieldSpec): unknown[] => (f.forced !== undefined ? [f.forced] : (f.options ?? []).map((o) => o.value));

function resOf(values: unknown[]): VideoSpec["res"] {
  let min = Infinity;
  let max = -Infinity;
  let up = -Infinity;
  let k2 = false;
  for (const v of values) {
    const r = readHeight(v);
    if (!r) continue;
    if (typeof v === "string" && /^2k/i.test(v.trim())) k2 = true;
    if (r.up) up = Math.max(up, r.h);
    else {
      min = Math.min(min, r.h);
      max = Math.max(max, r.h);
    }
  }
  if (!Number.isFinite(min)) return undefined;
  return { min, max, ...(up > max ? { up } : {}), ...(k2 ? { k2: true as const } : {}) };
}

/** The chips' facts from a model's normalised input fields (+ its price tiers for the resolution when no input names one). */
export function specOf(fields: FieldSpec[], price?: Pick<ModelPrice, "rows"> | null): VideoSpec {
  const spec: VideoSpec = {};
  const field = (names: string[]) => names.map((n) => fields.find((f) => f.name === n)).find((f) => f !== undefined);

  const rf = field(RES_FIELDS);
  const res = rf ? resOf(valuesOf(rf)) : undefined;
  if (res) spec.res = res;
  else if (!rf && price) {
    // no resolution input: the price tiers name the one(s) the model makes ("1080P · Sound enabled")
    const fromTiers = resOf(price.rows.flatMap((r) => RES_FIELDS.map((k) => r.quoteDefaults?.[k]).filter((v) => v !== undefined)));
    if (fromTiers) spec.res = fromTiers;
  }

  const df = fields.find((f) => f.name === "duration");
  if (df) {
    const nums = valuesOf(df).map(Number).filter((n) => Number.isFinite(n) && n > 0);
    if (nums.length) spec.dur = { min: Math.min(...nums), max: Math.max(...nums) };
    else if (df.forced === undefined && (df.kind === "slider" || df.kind === "integer" || df.kind === "number") && typeof df.min === "number" && typeof df.max === "number" && df.max > 0) {
      spec.dur = { min: Math.max(df.min, 1), max: df.max };
    }
  }

  const af = field(AUDIO_FIELDS);
  if (af) {
    const can =
      af.kind === "boolean"
        ? af.forced === undefined || af.forced === true
        : af.kind === "select" && valuesOf(af).some((v) => v === true || (typeof v === "string" && /^(yes|true|on)$/i.test(v)));
    if (can) spec.audio = true;
  }
  return spec;
}

/** GET /api/models/specs */
export type ModelSpecsAnswer = { specs: Record<string, VideoSpec> };

export type Chip = { key: "res" | "dur" | "audio"; label: string; title: string };

/** the version row's chips: "480p–1080p" · "4–15 s" · "Audio" (absent facts → no chip) */
export function chipsOf(spec: VideoSpec | undefined): Chip[] {
  if (!spec) return [];
  const out: Chip[] = [];
  if (spec.res) {
    const { min, max, up } = spec.res;
    const lo = heightLabel(min);
    const hi = heightLabel(max);
    const label = lo === hi ? hi : `${lo}–${hi}`;
    // SZ1b (Adam: "do it like Higgsfield"): upscales are not offered in a model's settings, so the tip no longer names them
    void up;
    out.push({ key: "res", label, title: `Resolution ${label}` });
  }
  if (spec.dur) {
    const { min, max } = spec.dur;
    const label = min === max ? `${min} s` : `${min}–${max} s`;
    out.push({ key: "dur", label, title: `Length ${label}` });
  }
  if (spec.audio) out.push({ key: "audio", label: "Audio", title: "Makes sound" });
  return out;
}

// ── the families ──

export type VideoFamily = {
  key: string;
  name: string;
  /** who makes it — the row's description is "<maker> · <n> versions" */
  maker: string;
  /** public/studio/marks/<file>; none = a monogram */
  mark?: string;
  /** a one-colour mark (drawn in black): inverted in dark mode */
  mono?: true;
  /** curated order (lower first); fallbacks come after, by name */
  order: number;
};

type Rule = Omit<VideoFamily, "order"> & { test: RegExp };
/** first match wins, on `<id> <family>` lower-cased — the order matters ("wand-vega" before "wan") */
const RULES: Rule[] = [
  { key: "seedance", name: "Seedance", maker: "ByteDance", mark: "seedance.svg", test: /seedance/ },
  { key: "vega", name: "Vega", maker: "Tencent", mark: "tencent.svg", test: /vega-video|wand-vega/ },
  { key: "wan", name: "Wan", maker: "Alibaba", mark: "wan.png", test: /\/wan-|^wan-|\bwan[\d.]/ },
  { key: "kling", name: "Kling", maker: "Kuaishou", mark: "kling.svg", test: /kling/ },
  { key: "minimax", name: "MiniMax Hailuo", maker: "MiniMax", mark: "minimax.svg", test: /^minimax\/|hailuo/ },
  { key: "veo", name: "Veo", maker: "Google", mark: "google.svg", test: /veo/ },
  { key: "gemini-omni", name: "Gemini Omni", maker: "Google", mark: "google.svg", test: /gemini-omni/ },
  { key: "grok", name: "Grok Imagine", maker: "xAI", test: /grok/ },
  { key: "pixverse", name: "PixVerse", maker: "PixVerse", mark: "pixverse.svg", test: /pixverse/ },
  { key: "vidu", name: "Vidu", maker: "ShengShu", mark: "vidu.svg", test: /vidu/ },
  { key: "happyhorse", name: "HappyHorse", maker: "Alibaba", mark: "alibaba.svg", test: /happyhorse/ },
  { key: "ltx", name: "LTX", maker: "Lightricks", mark: "lightricks.svg", mono: true, test: /ltx/ },
  { key: "flux", name: "FLUX", maker: "Black Forest Labs", mark: "bfl.svg", mono: true, test: /flux/ },
  { key: "luma", name: "Ray", maker: "Luma", test: /luma|\bray-/ },
  { key: "midjourney", name: "Midjourney", maker: "Midjourney", test: /midjourney/ },
  { key: "magi", name: "MAGI", maker: "Sand AI", test: /magi-/ },
  { key: "bach", name: "Bach", maker: "Video Rebirth", test: /bach-/ },
  { key: "cosmos", name: "Cosmos", maker: "NVIDIA", mark: "nvidia.svg", test: /cosmos/ },
  { key: "apps", name: "Ready-made", maker: "Ads, try-on and food clips", test: /\/studio\// },
];

const words = (s: string) =>
  s
    .split(/[-_\s/]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");

/** a model's family: the curated one, else one named after the catalog's family (its version digits dropped) or vendor */
export function familyOf(e: Pick<CatalogEntry, "id" | "family" | "vendor">): VideoFamily {
  const hay = `${e.id} ${e.family}`.toLowerCase();
  const i = RULES.findIndex((r) => r.test.test(hay));
  if (i >= 0) {
    const r = RULES[i];
    return { key: r.key, name: r.name, maker: r.maker, ...(r.mark ? { mark: r.mark } : {}), ...(r.mono ? { mono: true as const } : {}), order: i };
  }
  const base = (e.family || "").trim().replace(/[-_\s]*v?\d[\w.]*$/i, "") || e.vendor || e.id.split("/")[0];
  return { key: `x:${base.toLowerCase()}`, name: words(base), maker: words(e.vendor || ""), order: RULES.length };
}

/** a family from its key (TE1: a template's engine tags are family keys): the curated one, else a fallback named after
 *  the key ("x:van" → "Van"); junk → null */
export function familyByKey(key: string): VideoFamily | null {
  const k = key.trim().toLowerCase();
  const i = RULES.findIndex((r) => r.key === k);
  if (i >= 0) {
    const r = RULES[i];
    return { key: r.key, name: r.name, maker: r.maker, ...(r.mark ? { mark: r.mark } : {}), ...(r.mono ? { mono: true as const } : {}), order: i };
  }
  const base = k.startsWith("x:") ? k.slice(2).trim() : "";
  return base ? { key: k, name: words(base), maker: "", order: RULES.length } : null;
}

/** how a version uses the pictures, from its id / task (the row's small tag) */
export function modeOf(e: Pick<CatalogEntry, "id" | "task">): string {
  const id = e.id.toLowerCase();
  if (/reference/.test(id) || e.task === "reference-to-video") return "References";
  if (/start-end|first-last|start_end/.test(id)) return "Start and end";
  if (/keyframes/.test(id)) return "Keyframes";
  if (/motion-control/.test(id)) return "Motion control";
  if (/avatar/.test(id)) return "Avatar";
  if (/animate-mix/.test(id)) return "Character swap";
  if (/animate-move/.test(id)) return "Animate";
  if (/extend/.test(id)) return "Extend";
  if (/upscal/.test(id)) return "Upscale";
  if (/lipsync|lip-sync/.test(id)) return "Lip sync";
  if (/(?:video-)?edit|video-to-video|reframe/.test(id) || e.task === "video-to-video") return "From video";
  if (/text-to-video|t2v/.test(id) || e.task === "text-to-video") return "Text";
  if (/audio-to-video/.test(id) || e.task === "audio-to-video") return "Sound";
  return "Picture";
}

const MODE_WORDS =
  /\b(image|reference|text|audio|video|start[\s-]end(?:[\s-]frame)?|first\s*&\s*last\s*frame|keyframes)[\s-]+to[\s-]+video\b|\bi2v\b|\bmotion control\b|\bimage to animation\b|\bvideo character swap\b/gi;
const MAKER_PREFIX = /^(blackforestlabs|tencent wand|nvidia|luma)\s+/i;

/** the version's short name: the daily label, else the catalog name without its maker prefix and its "Image-to-Video" words */
export function versionName(e: Pick<CatalogEntry, "id" | "name">, family: Pick<VideoFamily, "name">): string {
  const daily = DAILY_MODELS.video.find((m) => m.id === e.id)?.label;
  if (daily) return daily;
  let s = e.name
    .replace(/(?<=[A-Za-z0-9.])-(?=[A-Za-z0-9])/g, " ")
    .replace(MAKER_PREFIX, "")
    .replace(/\b([A-Za-z]{3,})(?=\d)/g, "$1 ")
    .replace(/\bV(?=\d)/g, "v")
    .replace(MODE_WORDS, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (!s || /^[\d.]/.test(s)) s = `${family.name} ${s}`.trim();
  return s;
}

export type VideoVersion = { id: string; name: string; mode: string; family: VideoFamily; entry: CatalogEntry };
export type FamilyGroup = { family: VideoFamily; versions: VideoVersion[] };

/** the first version number in a name ("Seedance 2.5 Flash" → 2.5, "Kling v3.0 Pro" → 3, "Vidu Q3" → 3, "Hailuo 02" → 2;
 *  never a resolution: "O3 4K" → 3) */
const versionNumber = (s: string): number => {
  const m = /(?:^|\s)[vqoh]?(\d+(?:\.\d+)?)(?![\d.]*[kp]\b)/i.exec(s);
  return m ? Number(m[1]) : -1;
};
const MODE_ORDER = ["References", "Picture", "Text", "Start and end", "Keyframes", "From video", "Extend", "Sound", "Motion control", "Avatar", "Character swap", "Animate", "Lip sync", "Upscale"];

export const versionOf = (e: CatalogEntry): VideoVersion => {
  const family = familyOf(e);
  return { id: e.id, name: versionName(e, family), mode: modeOf(e), family, entry: e };
};

/** the catalog's Studio video models grouped by family: curated families first in their order, then the rest by name;
 *  inside a family the newest version first, the plain one before its variants, references before a picture;
 *  a curated Featured family (FEATURED_FAMILIES) keeps its own order */
export function groupFamilies(entries: CatalogEntry[]): FamilyGroup[] {
  const by = new Map<string, FamilyGroup>();
  for (const e of entries) {
    if (!videoListed(e)) continue;
    const v = versionOf(e);
    const g = by.get(v.family.key) ?? { family: v.family, versions: [] };
    g.versions.push(v);
    by.set(v.family.key, g);
  }
  const groups = [...by.values()];
  for (const g of groups) {
    g.versions.sort(
      (a, b) =>
        versionNumber(b.name) - versionNumber(a.name) ||
        a.name.length - b.name.length ||
        a.name.localeCompare(b.name) ||
        MODE_ORDER.indexOf(a.mode) - MODE_ORDER.indexOf(b.mode),
    );
    const curated = FEATURED_FAMILIES.find((f) => f.key === g.family.key);
    if (curated) {
      const at = (v: VideoVersion) => (curated.ids.includes(v.id) ? curated.ids.indexOf(v.id) : curated.ids.length);
      g.versions.sort((a, b) => at(a) - at(b)); // stable: the rest keep the order above
    }
  }
  return groups.sort((a, b) => a.family.order - b.family.order || a.family.name.localeCompare(b.family.name));
}

/** Featured = the curated families (Seedance, Wan) in their order; the rest = All models, without them (no duplicates) */
export function splitFeatured(groups: FamilyGroup[]): { featured: FamilyGroup[]; rest: FamilyGroup[] } {
  const keys = FEATURED_FAMILIES.map((f) => f.key);
  const featured = keys.map((k) => groups.find((g) => g.family.key === k)).filter((g): g is FamilyGroup => g !== undefined);
  return { featured, rest: groups.filter((g) => !keys.includes(g.family.key)) };
}

/** the family row's line: "ByteDance · 12 versions" */
/** "Google · 6 models": EV1 counts the models a family lists (its variants are one model, lib/models/engineVariants.ts) */
export const familyLine = (g: FamilyGroup): string => {
  const n = new Set(g.versions.map((v) => modelKeyOf(v.id))).size;
  return [g.family.maker, `${n} ${n === 1 ? "model" : "models"}`].filter(Boolean).join(" · ");
};

/** the family's monogram when it has no mark: its first letter(s) */
export const monogram = (name: string): string => {
  const w = name.split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[1][0] : name.slice(0, 2)).toUpperCase();
};

/** every word of the query is in the version's name, mode, family, maker or id */
export function versionMatches(v: VideoVersion, q: string): boolean {
  const ws = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!ws.length) return true;
  const hay = [v.name, v.mode, v.family.name, v.family.maker, v.entry.name, v.id].join(" ").toLowerCase();
  return ws.every((w) => hay.includes(w));
}

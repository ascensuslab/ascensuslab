// SZ1 (2026-11-30, Adam: "no model, photo or video, may show anything but classic resolution names anywhere in the
// app"): every size or resolution a person reads is a class name — pictures 1K / 2K / 4K (8K if ever), videos 480p / 720p
// / 1080p / 1440p / 4K (8K if ever). Raw pixels ("2160×2880") and odd names ("768P", "1.5K", "540p") only reach the
// tooltip. Display only: the value sent to the model never changes. Pure; no React, no network.
//
//   pictures — by megapixels (decimal, 10^6 px), the long side alone misleads: ≤ 2 MP → 1K, ≤ 5 MP → 2K, ≤ 20 MP → 4K,
//              above → 8K. GPT Image's own price tiers say 1K ≤ 2 MP, 2K ≤ 5 MP, 4K ≤ 8.29 MP; MiniMax H3 calls
//              4096×4096 (16.8 MP) 4K, so 4K runs to 20 MP. A K name counts as its square: "1.5K" = 1536² = 2.4 MP → 2K.
//   videos   — by the 16:9 height of the same pixel count (= the short side of a 16:9 or 9:16 frame; a square 960×960
//              is 720p's pixel count, so 720p): < 600 → 480p, < 900 → 720p, < 1260 → 1080p, < 1800 → 1440p,
//              < 3240 → 4K, above → 8K. A p name counts as its height ("768P" → 720p, "540p" → 480p, "2K" → 1440p).
//              An upscale option ("1080p-esr", "4k-sr") reads "1080p upscaled"; "& 60fps" adds " · 60 fps".
//   same class twice in one list: in different shapes the shape tells them apart ("1K · 1:1", "1K · 3:4"); in one shape
//   only one is offered (SZ1b below) — never a "+".
//
// SZ1b (2026-11-30, Adam: "garde le vrai 2K"): when several options of ONE shape fall in one class, only the true one for
// that class is offered, the in-between ones are hidden (display only: stored values are never rewritten — a saved
// value, template or default that points at a hidden option reads, selects and is sent as the kept one).
//   pictures — kept = the option nearest the class's canonical size in megapixels, on a log scale: 1K = 1024² (1.05 MP),
//              2K = 2048² (4.19 MP), 4K = 4096² (16.8 MP), 8K = 8192². So when every option of the class sits below the
//              canonical size (a 4K class of ≈ 8.3 MP 3840×2160-ish frames) the largest is kept, and above it the smallest.
//              Seedream 5.5 Edit 1:1 2048² · 1536² · 1024² → 2K (2048²) · 1K (1024²).
//   videos   — kept = the LARGEST option of the class (by its 16:9 height; Adam, SZ1b amended): MiniMax 720P · 768P →
//              768P, read "720p" (tip "768P · 1366×768"; 720P hidden); the upscaler's 240p–540p → 540p.
//   upscales — never offered among a model's resolutions (Adam: "do it like Higgsfield": upscaling is the Upscale tool):
//              an upscale option ("720p-sr", "1080p-esr & 60fps", "4k-sr") is hidden and maps to the native option of
//              its class, else the highest native one (MiniMax 4k-sr → 768P). A list with no native option keeps all.
//   a tie keeps the larger, then the model's first. "One shape":
//   options with the same ratio (pixel sizes), or all the options without a ratio (K names, p names) together; an upscale
//   (" upscaled") or a frame rate (" · 60 fps") is its own class.
//
// SZ1c (2026-11-30, Adam: "all the upscale options etc. must stay visible in the Playground; the Playground must be very
// close to Atlas, with more flexibility in settings"): SZ1b is the STUDIOS' rule (Image / Video Studio, Edit, Blueprints).
// The Playground offers EVERY option the schema has — the in-between sizes, the upscales, MiniMax's 720P and 768P — and
// sends exactly the one picked. The switch is one argument, `mode: SizeMode` ("studio", the default | "playground"), on
// sizeChoices and everything built on it; no second copy of the rule. Labels stay SZ1's classes; in the Playground an
// option whose label another option of its shape shares gets a short `detail` (shown small beside it):
//   pictures — the pixels: "2K" · "2048²" / "2K" · "1536²"; not square "2K" · "1728×2304" (a K name: its square)
//   videos   — the model's own name for twins: "720p" · "720P" / "720p" · "768P"; pixel sizes: "1280×720"
//   upscales — always read as one, with the model's method: "1080p upscale" · "SR" / "ESR" / "ESR 60fps"
// Still alike after that (never in the catalog): the detail is the value as written.

export type SizeKind = "image" | "video";
/** SZ1c: where a size choice is offered — "studio" (Image / Video Studio, Edit, Blueprints: SZ1b, one true option per
 *  class, no upscale) or "playground" (every option of the schema, each told apart) */
export type SizeMode = "studio" | "playground";

export const IMAGE_CLASSES = ["1K", "2K", "4K", "8K"] as const;
export const VIDEO_CLASSES = ["480p", "720p", "1080p", "1440p", "4K", "8K"] as const;
/** the picture classes' upper bounds, in megapixels (the last class has none) */
export const IMAGE_MP = [2, 5, 20] as const;
/** PL3 (2026-12-15, Bartolic: "like everywhere where seedream is used it must show all of this ffs"): a model whose own
 *  sizes come in a 1.5K tier (Seedream — its schema: "the official presets of the 2k, 1.5k and 1k tiers"; the field's
 *  `ownTiers`) names a picture of more than 2 MP up to this "1.5K", offered beside its 2K and never hidden behind it */
export const TIER_15K_MP = 2.61;
/** PL3: the models whose size field has its own tiers (lib/models/schema marks it `ownTiers`): Seedream's */
export const OWN_TIER_MODELS = /^bytedance\/seedream-/;
/** the video classes' upper bounds, as a 16:9 height in pixels */
export const VIDEO_H = [600, 900, 1260, 1800, 3240] as const;

const band = <T extends string>(classes: readonly T[], bounds: readonly number[], x: number, inclusive: boolean): { label: T; rank: number } => {
  const i = bounds.findIndex((b) => (inclusive ? x <= b : x < b));
  const rank = i < 0 ? classes.length - 1 : i;
  return { label: classes[rank], rank };
};

/** a picture of w × h → "1K" | "2K" | "4K" | "8K" */
export const imageClassOf = (w: number, h: number): string => band(IMAGE_CLASSES, IMAGE_MP, (w * h) / 1e6, true).label;
/** a video height (its 16:9 height) → "480p" … "8K" */
export const videoClassOfHeight = (h: number): string => band(VIDEO_CLASSES, VIDEO_H, h, false).label;
/** a video frame of w × h → its class, by the 16:9 height of the same pixel count */
export const videoClassOf = (w: number, h: number): string => videoClassOfHeight(Math.sqrt((w * h * 9) / 16));

type Read = { w: number; h: number } | { k: number } | { p: number; up: boolean; fps: number | null };

const PIXELS = /^(\d{3,5})\s*[x*×]\s*(\d{3,5})$/i;
/** a size value as written: "2160x2880" / "1024*1024" / "768sq" (pixels) · "2K" / "1.5k" (a K name) · "720p" /
 *  "1080P" / "1080p-esr & 60fps" (a p name) — null for anything else ("auto", "square_hd", "16:9", "high") */
function readSize(v: unknown, kind: SizeKind, field?: string): Read | null {
  if (typeof v === "number") return kind === "video" && field && /resolution/i.test(field) && v >= 200 && v <= 9000 ? { p: v, up: false, fps: null } : null;
  if (typeof v !== "string") return null;
  const s = v.trim();
  let m = PIXELS.exec(s);
  if (m) return { w: Number(m[1]), h: Number(m[2]) };
  m = /^(\d{3,4})sq$/i.exec(s);
  if (m) return { w: Number(m[1]), h: Number(m[1]) };
  const rest = (tail: string) => ({ up: /(^|[^a-z])e?sr\b/i.test(tail), fps: Number(/(\d{2,3})\s*fps/i.exec(tail)?.[1]) || null });
  m = /^(\d{3,4})p(?![a-z0-9])(.*)$/i.exec(s);
  if (m) return { p: Number(m[1]), ...rest(m[2]) };
  m = /^(\d+(?:\.\d+)?)k(?![a-z0-9])(.*)$/i.exec(s);
  if (m) {
    const k = Number(m[1]);
    if (!(k > 0)) return null;
    if (kind === "video") return { p: k === 2 ? 1440 : k === 4 ? 2160 : k === 8 ? 4320 : Math.round(k * 540), ...rest(m[2]) };
    return m[2].trim() ? null : { k };
  }
  if (kind === "video" && field && /resolution/i.test(field) && /^\d{3,4}$/.test(s)) return { p: Number(s), up: false, fps: null };
  return null;
}

export type ClassicSize = { label: string; title: string; base: string; suffix: string; rank: number; px: number; ratio?: string;
  /** SZ1b: how far it is from its class's true size — pictures in megapixels, videos as a 16:9 height */
  measure: number };

const RATIOS: [number, number][] = [[1, 1], [4, 5], [5, 4], [3, 4], [4, 3], [2, 3], [3, 2], [9, 16], [16, 9], [21, 9], [9, 21], [1, 2], [2, 1]];
/** a frame's ratio as people say it ("3:4"; 2560×1088 → "21:9"); else its numbers reduced */
function ratioWord(w: number, h: number): string {
  const near = RATIOS.find(([a, b]) => Math.abs(Math.log(a / b / (w / h))) < 0.03);
  if (near) return `${near[0]}:${near[1]}`;
  const g = (x: number, y: number): number => (y ? g(y, x % y) : x);
  const d = g(w, h) || 1;
  return `${w / d}:${h / d}`;
}

/** one size value as people read it: { label "2K", title "2048×2048 px", base (the class alone), suffix (" upscaled",
 *  " · 60 fps"), rank (the class's order), px (its pixel count or height, to order two of one class) } — null when the value is not a size ("auto", "16:9") */
export function classicSize(v: unknown, kind: SizeKind, field?: string, tiers = false): ClassicSize | null {
  const r = readSize(v, kind, field);
  if (!r) return null;
  const raw = String(v).trim();
  if ("w" in r) {
    if (kind === "video") {
      const h = Math.sqrt((r.w * r.h * 9) / 16);
      const b = band(VIDEO_CLASSES, VIDEO_H, h, false);
      return { label: b.label, title: `${r.w}×${r.h} px`, base: b.label, suffix: "", rank: b.rank, px: r.w * r.h, ratio: ratioWord(r.w, r.h), measure: h };
    }
    const mp = (r.w * r.h) / 1e6;
    // PL3: the model's own 1.5K tier
    if (tiers && mp > IMAGE_MP[0] && mp <= TIER_15K_MP) return { label: "1.5K", title: `${r.w}×${r.h} px`, base: "1.5K", suffix: "", rank: 0.5, px: r.w * r.h, ratio: ratioWord(r.w, r.h), measure: mp };
    const b = band(IMAGE_CLASSES, IMAGE_MP, mp, true);
    return { label: b.label, title: `${r.w}×${r.h} px`, base: b.label, suffix: "", rank: b.rank, px: r.w * r.h, ratio: ratioWord(r.w, r.h), measure: mp };
  }
  if ("k" in r) {
    const px = Math.round(r.k * 1024) ** 2;
    const b = band(IMAGE_CLASSES, IMAGE_MP, px / 1e6, true);
    return { label: b.label, title: raw.toUpperCase() === b.label ? b.label : raw, base: b.label, suffix: "", rank: b.rank, px, measure: px / 1e6 };
  }
  const b = band(VIDEO_CLASSES, VIDEO_H, r.p, false);
  const suffix = `${r.up ? " upscaled" : ""}${r.fps ? ` · ${r.fps} fps` : ""}`;
  const label = `${b.label}${suffix}`;
  // SZ1b: an odd plain p name's tip adds its 16:9 frame ("768P · 1366×768"); an upscale's stays as the model writes it
  const frame = !suffix && r.p !== Number(b.label.replace(/p$/, "")) ? ` · ${Math.round((r.p * 16) / 9 / 2) * 2}×${r.p}` : "";
  return { label, title: raw.toLowerCase() === label.toLowerCase() ? label : `${raw}${frame}`, base: b.label, suffix, rank: b.rank + (r.up ? 0.5 : 0), px: r.p, measure: r.p };
}

const PX_TOKEN = /\(?\b(\d{3,5})\s*[x*×]\s*(\d{3,5})\b\)?/g;
const P_TOKEN = /\b(\d{3,4})[pP]\b/g;
const K_TOKEN = /\b\d+(?:\.\d+)?[kK]\b/;
const K_TOKENS = /\b\d+(?:\.\d+)?[kK]\b/g;
/** free text with sizes in it ("Low · 1024×1536", "Square HD (1024×1024)", "768P · Sound enabled") as people read it:
 *  a pixel size becomes its class ("Low · 1K", "Square HD (1K)") — dropped when the text already names a K ("Square 2K ·
 *  1152×1152" → "Square 2K"); an odd p or K name becomes its class ("768P" → "720p", "1.5K" → "2K", a video's "2K" →
 *  "1440p"). Nothing else changes. */
export function classicText(text: string, kind: SizeKind): string {
  const named = K_TOKEN.test(text);
  let out = text.replace(PX_TOKEN, (all, a: string, b: string) => {
    if (named) return "";
    const c = kind === "video" ? videoClassOf(Number(a), Number(b)) : imageClassOf(Number(a), Number(b));
    return all.startsWith("(") && all.endsWith(")") ? `(${c})` : c;
  });
  out = out.replace(P_TOKEN, (_all, n: string) => videoClassOfHeight(Number(n)));
  out = out.replace(K_TOKENS, (all) => classicSize(all, kind)?.base ?? all);
  if (out !== text) out = out.replace(/\s*·\s*(?=·|$)/g, "").replace(/^\s*·\s*/, "").replace(/\s{2,}/g, " ").trim();
  return out;
}

/** a list of options as people read them: each size its class, one class in several shapes told apart by the shape
 *  ("1K · 1:1", "1K · 4:3"), the pixels in `title`; an option that is not a size keeps its label, with any size inside it
 *  rewritten (classicText) — `title` null when nothing changed. Never a "+": two of one class in one shape are not both
 *  offered (SZ1b — shownSizeOptions); a hidden one reads its class like the kept one. */
export function classicLabels(
  options: readonly { value: unknown; label: string }[],
  kind: SizeKind,
  field?: string,
  mode: SizeMode = "studio",
  /** PL3: the model's own tiers (a 1.5K reads "1.5K") */
  tiers = false,
): { label: string; title: string | null; detail?: string }[] {
  const read = options.map((o) => classicSize(o.value, kind, field, tiers));
  const out: { label: string; title: string | null; detail?: string }[] = options.map((o, i) => {
    const c = read[i];
    if (c) return { label: c.label, title: c.title === c.label ? null : c.title };
    const t = classicText(o.label, kind);
    return { label: t, title: t === o.label ? null : o.label };
  });
  const groupBy = (keyOf: (c: ClassicSize, i: number) => string) => {
    const by = new Map<string, number[]>();
    read.forEach((c, i) => {
      if (!c) return;
      const k = keyOf(c, i);
      by.set(k, [...(by.get(k) ?? []), i]);
    });
    return [...by.values()].filter((at) => at.length > 1);
  };
  // one class in several shapes (a flat list of sizes): the shape tells them apart ("1K · 1:1", "1K · 3:4")
  const shaped = new Set<number>();
  for (const at of groupBy((c) => c.base + c.suffix)) {
    if (new Set(at.map((i) => read[i]!.ratio ?? "")).size < 2) continue;
    for (const i of at) if (read[i]!.ratio) shaped.add(i);
  }
  for (const i of shaped) out[i] = { ...out[i], label: `${read[i]!.base}${read[i]!.suffix} · ${read[i]!.ratio}` };
  if (mode === "playground") playgroundDetails(options, read, out, kind, field);
  return out;
}

/** SZ1c: an upscale's method as the model names it — "1080p-esr & 60fps" → "ESR 60fps", "4k-SR" → "SR" */
const upMethod = (raw: string): string => {
  const m = /(e?sr)\b/i.exec(raw)?.[1]?.toUpperCase() ?? "";
  const fps = /(\d{2,3})\s*fps/i.exec(raw)?.[1];
  return `${m}${fps ? ` ${fps}fps` : ""}`.trim();
};
/** SZ1c: what tells one option from a twin of the same label — a picture's pixels ("1536²", "1728×2304"; a K name its
 *  square), a video's own name as written ("768P", "2K") or its pixels ("1280×720") */
function twinDetail(v: unknown, kind: SizeKind, field?: string): string {
  const r = readSize(v, kind, field);
  const raw = String(v).trim();
  if (!r) return raw;
  if ("w" in r) return r.w === r.h ? `${r.w}²` : `${r.w}×${r.h}`;
  if ("k" in r) return `${Math.round(r.k * 1024)}²`;
  return raw;
}
/** SZ1c (the Playground: every option offered): an upscale reads "<class> upscale" with its method as the detail; two or
 *  more options with one label get each their detail; still alike, the value as written. In place. */
function playgroundDetails(
  options: readonly { value: unknown }[],
  read: readonly (ClassicSize | null)[],
  out: { label: string; title: string | null; detail?: string }[],
  kind: SizeKind,
  field?: string,
): void {
  read.forEach((c, i) => {
    if (!c?.suffix.startsWith(" upscaled")) return;
    out[i] = { ...out[i], label: `${c.base} upscale`, detail: upMethod(String(options[i].value)) || String(options[i].value).trim() };
  });
  const dupes = (keyOf: (i: number) => string) => {
    const by = new Map<string, number[]>();
    out.forEach((_, i) => {
      if (!read[i]) return;
      const k = keyOf(i);
      by.set(k, [...(by.get(k) ?? []), i]);
    });
    return [...by.values()].filter((at) => at.length > 1);
  };
  for (const at of dupes((i) => `${out[i].label}|${out[i].detail ?? ""}`)) for (const i of at) if (out[i].detail === undefined) out[i] = { ...out[i], detail: twinDetail(options[i].value, kind, field) };
  for (const at of dupes((i) => `${out[i].label}|${out[i].detail ?? ""}`)) for (const i of at) out[i] = { ...out[i], detail: String(options[i].value).trim() };
}

const TRUE_IMAGE_MP: Readonly<Record<string, number>> = { "1K": 1024 ** 2 / 1e6, "2K": 2048 ** 2 / 1e6, "4K": 4096 ** 2 / 1e6, "8K": 8192 ** 2 / 1e6 };
const TRUE_VIDEO_H: Readonly<Record<string, number>> = { "480p": 480, "720p": 720, "1080p": 1080, "1440p": 1440, "4K": 2160, "8K": 4320 };

/** SZ1b: which options are offered — one per class in one shape, the true one, no upscale (see the header) — and, for each option,
 *  the index of the option offered in its place (itself when it is offered; an option that is not a size is always
 *  offered). Pure. */
export function sizeChoices(options: readonly { value: unknown }[], kind: SizeKind, field?: string, mode: SizeMode = "studio", tiers = false): { shown: boolean[]; keptAt: number[] } {
  const keptAt = options.map((_, i) => i);
  // SZ1c: the Playground offers every option of the schema — nothing hidden, every value its own
  if (mode === "playground") return { shown: keptAt.map(() => true), keptAt };
  // PL3: a 1.5K tier is a class of its own (`tiers`), so it is never one of 2K's in-between sizes
  const read = options.map((o) => classicSize(o.value, kind, field, tiers));
  const by = new Map<string, number[]>();
  read.forEach((c, i) => {
    if (!c) return;
    const k = `${c.ratio ?? ""}|${c.base}${c.suffix}`;
    by.set(k, [...(by.get(k) ?? []), i]);
  });
  for (const at of by.values()) {
    if (at.length < 2) continue;
    const want = (kind === "video" ? TRUE_VIDEO_H : TRUE_IMAGE_MP)[read[at[0]]!.base];
    if (!want) continue;
    // pictures: nearest the true size; videos: the largest (Adam: MiniMax keeps 768P) — so a video's distance is minus its height
    const off = (i: number) => (kind === "video" ? -read[i]!.measure : Math.abs(Math.log(read[i]!.measure / want)));
    let best = at[0];
    for (const i of at.slice(1)) {
      const d = off(i) - off(best);
      if (d < -1e-9 || (Math.abs(d) <= 1e-9 && read[i]!.measure > read[best]!.measure)) best = i;
    }
    for (const i of at) keptAt[i] = best;
  }
  // SZ1b (Adam: "do it like Higgsfield" — upscaling is its own tool, never a resolution choice): an upscale option
  // ("1080p-esr", "4k-sr", "1080p-esr & 60fps") is not offered when the list has native ones; it maps to the native one
  // of its class, else the highest native one. A list of upscales only (a dedicated upscaler) keeps them all.
  const isUp = (i: number) => !!read[i]?.suffix.startsWith(" upscaled");
  const natives = read.map((_, i) => i).filter((i) => read[i] && !isUp(i) && keptAt[i] === i);
  if (natives.length) {
    const top = natives.reduce((a, i) => (read[i]!.measure > read[a]!.measure ? i : a));
    read.forEach((c, i) => {
      if (!c || !isUp(i)) return;
      keptAt[i] = natives.find((n) => read[n]!.base === c.base) ?? top;
    });
  }
  return { shown: keptAt.map((k, i) => k === i), keptAt };
}

/** SZ1b: the options offered (the hidden in-between sizes left out), in their own order. Pure. */
export function shownSizeOptions<T extends { value: unknown }>(options: readonly T[], kind: SizeKind, field?: string, mode: SizeMode = "studio", tiers = false): T[] {
  const { shown } = sizeChoices(options, kind, field, mode, tiers);
  return options.filter((_, i) => shown[i]);
}

/** SZ1b: a value as offered — a hidden option's value becomes the kept option's of its class (as that option's own
 *  value, so a number stays a number); anything else is returned as it is. Pure. */
export function keptSizeValue<V>(options: readonly { value: unknown }[], v: V, kind: SizeKind, field?: string, mode: SizeMode = "studio", tiers = false): V {
  if (v === undefined || v === null || v === "") return v;
  const at = options.findIndex((o) => String(o.value) === String(v));
  if (at < 0) return v;
  const { keptAt } = sizeChoices(options, kind, field, mode, tiers);
  return keptAt[at] === at ? v : (options[keptAt[at]].value as V);
}

/** a field whose options are sizes or resolutions ("size", "resolution", "image_size", "target_resolution", a video's
 *  "quality" of p names) */
export const isSizeField = (name: string): boolean => /size|resolution|^quality$/i.test(name);

/** the kind a field's sizes are read as when the model's kind is not at hand: a p name → video, else pictures */
export const sizeKindOf = (options: readonly { value: unknown }[] | undefined, kind?: string | null): SizeKind =>
  kind === "video" ? "video" : kind === "image" ? "image" : (options ?? []).some((o) => typeof o.value === "string" && /^\d{3,4}p/i.test(o.value.trim())) ? "video" : "image";

/** true when a label a person reads still shows a raw size: pixels ("2160×2880"), a name outside the classic set
 *  ("768P", "1.5K", "540p", "3K") or SZ1's old "+" ("2K+") — the golden's test */
export function showsOddSize(label: string): boolean {
  if (/\b\d{3,5}\s*[x*×]\s*\d{3,5}\b/.test(label)) return true;
  if (/\d[kKpP]\++/.test(label)) return true; // SZ1b: "2K+" / "720p+" are never shown
  for (const m of label.matchAll(/\b(\d+(?:\.\d+)?)([kKpP])\b/g)) {
    const name = m[2].toLowerCase() === "k" ? `${m[1]}K` : `${m[1]}p`;
    // PL3: "1.5K" is a model's own tier (Seedream's), a name it gives
    if (name !== "1.5K" && !(IMAGE_CLASSES as readonly string[]).includes(name) && !(VIDEO_CLASSES as readonly string[]).includes(name)) return true;
    if (m[2] === "k" || m[2] === "P") return true; // "4k", "720P": the classic name is written one way
  }
  return false;
}

type SizeFieldLike = { name: string; default?: unknown; options?: readonly { value: unknown }[]; ownTiers?: boolean };

/** SZ1b: a setting as offered — a size / resolution field with its in-between sizes hidden and its default the kept
 *  one; any other field (or one with nothing hidden) is returned as it is. `kind` = the model's ("image" / "video"),
 *  else read from the options. SZ1c: `mode` "playground" hides nothing (the field as it is). Pure. */
export function offeredSizeField<F extends SizeFieldLike>(f: F, kind?: string | null, mode: SizeMode = "studio"): F {
  if (!isSizeField(f.name) || !f.options?.length) return f;
  const k = sizeKindOf(f.options, kind);
  const options = shownSizeOptions(f.options, k, f.name, mode, !!f.ownTiers);
  if (options.length === f.options.length) return f;
  return { ...f, options, default: keptSizeValue(f.options, f.default, k, f.name, "studio", !!f.ownTiers) };
}

/** SZ1b: a setting's value as offered — a hidden size becomes the kept one of its class (a saved try, a template, a
 *  default: the stored value itself is never rewritten); anything else as it is. Pure. */
export function offeredSizeValue<V>(f: SizeFieldLike, v: V, kind?: string | null, mode: SizeMode = "studio"): V {
  if (!isSizeField(f.name) || !f.options?.length) return v;
  return keptSizeValue(f.options, v, sizeKindOf(f.options, kind), f.name, mode, !!f.ownTiers);
}

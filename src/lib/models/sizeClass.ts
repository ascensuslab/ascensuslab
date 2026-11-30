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
//   (Seedream's 2048² and 1536² are both 2K) the larger gets a "+" ("2K", "2K+").

export type SizeKind = "image" | "video";

export const IMAGE_CLASSES = ["1K", "2K", "4K", "8K"] as const;
export const VIDEO_CLASSES = ["480p", "720p", "1080p", "1440p", "4K", "8K"] as const;
/** the picture classes' upper bounds, in megapixels (the last class has none) */
export const IMAGE_MP = [2, 5, 20] as const;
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

export type ClassicSize = { label: string; title: string; base: string; suffix: string; rank: number; px: number; ratio?: string };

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
export function classicSize(v: unknown, kind: SizeKind, field?: string): ClassicSize | null {
  const r = readSize(v, kind, field);
  if (!r) return null;
  const raw = String(v).trim();
  if ("w" in r) {
    if (kind === "video") {
      const h = Math.sqrt((r.w * r.h * 9) / 16);
      const b = band(VIDEO_CLASSES, VIDEO_H, h, false);
      return { label: b.label, title: `${r.w}×${r.h} px`, base: b.label, suffix: "", rank: b.rank, px: r.w * r.h, ratio: ratioWord(r.w, r.h) };
    }
    const b = band(IMAGE_CLASSES, IMAGE_MP, (r.w * r.h) / 1e6, true);
    return { label: b.label, title: `${r.w}×${r.h} px`, base: b.label, suffix: "", rank: b.rank, px: r.w * r.h, ratio: ratioWord(r.w, r.h) };
  }
  if ("k" in r) {
    const px = Math.round(r.k * 1024) ** 2;
    const b = band(IMAGE_CLASSES, IMAGE_MP, px / 1e6, true);
    return { label: b.label, title: raw.toUpperCase() === b.label ? b.label : raw, base: b.label, suffix: "", rank: b.rank, px };
  }
  const b = band(VIDEO_CLASSES, VIDEO_H, r.p, false);
  const suffix = `${r.up ? " upscaled" : ""}${r.fps ? ` · ${r.fps} fps` : ""}`;
  const label = `${b.label}${suffix}`;
  return { label, title: raw.toLowerCase() === label.toLowerCase() ? label : raw, base: b.label, suffix, rank: b.rank + (r.up ? 0.5 : 0), px: r.p };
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

/** a list of options as people read them: each size its class, two of one class told apart by "+" on the larger
 *  ("2K", "2K+"), the pixels in `title`; an option that is not a size keeps its label, with any size inside it
 *  rewritten (classicText) — `title` null when nothing changed */
export function classicLabels(options: readonly { value: unknown; label: string }[], kind: SizeKind, field?: string): { label: string; title: string | null }[] {
  const read = options.map((o) => classicSize(o.value, kind, field));
  const out = options.map((o, i) => {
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
  const head = (i: number) => `${read[i]!.base}`;
  const tail = (i: number) => `${read[i]!.suffix}${shaped.has(i) ? ` · ${read[i]!.ratio}` : ""}`;
  for (const i of shaped) out[i] = { ...out[i], label: head(i) + tail(i) };
  // still two of one name (one shape, two sizes of one class): "+" on the larger ("2K", "2K+")
  for (const at of groupBy((c, i) => c.base + c.suffix + (shaped.has(i) ? ` · ${c.ratio}` : ""))) {
    const order = [...at].sort((a, b) => read[a]!.px - read[b]!.px);
    order.forEach((i, n) => {
      out[i] = { ...out[i], label: `${head(i)}${"+".repeat(n)}${tail(i)}` };
    });
  }
  return out;
}

/** a field whose options are sizes or resolutions ("size", "resolution", "image_size", "target_resolution", a video's
 *  "quality" of p names) */
export const isSizeField = (name: string): boolean => /size|resolution|^quality$/i.test(name);

/** the kind a field's sizes are read as when the model's kind is not at hand: a p name → video, else pictures */
export const sizeKindOf = (options: readonly { value: unknown }[] | undefined, kind?: string | null): SizeKind =>
  kind === "video" ? "video" : kind === "image" ? "image" : (options ?? []).some((o) => typeof o.value === "string" && /^\d{3,4}p/i.test(o.value.trim())) ? "video" : "image";

/** true when a label a person reads still shows a raw size: pixels ("2160×2880") or a name outside the classic set
 *  ("768P", "1.5K", "540p", "3K") — the golden's test */
export function showsOddSize(label: string): boolean {
  if (/\b\d{3,5}\s*[x*×]\s*\d{3,5}\b/.test(label)) return true;
  for (const m of label.matchAll(/\b(\d+(?:\.\d+)?)([kKpP])\b/g)) {
    const name = m[2].toLowerCase() === "k" ? `${m[1]}K` : `${m[1]}p`;
    if (!(IMAGE_CLASSES as readonly string[]).includes(name) && !(VIDEO_CLASSES as readonly string[]).includes(name)) return true;
    if (m[2] === "k" || m[2] === "P") return true; // "4k", "720P": the classic name is written one way
  }
  return false;
}

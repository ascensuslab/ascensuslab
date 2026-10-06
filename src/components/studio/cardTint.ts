// The generation card's tint (design handoff 2026-09-26 "5a · quiet palette", CARD.md §2): the
// palette read off the source clip's first frame (a swap card's: off its canvas photo —
// imagePalette, 2026-09-29, the same recipe), the per-stage motion table, and ONE
// requestAnimationFrame loop shared by every card that is still working. Browser-only; no React.

// ── the palette ──────────────────────────────────────────────────────────────

/** HSL boost of CARD §2: s = min(1, s·1.5 + 0.08), l clamped to 30–76 %. rgb 0–255 → "hsl(…)". */
function boost(r: number, g: number, b: number): string {
  const R = r / 255;
  const G = g / 255;
  const B = b / 255;
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  let s = 0;
  if (d > 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === R) h = 60 * (((G - B) / d) % 6);
    else if (max === G) h = 60 * ((B - R) / d + 2);
    else h = 60 * ((R - G) / d + 4);
  }
  if (h < 0) h += 360;
  const s2 = Math.min(1, s * 1.5 + 0.08);
  const l2 = Math.max(0.3, Math.min(0.76, l));
  return `hsl(${Math.round(h)} ${Math.round(s2 * 100)}% ${Math.round(l2 * 100)}%)`;
}

/** RGBA pixels (8×14 = 112) → 4 colours: sorted by luminance (Rec. 601 luma), 4 equal groups,
 *  each averaged, then boosted. */
export function paletteFromPixels(data: ArrayLike<number>): string[] {
  const px: [number, number, number][] = [];
  for (let i = 0; i + 2 < data.length; i += 4) px.push([data[i], data[i + 1], data[i + 2]]);
  const luma = (p: [number, number, number]) => 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2];
  px.sort((a, b) => luma(a) - luma(b));
  const n = px.length;
  const out: string[] = [];
  for (let q = 0; q < 4; q++) {
    const group = px.slice(Math.floor((n * q) / 4), Math.floor((n * (q + 1)) / 4));
    const avg = [0, 1, 2].map((k) => group.reduce((a, p) => a + p[k], 0) / Math.max(1, group.length));
    out.push(boost(avg[0], avg[1], avg[2]));
  }
  return out;
}

/** When the clip's frame can't be read (CORS, no clip, an old row): four stone tones — the dark
 *  theme's --surface-3 · --raised · --text-3 · --text-2 as literals (the tint is the same in both
 *  themes), through the same boost. */
export const NEUTRAL_PALETTE: readonly string[] = [
  [0x2c, 0x2a, 0x27],
  [0x36, 0x33, 0x2f],
  [0x7a, 0x75, 0x6c],
  [0xab, 0xa5, 0x9b],
].map(([r, g, b]) => boost(r, g, b));

const OWN = /^https:\/\/storage\.realstagram\.ai\//;
const cache = new Map<string, Promise<string[] | null>>();

/** A source we may read pixels from: our own storage or this browser's blob: preview. */
const readable = (src: string) => typeof document !== "undefined" && !!src && (OWN.test(src) || src.startsWith("blob:"));
/** Our storage is fetched with crossOrigin + a cache-buster (the app-wide R2 CORS workaround —
 *  the same one src/lib/zip.ts zipFiles uses); a blob: preview as it is. */
function loadSrc(el: HTMLImageElement | HTMLVideoElement, src: string) {
  if (OWN.test(src)) {
    el.crossOrigin = "anonymous";
    el.src = `${src}${src.includes("?") ? "&" : "?"}cors=${Date.now()}`;
  } else {
    el.src = src;
  }
}
/** A drawn frame / picture → its palette: drawn at 8×14 (the whole frame squeezed, as the tile
 *  sees it), then paletteFromPixels. null = a tainted canvas (no CORS on the response). */
function sample(el: HTMLImageElement | HTMLVideoElement): string[] | null {
  try {
    const c = document.createElement("canvas");
    c.width = 8;
    c.height = 14;
    const x = c.getContext("2d", { willReadFrequently: true });
    if (!x) return null;
    x.drawImage(el, 0, 0, 8, 14);
    return paletteFromPixels(x.getImageData(0, 0, 8, 14).data);
  } catch {
    return null;
  }
}

/** The clip's first frame → its palette (once per source; null = unreadable → the caller falls
 *  back to NEUTRAL_PALETTE). Only our own storage or this browser's blob: preview. */
export function clipPalette(src: string): Promise<string[] | null> {
  if (!readable(src)) return Promise.resolve(null);
  const hit = cache.get(src);
  if (hit) return hit;
  const p = new Promise<string[] | null>((resolve) => {
    const v = document.createElement("video");
    let settled = false;
    const finish = (r: string[] | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      v.removeAttribute("src");
      v.load(); // drop the download
      resolve(r);
    };
    const timer = setTimeout(() => finish(null), 10000);
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.addEventListener("loadeddata", () => finish(sample(v)), { once: true });
    v.addEventListener("error", () => finish(null), { once: true });
    loadSrc(v, src);
  });
  cache.set(src, p);
  return p;
}

/** A still picture (a swap card's canvas photo) → its palette: the same 8×14 sampling and output
 *  as clipPalette, on an <img>. Once per source; null = unreadable. Our storage or blob: only. */
export function imagePalette(src: string): Promise<string[] | null> {
  if (!readable(src)) return Promise.resolve(null);
  const hit = cache.get(src);
  if (hit) return hit;
  const p = new Promise<string[] | null>((resolve) => {
    const img = new Image();
    let settled = false;
    const finish = (r: string[] | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(r);
    };
    const timer = setTimeout(() => finish(null), 10000);
    img.decoding = "async";
    img.onload = () => finish(sample(img));
    img.onerror = () => finish(null);
    loadSrc(img, src);
  });
  cache.set(src, p);
  return p;
}

// ── the motion ───────────────────────────────────────────────────────────────

/** 0 enhancing · 1 sending · 2 queued · 3 generating · 4 loading (row done, frame not drawn). */
export type TintStage = 0 | 1 | 2 | 3 | 4;
export type TintParams = { amp: number; scale: number; opacity: number };
const AMP = [0.5, 0.9, 0.2, 1, 0.6];
const SCALE = [0.8, 0.95, 0.7, 1.1, 1];
const OPACITY = [0.3, 0.32, 0.22, 0.38, 0.32];
/** CARD §2 "colour" (default 0.55): circle opacity × (0.5 + colour); the layer's saturate = 0.2 + 0.8·colour. */
export const COLOUR = 0.55;
/** CARD §2 "m": the drift speed. */
const M = 1.4;
export const BLEND_S = 0.4;

export const paramsOf = (s: TintStage): TintParams => ({ amp: AMP[s], scale: SCALE[s], opacity: OPACITY[s] });
export const easeOutCubic = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
export const lerpParams = (a: TintParams, b: TintParams, k: number): TintParams => ({
  amp: a.amp + (b.amp - a.amp) * k,
  scale: a.scale + (b.scale - a.scale) * k,
  opacity: a.opacity + (b.opacity - a.opacity) * k,
});
/** Circle i at time t (s): its centre in percent of the (inset −60 px) layer. */
export function circleAt(i: number, t: number, amp: number): { x: number; y: number } {
  return {
    x: 50 + 28 * amp * Math.sin(t * (0.27 + 0.06 * i) * M + 1.7 * i),
    y: 48 + 30 * amp * Math.cos(t * (0.21 + 0.05 * i) * M + 2.3 * i),
  };
}
export const circleSize = (i: number) => 120 + 24 * i;
export const circleOpacity = (p: TintParams) => Math.min(1, p.opacity * (0.5 + COLOUR));

// ── one loop for every working card ─────────────────────────────────────────

type Tick = (nowS: number) => void;
const ticks = new Set<Tick>();
let raf = 0;
function frame(now: number) {
  raf = 0;
  for (const f of ticks) f(now / 1000);
  if (ticks.size && !document.hidden) raf = requestAnimationFrame(frame);
}
function kick() {
  if (!raf && ticks.size && !document.hidden) raf = requestAnimationFrame(frame);
}
function onVisibility() {
  if (document.hidden) {
    cancelAnimationFrame(raf);
    raf = 0;
  } else kick();
}
/** Run `f` every frame while the tab is visible; → unsubscribe. The loop stops (no frame is
 *  requested) when nobody is subscribed. */
export function onFrame(f: Tick): () => void {
  ticks.add(f);
  if (ticks.size === 1) document.addEventListener("visibilitychange", onVisibility);
  kick();
  return () => {
    ticks.delete(f);
    if (ticks.size) return;
    cancelAnimationFrame(raf);
    raf = 0;
    document.removeEventListener("visibilitychange", onVisibility);
  };
}

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

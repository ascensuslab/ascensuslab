// Cloudflare Image Transformations (enabled on the storage zone): thumbs load ~1–10 KB AVIF variants instead of the
// ~1 MB R2 originals, via /cdn-cgi/image/<opts>/<path> on the same host. Originals in R2 are untouched; drag payloads,
// downloads, lightbox stages and anything used as a generation input must keep the ORIGINAL url. Exception (RD1f): a
// lightbox item may carry a `display` variant (displayUrl) — the stage SHOWS it, Download / Open original keep the file.

import type { SyntheticEvent } from "react";
import { BRAND } from "@/lib/brand";
import { SMALL_PICTURES_ON, SMALL_ROOT, isResizedUrl, originalOfResized } from "@/lib/smallPicture";

// mirrors CardMedia's VIDEO_URL_RE (kept local — CardMedia imports us)
const VIDEO_RE = /\.(mp4|webm)(\?|$)/i;

// the public storage host (BRAND.storageUrl — the same value on the server and in the browser, so a server-rendered
// thumb and the hydrated one agree; CLOUDFLARE_R2_PUBLIC_URL is deliberately not read)
const STORAGE = BRAND.storageUrl;

/** Standard widths only — a small set keeps the edge cache hot and the per-month "unique transformation" count
 *  (billing unit) low. 400 is the grid ceiling; 1200 is the crisp Studio stage preview (~60 KB AVIF vs 4 MB PNG). */
export type ThumbWidth = 64 | 200 | 400 | 1200;

/** Resized-variant URL. Non-storage URLs, videos and data: URIs pass through. CF1: with SMALL_PICTURES_ON the three grid
 *  widths are our own stored copies (smallPicture.ts); the 1200 px one stays Cloudflare's. */
export function thumbUrl(url: string, width: ThumbWidth): string {
  if (!url.startsWith(STORAGE + "/")) return url;
  if (VIDEO_RE.test(url)) return url;
  if (SMALL_PICTURES_ON && width < 1200) return `${STORAGE}/${SMALL_ROOT}/${width}${url.slice(STORAGE.length)}`;
  const q = width >= 1200 ? 85 : 78;
  return `${STORAGE}/cdn-cgi/image/width=${width},quality=${q},format=auto${url.slice(STORAGE.length)}`;
}

/** RD1f: a lightbox stage's DISPLAY variant — one standard width, never enlarged (Cloudflare scales down only). Display
 *  only: Download and Open original keep `url`. Non-storage URLs, videos and data: URIs pass through.
 *  RD1h: width 1200 (still sharp at 2× in a ~500–700 px pane) and an explicit WebP — format=auto answers AVIF to a browser
 *  that accepts it, and a cold AVIF encode of a 4.7 MB 1584×2816 PNG took ~21 s; one fixed format also makes the URL the
 *  same bytes for every client (the browser, the server's warm-up GET), so one cached transformation serves them all. */
export const DISPLAY_WIDTH = 1200;
export function displayUrl(url: string): string {
  if (!url.startsWith(STORAGE + "/")) return url;
  if (VIDEO_RE.test(url)) return url;
  return `${STORAGE}/cdn-cgi/image/width=${DISPLAY_WIDTH},quality=85,format=webp${url.slice(STORAGE.length)}`;
}

/** RD1h (browser): fetch the display variants of `urls` ahead, so a lightbox opened on them draws from the cache. Fire and
 *  forget; each variant once per page life; a failure stays quiet (the lightbox falls back by itself). */
const preloaded = new Set<string>();
export function preloadDisplay(urls: readonly string[]): void {
  if (typeof window === "undefined") return;
  for (const u of urls) {
    const d = displayUrl(u);
    if (d === u || preloaded.has(d)) continue;
    preloaded.add(d);
    const im = new Image();
    im.decoding = "async";
    im.src = d;
  }
}

/** RD1h (server): the display variants a warm-up asks for at most per call, and how long one may take (a cold transform
 *  measured ~21 s). */
export const DISPLAY_WARM_MAX = 12;
export const DISPLAY_WARM_TIMEOUT_MS = 60_000;
/** RD1h (server): GET each storage picture's display variant once so Cloudflare transforms and caches it before anyone
 *  opens it. Never rejects, no retries, at most DISPLAY_WARM_MAX urls; meant to run AFTER the answer (next/server after()),
 *  never awaited in a response path. Returns how many variants answered 2xx. */
export async function warmDisplayVariants(urls: readonly string[], get: typeof fetch = fetch): Promise<number> {
  const want = [...new Set(urls.map(displayUrl).filter((d, i) => d !== urls[i]))].slice(0, DISPLAY_WARM_MAX);
  const done = await Promise.all(
    want.map(async (d) => {
      try {
        const res = await get(d, { method: "GET", signal: AbortSignal.timeout(DISPLAY_WARM_TIMEOUT_MS) });
        await res.arrayBuffer().catch(() => null);
        return res.ok;
      } catch {
        return false;
      }
    }),
  );
  return done.filter(Boolean).length;
}

/** IMG1 (2026-12-13): the CRISP variants — a picture shown at the width its tile really draws it (CrispImg measures the
 *  tile), never the multi-MB original on a grid. quality 90 (the 400 px thumbs' 78 is soft at 2×), fit=scale-down (never
 *  enlarged), sharpen=1 (Cloudflare's resize is softer than the browser's own Lanczos; 1 matched it on a body template
 *  with no halo), format=auto (AVIF, else WebP: a cold 800 px AVIF of a 4.8 MB 2564 px PNG measured ~1 s, then ~0.2 s
 *  cached, 65–100 KB). Widths snap to CRISP_WIDTHS so a few transformations serve every tile and screen. */
export const CRISP_WIDTHS = [200, 300, 400, 600, 800, 1000, 1200, 1600, 2000, 2400, 3000] as const;
export function crispUrl(url: string, width: number): string {
  if (!url.startsWith(STORAGE + "/")) return url;
  if (VIDEO_RE.test(url)) return url;
  return `${STORAGE}/cdn-cgi/image/width=${Math.round(width)},quality=90,fit=scale-down,sharpen=1,format=auto${url.slice(STORAGE.length)}`;
}
/** the smallest standard width ≥ `px` (the largest one past the end) */
export function crispWidth(px: number): number {
  return CRISP_WIDTHS.find((w) => w >= px) ?? CRISP_WIDTHS[CRISP_WIDTHS.length - 1];
}
/** IMG1: an <img srcSet> for a picture drawn `cssWidth` CSS px wide: its 1×, 2× and 3× (snapped to CRISP_WIDTHS), each
 *  capped at the file's own width when known (`fileWidth`; Cloudflare scales down only, so past it the file's own pixels
 *  are the sharpest there are — still re-encoded, never the raw file). Non-storage URLs, videos, data: URIs and an
 *  unmeasured tile (cssWidth ≤ 0) → "" (the caller keeps its plain src). */
export function crispSrcSet(url: string, cssWidth: number, fileWidth: number | null = null): string {
  if (!url.startsWith(STORAGE + "/") || VIDEO_RE.test(url) || !(cssWidth > 0)) return "";
  const cap = fileWidth && fileWidth > 0 ? Math.round(fileWidth) : Infinity;
  const ws = [...new Set([1, 2, 3].map((k) => Math.min(crispWidth(cssWidth * k), cap)))];
  return ws.map((w) => `${crispUrl(url, w)} ${w}w`).join(", ");
}

/** onError fallback: a failed resize swaps back to the original, once. */
export function thumbFallback(e: SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  if (isResizedUrl(img.src)) img.src = originalOfResized(img.src);
}

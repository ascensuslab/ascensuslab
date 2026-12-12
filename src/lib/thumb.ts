// Cloudflare Image Transformations (enabled on the storage zone): thumbs load ~1–10 KB AVIF variants instead of the
// ~1 MB R2 originals, via /cdn-cgi/image/<opts>/<path> on the same host. Originals in R2 are untouched; drag payloads,
// downloads, lightbox stages and anything used as a generation input must keep the ORIGINAL url. Exception (RD1f): a
// lightbox item may carry a `display` variant (displayUrl) — the stage SHOWS it, Download / Open original keep the file.

import type { SyntheticEvent } from "react";
import { BRAND } from "@/lib/brand";

// mirrors CardMedia's VIDEO_URL_RE (kept local — CardMedia imports us)
const VIDEO_RE = /\.(mp4|webm)(\?|$)/i;

// the public storage host (BRAND.storageUrl — the same value on the server and in the browser, so a server-rendered
// thumb and the hydrated one agree; CLOUDFLARE_R2_PUBLIC_URL is deliberately not read)
const STORAGE = BRAND.storageUrl;
const PREFIX_RE = /\/cdn-cgi\/image\/[^/]+/;

/** Standard widths only — a small set keeps the edge cache hot and the per-month "unique transformation" count
 *  (billing unit) low. 400 is the grid ceiling; 1200 is the crisp Studio stage preview (~60 KB AVIF vs 4 MB PNG). */
export type ThumbWidth = 64 | 200 | 400 | 1200;

/** Resized-variant URL. Non-storage URLs, videos and data: URIs pass through. */
export function thumbUrl(url: string, width: ThumbWidth): string {
  if (!url.startsWith(STORAGE + "/")) return url;
  if (VIDEO_RE.test(url)) return url;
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

/** VID4 (2026-12-13): a picture's sharp set for an <img srcSet>, so the browser takes the smallest variant at least as wide
 *  as the tile's CSS width × devicePixelRatio: the 400 px thumb, the 1200 px display variant (displayUrl — the lightbox's
 *  own bytes, WebP 85) and, when its width is known and above 1200, the original itself (Cloudflare never enlarges, so
 *  past 1200 only the file is sharper). Meant for the few large tiles (the three templates), not a grid of dozens.
 *  Non-storage URLs, videos and data: URIs → "" (the caller keeps a plain src). */
export function sharpSrcSet(url: string, width: number | null = null): string {
  if (!url.startsWith(STORAGE + "/") || VIDEO_RE.test(url)) return "";
  const set = [`${thumbUrl(url, 400)} 400w`, `${displayUrl(url)} ${DISPLAY_WIDTH}w`];
  if (width && width > DISPLAY_WIDTH) set.push(`${url} ${Math.round(width)}w`);
  return set.join(", ");
}

/** onError fallback for an <img srcSet> of variants (sharpSrcSet): a failed transform drops the set and shows the
 *  original, once. */
export function sharpFallback(e: SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  if (!img.srcset && !PREFIX_RE.test(img.src)) return;
  const orig = (img.currentSrc || img.src).replace(PREFIX_RE, "");
  img.removeAttribute("srcset");
  img.removeAttribute("sizes");
  img.src = orig;
}

/** onError fallback: a failed transform swaps back to the original, once. */
export function thumbFallback(e: SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  if (PREFIX_RE.test(img.src)) img.src = img.src.replace(PREFIX_RE, "");
}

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

/** RD1f: a lightbox stage's DISPLAY variant — one standard width (2× a ~800 px pane, so one cached transformation per
 *  file), never enlarged (Cloudflare scales down only), AVIF/WebP. Display only: Download and Open original keep `url`.
 *  Non-storage URLs, videos and data: URIs pass through. */
export const DISPLAY_WIDTH = 1600;
export function displayUrl(url: string): string {
  if (!url.startsWith(STORAGE + "/")) return url;
  if (VIDEO_RE.test(url)) return url;
  return `${STORAGE}/cdn-cgi/image/width=${DISPLAY_WIDTH},quality=85,format=auto${url.slice(STORAGE.length)}`;
}

/** onError fallback: a failed transform swaps back to the original, once. */
export function thumbFallback(e: SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  if (PREFIX_RE.test(img.src)) img.src = img.src.replace(PREFIX_RE, "");
}

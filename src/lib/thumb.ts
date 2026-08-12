// Cloudflare Image Transformations (enabled on the realstagram.ai zone,
// 2026-08-03): thumbs load ~1–10 KB AVIF variants instead of the ~1 MB R2
// originals, via /cdn-cgi/image/<opts>/<path> on the same host. Originals in
// R2 are untouched; drag payloads, downloads, lightbox stages and anything
// used as a generation input must keep the ORIGINAL url.

import type { SyntheticEvent } from "react";

// mirrors CardMedia's VIDEO_URL_RE (kept local — CardMedia imports us)
const VIDEO_RE = /\.(mp4|webm)(\?|$)/i;

const STORAGE = "https://storage.realstagram.ai";
const PREFIX_RE = /\/cdn-cgi\/image\/[^/]+/;

/** Standard widths only — a small set keeps the edge cache hot and the
    per-month "unique transformation" count (billing unit) low.
    400 is the ceiling (Daniel, 2026-08-12); history surfaces use 200. */
export type ThumbWidth = 64 | 200 | 400;

/** Resized-variant URL. Non-storage URLs, videos and data: URIs pass through. */
export function thumbUrl(url: string, width: ThumbWidth): string {
  if (!url.startsWith(STORAGE + "/")) return url;
  if (VIDEO_RE.test(url)) return url;
  return `${STORAGE}/cdn-cgi/image/width=${width},quality=78,format=auto${url.slice(STORAGE.length)}`;
}

/** onError fallback: a failed transform swaps back to the original, once. */
export function thumbFallback(e: SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  if (PREFIX_RE.test(img.src)) img.src = img.src.replace(PREFIX_RE, "");
}

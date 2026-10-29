// Shared media constants (moved out of CardMedia.tsx — three of its four
// importers only ever wanted these, ADDENDUM-12 scout note).
import { storageBase } from "@/lib/brand";

/** a result URL that is a video, not an image */
export const VIDEO_URL_RE = /\.(mp4|webm)(\?|$)/i;

/** drag payload type for generation tiles (tile → compose/video/bulk) */
export const GEN_DRAG_TYPE = "application/x-realstagram-gen";

/** SSRF guard for server code that fetches a URL a user sent (the Wan 3.0 routes): true only
 *  for a file on OUR public R2 bucket — CLOUDFLARE_R2_PUBLIC_URL (default BRAND.storageUrl —
 *  https://storage.realstagram.ai; brand.ts storageBase) + "/". The parse confirms the origin; ".." and backslashes
 *  are refused outright. Pure: on the client the env var is unset, so BRAND.storageUrl applies.
 *  H1 (2026-10-24, S7): so are an encoded dot, slash or backslash in the path (%2e / %2f / %5c — a parser folds
 *  "%2e%2e" into ".."). This answers "on our storage" only; "one of the CALLER's files" is lib/storagePath. */
export function isOwnStorageUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 2048) return false;
  const base = storageBase();
  if (!url.startsWith(base + "/") || url.includes("..") || url.includes("\\")) return false;
  if (/%2e|%2f|%5c/i.test(url.slice(base.length).split(/[?#]/)[0])) return false;
  try {
    const u = new URL(url);
    return u.origin === new URL(base).origin && !u.username && !u.password;
  } catch {
    return false;
  }
}

// Shared media constants.
import { storageBase } from "@/lib/brand";

/** a result URL that is a video, not an image */
export const VIDEO_URL_RE = /\.(mp4|webm)(\?|$)/i;

/** drag payload type for generation tiles (tile → compose/video/bulk) */
export const GEN_DRAG_TYPE = "application/x-realstagram-gen";

/** SSRF guard for server code that fetches a URL a user sent: true only for a file on OUR public R2 bucket —
 *  brand.ts storageBase (CLOUDFLARE_R2_PUBLIC_URL, else BRAND.storageUrl) + "/". The parse confirms the origin; "..",
 *  backslashes and an encoded dot, slash or backslash in the path (%2e / %2f / %5c — a parser folds "%2e%2e" into "..")
 *  are refused outright. Pure: on the client the env var is unset, so BRAND.storageUrl applies. This answers "on our
 *  storage" only; "one of the CALLER's files" is lib/storagePath. */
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

/** SB2: a file of Trending's on OUR storage — the store's own media (`trends/…`: reels, posts' pictures) or a copy the
 *  Studio brought over (`trending/<network>/…`, `uploads/<user>/trending/…` — lib/trending/copy.ts). The original content
 *  a generation is compared with when it was sent one. Pure. */
export function isTrendingFile(url: unknown): url is string {
  if (!isOwnStorageUrl(url)) return false;
  const path = url.slice(storageBase().length + 1);
  return /^(?:trends|trending)\/|^uploads\/[A-Za-z0-9_-]{1,80}\/trending\//.test(path);
}

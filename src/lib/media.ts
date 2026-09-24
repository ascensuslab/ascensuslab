// Shared media constants (moved out of CardMedia.tsx — three of its four
// importers only ever wanted these, ADDENDUM-12 scout note).

/** a result URL that is a video, not an image */
export const VIDEO_URL_RE = /\.(mp4|webm)(\?|$)/i;

/** drag payload type for generation tiles (tile → compose/video/bulk) */
export const GEN_DRAG_TYPE = "application/x-realstagram-gen";

/** SSRF guard for server code that fetches a URL a user sent (the Wan 3.0 routes): true only
 *  for a file on OUR public R2 bucket — CLOUDFLARE_R2_PUBLIC_URL (default
 *  https://storage.realstagram.ai) + "/". The parse confirms the origin; ".." and backslashes
 *  are refused outright. Pure: on the client the env var is unset, so the default applies. */
export function isOwnStorageUrl(url: unknown): url is string {
  if (typeof url !== "string" || url.length > 2048) return false;
  const base = (process.env.CLOUDFLARE_R2_PUBLIC_URL ?? "https://storage.realstagram.ai").replace(/\/+$/, "");
  if (!url.startsWith(base + "/") || url.includes("..") || url.includes("\\")) return false;
  try {
    const u = new URL(url);
    return u.origin === new URL(base).origin && !u.username && !u.password;
  } catch {
    return false;
  }
}

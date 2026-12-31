// CF1 (2026-12-30): our own small pictures. A grid tile's picture is a WebP we make ONCE and keep in the public bucket,
// at `small/<width>/<the original's key>.webp`, served from `<storage>/small/<width>/<the original's path>`. Before, every
// tile was a Cloudflare image transformation, and Cloudflare charges each picture × width again every calendar month
// (December 2026: 41,000 of them, $18.50, almost all of them these three widths). The original is only ever read.
// Who does what: `workers/small-pictures/worker.js` answers the URL (the stored copy; a missing one is asked from the app),
// `smallPictureServer.ts` makes it, `thumb.ts` writes the URL. Pure, server + client. docs/changes/2026-12-30-small-pictures-cf1.md.

/** the grids show our own small pictures: `NEXT_PUBLIC_SMALL_PICTURES=on`, only where the storage host has the Worker; anything
 *  else = Cloudflare's resizer, as before (staging) */
export const SMALL_PICTURES_ON = process.env.NEXT_PUBLIC_SMALL_PICTURES === "on";

/** the bucket folder and the URL's first segment */
export const SMALL_ROOT = "small";
/** the widths kept — a tile's three (thumb.ts ThumbWidth without the 1200 px stage) */
export const SMALL_WIDTHS = [64, 200, 400] as const;
export type SmallWidth = (typeof SMALL_WIDTHS)[number];

export const isSmallWidth = (n: number): n is SmallWidth => (SMALL_WIDTHS as readonly number[]).includes(n);

/** the bucket key of a picture's small copy */
export const smallKeyOf = (key: string, width: SmallWidth): string => `${SMALL_ROOT}/${width}/${key}.webp`;

/** a resized picture's URL (or its path): the host, then ours (`/small/400`) or Cloudflare's (`/cdn-cgi/image/<opts>`) */
const RESIZED_RE = new RegExp(`^((?:https?://[^/]+)?)/(?:cdn-cgi/image/[^/]+|${SMALL_ROOT}/(?:${SMALL_WIDTHS.join("|")}))(?=/)`, "i");
export const isResizedUrl = (url: string): boolean => RESIZED_RE.test(url);
/** the original's URL (or path) behind a resized picture's; any other comes back as it is */
export const originalOfResized = (url: string): string => url.replace(RESIZED_RE, "$1");

/** a key a small copy may be made of: a picture's, no empty or dot segment, never a small copy itself */
export function isPictureKey(key: string): boolean {
  if (!key || key.length > 900 || key.startsWith(`${SMALL_ROOT}/`)) return false;
  if (key.split("/").some((s) => s === "" || s === "." || s === "..")) return false;
  return /\.(?:jpe?g|png|webp|avif|gif)$/i.test(key);
}

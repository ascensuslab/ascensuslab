// The poster convention (docs/INSTANT.md): every video on OUR storage has a still next to it, `<video key>.poster.jpg`
// (output_0.mp4 → output_0.mp4.poster.jpg), made by whoever writes the video — the settle (wanSettle), the trim
// (trimServer), the trending copy, the browser at upload (uploadClient) — or, as the last resort, by GET
// /api/media/poster. Grids and thumbs draw the still (a Cloudflare-resized variant through thumbUrl: ~10 KB,
// edge-cached) and never open the mp4 until someone hovers or opens it. Pure and client-safe; the ffmpeg side lives in
// src/lib/posterServer.ts.

import { storageBase } from "@/lib/brand";
import { isOwnStorageUrl } from "@/lib/media";
import { SHARED_STORAGE_ROOT_2, storageKeySegments } from "@/lib/storagePath";

export const POSTER_SUFFIX = ".poster.jpg";
/** where the still is taken (seconds) — the Studio's first frame has always been #t=0.5 */
export const POSTER_AT_SECONDS = 0.5;
/** the still's longest side; the grids ask thumbUrl for 400 / 200 / 64 of it */
export const POSTER_MAX_EDGE = 720;

const VIDEO_EXT_RE = /\.(mp4|webm|mov)$/i;

/** The still's key for a video key: "a/b/output_0.mp4" → "a/b/output_0.mp4.poster.jpg". */
export const posterKeyOf = (videoKey: string): string => `${videoKey}${POSTER_SUFFIX}`;

/** The still's URL for a video on OUR storage (fragment / query dropped); null for anything else —
 *  another host, a blob: preview, a data: URL, a picture. */
export function posterUrlOf(videoUrl: string | null | undefined): string | null {
  if (!videoUrl || !isOwnStorageUrl(videoUrl)) return null;
  const clean = videoUrl.split("#")[0].split("?")[0];
  return VIDEO_EXT_RE.test(clean) ? `${clean}${POSTER_SUFFIX}` : null;
}

/** The agency store's own still for one of its files (`trends/…`, written by the store, not by this app): it names a
 *  video's still `<name>.jpg` beside `<name>.mp4` and its preview `<name>_p.mp4` (checked 12-08 on the bucket: 15 of
 *  323,874 store videos have a `.mp4.poster.jpg`; all but 181 have the `.jpg`). Null for anything else. Pure. */
export function storeStillOf(videoUrl: string | null | undefined): string | null {
  if (!videoUrl || !isOwnStorageUrl(videoUrl)) return null;
  const clean = videoUrl.split("#")[0].split("?")[0];
  if (!VIDEO_EXT_RE.test(clean)) return null;
  const segs = storageKeySegments(clean);
  if (!segs || segs.length < 3 || segs[0] !== SHARED_STORAGE_ROOT_2) return null;
  return clean.replace(VIDEO_EXT_RE, "").replace(/_p$/, "") + ".jpg";
}

/** The still to SHOW for a video address: the store's `<name>.jpg` for a store file, else our convention (posterUrlOf).
 *  Display only: whatever writes or checks our own stills (posterServer, the ensure route, the trending copy,
 *  isPosterUrl / videoOfPoster) keeps posterUrlOf. A carried poster (a row's poster_url) still wins at the call site. */
export const displayStillOf = (videoUrl: string | null | undefined): string | null => storeStillOf(videoUrl) ?? posterUrlOf(videoUrl);

export const isPosterUrl = (url: string): boolean => url.endsWith(POSTER_SUFFIX);

/** The folders whose second segment is the owner's user id (GET /api/media/poster's owner rule, posterServer.keyOwner). */
export const USER_ROOTS: readonly string[] = ["uploads", "characters", "generations", "wardrobe"];

/** A video on OUR storage inside someone's folder (`<USER_ROOTS>/<id>/…`): the only kind the poster route can make a
 *  still for. Trending's reels (`trends/…`, `trending/…`) are in no one's folder, so the route only ever refuses them
 *  (403, a console error) and the still goes straight to the probe. Pure. */
export function inUserFolder(videoUrl: string | null | undefined): boolean {
  if (!posterUrlOf(videoUrl)) return false;
  const parts = (videoUrl as string).slice(storageBase().length + 1).split(/[?#]/)[0].split("/");
  return parts.length >= 3 && USER_ROOTS.includes(parts[0]) && !!parts[1];
}

/** The video a still belongs to (the inverse of posterUrlOf / posterKeyOf). */
export const videoOfPoster = (posterUrlOrKey: string): string =>
  isPosterUrl(posterUrlOrKey) ? posterUrlOrKey.slice(0, -POSTER_SUFFIX.length) : posterUrlOrKey;

/** The on-demand route: makes the still when it is missing and redirects to it (docs/INSTANT.md §3). */
export const posterEnsureUrl = (videoUrl: string): string => `/api/media/poster?src=${encodeURIComponent(videoUrl)}`;

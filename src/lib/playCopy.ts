// VL1 (2026-12-14, Bartolic: "same issues with videos they are slow to load"): the PLAYBACK COPY of a heavy video —
// a light H.264 file with its index first, stored next to the original as `<video key>.play.mp4`, that the app's
// players show instead of the original. The original is never touched (originals are sacred: downloads, runs, exports,
// Compare and the tiles keep it). Measured 12-14: every Seedance 2.5 output keeps its index (moov) at the END — its
// signed provenance box (C2PA) is kept as sent, OP12 D2 — and runs at 7–23 Mbit/s, most of it H.265 at 1248×1664, so
// its first frame took 1.0–2.1 s at 40 Mbit/s (others 0.1–0.6 s) and a 23 Mbit/s clip did not play at all at 8 Mbit/s.
// The copy (720 px short edge, ≤ 4 Mbit/s, index first) of that 32 MB clip is 4.8 MB; its first frame 3–4× sooner.
// Videos stored before OP12 D2 (12-08) mostly have their index at the end too (236 of the 288 made 11-14 → 12-14, most
// of them Wan 3.0 Prime reels): one whose only fault that is gets a copy that is its own bytes with the index moved first
// (playCopyWay "move": no re-encode), the rest the light encode.
// Pure and client-safe; the maker is src/lib/playCopyServer.ts, the browser's lookup src/lib/playCopyClient.ts.

import { isOwnStorageUrl } from "@/lib/media";
import { OWN_STORAGE_ROOTS, storageKeySegments } from "@/lib/storagePath";

export const PLAY_SUFFIX = ".play.mp4";

/** the copy's shorter side, at most (a 1248×1664 original → 720×960; a 480×854 one is never upscaled) */
export const PLAY_SHORT_EDGE = 720;
/** the copy's ceiling (the encoder's maxrate; Mbit/s) */
export const PLAY_MAX_MBPS = 4;
/** an original above this rate gets a copy (Mbit/s): HappyWan 480p runs 3–6, lip-sync 2–4, Wan 3.0 720p 8–9.6 */
export const PLAY_HEAVY_MBPS = 10;

const VIDEO_EXT_RE = /\.(mp4|mov|webm)$/i;

const cleanOf = (url: string): string => url.split("#")[0].split("?")[0];

/** a URL (or key) that is itself a playback copy */
export const isPlayCopy = (urlOrKey: string): boolean => cleanOf(urlOrKey).endsWith(PLAY_SUFFIX);

/** the copy's key for a video key: "a/b/output_0.mp4" → "a/b/output_0.mp4.play.mp4" */
export const playCopyKeyOf = (videoKey: string): string => `${videoKey}${PLAY_SUFFIX}`;

/** A video that MAY have a playback copy: on our storage inside someone's folder (uploads / generations / characters /
 *  wardrobe — where the app writes its outputs), a video file, not a copy itself. The agency store's reels (`trends/…`)
 *  and their copies (`trending/…`) never are — 0.5–3 Mbit/s with the index first, measured 12-14 — so they are never
 *  asked about (no lookup, the original plays). Pure. */
export function playCopyCandidate(videoUrl: string | null | undefined): boolean {
  if (!videoUrl || !isOwnStorageUrl(videoUrl)) return false;
  const clean = cleanOf(videoUrl);
  if (!VIDEO_EXT_RE.test(clean) || isPlayCopy(clean)) return false;
  const segs = storageKeySegments(clean);
  return !!segs && segs.length >= 3 && OWN_STORAGE_ROOTS.has(segs[0]) && !!segs[1];
}

/** the copy's URL for a candidate (fragment / query dropped), else null */
export const playCopyUrlOf = (videoUrl: string | null | undefined): string | null =>
  playCopyCandidate(videoUrl) ? `${cleanOf(videoUrl as string)}${PLAY_SUFFIX}` : null;

/** What the maker reads off an original before it decides (playCopyServer.videoFactsOf). */
export type VideoFacts = {
  /** the index (moov) comes after the media (mdat): the player has to fetch the file's end before its first frame */
  lateIndex: boolean;
  /** the video stream's codec as ffmpeg names it ("h264", "hevc", "vp9" …), null when unread */
  codec: string | null;
  /** the whole file's rate, Mbit/s (bytes × 8 / seconds), null when unread */
  mbps: number | null;
  width: number | null;
  height: number | null;
};

/** Why an original gets a playback copy, in words for the log, or null when it plays well as it is: its index at the
 *  end, a rate over PLAY_HEAVY_MBPS, or a codec other than H.264 (H.265 plays only where the machine decodes it). Pure. */
export function playCopyReason(f: VideoFacts): string | null {
  if (f.lateIndex) return "its index is at the end";
  if (f.mbps !== null && f.mbps > PLAY_HEAVY_MBPS) return `${f.mbps.toFixed(1)} Mbit/s`;
  if (f.codec && f.codec !== "h264") return `${f.codec}, not H.264`;
  return null;
}

/** How the copy is made, once playCopyReason says one is needed: "move" = the original's own bytes with the index moved
 *  first (faststart.moveMoovFirst — no re-encode, the same picture and sound, the same size) when the late index is its
 *  only fault (H.264 at ≤ PLAY_HEAVY_MBPS, ≤ PLAY_MOVE_MAX_BYTES); "encode" = the light H.264 file otherwise. A move the
 *  file refuses (a provenance box, a layout it cannot read) falls back to the encode. Pure. */
export const PLAY_MOVE_MAX_BYTES = 60 * 1024 * 1024;
export function playCopyWay(f: VideoFacts, bytes: number): "move" | "encode" {
  const lateOnly = f.lateIndex && f.codec === "h264" && f.mbps !== null && f.mbps <= PLAY_HEAVY_MBPS;
  return lateOnly && bytes <= PLAY_MOVE_MAX_BYTES ? "move" : "encode";
}

/** the copy's ffmpeg filter: the shorter side down to PLAY_SHORT_EDGE (never up), both sides even */
export const PLAY_SCALE = `scale='if(lt(iw,ih),trunc(min(${PLAY_SHORT_EDGE},iw)/2)*2,-2)':'if(lt(iw,ih),-2,trunc(min(${PLAY_SHORT_EDGE},ih)/2)*2)'`;

/** Does the index (moov) come after the media (mdat)? Read off a file's first bytes by walking its top-level boxes:
 *  true = mdat first (the player must fetch the end before a frame), false = moov first, null = neither seen in these
 *  bytes or a box it cannot read (the caller treats null as "not late"). Pure (a Uint8Array: client-safe). */
export function indexIsLate(head: Uint8Array): boolean | null {
  const v = new DataView(head.buffer, head.byteOffset, head.byteLength);
  let o = 0;
  while (o + 8 <= head.length) {
    let size = v.getUint32(o);
    const type = String.fromCharCode(head[o + 4], head[o + 5], head[o + 6], head[o + 7]);
    if (type === "moov") return false;
    if (type === "mdat") return true;
    if (size === 1) {
      if (o + 16 > head.length) return null;
      size = v.getUint32(o + 8) * 4294967296 + v.getUint32(o + 12);
      if (size < 16) return null;
    } else if (size < 8) return null; // 0 = "to the end of the file" (only an mdat may say it) or a broken size
    o += size;
  }
  return null;
}

/** POST /api/media/play's most URLs per ask (the Lightbox asks its item and the two beside it) */
export const PLAY_ASK_MAX = 24;

/** POST /api/media/play's body `{ urls: [...] }` → the URLs (deduplicated), or null when malformed. Pure. */
export function readPlayCopiesBody(body: unknown): string[] | null {
  const urls = (body as { urls?: unknown } | null)?.urls;
  if (!Array.isArray(urls) || urls.length < 1 || urls.length > PLAY_ASK_MAX) return null;
  if (!urls.every((u) => typeof u === "string" && u.startsWith("https://") && u.length <= 2048)) return null;
  return [...new Set(urls as string[])];
}

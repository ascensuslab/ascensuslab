// The Hairline lightbox's data and words (slice U1, 2026-10-12 — Hairline README §2 "Lightbox", SharpLightbox.dc.html
// look="panel"). Pure: the page hands the lightbox a list of LbItem (its own order and filters — the strip and the
// arrows follow it), the lightbox draws them. The Feed builds its items in feed/feedItems.ts (lightboxItemOf); the
// Trending variant (U6) fills the same shape with its Reel rows.

/** "feed" = an output (Made from + Info, Open workflow); "trending" = a reel (Reel rows, Open original ↗). */
export type LbVariant = "feed" | "trending";

/** A "Made from" row (44 px): a 28 px thumb, the label ("Clip", "Face") and its meta ("clip01.mp4 · 0:12"). */
/** `url` = the ORIGINAL file (Daniel, 2026-10-12: "when I click on the sources or references used it should open them in a
 *  new window full size like before") — the row is a link to it in a new tab when set. */
export type LbSource = { label: string; meta: string; thumb: string | null; video?: boolean; url?: string | null };
/** An Info / Reel row (28 px): the label in --m-mute, the value on the right (≤ 160 px, ellipsis). */
export type LbRow = {
  label: string;
  value: string;
  /** the phone shows this glyph (a 24 px stroke path) in place of the value — Trending's Platform row (phone CHANGES §6) */
  glyph?: string;
};

export type LbItem = {
  /** the page's key for this output (the open one is the page's openId) */
  key: string;
  /** the ORIGINAL file — the stage plays it and Download saves it (never a re-encode, never a thumb) */
  url: string;
  video: boolean;
  /** the media's real width / height */
  ar: number;
  /** its shape in words ("9:16") */
  ratio: string;
  /** the output id, mono ("fde5/c-008") */
  id: string;
  /** the workflow's or the model's name ("Wan 3.0 · one call"); Trending: the profile */
  name: string;
  /** the current row's second line (default: the id); Trending: "On Trending" */
  sub?: string;
  /** a video's length in seconds (0 = not known) */
  seconds: number;
  /** "Made from" (empty = the section is left out) */
  sources: LbSource[];
  /** Info (feed) / Reel (trending) rows, in order */
  info: LbRow[];
  /** the file's type ("MP4", "PNG") and its size when known — "MP4 · 13.4 MB" */
  file: { type: string; bytes?: number | null };
  /** Open workflow (feed: /workflows/<id>) / Open original (trending: the reel's page); null = no link */
  link?: { href: string; external?: boolean } | null;
  /** the phone details sheet's facts line ("7 Oct · 26 finished · 2 failed · $19.84 spent · run fde5") */
  facts?: string;
  /** the current row's thumb and the strip's (a picture's own URL or a video's — the still is derived) */
  thumb?: string | null;
  /** a video's still, when the page has one (U6: a reel's poster on the agency's storage) — the stage's poster and every
   *  thumb's still, so a strip never probes the mp4; absent = derived (posterUrlOf / VideoStill's chain) */
  poster?: string;
  /** the phone's caption block between the picture and the strip (phone CHANGES §6 "Lightbox" — Trending only) */
  caption?: LbCaption;
};

/** The phone Trending caption (phone CHANGES §6): line 1 = the platform logo (role img, its name), the handle 15/600,
 *  a spacer, "{views} views" (13 --m-mute, tabular — only when known); line 2 = our character's avatar (16 × 16,
 *  radius 3, only when assigned) + the status (13 --m-mute). */
export type LbCaption = {
  /** the platform glyph's path (24 px viewBox, stroke) — null for a network without one */
  glyph: string | null;
  platform: string;
  handle: string;
  /** "4.1M" — null when the feed carries no views */
  views: string | null;
  avatar: string | null;
  status: string;
};

/** a page's own Download original (U6: Trending copies the agency's file to our storage first) */
export type LbDownload = (item: LbItem) => Promise<void> | void;

/** Every string the lightbox shows (SharpLightbox.dc.html, verbatim). */
export const LB_COPY = {
  details: "Details",
  hide: "Hide",
  madeFrom: "Made from",
  openOriginalTab: "Open the original in a new tab",
  info: "Info",
  reel: "Reel",
  note: "Plays the original file; the download is that file, never re-encoded.",
  noteTrending: "The original reel, as it was posted.",
  download: "Download original",
  openWorkflow: "Open workflow",
  openOriginal: "Open original",
  copy: "Copy id",
  copied: "Copied",
  trending: "Trending",
  onTrending: "On Trending",
  keys: "← → · i · esc",
  keysOne: "i · esc",
  tipDetails: "Details · i",
  tipDownload: "Download",
  tipClose: "Close · esc",
  tipPrev: "Previous · ←",
  tipNext: "Next · →",
  of: (i: number, n: number) => `${i} of ${n}`,
  // the phone (phone CHANGES §1 "Lightbox" / "Details sheet")
  close: "Close",
  openItem: (id: string) => `Open ${id}`,
  views: (v: string) => `${v} views`,
} as const;

/** How long "Copied" shows (README "Copy id … shows Copied for 1.4 s"). */
export const COPIED_MS = 1400;

/** The media's height by shape (README §2 "Media": 9:16 → 680, 3:4 → 620, 16:9 → 500; a square sits with 3:4, any
 *  wider shape with 16:9). The stage clamps it to the space it has. */
export function mediaHeightOf(ar: number): number {
  if (!(ar > 0)) return 680;
  if (ar < 0.7) return 680;
  if (ar < 1.2) return 620;
  return 500;
}

/** The top strip's meta: "Wan 3.0 · one call · 9:16 · 8 / 186" (Trending: "Trending · 9:16 · 3 / 40"); the count only
 *  when there is more than one. */
export function lbMetaOf(item: Pick<LbItem, "name" | "ratio">, index: number, total: number, variant: LbVariant = "feed"): string {
  return [variant === "trending" ? LB_COPY.trending : item.name, item.ratio, total > 1 ? `${index + 1} / ${total}` : ""]
    .filter(Boolean)
    .join(" · ");
}

/** "MP4 · 13.4 MB" when the size is known, else the type alone. */
export function fileMetaOf(file: LbItem["file"]): string {
  const b = file.bytes;
  if (typeof b !== "number" || !Number.isFinite(b) || b <= 0) return file.type;
  return b >= 1_000_000 ? `${file.type} · ${(b / 1_000_000).toFixed(1)} MB` : `${file.type} · ${Math.max(1, Math.round(b / 1000))} KB`;
}

/** "0:05 / 0:12" (the controls row). */
export const clockOf = (seconds: number): string => {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** The bottom strip's window: the neighbours that fit `budget` px on each side of the current one at the strip's
 *  thumb height (68 = 72 − 2 × 2 padding), each `Math.round(68 × ar)` wide + the 2 px gap. → [first, last] indexes. */
export function stripWindowOf(ars: readonly number[], index: number, budget: number, h = 68): [number, number] {
  const w = (k: number) => Math.max(8, Math.round(h * (ars[k] > 0 ? ars[k] : 9 / 16))) + 2;
  let lo = index;
  let hi = index;
  let left = 0;
  let right = 0;
  while (lo > 0 && left + w(lo - 1) <= budget) left += w(--lo);
  while (hi < ars.length - 1 && right + w(hi + 1) <= budget) right += w(++hi);
  return [lo, hi];
}

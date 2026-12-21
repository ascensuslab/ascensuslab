// The lightbox's data and words. Pure: the page hands the lightbox a list of LbItem (its own order and filters — the
// strip and the arrows follow it), the lightbox draws them. The Feed builds its items in feed/feedItems.ts; Trending
// fills the same shape with its Reel rows. compareSourceOf picks the original to play Side by side; a swap picture
// carries its RAW decode (`raw`) and LUT strength (`lut`), and lbShownOf answers what Raw on / off shows; a character's
// reference picture carries `reference` (characters/slotLightbox.ts) and opens on its no-background copy (refStageOf).

import { isOwnStorageUrl, isTrendingFile } from "@/lib/media";
import { displayUrl } from "@/lib/thumb";

/** "feed" = an output (Made from + Info, Open workflow); "trending" = a reel (Reel rows, Open original ↗). */
export type LbVariant = "feed" | "trending";

/** A "Made from" row (44 px): a 28 px thumb, the label ("Clip", "Face") and its meta ("clip01.mp4 · 0:12").
 *  `url` = the ORIGINAL file — the row links to it full size in a new tab when set. `poster` = a video's still when its
 *  own `<key>.poster.jpg` may not exist (SB1b: the Studio's reel → its Keyframe, a frame of it on our storage — a
 *  Trending copy has no poster of its own, and the poster route refuses a key that is not the viewer's); absent = its own. */
export type LbSource = {
  label: string;
  meta: string;
  thumb: string | null;
  video?: boolean;
  url?: string | null;
  poster?: string | null;
  /** SB2: the content the output was made from — the picture a swap reproduces, the reel, a carousel's picture, a Trending
   *  picture an edit was sent — the one Side by side plays (compareSourceOf), whatever its place in the list */
  original?: true;
  /** RD1f: a resized variant Side by side SHOWS for this picture (thumb.ts displayUrl); `url` stays the original. Absent = `url`. */
  display?: string | null;
};
/** An Info / Reel row (28 px): the label in --m-mute, the value on the right (≤ 160 px, ellipsis). */
export type LbRow = {
  label: string;
  value: string;
  /** the phone shows this glyph (a 24 px stroke path) in place of the value — Trending's Platform row */
  glyph?: string;
  /** the desktop's hover tip in place of the value (SZ1: the Output row's pixels behind its class) */
  title?: string;
  /** a who-did-it row ("By" / "Added by" — team mode only, team.ts whoRowOf): the desktop draws it as the last Info row,
   *  the phone's details sheet as a line under the facts */
  who?: true;
};

export type LbItem = {
  /** the page's key for this output (the open one is the page's openId) */
  key: string;
  /** the ORIGINAL file — the stage plays it and Download saves it (never a re-encode, never a thumb) */
  url: string;
  /** RD1f: a resized variant the stage SHOWS for a picture (thumb.ts displayUrl) — loads in a blink where a 4 MP PNG takes
   *  seconds; Download, Open original and the tag keep `url`. Absent = the stage shows `url` (every other caller). */
  display?: string | null;
  /** OP12 (D1): the picture's preview its page's tile already shows (the Feed's 400 px variant, feedItems tilePreviewOf):
   *  LS1 (2026-12-14) the stage draws it at once UNDER its screen-sized picture (stagePictureOf `tile`) until that one is
   *  decoded, then the original over both. Costs nothing new: the browser and Cloudflare already have it. Download, Open
   *  original, zoom's detail, drag, Compare and Retouch keep `url`. Absent = the screen-sized picture alone first. */
  light?: string | null;
  video: boolean;
  /** the media's real width / height */
  ar: number;
  /** its shape in words ("9:16") */
  ratio: string;
  /** the page's own words for it ("Try 4", "Depth map", "fde5/c-008", "01 · Face front") — the details' second line when
   *  it has no `sub`. NOT what the top bar shows or Copy id copies: that is the id of the row that stores its file (MI1,
   *  lib/mediaIds.ts — `dbId` when the page knows it, else read by its file: mediaIdStore.ts) */
  id: string;
  /** MI1: the id of the database row that stores this file, when the page already knows it exactly (a Trending post or
   *  picture — trendingMediaId; a highlight's story); absent = read by its file (POST /api/media/ids). Never a page's
   *  own numbering: the same file has the same id on every page. */
  dbId?: string;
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
  /** Open workflow (feed) / Open original (trending: the reel's page); null = no link */
  link?: { href: string; external?: boolean } | null;
  /** Open in the Studio — the output's row opened in the Studio exactly as sent (studio/fromRow.studioTargetOf); null = the
   *  row cannot be mapped (an upscale, Seedance, another model's raw run) */
  studio?: { href: string; hint: string; label?: string } | null;
  /** the phone details sheet's facts line ("7 Oct · 26 finished · 2 failed · $19.84 spent · run fde5") */
  facts?: string;
  /** the current row's thumb and the strip's (a picture's own URL or a video's — the still is derived) */
  thumb?: string | null;
  /** a video's still, when the page has one (a reel's poster on the agency's storage) — the stage's poster and every
   *  thumb's still, so a strip never probes the mp4; absent = derived (posterUrlOf / VideoStill's chain) */
  poster?: string;
  /** the phone's caption block between the picture and the strip (Trending only) */
  caption?: LbCaption;
  /** a swap picture's RAW decode (the LUT off — the original raw_<k>.png, paired with this output_<k>.png); the "feed"
   *  variant's "Raw" toggle shows it and Download saves it. Absent / null = no toggle. */
  raw?: string | null;
  /** the LUT strength the graded picture was made with (params.swap.lutStrength, 0–1); null = not known */
  lut?: number | null;
  /** a trending POST's picture (every slide of a carousel, a single photo too): the post's id, the picture's 0-based index,
   *  the post's picture count. Save to… offers This picture · Whole post on it; Do manually opens it. */
  post?: { id: string; index: number; of: number };
  /** a character's reference picture (her slot or her extra) — see LbReference; absent = any other picture or video */
  reference?: LbReference;
  /** SB1: the page shows this output beside its original — the Studio's Character swap · video, the reel and the new
   *  video (the owner, 12-03: "here we have side by side, but when i click on lightbox we dont have side by side
   *  anymore"). Side by side opens on it until the viewer turns it off, and the two go round together as on the page:
   *  the output loops, the original starts over with it (the new video is the reel's first seconds). Needs an original
   *  (compareSourceOf); absent = Side by side only on the viewer's c. */
  pair?: true;
  /** RD5b (the Library's View larger): the Side by side button's words for this item ("Compare with raw photo"); absent =
   *  "Side by side" */
  compareLabel?: string;
  /** RD5c (the Library's raw ↔ clean pairs): Side by side's two tags in the page's words, and which side starts on the
   *  left (compareLayoutOf); absent = "Original" left, "Output" right */
  compareSides?: LbCompareSides;
  /** LE4: made in Ascensus Lab — an output of a Lab run (a `generations` row: a workflow, the Playground, the Studio, an
   *  earlier edit; a Studio try's made step). Only these get Edit (Adam, 12-05: "uniquement le contenu que nous créons sur
   *  Ascensus Lab"). Absent = not offered: a Trending post or its copy, a reference, a picture sent, a frame, a drawing. */
  generated?: true;
};

/** the phone (i) sheet's actions on a reference, each the page's handler bound to that picture; absent = not offered
 *  (an extra has no Replace and no Move to Extras). Download original and Copy id are the lightbox's own. */
export type LbRefActions = {
  /** Replace: the lightbox opens the picker for ONE picture in the tap (iOS) and hands over the file chosen — so the
   *  page's handler touches no ref of its own while the set is built in render (react-hooks/refs) */
  replace?: (file: File) => void;
  moveToExtras?: () => void;
  remove?: () => void;
};

/** what a reference adds to its item. `url` stays the ORIGINAL (Download original, Open original, the Original view);
 *  the item's `id` is "{nn} · {name}" (an extra: its label), `name` the character's, `ratio` "" (so the meta reads
 *  "{Character} · {i} / {total}"), `info` the rows Slot (an extra: Label) · Size · File · Added · Added by (team only). */
export type LbReference = {
  /** the no-background copy (a PNG on our storage): the stage opens on it, standing on the floor on --m-tile, and the top
   *  bar offers No background · Original; Download no background saves it. null = no copy yet: the original, no switch. */
  cut: string | null;
  /** what Copy id copies and the top bar shows: the asset's uuid ("{nn} · {name}" is the item's words, not an id) */
  copyId: string;
  /** the Details panel's current row: "{Character} · {nn}" over "{name}" (an extra: "{Character} · Extras" over its label) */
  card: { a: string; b: string };
  /** an extra (her Extras row, not a slot): its strip thumb on --m-sel */
  extra?: boolean;
  /** the phone (i) sheet's actions (the page's) */
  actions?: LbRefActions;
};

/** what a reference's stage shows — its no-background copy (`cut` true: on --m-tile, standing on the floor) until Original
 *  is asked for, then the original file (contained on #000); `canSwitch` = it has a copy. Not a reference, or no copy →
 *  the item's own file and no switch. */
export function refStageOf(item: Pick<LbItem, "url" | "reference">, original: boolean): { url: string; cut: boolean; canSwitch: boolean } {
  const cut = item.reference?.cut || null;
  if (!cut) return { url: item.url, cut: false, canSwitch: false };
  return original ? { url: item.url, cut: false, canSwitch: true } : { url: cut, cut: true, canSwitch: true };
}

/** MI1: the id an item's page already knows — its row (dbId), a reference's asset uuid; null = its file's id is read
 *  (mediaIdStore.ts knownIdOf / mediaIdFor: what the top bar shows and Copy id copies) */
export const pageIdOf = (item: Pick<LbItem, "dbId" | "reference">): string | null => item.dbId || item.reference?.copyId || null;

/** Tab inside the dialog — `stops` = its Tab stops, `at` = the focused one's index among them (−1: the dialog itself, or
 *  outside it). → the index of the stop to focus when Tab would leave the dialog (Tab on the last or from outside → the
 *  first; Shift+Tab on the first, the dialog or outside → the last), −1 = the dialog itself (it has no stop), null = the
 *  browser's own step (inside, not at an end). */
export function tabWrapOf(stops: number, at: number, shift: boolean): number | null {
  if (stops <= 0) return -1;
  if (shift) return at <= 0 ? stops - 1 : null;
  return at < 0 || at >= stops - 1 ? 0 : null;
}

/** The phone Trending caption: line 1 = the platform logo, the handle, a spacer, "{views} views" (only when known);
 *  line 2 = our character's avatar (only when assigned) + the status. */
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

/** a page's own Download original (Trending copies the agency's file to our storage first) */
export type LbDownload = (item: LbItem) => Promise<void> | void;

/** an item's who-did-it rows (LbRow.who) — the phone sheet's lines; none outside team mode */
export const whoRowsOf = (item: Pick<LbItem, "info">): LbRow[] => item.info.filter((r) => r.who);

/** the item with one who-did-it row last in its Info ("By | daniel · 5 Nov"); null / "" = the item as it is */
export function withWhoRow<T extends Pick<LbItem, "info">>(item: T, label: string, value: string | null | undefined): T {
  return value ? { ...item, info: [...item.info, { label, value, who: true as const }] } : item;
}

/** Every string the lightbox shows. */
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
  // OC1: a picture of ours → the Image Studio's Carousel engine with it as her picture
  openCarousel: "Open in Carousel",
  carouselHint: "Opens the Carousel with this picture as her picture. Choose the positions; nothing is spent until you press Generate.",
  openOriginal: "Open original",
  copy: "Copy id",
  copied: "Copied",
  // MI1: the browser refused the clipboard (or the id could not be read) — never "Copied" when nothing was copied
  copyFailed: "Not copied",
  // the top bar while the id is read (a blink)
  idReading: "…",
  // the page's name ("Trending Hub · 9:16 · 3 / 40", the second line "On Trending Hub")
  trending: "Trending Hub",
  onTrending: "On Trending Hub",
  keys: "← → · i · esc",
  keysOne: "i · esc",
  // "Side by side": the keys hint gains c when the item has an original to compare with
  keysCompare: "← → · i · c · esc",
  keysOneCompare: "i · c · esc",
  sideBySide: "Side by side",
  tipCompare: "Side by side (c)",
  swapSides: "⇄ Swap sides",
  original: "Original",
  output: "Output",
  // the shared bar: each player has its own controls; the shared bar is the "together" one
  together: "Together",
  separate: "Separate",
  playBoth: "Play both",
  pauseBoth: "Pause both",
  tipDetails: "Details · i",
  tipDownload: "Download",
  tipClose: "Close · esc",
  tipPrev: "Previous · ←",
  tipNext: "Next · →",
  of: (i: number, n: number) => `${i} of ${n}`,
  // the LUT toggle: the top bar's "Raw", its tooltip, the Details LUT row
  raw: "Raw",
  noLut: "No LUT",
  tipRaw: "Without the LUT (l)",
  lut: "LUT",
  /** the LUT row with the graded picture shown: its strength ("0.3"), "on" when it is not known */
  lutOn: (lut: string) => lut || "on",
  /** …and with the raw shown: "off (raw) · graded 0.3" ("off (raw)" when the strength is not known) */
  lutOff: (lut: string) => (lut ? `off (raw) · graded ${lut}` : "off (raw)"),
  // the phone
  close: "Close",
  openItem: (id: string) => `Open ${id}`,
  views: (v: string) => `${v} views`,
} as const;

/** The original to show beside the output (Side by side): the source marked as THE original (SB2 — the picture a swap
 *  reproduces, the reel, …) when it is of the output's kind, else a video output → the first "Made from" source that is
 *  a video with a file (the Clip); a picture output → the first picture source with a file. Only a file on OUR storage
 *  plays (isOwnStorageUrl); anything else → null (no button, no key). Trending reels carry no sources, so they never
 *  compare. */
export function compareSourceOf(item: Pick<LbItem, "video" | "sources">): LbSource | null {
  const kind = (x: LbSource) => (item.video ? x.video === true : !x.video) && !!x.url;
  const s = item.sources.find((x) => x.original && kind(x)) ?? item.sources.find(kind);
  return s && isOwnStorageUrl(s.url) ? s : null;
}

/** RD5c: an item's own Side by side words — the original's tag, the output's tag — and `outputFirst`: the output starts on
 *  the LEFT (the Library's raw photo opened on its own: raw left, clean outfit right, whichever picture you came from). */
export type LbCompareSides = { original: string; output: string; outputFirst?: true };

/** RD5c: Side by side's layout — `flip` (the output on the left: the item's outputFirst, turned over by ⇄ Swap sides) and
 *  the two tags (the item's words, else "Original" / "Output"). Pure. */
export function compareLayoutOf(item: Pick<LbItem, "compareSides">, swapped: boolean): { flip: boolean; originalTag: string; outputTag: string } {
  const s = item.compareSides;
  return { flip: !!s?.outputFirst !== swapped, originalTag: s?.original ?? LB_COPY.original, outputTag: s?.output ?? LB_COPY.output };
}

/** SB1: is Side by side drawn — `wanted` = the viewer's choice while the lightbox stays open (c, the button), null = none
 *  yet: then the item's own `pair` decides (the Studio's video swap opens on its pair). Never without an original. */
export const compareOnOf = (wanted: boolean | null, item: Pick<LbItem, "pair"> | undefined, hasSource: boolean): boolean =>
  hasSource && (wanted ?? !!item?.pair);

/** The tag's short name for the original: its file's name without the folder, the query or the extension
 *  ("…/uploads/u/1790457200795-e3b258df.mp4" → "1790457200795-e3b258df"); the tag ellipsises a long one. */
export function shortNameOf(url: string): string {
  const last = url.split("#")[0].split("?")[0].split("/").pop() ?? "";
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    // a malformed escape: the raw segment
  }
  return name.replace(/\.[a-z0-9]{2,5}$/i, "");
}

/** Side by side's link rules, pure so the golden can hold them: where the shared ▶ starts both — from 0 when either has
 *  ended, else from where the OUTPUT is (the original is re-synced to it); */
export function togetherStartOf(out: { t: number; ended: boolean }, orig: { ended: boolean }): number {
  return out.ended || orig.ended ? 0 : Math.max(0, out.t);
}

/** …where a linked original goes for an output time: the same time, or — past its own end — its last frame, paused
 *  ("rest") while the output goes on (the lengths differ; the shared track and time follow the output); */
export function followOf(outT: number, origLen: number): { t: number; rest: boolean } {
  const len = Number.isFinite(origLen) && origLen > 0 ? origLen : Infinity;
  return outT >= len - 0.05 ? { t: len, rest: true } : { t: Math.max(0, outT), rest: false };
}

/** …and the shared bar's word: "Together" while linked, "Separate" once a player's own controls were used. */
export const linkWordOf = (linked: boolean): string => (linked ? LB_COPY.together : LB_COPY.separate);

/** LT2 (2026-12-18 — the owner, on Qwen 2.1's two pictures: "one has LUT in it and one not"): the toggle's word — "No
 *  LUT" on a picture graded with a known LUT strength (a Qwen 2.1 swap), "Raw" otherwise (a Krea 2 picture before its
 *  post, an old swap whose strength is not known) */
export const rawWordOf = (item: Pick<LbItem, "lut">): string => (typeof item.lut === "number" && lutText(item.lut) ? LB_COPY.noLut : LB_COPY.raw);

/** a LUT strength in words — "0.3", "0.25", "1" (two decimals at most, no trailing zeros); "" when not known. */
export function lutText(lut: number | null | undefined): string {
  return typeof lut === "number" && Number.isFinite(lut) && lut >= 0 ? String(Math.round(lut * 100) / 100) : "";
}

/** the keys hint with `l` (the item has a raw): "← → · i · c · esc" → "← → · i · c · l · esc". */
export const withLutKey = (keys: string): string => keys.replace(/ · esc$/, " · l · esc");

const fileNameOfUrl = (url: string): string => {
  const last = url.split("#")[0].split("?")[0].split("/").pop() ?? "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

/** What the lightbox shows for an item with a raw — `raw` on: the raw file (the stage, Download, the current row's
 *  thumb), its type with no size (the graded one's is not its own), the File row naming it; on or off: the Details "LUT"
 *  row before File. An item without a raw comes back as it is. Both URLs are the stored originals. */
export function lbShownOf(item: LbItem, raw: boolean): LbItem {
  if (!item.raw) return item;
  const url = raw ? item.raw : item.url;
  const lut: LbRow = { label: LB_COPY.lut, value: raw ? LB_COPY.lutOff(lutText(item.lut)) : LB_COPY.lutOn(lutText(item.lut)) };
  const rows = item.info.filter((r) => r.label !== LB_COPY.lut).map((r) => (raw && r.label === "File" ? { ...r, value: fileNameOfUrl(url) } : r));
  const at = rows.findIndex((r) => r.label === "File");
  const info = at >= 0 ? [...rows.slice(0, at), lut, ...rows.slice(at)] : [...rows, lut];
  if (!raw) return { ...item, info };
  const ext = (fileNameOfUrl(url).split(".").pop() ?? "").toUpperCase();
  return { ...item, url, display: null, light: null, thumb: url, info, file: { type: ext || item.file.type, bytes: null } };
}

/** What a picture's stage draws (pure) — ONE rule, for the stage and for the neighbours it loads ahead (a preload that
 *  asks for anything else is a download nobody uses):
 *  - `url`: the file on show — a reference's no-background copy until Original is asked for, the raw one while the Feed's
 *    Raw is on, else the item's original;
 *  - `display`: the item's screen-sized variant when it carries one (the Library's outfits): the stage draws that and
 *    never the original (Download keeps the original);
 *  - else `light` (LS1, 2026-12-14, the owner: "images take longer time to load when in lightbox"): the file's own
 *    screen-sized picture (thumb.ts displayUrl, the 1200 px WebP the Studio's stage already shows: ~0.1–0.3 MB where its
 *    original is 2–11 MB), drawn first, the original over it once loaded and decoded (StagePicture) — his 12-08 rule "a
 *    lighter picture first, then the full-size one" (OP12) on every page; a file not on our storage (a blob, another
 *    host) has none: its page's tile preview when it carries one, else nothing (the original alone);
 *  - `tile`: the page's tile preview (LbItem.light: in the browser's cache already) drawn at once UNDER `light` until it
 *    is decoded — never for the raw on show (that preview is the graded picture's) nor a reference.
 *  A video → null. */
export type StagePic = { url: string; display: string | null; light: string | null; tile: string | null };
export function stagePictureOf(item: LbItem, o: { feed: boolean; raw: boolean; original: boolean }): StagePic | null {
  if (item.video) return null;
  const view = item.reference ? { ...item, url: refStageOf(item, o.original).url, display: null, light: null } : o.feed && item.raw ? lbShownOf(item, o.raw) : item;
  const url = view.url;
  const display = view.display ?? null;
  if (display) return { url, display, light: null, tile: null };
  const preview = view.light && view.light !== url ? view.light : null;
  const screen = displayUrl(url);
  const light = screen !== url ? screen : preview;
  const tile = preview && preview !== light ? preview : null;
  return { url, display: null, light, tile };
}
/** the one URL of that the stage needs first (the display variant, else its screen-sized `light` picture) — what loading a
 *  neighbour ahead asks for; never a neighbour's original when it has either (LS1: every picture on our storage has one) */
export const stageRequestOf = (item: LbItem, o: { feed: boolean; raw: boolean; original: boolean }): string | null => {
  const p = stagePictureOf(item, o);
  return p ? (p.display ?? p.light ?? p.url) : null;
};
/** OP12: how long a step must rest before the stage starts its original (stepping fast never queues originals nobody
 *  looks at; a step away before then asks for nothing) */
export const ORIGINAL_REST_MS = 250;

/** The players' height in Side by side on the desktop: one player's height less the room the Swap button and the shared
 *  bar take (601 px for a 9:16 at 680), the same share for 3:4 and 16:9. ComparePair clamps the pair to its room. */
export const compareHeightOf = (ar: number): number => Math.round((mediaHeightOf(ar) * 601) / 680);

/** How long "Copied" shows. */
export const COPIED_MS = 1400;

/** The media's height by shape (9:16 → 680, 3:4 → 620, 16:9 → 500; a square sits with 3:4, any wider shape with 16:9).
 *  The stage clamps it to the space it has. */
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

/** OC1: the picture "Open in Carousel" hands over — a picture on our own storage (an output, a slide, her picture);
 *  null for a video, a Trending picture (a post's, or one copied over: Character swap first), a character's reference,
 *  or anything off our storage. Pure. */
export function carouselPhotoOf(item: LbItem, variant: LbVariant): string | null {
  if (variant === "trending" || item.video || item.post || item.reference) return null;
  return isOwnStorageUrl(item.url) && !isTrendingFile(item.url) ? item.url : null;
}

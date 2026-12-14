// The right side's sources and the bar's places (CSW2, 2026-12-01 — the Character swap handoff, README 2). PURE.
//
// The right side shows Output or a source: Trending · Saved · Library · Her photos (CA1, 2026-12-13: its own tabs References ·
// Templates · Candid photos — Templates is no longer a source of its own). Something from a source (or a tile
// of Your tries, or a file) gets into the bar by a drag or by + on its tile; it lands in the FIRST place of the bar that
// takes it. A place is what an engine's bar puts there (Character swap's picture, a plain model's pictures, a tool's
// input, the video swap's reel): it says, from the item's shape, whether it takes it as it is, as the picture its tile
// shows (a reel's cover frame, a carousel's slide), or refuses it with one sentence. The bar's code
// (components/studio/play/source/useBar.tsx) brings the item over to our storage as the place asked, then hands the
// place a StudioPic. Any bar block registers its place with `useBarPlace` — nothing else to wire.

import type { StudioKind, StudioPic } from "@/lib/studio/play";

// ── the switch ──
export type SourceKey = "output" | "trending" | "saved" | "library" | "her";
export const SOURCES: readonly { key: SourceKey; label: string }[] = [
  { key: "output", label: "Output" },
  { key: "trending", label: "Trending" },
  { key: "saved", label: "Saved" },
  { key: "library", label: "Library" },
  { key: "her", label: "Her photos" },
];
/** CA1: Her photos' tabs — her references (360° videos · Character sheet · Extras · Other pictures), her templates, her
 *  candid photos */
export type HerTab = "references" | "templates" | "candids";
export const HER_TABS: readonly { key: HerTab; label: string }[] = [
  { key: "references", label: "References" },
  { key: "templates", label: "Templates" },
  { key: "candids", label: "Candid photos" },
];
export const isHerTab = (v: unknown): v is HerTab => typeof v === "string" && HER_TABS.some((t) => t.key === v);
/** the source a click on an empty place opens when none was used yet */
export const FIRST_SOURCE: Exclude<SourceKey, "output"> = "trending";
export const isSourceKey = (v: unknown): v is SourceKey => typeof v === "string" && SOURCES.some((s) => s.key === v);
/** a kept source read back: a key of the switch; the old "templates" source (before CA1) → Her photos; else null */
export const sourceKeyOf = (v: unknown): SourceKey | null => (isSourceKey(v) ? v : v === "templates" ? "her" : null);

/** Trending's two kinds: it opens on Carousels in the Image Studio and on Reels in the Video Studio (then the last choice) */
export type TrendingKind = "reel" | "carousel";
export const defaultTrendingKind = (studio: StudioKind): TrendingKind => (studio === "video" ? "reel" : "carousel");

// ── what is put in the bar ──
/** a Trending (or Saved) reel or carousel slide: on the agency's storage, brought over when it lands */
export type TrendingDrop = {
  id: string;
  /** the slide (0-based; a reel: 0) */
  slide: number;
  kind: "image" | "video";
  handle: string;
  poster: string | null;
  seconds: number | null;
  /** a carousel's number of slides (the tag "Slide 1 of 7"); null = a reel, or not known */
  slides: number | null;
  /** SV2b: a saved picture's OWN stored file (saved_items.file — already on our storage): brought over as it is, never
   *  copied by position; absent = the slide is copied from the post, as before */
  file?: { url: string; kind: "image" | "video"; poster: string | null };
};
/** an item of a source: a picture or video already on our storage (her photos, templates, your tries, uploads), or a
 *  Trending / Saved reel or slide */
export type BarItem = { from: "pic"; pic: StudioPic } | { from: "trending"; t: TrendingDrop };
/** what an item is, for a place to decide: a picture, a reel (any video), a carousel (one of its slides) */
export type ItemShape = "picture" | "reel" | "carousel";
export function shapeOf(item: BarItem): ItemShape {
  if (item.from === "pic") return item.pic.kind === "video" ? "reel" : "picture";
  if (item.t.kind === "video") return "reel";
  return item.t.slides && item.t.slides > 1 ? "carousel" : "picture";
}

// ── a place in the bar ──
/** "as-is": the item itself (a reel stays a reel); "picture": the picture its tile shows (a reel's cover frame, a
 *  carousel's slide — a picture stays itself) */
export type Landing = "as-is" | "picture";
export type PlaceAnswer = { ok: true; as: Landing } | { ok: false; why: string };
export type BarPlace = {
  /** unique on the page */
  id: string;
  /** the bar's order: the lower first ("the first place that can take it") */
  order: number;
  accepts: (shape: ItemShape) => PlaceAnswer;
  /** the item, on our storage now, as the place asked; `at` = the aimed spot it was let go over (DG4: "place#spot"),
   *  null when it was not aimed */
  put: (pic: StudioPic, at?: string | null) => void;
  /** a reel landing as it is: longer than this goes in as its first seconds (a copy; the reel stays whole) */
  maxSeconds?: number;
  /** CSW8: only a drag let go over its tile lands here (the tile carries `data-bar-place` = its id) — one of her three in
   *  Character swap's bar; never "the first place that can take it" */
  aimed?: boolean;
  /** ST1: it takes several (a plain model's pictures) — Trending's "Put N in the bar" lands them all here, in order;
   *  a place without it takes the first one alone */
  many?: boolean;
  /** BK1: a place that takes several, but not without end (Character swap's pictures or reels): how many more it takes
   *  now, and why no more — Put N in the bar lands that many and says the rest stayed out */
  room?: () => { left: number; why: string };
  /** TR2: the place draws what is on its way (a waiting tile each, source/useBar useIncoming) — the bar's own
   *  "Bringing it over…" leaves it out */
  showsIncoming?: boolean;
  /** DG2: an item not aimed at any place lands here first when this says so (Describe & generate's references field
   *  takes the Library's pictures and hers; everything else goes to the first place as usual) */
  prefers?: (item: BarItem) => boolean;
};
export const TAKES: PlaceAnswer = { ok: true, as: "as-is" };
export const AS_PICTURE: PlaceAnswer = { ok: true, as: "picture" };
export const refuse = (why: string): PlaceAnswer => ({ ok: false, why });

/** the first place that takes the shape, else why the first one refuses it (no place: why there is none) */
export function firstPlace(places: readonly BarPlace[], shape: ItemShape): { place: BarPlace; as: Landing } | { place: null; why: string } {
  const sorted = places.filter((p) => !p.aimed).sort((a, b) => a.order - b.order);
  let why: string | null = null;
  for (const p of sorted) {
    const a = p.accepts(shape);
    if (a.ok) return { place: p, as: a.as };
    why ??= a.why;
  }
  return { place: null, why: why ?? "Nothing in this bar takes it." };
}

// ── the places the Studio's engines put there ──
/** Character swap's (and Describe & generate's) pictures place */
export const SWAP_PLACE = "swap-picture";
/** one picture (Character swap · picture, Cut-out, Depth map): a reel or a carousel gives the picture its tile shows */
export const pictureAccepts = (): ((shape: ItemShape) => PlaceAnswer) => (shape) => (shape === "picture" ? TAKES : AS_PICTURE);
/** SC-1L: a reference that is a picture or a video as it is (Seedance creative's References); a carousel gives its slide */
export const mediaAccepts = (): ((shape: ItemShape) => PlaceAnswer) => (shape) => (shape === "carousel" ? AS_PICTURE : TAKES);
/** one reel (Character swap · video, Keyframe): a picture is refused with `why` */
export const reelAccepts = (why: string): ((shape: ItemShape) => PlaceAnswer) => (shape) => (shape === "reel" ? TAKES : refuse(why));
export const SWAP_VIDEO_REFUSAL = "Character swap makes a video from a reel";
/** a plain model's pictures: as today's Add sheet — a reel goes in whole when the model takes a video, else its cover
 *  frame; a carousel's slide; nothing when the model takes no files */
export function modelAccepts(m: { name: string; any: boolean; video: boolean }): (shape: ItemShape) => PlaceAnswer {
  return (shape) => (!m.any ? refuse(`${m.name} takes no pictures: the prompt only.`) : shape === "reel" && m.video ? TAKES : shape === "picture" ? TAKES : AS_PICTURE);
}

// ── the words on what lands ──
const clock = (s: number) => {
  const m = Math.floor(s / 60);
  return `${m}:${(s - m * 60).toFixed(2).padStart(5, "0")}`;
};
/** the tag of a reel's frame: "Frame 0:04.00", or "Frame" when the time is not known */
export const frameTag = (at: number | null): string => (at === null || !Number.isFinite(at) ? "Frame" : `Frame ${clock(at)}`);
/** the tag of a carousel's slide: "Slide 1 of 7" (0-based in, 1-based out) */
export const slideTag = (slide: number, slides: number | null): string => (slides && slides > 1 ? `Slide ${slide + 1}/${slides}` : `Slide ${slide + 1}`);
/** a picture's tag shown on its place (a reel's frame, a carousel's slide), else null */
export const placeTag = (label: string): string | null => (/^(Frame|Slide)\b/.test(label) ? label : null);
/** a reel's length on its tile: "0:10" */
export const reelLength = (s: number | null): string | null => {
  if (!s || !Number.isFinite(s) || s <= 0) return null;
  const r = Math.round(s);
  return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`;
};

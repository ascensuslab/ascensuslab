// LB1 · the Studio's output in THE lightbox (the owner, 2026-12-02: "Lightbox is, every time we zoom on an image, we have
// Lightbox. Every time we wanna open a media fully, Lightbox"). Pure: the page hands each try's media here and gets the
// lightbox's items (components/lightbox/lightboxModel.ts LbItem) in the order ← → walks them. An item's key is its
// media's URL (what the stage's click hands up); its `url` is the ORIGINAL file (never a thumb — originals are sacred).
//   - a plain model try: the strip's plain tries' results, in strip order ("Try 4" · the model), each "Made from" what it
//     was sent once its run is read — a Trending picture or reel among them its original (SB2)
//   - a Character swap try: that try's step pictures in step order (To reproduce · Depth map · Room only · Swap), the
//     made ones "Made from" the picture to reproduce (SB2)
//   - a Character swap · video try: Keyframe · Depth map · Room only · Swap · Cut-out · the Video — the Video "Made from"
//     the reel and opened beside it (SB1: Side by side on open, the two going round together, as the stage shows them);
//     the swap's pictures made from the Keyframe, the Cut-out from the Swap (SB2)
//   - a Carousel try: her picture, then the made slides in plan order ("Her picture", "Slide 3/12 · Pro 2"), each slide
//     "Made from" her picture (SB2)
//   - a tool try: its result, "Made from" its picture
// SB2 (2026-12-03, the owner: "this should be in any new generation … it should have side-by-side view from that
// original content"): every made picture or video carries the content it was made from (LbSource.original), so the
// lightbox's Side by side (c) shows the two; only the video swap opens on the pair (what its page shows).

import { settingRowsOf, type SettingRow } from "@/lib/models/settingRows";
import type { LbItem, LbRow, LbSource } from "@/components/lightbox/lightboxModel";
import { isTrendingFile } from "@/lib/media";
import type { SwapTryView } from "@/lib/studio/characterSwap";
import type { VideoTryView } from "@/lib/characterSwap/video";
import type { CarouselRunView } from "@/lib/studio/carouselEngine";

/** a media's size as read in the browser (useMediaSize); undefined / null = not read */
export type OutSize = { w: number; h: number; seconds?: number | null } | null | undefined;

/** the file's type from its name ("PNG", "MP4"); a name without one → by kind */
export const fileTypeOf = (url: string, video: boolean): string =>
  (url.split("#")[0].split("?")[0].match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? "").toUpperCase() || (video ? "MP4" : "PNG");

/** "Made" in words: "2 Dec, 14:05" */
export const madeAt = (at: number): string => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** `made` = Lab made it (a try's result, a made step): LbItem.generated — Edit is offered (LE4) */
type Base = { url: string; video?: boolean; id: string; name: string; sub?: string; info?: LbRow[]; sources?: LbSource[]; ar?: number; made?: boolean };
/** an item before its size is read: the shape guessed by kind (a picture 3:4, a video 9:16) until outSized reads it */
function itemOf(b: Base): LbItem {
  const video = !!b.video;
  return {
    key: b.url,
    url: b.url,
    video,
    ar: b.ar ?? (video ? 9 / 16 : 3 / 4),
    ratio: "",
    id: b.id,
    name: b.name,
    ...(b.sub ? { sub: b.sub } : {}),
    seconds: 0,
    sources: b.sources ?? [],
    info: b.info ?? [],
    file: { type: fileTypeOf(b.url, video), bytes: null },
    link: null,
    thumb: b.url,
    ...(b.made ? { generated: true as const } : {}),
  };
}
/** one item per URL (the first kept), none without a file */
const once = (items: LbItem[]): LbItem[] => {
  const seen = new Set<string>();
  return items.filter((x) => !!x.url && !seen.has(x.url) && (seen.add(x.url), true));
};

/** the sizes read so far on the items: their shape, its words, a video's seconds */
export function outSized(items: readonly LbItem[], sizeOf: (url: string) => OutSize, ratioOf: (w: number, h: number) => string): LbItem[] {
  return items.map((x) => {
    const s = sizeOf(x.url);
    return s && s.w > 0 && s.h > 0 ? { ...x, ar: s.w / s.h, ratio: ratioOf(s.w, s.h), seconds: s.seconds ?? x.seconds } : x;
  });
}

// ── a plain model try ──
export type PlainTry = {
  no: number;
  url: string;
  /** PN1: one of a try's N pictures (GPT Image's N): its place, from 1, and the count ("Try 4 · 2/5") */
  part?: { k: number; of: number };
  video: boolean;
  /** the model's label ("Nano Banana 2") */
  model: string;
  at: number;
  template?: string | null;
  /** its prompt, when the page has read it (the try on show) */
  prompt?: string | null;
  /** GP1: the run's inputs as sent (its settings: quality, size, …), when the page has read them */
  inputs?: unknown;
  /** VX2: the rows an engine words itself (Dubbing + Lip-sync: voiceTryRows), in place of the inputs' rows */
  settings?: SettingRow[];
  /** the pictures it was sent with, when the page has read them (its run's stamp); `original` = the content it was made
   *  from (SB2: a Trending picture or reel among them); `recorded` = AO4d's original the run names that it was not sent
   *  (first, unnumbered: the pictures keep their numbers) */
  sources?: PlainSource[];
};
export type PlainSource = { url: string; video: boolean; label: string; from: string; original?: boolean; recorded?: true };

/** AO4d (2026-12-18, the owner: "i still cant see the compare video in ascensuslab"): the original a try's run names in
 *  its stamp (params.studio.source — a connector run's reel or picture, on our storage) — often not one of the pictures
 *  it sent (a HappyWan try sends her references, never the reel). null = none. Pure. */
export function recordedOriginalOf(studio: unknown): { url: string; video: boolean } | null {
  const src = studio && typeof studio === "object" && !Array.isArray(studio) ? (studio as { source?: unknown }).source : null;
  if (typeof src !== "string" || !/^https:\/\//.test(src)) return null;
  return { url: src, video: /\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(src) };
}
/** AO4d: a plain try's sources with the original its run recorded — that picture marked when it was sent, else the
 *  original first ("Original" · "The reel it was made from"), the only one marked; none recorded → as they were. Pure. */
export function withRecordedOriginal(sources: readonly PlainSource[], rec: { url: string; video: boolean } | null): PlainSource[] {
  if (!rec) return [...sources];
  const at = sources.findIndex((s) => s.url === rec.url);
  const plain = sources.map((s, i): PlainSource => {
    const { original: _o, ...rest } = s;
    void _o;
    return i === at ? { ...rest, original: true } : rest;
  });
  if (at >= 0) return plain;
  const meta = rec.video ? "The reel it was made from" : "The picture it was made from";
  return [{ url: rec.url, video: rec.video, label: "Original", from: meta, original: true, recorded: true }, ...plain];
}
/** SB2: which of a try's pictures is the content it was made from — of the output's kind (a video → a reel), a Trending
 *  one first (its origin, its file, where it came from), else the first that is not one of her own references; -1 =
 *  none (Side by side then takes the first of the output's kind, as before) */
export function originalIndexOf(pics: readonly { url: string; kind: "image" | "video"; from: string; her?: unknown; origin?: unknown }[], video: boolean): number {
  const ofKind = (p: (typeof pics)[number]) => (p.kind === "video") === video;
  const trending = pics.findIndex((p) => ofKind(p) && (!!p.origin || isTrendingFile(p.url) || /trending/i.test(p.from)));
  return trending >= 0 ? trending : pics.findIndex((p) => ofKind(p) && !p.her);
}

/** the strip's plain tries (made ones, in strip order) → "Try n" · the model; Model · Template · Made · Prompt */
export function plainTryItems(tries: readonly PlainTry[]): LbItem[] {
  return once(
    tries.map((t) => {
      // AO4d: the recorded original is unnumbered; the pictures sent keep 1, 2, … (their @img tags)
      let n = 0;
      return itemOf({
        url: t.url,
        video: t.video,
        made: true,
        id: `Try ${t.no}${t.part ? ` · ${t.part.k}/${t.part.of}` : ""}`,
        name: t.model,
        sub: `Try ${t.no}${t.part ? ` · ${t.part.k}/${t.part.of}` : ""}${t.template ? ` · ${t.template}` : ""}`,
        info: [
          { label: "Model", value: t.model },
          ...(t.settings ?? settingRowsOf(t.inputs)),
          ...(t.template ? [{ label: "Template", value: t.template }] : []),
          { label: "Made", value: madeAt(t.at) },
          ...(t.prompt?.trim() ? [{ label: "Prompt", value: t.prompt.trim() }] : []),
        ],
        sources: (t.sources ?? []).map((p) => ({ label: p.recorded ? p.label : `${++n} · ${p.label || p.from || "Picture"}`, meta: p.from, thumb: p.url, video: p.video, url: p.url, ...(p.original ? { original: true as const } : {}) })),
      });
    }),
  );
}

// ── a Character swap try, a video one, a carousel, a tool ──
/** a step with media: its name ("Depth map"), its line ("Depth Anything V2 · $0.002"); `original` = the file it was made
 *  from (SB2) — "Made from" it, Side by side shows the two; `from` = that row's words (default ORIGINAL_SOURCE's);
 *  `pair` = the stage shows it beside its original (SB1: the video swap's reel) — the lightbox opens the two side by
 *  side; `originalStill` = a picture of a video original for the Made from row's thumb (SB1b: the reel's Keyframe) */
export type OutStep = {
  name: string;
  line?: string;
  url: string | null;
  video?: boolean;
  original?: string | null;
  originalVideo?: boolean;
  from?: { label: string; meta: string };
  pair?: true;
  originalStill?: string | null;
  /** LE4: a step Lab made (Depth map, Room only, Swap, Generate, Cut-out, the Video) — not the picture to reproduce, a
   *  Keyframe or a picture sent */
  made?: boolean;
};

/** SB1: the original's "Made from" row (Side by side plays it: compareSourceOf) */
export const ORIGINAL_SOURCE = { label: "Original", meta: "The reel it was made from" } as const;
/** SB2: the other steps' Made from rows */
export const FROM_WORDS = {
  reproduce: { label: "Original", meta: "The picture it reproduces" },
  described: { label: "Original", meta: "The picture it was made from" },
  keyframe: { label: "Keyframe", meta: "The reel's frame it was made from" },
  swap: { label: "Swap", meta: "The picture it was cut from" },
  her: { label: "Her picture", meta: "The picture the slides are made from" },
} as const;
/** a try's steps with media → one item each, in step order: the step's name · "Try n · <engine>"; Step · Made with; a
 *  step with an original: Made from it (SB2), a pair when the stage shows the two (LbItem.pair: Side by side on open) */
export function stepItems(steps: readonly OutStep[], head: { no: number; engine: string; character?: string | null }): LbItem[] {
  const name = `Try ${head.no} · ${head.engine}`;
  return once(
    steps.flatMap((s) => {
      if (!s.url) return [];
      const item = itemOf({
        url: s.url,
        video: s.video,
        made: s.made,
        id: s.name,
        name,
        sub: `${s.name}${head.character ? ` · ${head.character}` : ""}`,
        info: [{ label: "Step", value: s.name }, ...(s.line ? [{ label: "Made with", value: s.line }] : []), ...(head.character ? [{ label: "Character", value: head.character }] : [])],
      });
      if (!s.original) return [item];
      const video = s.originalVideo ?? !!s.video;
      const still = video && s.originalStill ? { poster: s.originalStill } : {};
      const source: LbSource = { ...(s.from ?? ORIGINAL_SOURCE), thumb: s.original, video, url: s.original, ...still, original: true };
      return [{ ...item, sources: [source], ...(s.pair ? { pair: true as const } : {}) }];
    }),
  );
}

/** LT2: a Qwen 2.1 picture's two versions, as the Studio and its Lightbox name them */
export const LUT_WORDS = { with: "With LUT", without: "No LUT" } as const;

/** the pictures a swap's models were sent that are not step pictures of their own (her face, bust, body): after the
 *  steps, so the Meta prompt's "Looks at" and the Swap's "Sent with it" open in the same lightbox (MP1) */
const sentSteps = (sent: readonly string[], labels: readonly string[]): OutStep[] =>
  sent.flatMap((url, i) => (url && labels[i] ? [{ name: labels[i], line: "Sent with the swap", url }] : []));
const HER_SENT = ["", "Her face", "Her bust", "Her body"];

/** a Character swap try's step pictures in step order (the Meta prompt is words: left out), then her pictures sent; the
 *  made ones (Depth map, Room only, Swap — Describe & generate's Generate) "Made from" the picture to reproduce (SB2) */
export const swapSteps = (t: Pick<SwapTryView, "steps" | "sent" | "neonSaw" | "noLut"> & { kind?: SwapTryView["kind"] }): OutStep[] => {
  const place = t.steps.find((s) => s.key === "source")?.url ?? null;
  const from = t.kind === "describe" ? FROM_WORDS.described : FROM_WORDS.reproduce;
  const madeFrom = (s: { key: string }) => (s.key !== "source" && place ? { original: place, originalVideo: false, from } : {});
  // LT2: a Qwen 2.1 try's two pictures — the swap's (with the LUT), then the same one before the LUT, each its own item
  const lut = t.noLut ? LUT_WORDS : null;
  return [
    ...t.steps.flatMap((s) => {
      const step = { name: s.name, line: s.line, url: s.url, made: s.key !== "source", ...madeFrom(s) };
      if (!lut || s.key !== "swap" || !s.url) return [step];
      return [{ ...step, name: `${s.name} · ${lut.with}` }, { ...step, name: `${s.name} · ${lut.without}`, url: t.noLut ?? null }];
    }),
    ...sentSteps(t.sent, HER_SENT),
    ...sentSteps(t.neonSaw, ["The picture", "Her bust", "Her body"]),
  ];
};

/** a Character swap · video try: Keyframe, the swap's own pictures (Depth map, Room only), Swap, Cut-out, the Video —
 *  the Video beside the reel it was made from (SB1; an old try without its reel: alone), the Keyframe its still (SB1b);
 *  the swap's pictures "Made from" the Keyframe, the Cut-out from the Swap (SB2) */
export function videoSwapSteps(t: Pick<VideoTryView, "steps" | "inner" | "reel">): OutStep[] {
  const out: OutStep[] = [];
  const keyframe = t.steps.find((s) => s.key === "keyframe")?.url ?? null;
  const swap = t.steps.find((s) => s.key === "swap")?.url ?? null;
  const fromKeyframe = keyframe ? { original: keyframe, originalVideo: false, from: FROM_WORDS.keyframe } : {};
  for (const s of t.steps) {
    if (s.key === "swap") for (const x of t.inner.steps) if (x.key === "depth" || x.key === "room") out.push({ name: x.name, line: x.line, url: x.url, made: true, ...fromKeyframe });
    if (s.key === "video") out.push({ name: s.name, line: s.line, url: s.url, video: true, made: true, ...(t.reel ? { original: t.reel, originalVideo: true, pair: true as const } : {}), originalStill: keyframe });
    else if (s.key === "swap") out.push({ name: s.name, line: s.line, url: s.url, video: false, made: true, ...fromKeyframe });
    else if (s.key === "cutout") out.push({ name: s.name, line: s.line, url: s.url, video: false, made: true, ...(swap ? { original: swap, originalVideo: false, from: FROM_WORDS.swap } : {}) });
    else if (s.key !== "motion") out.push({ name: s.name, line: s.line, url: s.url, video: false });
  }
  return [...out, ...sentSteps(t.inner.sent, HER_SENT)];
}

/** a Carousel try: her picture, then the made slides in plan order ("Slide 3/12 · Pro 2"); 3:4. CM1: with the run's
 *  `models` (carouselRunOf), Made with names the slides' and the grid's own models and qualities. */
export function carouselItems(r: Pick<CarouselRunView, "photo" | "slides"> & { models?: CarouselRunView["models"] }, head: { no: number; engine: string; model: string; character?: string | null }): LbItem[] {
  const name = `Try ${head.no} · ${head.engine}`;
  const m = r.models ?? null;
  const slideWith = m ? `${m.slides}${m.slideQuality ? ` · ${m.slideQuality}` : ""} · 3:4` : `${head.model} · 1K · 3:4`;
  const gridWith = m ? `${m.grid} · a ${m.gridQuality ? `${m.gridQuality} ` : ""}grid, cut in four` : `${head.model} · a 4K grid, cut in four`;
  const her = r.photo
    ? [itemOf({ url: r.photo, id: "Her picture", name, sub: head.character ? `${head.character}'s picture` : "Her picture", info: [{ label: "Picture", value: "The one the slides are made from" }] })]
    : [];
  const slides = r.slides.flatMap((s) =>
    s.state === "made" && s.url
      ? [
          itemOf({
            url: s.url,
            made: true,
            id: `Slide ${s.i + 1}/${r.slides.length} · ${s.tag}`,
            name,
            ar: 3 / 4,
            sub: s.tag,
            info: [
              { label: "Position", value: s.tag },
              ...(s.sentence ? [{ label: "Sentence", value: s.sentence }] : []),
              { label: "Made with", value: s.grid ? gridWith : slideWith },
            ],
            // SB2: Made from her picture (Side by side shows the slide beside it)
            ...(r.photo ? { sources: [{ ...FROM_WORDS.her, thumb: r.photo, video: false, url: r.photo, original: true as const }] } : {}),
          }),
        ]
      : [],
  );
  return once([...her, ...slides]);
}

/** CB5a: a Carousel step's pictures (what a call was sent, a 4K grid, the cut), in the order shown ("Her face · Grid");
 *  `madeWith` = the step's model words; a picture's `made` = Lab made it (the 4K grid, its cut — LE4: Edit) */
export function carouselStepItems(pics: readonly { url: string; label: string; made?: boolean }[], head: { no: number; engine: string; step: string; madeWith?: string | null }): LbItem[] {
  const name = `Try ${head.no} · ${head.engine}`;
  return once(pics.map((p) => itemOf({ url: p.url, made: p.made, id: `${p.label} · ${head.step}`, name, sub: p.label, info: [{ label: "Step", value: head.step }, ...(head.madeWith ? [{ label: "Made with", value: head.madeWith }] : [])] })));
}

/** a tool try's result (a frame, a drawing, a cut-out, a depth map), "Made from" the picture or reel it was made from;
 *  `made` = a model made it (a cut-out, a depth map — LE4: Edit), not a frame or a drawing done in the browser */
export function toolItems(t: { no: number; tool: string; url: string | null; madeWith: string; from?: { url: string; video: boolean; label: string; meta: string } | null; made?: boolean }): LbItem[] {
  if (!t.url) return [];
  const from = t.from ? [{ label: t.from.label, meta: t.from.meta, thumb: t.from.url, video: t.from.video, url: t.from.url }] : [];
  return [itemOf({ url: t.url, made: t.made, id: `Try ${t.no}`, name: t.tool, sub: t.madeWith, info: [{ label: "Made with", value: t.madeWith }], sources: from })];
}

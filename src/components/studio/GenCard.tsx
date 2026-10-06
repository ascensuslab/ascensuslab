"use client";

// The generation card outside the Studio (tint-everywhere, 2026-09-29 — Daniel: "the card animation in
// studio should be the same as in the character tab and history tab — no need for the loading ticks, just
// those blobs"): one generations row (rowToJob) as a tile on the character page's "With Aria" row and in
// History › Videos (every pill), videos and swap images alike. The Studio card's states, none of its words:
//   working — the quiet tint (GenTint, card 5a) in the source's colours: a swap row's canvas photo
//     (imagePalette), a video row's clip (clipPalette), read once per card — the neutral stone tones
//     meanwhile and when unreadable; its stage off the row (genTintStage). No ticks, no stage words, no
//     clock, no badges. The shared rAF loop (cardTint onFrame) drives every working card on the page.
//   done — the media as the page showed it before (a video's still — VideoStill: its poster, hover plays it
//     (INSTANT, 2026-10-06; was LazyVideo's <video> first frame) — an image's preview).
//     A card seen working in this session brings it into focus out of the tint (0.9 s, the Studio's
//     reveal — a plain fade under reduced motion) and carries the green "new" dot (in its ▶ badge, else
//     alone top-left) until its first hover or click.
//   failed — the tint frozen and gone red, "failed" · the reason verbatim · "nothing charged" on a video
//     (a failed Wan job is never billed on the Atlas key; a swap's GPU time may have been — no money line).
// Rows already finished when the page loaded render plain (no tint, no fade) — the Studio's rule; failed
// rows from before get the red tile over the neutral tones. The page keeps its own box (className), click,
// title and chips (children); GenCard adds `st-gcard` and the state classes live · work · fail (stone.css).
// cap3-history (2026-09-29): a ×n swap row is the Studio's joined group on these pages too (BatchGroup
// GroupPieces): one GenCard per picture — `pic` = which graded image it shows (k), `seed` its tint's own
// drift ("<id>:k"), `style` its track in the piece; working, the n cards drift together in the same tint.
// A failed swap whose reason says it ran past the worker's 900 s gets "try a smaller batch" under it.
// Upscale (2026-09-30): an upscale row's tint reads its source video (params.upscale.sourceUrl); done, it
// carries a small "720p · 60fps" badge (top-left — under the ▶ on the character page, .st-ubadge).

import { useEffect, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import GenTint from "@/components/studio/GenTint";
import { swapTintStage } from "@/components/studio/SwapTile";
import { NEUTRAL_PALETTE, clipPalette, imagePalette, type TintStage } from "@/components/studio/cardTint";
import { clipOf, isActive, paletteOf, swapFailHint, swapOf, tintStageOf } from "@/components/studio/studioJobs";
import VideoStill from "@/components/ui/VideoStill";
import { TileFail } from "@/components/ui/unified";
import { isSwapJob, type Job } from "@/lib/jobs";
import { upscaleBadge, upscaleOf } from "@/components/studio/useUpscale";
import { thumbFallback, thumbUrl, type ThumbWidth } from "@/lib/thumb";

/** A card that finished here but whose media never reports in (a video that won't preload, e.g. iOS)
 *  comes into focus anyway after this long — the tint never drifts on over a finished card. */
const REVEAL_WAIT_MS = 10_000;

/** The card's tint stage (cardTint's table): a swap row's off its progress (swapTintStage — writing
 *  prompt 0 · warming up 1 · queued 2 · sampling 3), a video row's off its status (tintStageOf); a done
 *  row whose media is not drawn yet = 4 (loading). */
export const genTintStage = (j: Job): TintStage => (isSwapJob(j) ? swapTintStage(j) : tintStageOf(j));

/** Where the card's tint colours are read: a swap row's canvas photo (`still`), a video row's clip
 *  (its first frame); "" = nothing to read (old rows) → the neutral tones. */
export function tintSourceOf(j: Job): { src: string; still: boolean } {
  if (isSwapJob(j)) return { src: swapOf(j)?.canvasUrl ?? "", still: true };
  return { src: clipOf(j) || (upscaleOf(j)?.sourceUrl ?? ""), still: false };
}

/** The card's 4 tint colours: the Studio card's own (paletteOf — never on a database row), else read
 *  ONCE, the first time the card shows a live tint (`want`), off its source; the neutral stone tones
 *  until then and when unreadable. Kept once read (a Realtime update heard without params cannot
 *  take them away). */
function useTintPalette(j: Job, want: boolean): readonly string[] {
  const { src, still } = tintSourceOf(j);
  const ask = want ? src : "";
  const [read, setRead] = useState<string[] | null>(null);
  const have = read !== null;
  useEffect(() => {
    if (!ask || have) return;
    let alive = true;
    void (still ? imagePalette(ask) : clipPalette(ask)).then((palette) => {
      if (alive && palette) setRead(palette);
    });
    return () => {
      alive = false;
    };
  }, [ask, still, have]);
  return paletteOf(j) ?? read ?? NEUTRAL_PALETTE;
}

export default function GenCard({
  j,
  className,
  video,
  thumbWidth,
  play,
  title,
  pic = 0,
  seed,
  style,
  ariaLabel,
  onClick,
  onDoubleClick,
  onKeyDown,
  children,
}: {
  j: Job;
  /** the page's own tile classes ("st-tile st-cp-vid", "st-htile cur pk") — its box, radius, sizes */
  className: string;
  /** the media is a video (the page's own test — isVideoRow) */
  video: boolean;
  thumbWidth: ThumbWidth;
  /** the ▶ badge (hidden while the card works or when it failed): the text after ▶ ("0:09"; "" = the
   *  bare ▶) and the page's position class; null = none — the "new" dot then sits alone top-left */
  play: { text: string; className: string } | null;
  title?: string;
  /** a batch group's card: the graded image it shows (0-based; default the first) */
  pic?: number;
  /** the tint's drift seed (default the row's id; a group's card k: "<id>:k") */
  seed?: string;
  /** a group's card: its place in the piece (gridColumn) */
  style?: CSSProperties;
  ariaLabel?: string;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  onDoubleClick?: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLButtonElement>) => void;
  /** the page's other chips (cost, picked …), over the media — the page decides when they show */
  children?: ReactNode;
}) {
  const failed = j.status === "error";
  const active = isActive(j);
  const done = j.status === "done";
  const url = done ? j.images?.[pic] : undefined;
  const swap = isSwapJob(j);
  const up = upscaleOf(j);
  // `live`: this card saw the job working during this session — the tint, the reveal and the "new"
  // dot are for these only; a row already done at load renders plain
  const [live, setLive] = useState(active);
  if (active && !live) setLive(true);
  const [loaded, setLoaded] = useState(false);
  const [tintGone, setTintGone] = useState(false);
  const [seen, setSeen] = useState(false);
  const palette = useTintPalette(j, live);
  const revealing = live && done && (!url || loaded);
  const showTint = !tintGone && (failed || (live && (active || done)));
  const isNew = live && !!url && !seen;

  // the safety net: a finished card's media that never reports in still comes into focus
  useEffect(() => {
    if (!live || !url || loaded) return;
    const t = setTimeout(() => setLoaded(true), REVEAL_WAIT_MS);
    return () => clearTimeout(t);
  }, [live, url, loaded]);

  // hidden on a live card until it comes into focus (stone.css .st-gcard.live>.st-gmedia)
  const media = `st-gmedia${revealing ? " reveal" : ""}`;
  return (
    <button
      type="button"
      className={`${className} st-gcard${live ? " live" : ""}${active ? " work" : ""}${failed ? " fail" : ""}`}
      data-id={j.dbId ?? j.id}
      title={title}
      style={style}
      aria-label={ariaLabel}
      onClick={(e) => {
        if (url) setSeen(true);
        onClick(e);
      }}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
      onMouseEnter={url ? () => setSeen(true) : undefined}
    >
      {url &&
        (video ? (
          <VideoStill src={url} thumbWidth={thumbWidth} className={media} onReady={() => setLoaded(true)} />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            className={media}
            src={thumbUrl(url, thumbWidth)}
            alt=""
            loading={live ? undefined : "lazy"}
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={(e) => {
              // a failed preview falls back to the original once; the original failing ends the wait
              if (/\/cdn-cgi\/image\//.test(e.currentTarget.src)) thumbFallback(e);
              else setLoaded(true);
            }}
          />
        ))}
      {showTint && (
        <GenTint
          palette={palette}
          stage={genTintStage(j)}
          failed={failed}
          leaving={revealing}
          seed={seed ?? j.id}
          onGone={() => setTintGone(true)}
        />
      )}
      {failed && (
        <TileFail
          word="failed"
          reason={j.error || (swap ? "the image could not be made" : "the video could not be made")}
          hint={swap ? swapFailHint(j.error) : undefined}
          money={swap ? undefined : "nothing charged"}
        />
      )}
      {play && !active && !failed && (
        <span className={`st-badge num ${play.className}`}>
          {isNew && <i className="st-vnew" />}▶{play.text ? ` ${play.text}` : ""}
        </span>
      )}
      {isNew && !play && <i className="st-vnew solo" aria-hidden />}
      {up && !active && !failed && <span className="st-badge num st-ubadge">{upscaleBadge(up)}</span>}
      {children}
    </button>
  );
}

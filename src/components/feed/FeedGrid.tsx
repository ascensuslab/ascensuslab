"use client";

// The Feed's grid (slice U1, 2026-10-12 — Hairline README §1 "Grid — rows / squares" + "Tile"; Feed.dc.html's markup).
// Flush: 2 px gaps, a 2 px page edge, 2 px tile corners, --m-tile behind, real aspect ratios.
//   - rows (default): `display:flex; flex-wrap:wrap; gap:2px`; each tile `flex: <ar> 1 <ar × H>px; aspect-ratio: <ar>`,
//     H from the size level; a trailing filler (`flex: 100000 1 0; height:0`) keeps the last row from stretching.
//   - squares: `repeat(N, minmax(0,1fr))`, the media at `object-position: 50% 22%`.
//   - a finished tile: the length bottom-right (11 px 600 white, the text shadow, tabular), click → the lightbox; it plays
//     muted on hover (INSTANT's VideoStill — a still at rest, never the mp4 until hovered); a running one: its source
//     blurred (blur 12 · saturate .6 · brightness .7, scaled 1.35), not clickable; a failed one: grey and dark +
//     "Failed" bottom-left, not clickable. The open item: `outline: 2px solid var(--m-ink); outline-offset: -2px`.
//   - a running swap (Qwen 2.1 — PG1, 2026-10-19): a 2 px bar along the bottom edge filling by the worker's percent
//     (progressView.progressOf; the shimmer while the prompt is written), no text — the tooltip carries the words
//     ("Qwen 2.1 · sampling 42 of 80 · stage 2 of 3"). Wan's running tiles: no bar (no real number).
//   - sections (By run / By day): the heading "Run fde5" (600) + its facts (--m-mute), padding 16 14 8.
// Pure markup from its props (the page holds the state); scripts/feed-ui-golden.mts renders it.

import { useState } from "react";
import VideoStill from "@/components/ui/VideoStill";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { isSwapJob } from "@/lib/jobs";
import { progressLine, progressOf } from "@/lib/progressView";
import { modelNameOf } from "@/components/feed/jobsView";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import {
  ROW_FILLER,
  ROW_H,
  ROW_H_PHONE,
  SQUARE_N,
  SQUARE_N_PHONE,
  fmtClock,
  tileFlex,
  type FeedItem,
  type FeedSection,
  type FeedShape,
} from "@/components/feed/feedItems";

/** The tile's words (Feed.dc.html). */
export const TILE_COPY = { failed: "Failed", open: "Open" } as const;

function Media({ src, video, playing, onDuration }: { src: string; video: boolean; playing: boolean; onDuration?: (s: number) => void }) {
  if (video) return <VideoStill src={src} playing={playing} onDuration={onDuration} className="fd-media" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(src, 400)} alt="" className="fd-media" loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />;
}

export function FeedTile({ it, shape, h, open, onOpen }: { it: FeedItem; shape: FeedShape; h: number; open: boolean; onOpen?: (key: string) => void }) {
  const [hover, setHover] = useState(false);
  // an old row carries no length: the file's own, once the hover video (or a poster-less probe) reads it
  const [metaLen, setMetaLen] = useState(0);
  const done = it.status === "done" && !!it.url;
  const seconds = it.seconds || metaLen;
  const src = done ? it.url : it.still;
  const square = shape === "square";
  // a running swap: the worker's real number (a Wan tile has none: no bar)
  const live = it.status === "running" && isSwapJob(it.job) ? progressOf(it.job) : null;
  const liveWords = live ? progressLine(modelNameOf(it.job) || "Qwen 2.1", { ...live, elapsed: "" }) : undefined;
  return (
    <div
      className={`fd-tile ${it.status}${open ? " open" : ""}`}
      title={liveWords}
      style={{ ...(square ? {} : { flex: tileFlex(it.ar, h) }), aspectRatio: square ? "1 / 1" : it.ar.toFixed(4) }}
      data-key={it.key}
      data-id={it.id}
      data-status={it.status}
      role={done ? "button" : undefined}
      tabIndex={done ? 0 : undefined}
      aria-label={done ? `${TILE_COPY.open} ${it.id}` : undefined}
      onClick={done ? () => onOpen?.(it.key) : undefined}
      onKeyDown={
        done
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpen?.(it.key);
              }
            }
          : undefined
      }
      onMouseEnter={done && it.video ? () => setHover(true) : undefined}
      onMouseLeave={done && it.video ? () => setHover(false) : undefined}
    >
      {src && <Media src={src} video={done ? it.video : /\.(mp4|webm|mov)(\?|#|$)/i.test(src)} playing={done && hover} onDuration={done ? setMetaLen : undefined} />}
      {live && <ProgressBar pct={live.pct} sweep={live.sweep} media label={liveWords} />}
      {it.status === "failed" && <span className="fd-fail">{TILE_COPY.failed}</span>}
      {done && it.video && seconds > 0 && <span className="fd-dur">{fmtClock(seconds)}</span>}
    </div>
  );
}

export type FeedGridProps = {
  sections: readonly FeedSection[];
  shape: FeedShape;
  /** 0–4 */
  size: number;
  phone?: boolean;
  /** the item open in the lightbox (its outline) */
  openKey?: string | null;
  onOpen?: (key: string) => void;
};

export default function FeedGrid({ sections, shape, size, phone = false, openKey = null, onOpen }: FeedGridProps) {
  const z = Math.max(0, Math.min(4, Math.round(size)));
  const h = (phone ? ROW_H_PHONE : ROW_H)[z];
  const n = (phone ? SQUARE_N_PHONE : SQUARE_N)[z];
  const square = shape === "square";
  return (
    <>
      {sections.map((s) => (
        <section key={s.key} className="fd-sec" data-section={s.key}>
          {s.title && (
            <div className="fd-head">
              <span className="t">{s.title}</span>
              {s.facts && <span className="f">{s.facts}</span>}
            </div>
          )}
          <div className={`fd-grid ${square ? "square" : "rows"}`} style={square ? { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` } : undefined}>
            {s.items.map((it) => (
              <FeedTile key={it.key} it={it} shape={shape} h={h} open={it.key === openKey} onOpen={onOpen} />
            ))}
            {!square && <div className="fd-filler" style={{ flex: ROW_FILLER, height: 0 }} />}
          </div>
        </section>
      ))}
    </>
  );
}

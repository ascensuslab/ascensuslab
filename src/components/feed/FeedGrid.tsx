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
//   - Select mode (AR5, 2026-10-24 — Trending's tile parts, trending.css): a finished output wears the 20 × 20 checkbox at
//     left 7, top 7 (the phone 24 × 24 at 6, 6) and, selected, the 2 px ink ring; a click toggles its ROW (every output of
//     the row lights up — feedItems toggleRow) instead of opening the lightbox (hover play still works); a running output
//     drops to .45 and cannot be picked until it settles.
//   - Press and hold (HS1, 2026-10-25 — src/lib/ui/useHold.ts): 450 ms held still on an output the page could pick calls
//     `onHold` (the Feed: Select mode on, that row picked); in Select mode a hold is the tile's click (a toggle — Saved ›
//     Trash, always selecting, picks so). Not pickable (a running output): no hold. The click after a hold is swallowed.
//   - The hover box (VT2, 2026-10-25 — Daniel's change A: "when hovering on content … on the top left a box appears only
//     on hover exactly as it does when u wanna select, and then when clicking that box … other containers also show that
//     box"): outside Select mode, on a pointer that hovers (never the phone), an output the page could pick wears Select
//     mode's own checkbox (the same .tr-chk at 7, 7 — `hov`: it fades in over 120 ms on hover / keyboard focus, the tile
//     otherwise unchanged); a click on the BOX calls `onHold` (the page enters Select mode with that row picked — every
//     pickable tile then shows its box); a click on the picture still opens the lightbox. Keyboard: Space on a focused
//     tile picks it the same way, Enter opens. The Select button is gone (no button anywhere — the box and the hold).
//   - Paint (SP1, 2026-10-25 — useHold.ts usePaint / paintAction; Daniel: "there is still no hold down mouse button to keep
//     selecting"): a mouse press on an output the page could pick that moves past 8 px sets it as its hold would (in Select
//     mode its toggle; outside it `onHold` — the mode on with its row) and every pickable output the pointer then enters
//     takes the same value through `onPaint(key, value)` (its row in or out — never toggled back, each tile once); the
//     release ends it, its click swallowed. Touch: unchanged. The grid finds the tile under the pointer by its data-key.
//   - a queued card (FQ1, 2026-10-25 — feed/queuedRuns.ts: a run with no row yet): the run's input picture blurred as a
//     running tile's and dimmed (.45) — none: the output's glyph (the Playground tile's) on the ground; its foot line
//     (`Queued` · "Who is who · Gemini 3.8 Flash" — the full words in the tooltip too) over the sweep bar; paused: `Waiting
//     for your review · Open` (→ History's run), no sweep. Never clickable, never pickable; no price. Its React key is
//     the run's (`rk`) — the real card takes it over when the run's row lands.
// LG1 (2026-10-28 — opus5-changes/2026-10-28-feed-lag/BRIEF.md §C; Daniel: "when videos are generating the site is very
// slow"): FeedTile and FeedGrid are memoized. A tile renders again only when one of its props holds something else
// (sameTileProps: every prop by identity — the handlers, `paint` — and the item by what it holds: feedItemsOf rebuilds
// every item on each change, so `it` is compared field by field: its job by identity — mergeRows keeps an unchanged
// card the same object — else by its fields; a list / a small object, names · run · queued, by its entries). So a
// Realtime event or a poll that changed one row re-renders that row's tiles only; a no-op read re-renders nothing
// (mergeRows answers the same array). The pages hand the grid stable handlers (FeedNext: useCallback over a ref of the
// items); a page that does not (Saved's outputs, the Trash) renders as before.
// Pure markup from its props (the page holds the state); scripts/feed-ui-golden.mts renders it.

import { memo, useState } from "react";
import { holdAction, paintAction, usePaint, useHold, type Paint } from "@/lib/ui/useHold";
import VideoStill from "@/components/ui/VideoStill";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { isSwapJob } from "@/lib/jobs";
import { progressLine, progressOf } from "@/lib/progressView";
import { modelNameOf } from "@/components/feed/jobsView";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { TYPE_ICON } from "@/components/playground/catalogView";
import { QUEUED_COPY } from "@/components/feed/queuedRuns";
import {
  ROW_FILLER,
  ROW_H,
  ROW_H_PHONE,
  SQUARE_N,
  SQUARE_N_PHONE,
  fmtClock,
  rowIdOf,
  selectableItem,
  tileFlex,
  type FeedItem,
  type FeedSection,
  type FeedShape,
} from "@/components/feed/feedItems";

/** The tile's words (Feed.dc.html; AR5: Select / Unselect in Select mode). */
export const TILE_COPY = { failed: "Failed", open: "Open", select: "Select", unselect: "Unselect" } as const;

function Media({ src, video, playing, onDuration }: { src: string; video: boolean; playing: boolean; onDuration?: (s: number) => void }) {
  if (video) return <VideoStill src={src} playing={playing} onDuration={onDuration} className="fd-media" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(src, 400)} alt="" className="fd-media" loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />;
}

const TICK = "M5 12.5l4.5 4.5L19 7.5";

export type FeedTileProps = {
  it: FeedItem;
  shape: FeedShape;
  h: number;
  open: boolean;
  onOpen?: (key: string) => void;
  /** AR5: Select mode — `selected` = its row is in the set; a click toggles through onToggle */
  select?: boolean;
  selected?: boolean;
  onToggle?: (key: string) => void;
  /** HS1: a hold outside Select mode (the page enters it with this output's row; false = not taken) */
  onHold?: (key: string) => boolean | void;
  /** what Select mode may pick (the Feed: a finished output; Saved › Trash: any) */
  canPick?: (it: FeedItem) => boolean;
  /** VT2: outside Select mode the hover box shows on a pickable output (desktop; its click = onHold) */
  hoverBox?: boolean;
  /** SP1: the grid's paint (FeedGrid's usePaint — null: a drag does nothing) */
  paint?: Paint | null;
};

/** LG1: one value of two items holds the same — the same value, or a list / a small object with the same entries */
function sameEntry(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
/** LG1: two items draw the same tile — the same fields, each holding the same (sameEntry; the job by identity first) */
export function sameItem(a: FeedItem, b: FeedItem): boolean {
  if (a === b) return true;
  const ka = Object.keys(a) as (keyof FeedItem)[];
  return ka.length === Object.keys(b).length && ka.every((k) => sameEntry(a[k], b[k]));
}
/** LG1: FeedTile's memo — every prop by identity, the item by what it holds (see the header) */
export function sameTileProps(a: FeedTileProps, b: FeedTileProps): boolean {
  const ka = Object.keys(a) as (keyof FeedTileProps)[];
  return ka.length === Object.keys(b).length && ka.every((k) => (k === "it" ? sameItem(a.it, b.it) : Object.is(a[k], b[k])));
}

export const FeedTile = memo(function FeedTile({ it, shape, h, open, onOpen, select = false, selected = false, onToggle, onHold, canPick = selectableItem, hoverBox = false, paint = null }: FeedTileProps) {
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
  // FQ1: a queued card (a run with no row yet)
  const q = it.queued ?? null;
  // Select mode (AR5): a finished output is picked instead of opened; anything else waits (.45)
  const pickable = select && canPick(it);
  const on = pickable && selected;
  const act = pickable ? () => onToggle?.(it.key) : done && !select ? () => onOpen?.(it.key) : null;
  // HS1: a hold — in Select mode the toggle (= a click); outside it the page's onHold, on an output it could pick
  const holds = holdAction({ select, may: canPick(it), enter: !!onHold });
  const held = holds === "toggle" ? () => onToggle?.(it.key) : holds === "enter" ? () => onHold?.(it.key) : null;
  // SP1: a mouse drag from here paints — this output first (its hold's own action), then every output entered
  const value = paintAction({ select, may: canPick(it), enter: !!onHold, picked: on });
  const hold = useHold(held, {
    paint:
      paint && held && value !== null
        ? (p) => {
            if (held() === false) return false;
            paint.start(it.key, value, p);
          }
        : null,
  });
  // VT2: the hover box — outside Select mode, on an output the page could pick
  const box = hoverBox && !select && !!onHold && canPick(it);
  const enter = box ? () => onHold?.(it.key) : null;
  return (
    <div
      className={`fd-tile ${it.status}${q ? ` queued${src ? "" : " bare"}` : ""}${open && !select ? " open" : ""}${select && !pickable ? " off" : ""}${on ? " on" : ""}`}
      title={liveWords ?? (q ? (q.paused ? `${q.line} · ${QUEUED_COPY.open}` : q.line) : undefined)}
      style={{ ...(square ? {} : { flex: tileFlex(it.ar, h) }), aspectRatio: square ? "1 / 1" : it.ar.toFixed(4) }}
      data-key={it.key}
      data-id={it.id}
      data-status={it.status}
      data-queued={q ? (q.paused ? "paused" : "1") : undefined}
      role={act ? "button" : undefined}
      tabIndex={act ? 0 : undefined}
      aria-label={pickable ? (on ? `${TILE_COPY.unselect} ${it.id}` : `${TILE_COPY.select} ${it.id}`) : done && !select ? `${TILE_COPY.open} ${it.id}` : undefined}
      aria-pressed={pickable ? on : undefined}
      aria-disabled={select && !pickable ? true : undefined}
      onClick={
        act
          ? (e) => {
              // VT2: the box picks (Select mode on with this row); the picture opens
              if (enter && (e.target as Element).closest?.("[data-pickbox]")) enter();
              else act();
            }
          : undefined
      }
      onKeyDown={
        act
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                // VT2: Space on a focused output picks it (Enter opens)
                if (e.key === " " && enter) enter();
                else act();
              }
            }
          : undefined
      }
      onMouseEnter={done && it.video ? () => setHover(true) : undefined}
      onMouseLeave={done && it.video ? () => setHover(false) : undefined}
      {...hold}
    >
      {src && <Media src={src} video={done ? it.video : /\.(mp4|webm|mov)(\?|#|$)/i.test(src)} playing={done && hover} onDuration={done ? setMetaLen : undefined} />}
      {q && !src && (
        <span className="fd-qglyph" aria-hidden="true">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round">
            <path d={TYPE_ICON[it.video ? "Video" : "Image"]} />
          </svg>
        </span>
      )}
      {live && <ProgressBar pct={live.pct} sweep={live.sweep} media label={liveWords} />}
      {q && !q.paused && <ProgressBar pct={null} sweep media={!!src} label={q.line} />}
      {q && (
        <span className="fd-qline" data-qline>
          <span className="t">{q.line}</span>
          {q.paused && (
            <>
              <span aria-hidden="true">·</span>
              <a href={q.href} className="fd-qopen" onClick={(e) => e.stopPropagation()}>
                {QUEUED_COPY.open}
              </a>
            </>
          )}
        </span>
      )}
      {it.status === "failed" && <span className="fd-fail">{TILE_COPY.failed}</span>}
      {done && it.video && seconds > 0 && <span className="fd-dur">{fmtClock(seconds)}</span>}
      {box && <span className="tr-chk hov" aria-hidden="true" data-pickbox title={TILE_COPY.select} />}
      {pickable && (
        <span className={`tr-chk${on ? " on" : ""}`} aria-hidden="true">
          {on && (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={TICK} />
            </svg>
          )}
        </span>
      )}
      {on && <span className="tr-ring" aria-hidden="true" />}
    </div>
  );
}, sameTileProps);

export type FeedGridProps = {
  sections: readonly FeedSection[];
  shape: FeedShape;
  /** 0–4 */
  size: number;
  phone?: boolean;
  /** the item open in the lightbox (its outline) */
  openKey?: string | null;
  onOpen?: (key: string) => void;
  /** AR5: Select mode — `selectedRows` = the rows in the set (feedItems rowIdOf); a click toggles through onToggle */
  select?: boolean;
  selectedRows?: ReadonlySet<string>;
  onToggle?: (key: string) => void;
  /** HS1: a hold outside Select mode (FeedTile's onHold) */
  onHold?: (key: string) => boolean | void;
  /** what Select mode may pick (default: a finished output) */
  canPick?: (it: FeedItem) => boolean;
  /** SP1: a paint sets an output it enters — its row in (true) or out (false); absent = nothing paints */
  onPaint?: (key: string, value: boolean) => void;
};

/** SP1: the output under the pointer (its data-key) */
const tileKeyOf = (el: Element): string | null => el.closest(".fd-tile[data-key]")?.getAttribute("data-key") ?? null;

function FeedGrid({ sections, shape, size, phone = false, openKey = null, onOpen, select = false, selectedRows, onToggle, onHold, canPick, onPaint }: FeedGridProps) {
  // VT2: the hover box on the desktop only (the phone enters Select mode by the hold)
  const hoverBox = !phone && !!onHold;
  // SP1: the paint — over this grid's outputs the page may pick
  const pickOf = canPick ?? selectableItem;
  const byKey = new Map(sections.flatMap((s) => s.items).map((it) => [it.key, it] as const));
  const paint = usePaint(onPaint, (key) => {
    const it = byKey.get(key);
    return !!it && pickOf(it);
  }, tileKeyOf);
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
          <div className={`fd-grid ${square ? "square" : "rows"}${phone ? " phone" : ""}${select ? " sel" : ""}`} style={square ? { gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` } : undefined}>
            {s.items.map((it) => (
              <FeedTile
                key={it.rk ?? it.key}
                it={it}
                shape={shape}
                h={h}
                open={it.key === openKey}
                onOpen={onOpen}
                select={select}
                selected={!!selectedRows?.has(rowIdOf(it))}
                onToggle={onToggle}
                onHold={onHold}
                canPick={canPick}
                hoverBox={hoverBox}
                paint={paint}
              />
            ))}
            {!square && <div className="fd-filler" style={{ flex: ROW_FILLER, height: 0 }} />}
          </div>
        </section>
      ))}
    </>
  );
}

/** LG1: the grid renders again only when a prop is another one (the page's memos and stable handlers — see the header) */
export default memo(FeedGrid);

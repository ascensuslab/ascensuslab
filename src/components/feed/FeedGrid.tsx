"use client";

// The Feed's grid. Flush: 2 px gaps, a 2 px page edge, 2 px tile corners, --m-tile behind, real aspect ratios.
//   - rows (default): `display:flex; flex-wrap:wrap; gap:2px`; each tile `flex: <ar> 1 <ar × H>px; aspect-ratio: <ar>`,
//     H from the size level; a trailing filler (`flex: 100000 1 0; height:0`) keeps the last row from stretching.
//   - squares: `repeat(N, minmax(0,1fr))`, the media at `object-position: 50% 22%`.
//   - a finished tile: the length bottom-right, click → the lightbox; it plays muted on hover (VideoStill — a still at
//     rest, never the mp4 until hovered); a running one: its source blurred, not clickable; a failed one: grey and dark +
//     "Failed" bottom-left, not clickable. The open item: `outline: 2px solid var(--m-ink); outline-offset: -2px`.
//   - a running swap (Qwen 2.1): a 2 px bar along the bottom edge filling by the worker's percent (progressView.progressOf;
//     the shimmer while the prompt is written), the words in the tooltip. Wan's running tiles: no bar (no real number).
//   - sections (By run / By day): the heading "Run fde5" + its facts.
//   - FT1 (2026-11-29): a finished output that carries `by` (team mode) wears Saved's "who · when" tag bottom-left
//     (TileTag, .tr-sv without the bookmark), on the length's line when both fit, else just above it; hidden on a tile
//     too narrow for the day (feed.css, a container query on the tile).
//   - Select mode (Trending's tile parts, trending.css): a pickable output wears the checkbox and, selected, the 2 px ink
//     ring; a click toggles its ROW (feedItems toggleRow) instead of opening the lightbox; a running output drops to .45
//     and cannot be picked until it settles.
//   - Press and hold (src/lib/ui/useHold.ts): 450 ms held still on a pickable output calls `onHold` (the Feed: Select mode
//     on, that row picked); in Select mode a hold is the tile's click. The click after a hold is swallowed.
//   - The hover box: outside Select mode, on a pointer that hovers (never the phone), a pickable output wears the
//     checkbox (fading in on hover / keyboard focus); a click on the BOX calls `onHold`; a click on the picture still opens
//     the lightbox. Keyboard: Space picks, Enter opens.
//   - Paint (useHold.ts usePaint / paintAction): a mouse press on a pickable output that moves past 8 px sets it as its
//     hold would and every pickable output the pointer then enters takes the same value through `onPaint(key, value)`
//     (never toggled back, each tile once); the release ends it, its click swallowed. Touch: no paint. The grid finds
//     the tile under the pointer by its data-key.
//   - SD1 (2026-12-14): `onDragStart` (Saved alone, never the phone) makes a pickable output draggable onto a folder — the
//     page decides what the drag carries. A drag or a paint: useHold.ts dragAction (a selected output's picture drags, its
//     checkbox paints, an unselected one paints before 450 ms and drags after). Absent = the tile as it was.
//   - SV1 (2026-12-03): a finished output saved in any Saved folder wears the saved tag top-right (TileTag, .tr-sv with
//     the filled bookmark — the first folder's path, +N; the tooltip every path: `savedIn`); on the desktop outside
//     Select mode an unsaved one shows the quick Save button there on hover (bookmark outline), and the saved tag is a
//     button: either calls `onQuickSave(key, its rect)` (the page opens the folder picker there) — the press never
//     opens the lightbox, picks, holds or paints. The phone: the tag alone (its Select mode saves).
//   - SL5 (2026-12-16): a page may give the tag's words itself (`savedTag` — Saved: who saved it, never where) and its
//     press (`onSavedTag(key, the tag)` — Saved: the popup of where it is saved; the phone too, outside Select mode).
//   - UN1 (2026-12-17): `onUnsave(key)` — a saved tile's one-click Unsave (desktop, outside Select mode): the white
//     square with the bookmark-minus in the top-right corner on hover / keyboard focus, the saved tag stepping left to
//     make room (feed.css .fd-unsave). All generations: out of every folder (components/saved/unsave.tsx); Saved: its
//     Remove (`unsaveWords` = the page's words). The press never opens, picks, holds or paints. The phone: the Lightbox's.
//   - OC3 (2026-12-08): a Clean outfit's try wears « Kept » (a green dot) or « Not kept » (muted) bottom-right once its run
//     is done (lib/outfitClean/keptTag.ts; the page reads it — feed/useCleanKept.ts); the tooltip says what it means.
//   - a queued card (feed/queuedRuns.ts: a run with no row yet): the run's input picture blurred and dimmed (.45) — none:
//     the output's glyph; its foot line (`Queued` · "Who is who · Gemini 3.8 Flash") over the sweep bar (a paused run draws
//     no card). Never clickable, never pickable; no price. Its React key is the run's (`rk`) —
//     the real card takes it over when the run's row lands.
// FeedTile and FeedGrid are memoized. A tile renders again only when one of its props holds something else
// (sameTileProps: every prop by identity, and the item by what it holds — feedItemsOf rebuilds every item on each change,
// so `it` is compared field by field: its job by identity — mergeRows keeps an unchanged card the same object — else by
// its fields). So a Realtime event that changed one row re-renders that row's tiles only. The pages should hand the grid
// stable handlers (FeedNext: useCallback over a ref of the items).
// Pure markup from its props (the page holds the state); scripts/feed-ui-golden.mts renders it.

import { memo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { loadAhead } from "@/lib/ui/loadAhead";
import { dragAction, dragPressOf, holdAction, holdOnDragTile, paintAction, usePaint, useHold, type DragPress, type HoldPointer, type Paint } from "@/lib/ui/useHold";
import VideoStill from "@/components/ui/VideoStill";
import TileTag, { type TileTagValue } from "@/components/ui/TileTag";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { isSwapJob } from "@/lib/jobs";
import { progressLine, progressOf } from "@/lib/progressView";
import { modelNameOf } from "@/components/feed/jobsView";
import { thumbFallback } from "@/lib/thumb";
import { TYPE_ICON } from "@/components/playground/catalogView";
import { Glyph } from "@/components/saved/SavePicker";
import { CtMark, type CtTileMark } from "@/components/ctExport/CtMark";
import { NoteTag } from "@/components/saved/SavedNote";
import type { SavedNote } from "@/lib/saved/note";
import { SAVED_MARK_COPY, savedTagOf, type SavedIn } from "@/components/feed/useSavedMarks";
import { UNSAVE_COPY, UnsaveMark } from "@/components/saved/unsave";
import { KEPT_TAG_COPY, type KeptTag } from "@/lib/outfitClean/keptTag";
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
  tilePreviewOf,
  type FeedItem,
  type FeedSection,
  type FeedShape,
} from "@/components/feed/feedItems";

/** The tile's words (Select / Unselect in Select mode). */
export const TILE_COPY = { failed: "Failed", open: "Open", select: "Select", unselect: "Unselect" } as const;

function Media({ src, video, playing, onDuration }: { src: string; video: boolean; playing: boolean; onDuration?: (s: number) => void }) {
  if (video) return <VideoStill src={src} playing={playing} onDuration={onDuration} className="fd-media" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={loadAhead} src={tilePreviewOf(src)} alt="" className="fd-media" loading="lazy" decoding="async" draggable={false} onError={thumbFallback} />;
}

const TICK = "M5 12.5l4.5 4.5L19 7.5";

export type FeedTileProps = {
  it: FeedItem;
  shape: FeedShape;
  h: number;
  open: boolean;
  onOpen?: (key: string) => void;
  /** Select mode — `selected` = its row is in the set; a click toggles through onToggle */
  select?: boolean;
  selected?: boolean;
  onToggle?: (key: string) => void;
  /** a hold outside Select mode (the page enters it with this output's row; false = not taken) */
  onHold?: (key: string) => boolean | void;
  /** what Select mode may pick (the Feed: a finished output; Saved › Trash: any) */
  canPick?: (it: FeedItem) => boolean;
  /** outside Select mode the hover box shows on a pickable output (desktop; its click = onHold) */
  hoverBox?: boolean;
  /** the grid's paint (FeedGrid's usePaint — null: a drag does nothing) */
  paint?: Paint | null;
  /** SD1: Saved's drag onto a folder (desktop; a stable handler — the memo) */
  onDragStart?: (key: string, e: DragEvent<HTMLDivElement>) => void;
  /** SV1: the paths of the Saved folders holding its row (absent = not saved; compared by its entries) */
  savedIn?: readonly string[];
  /** SV1: the quick Save (desktop, outside Select mode) — the page opens the folder picker at `at` */
  onQuickSave?: (key: string, at: DOMRect) => void;
  /** SL5: the saved tag's words, given by the page (Saved: who saved it — compared by its fields); absent = `savedIn`'s */
  savedTag?: TileTagValue | null;
  /** SL5: the page's own press of that tag (outside Select mode; the phone too) — `el` = the tag */
  onSavedTag?: (key: string, el: HTMLElement) => void;
  /** SN1: the note its save carries (Saved; compared by its fields) */
  note?: SavedNote | null;
  /** UN1: a saved tile's one-click Unsave (desktop, outside Select mode; a stable handler) */
  onUnsave?: (key: string) => void;
  /** UN1: the Unsave mark's words (Saved: its Remove's); absent = Unsave (every folder). Compared by identity: stable */
  unsaveWords?: { label: string; tip: string };
  /** CT2a / CT3: the Content Tracker's mark (the Ascensus mark: in it / on its way / failed; a press opens its details);
   *  absent = none */
  ct?: CtTileMark;
  /** OC3: a Clean outfit's try — the one the system kept, or the other; absent = none */
  keep?: KeptTag;
  /** SH1: drawn faded — a character page's sheet build shown again by "Show sheet builds" (lib/sheetBuilds.ts) */
  dim?: boolean;
  /** SL2: the media wrapped by the page that hosts the grid (the Studio's Saved: a drag into its bar, +); absent = as it
   *  is. A stable function (the memo compares it by identity) */
  wrapMedia?: (it: FeedItem, media: ReactNode, select: boolean) => ReactNode;
};

/** OC3: the Kept / Not kept tag's words (TileTag's value: no day) */
const keptTagOf = (k: KeptTag) => ({ name: KEPT_TAG_COPY[k].label, date: "", tip: KEPT_TAG_COPY[k].tip });
const KEPT_DOT = <span className="fd-kdot" aria-hidden="true" />;

/** one value of two items holds the same — the same value, or a list / a small object with the same entries */
function sameEntry(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}
/** two items draw the same tile — the same fields, each holding the same (sameEntry; the job by identity first) */
export function sameItem(a: FeedItem, b: FeedItem): boolean {
  if (a === b) return true;
  const ka = Object.keys(a) as (keyof FeedItem)[];
  return ka.length === Object.keys(b).length && ka.every((k) => sameEntry(a[k], b[k]));
}
/** FeedTile's memo — every prop by identity, the item by what it holds (see the header) */
export function sameTileProps(a: FeedTileProps, b: FeedTileProps): boolean {
  const ka = Object.keys(a) as (keyof FeedTileProps)[];
  return ka.length === Object.keys(b).length && ka.every((k) => (k === "it" ? sameItem(a.it, b.it) : k === "savedIn" || k === "savedTag" || k === "note" ? sameEntry(a[k], b[k]) : Object.is(a[k], b[k])));
}

export const FeedTile = memo(function FeedTile({ it, shape, h, open, onOpen, select = false, selected = false, onToggle, onHold, canPick = selectableItem, hoverBox = false, paint = null, onDragStart, savedIn, onQuickSave, savedTag, onSavedTag, note, onUnsave, unsaveWords, ct, keep, dim = false, wrapMedia }: FeedTileProps) {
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
  // a queued card (a run with no row yet)
  const q = it.queued ?? null;
  // Select mode: a pickable output is picked instead of opened; anything else waits (.45)
  const pickable = select && canPick(it);
  const on = pickable && selected;
  const act = pickable ? () => onToggle?.(it.key) : done && !select ? () => onOpen?.(it.key) : null;
  // a hold — in Select mode the toggle (= a click); outside it the page's onHold, on an output it could pick
  const holds = holdAction({ select, may: canPick(it), enter: !!onHold });
  const held = holds === "toggle" ? () => onToggle?.(it.key) : holds === "enter" ? () => onHold?.(it.key) : null;
  // a mouse drag from here paints — this output first (its hold's own action), then every output entered
  const value = paintAction({ select, may: canPick(it), enter: !!onHold, picked: on });
  const startPaint =
    paint && held && value !== null
      ? (p: HoldPointer) => {
          if (held() === false) return false;
          paint.start(it.key, value, p);
        }
      : null;
  // SD1: Saved's draggable output — the mouse press on it, for dragAction
  const drags = !!onDragStart && canPick(it);
  const press = useRef<DragPress | null>(null);
  const hold = useHold(held && drags && select ? () => holdOnDragTile(press.current, held) : held, {
    paint: startPaint && drags ? (p) => (dragAction(press.current, performance.now()) === "drag" ? false : startPaint(p)) : startPaint,
  });
  // the hover box — outside Select mode, on an output the page could pick
  const box = hoverBox && !select && !!onHold && canPick(it);
  const enter = box ? () => onHold?.(it.key) : null;
  // SV1: the saved tag / the quick Save — a finished output on a row the database knows
  const saved = done && !!savedIn?.length ? savedIn : null;
  const quick = done && !select && !!onQuickSave && !!it.job.dbId ? (e: { currentTarget: HTMLElement }) => onQuickSave(it.key, e.currentTarget.getBoundingClientRect()) : undefined;
  // SL5: the page's words and press win (Saved: who saved it; the press shows where)
  const ownTag = done && savedTag ? savedTag : null;
  const tag = ownTag ?? (saved ? savedTagOf(saved, !!quick) : null);
  const tagPress = ownTag ? (!select && onSavedTag ? (e: { currentTarget: HTMLElement }) => onSavedTag(it.key, e.currentTarget) : undefined) : quick;
  // UN1: the one-click Unsave on a saved tile (outside Select mode, on a row the database knows)
  const unsave = tag && done && !select && !!onUnsave && !!it.job.dbId ? () => onUnsave(it.key) : undefined;
  return (
    <div
      className={`fd-tile ${it.status}${q ? ` queued${src ? "" : " bare"}` : ""}${open && !select ? " open" : ""}${select && !pickable ? " off" : ""}${on ? " on" : ""}${dim ? " dim" : ""}`}
      title={liveWords ?? q?.line}
      style={{ ...(square ? {} : { flex: tileFlex(it.ar, h) }), aspectRatio: square ? "1 / 1" : it.ar.toFixed(4) }}
      data-key={it.key}
      data-id={it.id}
      data-status={it.status}
      data-queued={q ? "1" : undefined}
      role={act ? "button" : undefined}
      tabIndex={act ? 0 : undefined}
      aria-label={pickable ? (on ? `${TILE_COPY.unselect} ${it.id}` : `${TILE_COPY.select} ${it.id}`) : done && !select ? `${TILE_COPY.open} ${it.id}` : undefined}
      aria-pressed={pickable ? on : undefined}
      aria-disabled={select && !pickable ? true : undefined}
      onClick={
        act
          ? (e) => {
              // the box picks (Select mode on with this row); the picture opens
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
                // Space on a focused output picks it (Enter opens)
                if (e.key === " " && enter) enter();
                else act();
              }
            }
          : undefined
      }
      onMouseEnter={done && it.video ? () => setHover(true) : undefined}
      onMouseLeave={done && it.video ? () => setHover(false) : undefined}
      draggable={drags ? true : undefined}
      onPointerDownCapture={drags ? (e) => void (press.current = startPaint ? dragPressOf(e, on, performance.now()) : null) : undefined}
      onDragStart={
        drags
          ? (e) => {
              // a paint, not a drag onto a folder (Trending's tile: the clock is read here, not the event's)
              if (dragAction(press.current, performance.now()) === "paint") e.preventDefault();
              else onDragStart?.(it.key, e);
            }
          : undefined
      }
      {...hold}
    >
      {src && (wrapMedia && done ? wrapMedia(it, <Media src={src} video={it.video} playing={hover} onDuration={setMetaLen} />, select) : <Media src={src} video={done ? it.video : /\.(mp4|webm|mov)(\?|#|$)/i.test(src)} playing={done && hover} onDuration={done ? setMetaLen : undefined} />)}
      {q && !src && (
        <span className="fd-qglyph" aria-hidden="true">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round">
            <path d={TYPE_ICON[it.video ? "Video" : "Image"]} />
          </svg>
        </span>
      )}
      {live && <ProgressBar pct={live.pct} sweep={live.sweep} media label={liveWords} />}
      {q && <ProgressBar pct={null} sweep media={!!src} label={q.line} />}
      {q && (
        <span className="fd-qline" data-qline>
          <span className="t">{q.line}</span>
        </span>
      )}
      {it.status === "failed" && <span className="fd-fail">{TILE_COPY.failed}</span>}
      {done && it.video && seconds > 0 && <span className="fd-dur">{fmtClock(seconds)}</span>}
      {done && it.by && <TileTag tag={it.by} className={`tr-sv fd-by${it.video && seconds > 0 ? " d" : ""}${keep ? " k" : ""}`} />}
      {done && keep && <TileTag tag={keptTagOf(keep)} className={`tr-sv fd-kept ${keep}${it.video && seconds > 0 ? " d" : ""}`} icon={KEPT_DOT} />}
      {unsave && <UnsaveMark className="fd-unsave" onPress={unsave} label={unsaveWords?.label ?? UNSAVE_COPY.unsave} tip={unsaveWords?.tip ?? UNSAVE_COPY.tip} />}
      {tag && <TileTag tag={tag} className="tr-sv fd-svd" icon={Glyph.bookmark(10, true)} onPress={tagPress} />}
      {done && note && <NoteTag note={note} />}
      {!tag && quick && (
        <button
          type="button"
          className="fd-qsave"
          title={SAVED_MARK_COPY.save}
          aria-label={SAVED_MARK_COPY.save}
          data-quick-save
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            quick(e);
          }}
        >
          {Glyph.bookmark(13)}
        </button>
      )}
      {done && ct && <CtMark mark={ct} />}
      {box && <span className="tr-chk hov" aria-hidden="true" data-pickbox title={TILE_COPY.select} />}
      {pickable && (
        <span className={`tr-chk${on ? " on" : ""}`} aria-hidden="true" data-selbox={drags ? "" : undefined}>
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
  /** Select mode — `selectedRows` = the rows in the set (feedItems rowIdOf); a click toggles through onToggle */
  select?: boolean;
  selectedRows?: ReadonlySet<string>;
  onToggle?: (key: string) => void;
  /** a hold outside Select mode (FeedTile's onHold) */
  onHold?: (key: string) => boolean | void;
  /** what Select mode may pick (default: a finished output) */
  canPick?: (it: FeedItem) => boolean;
  /** a paint sets an output it enters — its row in (true) or out (false); absent = nothing paints */
  onPaint?: (key: string, value: boolean) => void;
  /** SD1: Saved's drag of an output onto a folder (desktop; stable); absent = no output can be dragged */
  onDragStart?: FeedTileProps["onDragStart"];
  /** SV1: row id → the paths of the Saved folders holding it (the saved tag) */
  savedIn?: SavedIn;
  /** SV1: the quick Save (desktop only — the phone's Select mode saves) */
  onQuickSave?: (key: string, at: DOMRect) => void;
  /** SL5: row id → the saved tag's words, given by the page (FeedTile's savedTag) */
  savedTags?: ReadonlyMap<string, TileTagValue>;
  /** SN1: row id → the note its save carries (Saved) */
  notes?: ReadonlyMap<string, SavedNote>;
  /** SL5: the page's press of that tag (desktop and phone; a stable handler) */
  onSavedTag?: FeedTileProps["onSavedTag"];
  /** UN1: a saved tile's one-click Unsave (desktop only — the phone's is the Lightbox's; a stable handler) */
  onUnsave?: FeedTileProps["onUnsave"];
  /** UN1: the Unsave mark's words (FeedTile's unsaveWords; stable) */
  unsaveWords?: FeedTileProps["unsaveWords"];
  /** CT2a / CT3: item key → the Content Tracker's mark (components/ctExport; the page computes it from useCtStatus) */
  ctMarks?: ReadonlyMap<string, CtTileMark>;
  /** OC3: row id → a Clean outfit try's tag (feed/useCleanKept.ts) */
  keptTags?: ReadonlyMap<string, KeptTag>;
  /** SL2: each finished output's media wrapped by the host (FeedTile's wrapMedia) */
  wrapMedia?: FeedTileProps["wrapMedia"];
};

/** the output under the pointer (its data-key) */
const tileKeyOf = (el: Element): string | null => el.closest(".fd-tile[data-key]")?.getAttribute("data-key") ?? null;

function FeedGrid({ sections, shape, size, phone = false, openKey = null, onOpen, select = false, selectedRows, onToggle, onHold, canPick, onPaint, onDragStart, savedIn, onQuickSave, savedTags, notes, onSavedTag, onUnsave, unsaveWords, ctMarks, keptTags, wrapMedia }: FeedGridProps) {
  // the hover box on the desktop only (the phone enters Select mode by the hold)
  const hoverBox = !phone && !!onHold;
  // the paint — over this grid's outputs the page may pick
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
                onDragStart={phone ? undefined : onDragStart}
                savedIn={savedIn?.get(rowIdOf(it))}
                onQuickSave={phone ? undefined : onQuickSave}
                savedTag={savedTags?.get(rowIdOf(it))}
                note={notes?.get(rowIdOf(it))}
                onSavedTag={onSavedTag}
                onUnsave={phone ? undefined : onUnsave}
                unsaveWords={unsaveWords}
                ct={ctMarks?.get(it.key)}
                keep={keptTags?.get(rowIdOf(it))}
                wrapMedia={wrapMedia}
              />
            ))}
            {!square && <div className="fd-filler" style={{ flex: ROW_FILLER, height: 0 }} />}
          </div>
        </section>
      ))}
    </>
  );
}

/** the grid renders again only when a prop is another one (the page's memos and stable handlers — see the header) */
export default memo(FeedGrid);

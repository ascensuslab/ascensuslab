"use client";

// Trending's tiles. The grid: `repeat({n}, minmax(0,1fr))`, gap 2, padding 2 — 6 columns by default, − / + step
// 9 · 8 · 7 · 6 · 5 · 4; the squares switch crops to 1:1 at 50% 22%. The phone: 2 across.
// A tile = the media (a <button>, 9:16, carousels 3:4) and the info under it. On the media: the region code and, right
// of it, a small tag with who added the trend and the day (not in the library), the
// duration or a carousel's `1/{N}`, OUR character's chip, the network glyph, Done or Queued — "Done for {character}" /
// "Queued in run {run}, for {character}". Under it (Trending): the handle, `↗ Open original · {host}`, the caption. The
// library: no chip; the caption on two lines, then the date, the done check, ↗ Open original and ↓ Download original.
// Hover (desktop): the reel plays in place over the still with a 2 px progress line, at the app's ONE volume
// (src/lib/ui/volume.ts). A muted play is always allowed; an unmuted one only after a gesture on the page — when the
// browser refuses, the clip plays muted, quietly; the speaker glyph before the duration says which while the app is not
// muted. Only the hovered tile plays. The clip is VideoStill's hover video (its `onAudible` / `onProgress`, driven by
// this tile's hover through `playing` — the overlays never stop it). The still never probes the mp4 when the agency
// gives a poster.
// The hover box: outside Select mode, on a pointer that hovers, a tile the view could pick wears Select mode's checkbox
// — its click enters the mode with the tile picked (`onHold`); the picture still opens the lightbox; Space on a focused
// tile picks it, Enter opens.
// Select mode: a checkbox top-left, the region code moved right; a selected tile wears `inset 0 0 0 2px var(--m-ink)`;
// a click toggles the reel instead of opening the lightbox (hover play still works); carousels drop to opacity .45 and
// cannot be selected — unless the page hands the tile `canPick` (a profile's library picks its posts:
// recreateModel.libraryPick).
// Press and hold (src/lib/ui/useHold.ts): 450 ms held still on the media of a tile Select could pick calls `onHold` (the
// page enters Select mode with it picked; no onHold = a view without the mode — Highlights, Profiles); in Select mode a
// hold is the media's click (a toggle). The click after a hold is swallowed.
// Paint (useHold.ts usePaint / paintAction): a mouse press on the media of a pickable tile that moves past 8 px sets it
// as its hold would and every pickable tile's media the pointer then enters takes the same value through
// `onPaint(id, value)` (never toggled back, each tile once); the release ends it, its click swallowed. Touch: unchanged.
// On Saved the cell is draggable (onto a folder). Which a mouse press is, a drag or a paint: useHold.ts dragAction (SD1) —
// a selected tile's picture drags the whole selection, its checkbox paints, an unselected tile paints before the hold's
// 450 ms and drags alone after it; a paint's browser drag is refused at its start.
// On Saved (team mode) a white tag bottom-left, after the network glyph: a bookmark, who saved it into the folder and the
// day — apart from the top tag (who added the trend to the app).
// Saved: a reel in one of the user's Saved folders wears a small white bookmark under the duration (tooltip "Saved" /
// "Saved in 2 folders").
// UN1 (2026-12-17, Bartolic: "one click to unsave … anywhere"): with `onUnsave`, on hover that bookmark becomes the
// one-click Unsave (the white square with the bookmark-minus, outside Select mode, desktop) — Trending / the Hub: out of
// every folder; Saved: its Remove (`unsaveWords`). The press never opens, picks, holds, paints or drags.
// Strips (the Trending tab's Carousels): a carousel is shown whole — one strip per carousel, the strip's own grid of the
// page's column count, stretched to the longest carousel shown so each stays on one line): slide 1 is the usual tile (its tags, chip, marks and the line under it), then
// every other slide as a bare tile with its `{n}/{N}`; a slide opens the lightbox at itself (key `<id>#<n>`, 0-based).
// The phone: one strip scrolls sideways.
// The OFM tile preview (`?tile=ofm`, 2026-12-05 — Adam: "like OFM Pro's"; `ofm` on the grid): everything on the 9:16 media,
// no line under it. Top-left: a calendar + "1 day ago" (the network's posting date, else the day it was added; the region
// code after it), our character's chip, Done / Queued. Top-right: Mute (the app's one volume), Download original, Open
// original — real buttons, siblings of the media's <button> (never inside it) — then the select box. Bottom-right, stacked:
// views, likes, comments. Bottom-left: "↗ 661x" (the CRM's multiplier), then the network glyph
// + "@handle", then "♫ Sound: … · 0:05" when known. Hover play, the hover box, Select, hold, paint and Saved's drag as above.
// The mix preview (`?tile=mix`, MX1 2026-12-05 — Adam: EN1's tile with OF1's numbers; `mix` on the grid): EN1's tile as it
// is (region + who added it top-left, the length top-right, the network glyph bottom-left, the @handle and Open original
// under the media) without the small numbers line under it; OF1's stacked views / likes / comments bottom-right (above
// Done / Queued), and OF1's "↗ 661x" top-left under the region row, our character's chip
// under it. Hover play, the hover box, Select, hold, paint, Saved's drag and the lightbox as EN1.
// MX1b (2026-12-05, validated by Adam): the mix tile is the DEFAULT on Trending, a profile's Reels / Posts and Saved (the
// pages pass `mix` unless `?tile=ofm`; the Studio's right side keeps EN1's). OG1's use badge (✦ n, the page's button over
// the media's box) never covers a number: under the mix column (trending.css), under the OFM actions top-right.

import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import VideoStill from "@/components/ui/VideoStill";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
// SP-W5 14: the width the Trending view's answer names the first tiles' files at (lib/tileStill.ts tileStillOf)
import { TILE_THUMB_WIDTH } from "@/lib/tileStill";
import TileTag from "@/components/ui/TileTag";
import { UNSAVE_COPY, UnsaveMark } from "@/components/saved/unsave";
import { tipAttrs } from "@/components/ui/HoverTips";
import { STRIP_MARKS } from "@/components/shell/dest";
import { dragAction, dragPressOf, holdAction, holdOnDragTile, paintAction, usePaint, useHold, type DragPress, type HoldPointer, type Paint } from "@/lib/ui/useHold";
import { audibleOf, toggleVolumeMuted, useAppVolume } from "@/lib/ui/volume";
import { ageShort, agoOf, dayOf, PLATFORM_PATH, regionTag, SPEAKER_PATH, TR_COPY, type Platform, type ReelTile, type TrSort } from "@/components/trending/trendingModel";

export function PlatformGlyph({ platform, size = 15, sw = 2 }: { platform: Platform; size?: number; sw?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PLATFORM_PATH[platform]} />
    </svg>
  );
}

const TICK = "M5 12.5l4.5 4.5L19 7.5";
export const OPEN_PATH = "M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6";
export const DOWN_PATH = "M12 4v11 M7 10l5 5 5-5 M5 20h14";

const BOOKMARK_PATH = "M6.5 3.5h11v17l-5.5-4-5.5 4z";
/** the engagement line's glyphs: play (views), heart (likes), bubble (comments) */
const PLAY_PATH = "M7 4.5v15l12.5-7.5z";
const HEART_PATH = "M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z";
const BUBBLE_PATH = "M4.5 18.5l1.2-3.6A7.5 7.5 0 1 1 9 18.1z";

/** the tile's engagement line: play views · heart likes · bubble comments, each only when known (ReelTile.stats) */
function StatLine({ s, phone }: { s: NonNullable<ReelTile["stats"]>; phone: boolean }) {
  const one = (d: string, v: string | null, k: string) =>
    v === null ? null : (
      <span className="s" data-stat={k}>
        <Svg d={d} size={phone ? 12 : 11} sw={2.1} />
        {v}
      </span>
    );
  return (
    <span className="st" title={s.tip} aria-label={s.tip}>
      {one(PLAY_PATH, s.views, "views")}
      {one(HEART_PATH, s.likes, "likes")}
      {one(BUBBLE_PATH, s.comments, "comments")}
    </span>
  );
}

/** the OFM tile's glyphs: calendar (posted), trend arrow (the multiplier), at (the handle), note (the sound) */
const CAL_PATH = "M4.5 6.5h15v13h-15z M4.5 10.5h15 M8.5 4v4 M15.5 4v4";
const TREND_PATH = "M4 17l6-6 4 4 6-7 M14.5 8H20v5.5";
/** TU1: the same arrow upside down (↘ — a multiplier below 1) */
const TREND_DOWN_PATH = "M4 7l6 6 4-4 6 7 M14.5 16H20v-5.5";
const NOTE_PATH = "M9 18V6l10-2v12 M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z M19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z";

/** the OFM / mix previews' switch for a grid: the page's Sort and its clock */
export type OfmView = { sort?: TrSort; now: number };

function Svg({ d, size, sw, cls }: { d: string; size: number; sw: number; cls?: string }) {
  return (
    <svg className={cls} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

export type TileProps = {
  t: ReelTile;
  id: string;
  media: { kind: "video" | "image"; url: string; poster_url: string | null } | null;
  square: boolean;
  phone: boolean;
  open: boolean;
  library: boolean;
  /** Select mode is on — `selected` = this reel is in the set; `onToggle` replaces `onOpen` */
  select?: boolean;
  selected?: boolean;
  /** `slide` = the carousel slide on show on the tile (CB-NAV; 0 / absent = the first) */
  onOpen?: (id: string, slide?: number) => void;
  onToggle?: (id: string) => void;
  /** a hold outside Select mode (the page enters it with this tile; false = not taken) */
  onHold?: (id: string) => boolean | void;
  onDownload?: (id: string) => void;
  /** the Saved tab's drag onto a folder (desktop) */
  onDragStart?: (id: string, e: React.DragEvent<HTMLDivElement>) => void;
  /** whether Select mode may pick this tile (default: anything but a carousel) */
  canPick?: boolean;
  /** the grid's paint (TrendingReels' usePaint — null: a drag does nothing) */
  paint?: Paint | null;
  /** ST1: the media wrapped by the page that hosts the grid (the Studio: a drag into its bar, +); absent = as it is */
  wrapMedia?: WrapMedia;
  /** SL5: the saved tag's press (Saved: the popup of where it is saved; outside Select mode) — `el` = the tag; absent =
   *  the tag is words only. A stable handler (the memo) */
  onSavedTag?: (id: string, el: HTMLElement) => void;
  /** UN1: a saved tile's one-click Unsave (desktop, outside Select mode) — a stable handler (the memo) */
  onUnsave?: (id: string) => void;
  /** UN1: the Unsave mark's words (Saved: its Remove's — every tile there is saved, so each wears it); absent = Unsave,
   *  on a saved tile only. Stable */
  unsaveWords?: { label: string; tip: string };
  /** the OFM tile preview (`?tile=ofm`); absent = the tile as it is */
  ofm?: OfmView | null;
  /** the mix tile (the default since MX1b; the pages pass it unless `?tile=ofm`): EN1's tile, OF1's numbers and ↗ on the media; ignored under `ofm` */
  mix?: OfmView | null;
  /** TH-AC1: a line on top of the library's under-line (All content: the profile chip) */
  under?: ReactNode;
  /** CB-NAV: a whole carousel's slides (all of them, in order) — the tile flips through them in place: ‹ › on hover, a
   *  sideways trackpad swipe over it; its `n/N` follows. Absent / one slide = the tile as it is */
  pics?: readonly TileProps["media"][];
};
/** ST1: a tile's media (its <button>) wrapped by the host, by the tile's id */
export type WrapMedia = (id: string, media: ReactNode) => ReactNode;
function MediaWrap({ wrap, id, children }: { wrap?: WrapMedia; id: string; children: ReactNode }) {
  return <>{wrap ? wrap(id, children) : children}</>;
}

/** OP3: two tiles' props draw the same tile — every prop by identity, except:
 *  · the clock the page ticks each minute: the mix tile draws nothing from it (only that it is the mix tile), the OFM
 *    preview only its two age strings;
 *  · `wrapMedia`, a render function whose identity follows everything it draws for ANY tile — the page's row (`t` and
 *    the rest) changes when what it draws for THIS tile changes (TrendingPage's `og` signature), and a tile that renders
 *    always gets the current function. */
export function sameTile(a: TileProps, b: TileProps): boolean {
  for (const k of Object.keys({ ...a, ...b }) as (keyof TileProps)[]) {
    if (k === "mix" || k === "ofm" || k === "wrapMedia" || a[k] === b[k]) continue;
    return false;
  }
  if (!a.mix !== !b.mix) return false;
  if (a.ofm === b.ofm) return true;
  if (!a.ofm || !b.ofm) return false;
  const posted = a.t.ofm.posted;
  return a.ofm.sort === b.ofm.sort && agoOf(posted, a.ofm.now) === agoOf(posted, b.ofm.now) && ageShort(posted, a.ofm.now) === ageShort(posted, b.ofm.now);
}

/** CB-NAV: a sideways swipe of this many px (trackpad wheel deltaX, summed) flips one slide */
const SWIPE_PX = 30;
/** CB-NAV: a swipe ends after this long without a wheel event (its inertia keeps firing — one swipe = one slide) */
const SWIPE_END_MS = 180;

type SlideNav = { n: number; at: number; go: (d: -1 | 1) => void; wheelRef: (el: HTMLDivElement | null) => void };

/** CB-NAV: the slide a carousel tile shows (0-based; `n` = its slides, 0 = not a carousel to flip) and the sideways
 *  swipe over the tile. The wheel listener is the element's own, not passive: a sideways swipe is taken (no browser
 *  back-swipe), an up / down one is left alone so the page still scrolls */
function useSlideNav(n: number): SlideNav {
  const [at, setAt] = useState(0);
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const shown = n ? Math.min(at, n - 1) : 0;
  const go = (d: -1 | 1) => setAt((a) => Math.max(0, Math.min(n - 1, a + d)));
  useEffect(() => {
    if (!el || n < 2) return;
    let acc = 0;
    let locked = false;
    let end: ReturnType<typeof setTimeout> | null = null;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      if (end) clearTimeout(end);
      end = setTimeout(() => {
        acc = 0;
        locked = false;
      }, SWIPE_END_MS);
      if (locked) return;
      acc += e.deltaX;
      if (Math.abs(acc) < SWIPE_PX) return;
      const d = acc > 0 ? 1 : -1;
      setAt((a) => Math.max(0, Math.min(n - 1, a + d)));
      acc = 0;
      locked = true;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (end) clearTimeout(end);
    };
  }, [el, n]);
  return { n, at: shown, go, wheelRef: setEl };
}

/** CB-NAV: warm the browser's cache with the next slide's still, so a flip shows it at once */
function preloadSlide(m: TileProps["media"] | undefined) {
  if (!m?.url) return;
  const src = m.kind === "image" ? thumbUrl(m.url, 400) : m.poster_url;
  if (src) new Image().src = src;
}

/** CB-NAV: ‹ › over a carousel tile (hover, desktop), each hidden at its end. Inside the tile's <button>, so spans that
 *  keep their press and click to themselves (never the tile's open, hold or paint) */
function SlideArrows({ nav }: { nav: SlideNav }) {
  const arrow = (d: -1 | 1) => (
    <span
      className={`tr-nav ${d < 0 ? "l" : "r"}`}
      role="button"
      aria-label={d < 0 ? "Previous slide" : "Next slide"}
      title={d < 0 ? "Previous slide" : "Next slide"}
      data-slide-nav
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        nav.go(d);
      }}
    >
      <Svg d={d < 0 ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} size={14} sw={2.6} />
    </span>
  );
  return (
    <>
      {nav.at > 0 && arrow(-1)}
      {nav.at < nav.n - 1 && arrow(1)}
    </>
  );
}

/** OP3: memoized — the grid redraws only the tiles whose props changed (the page keeps rows and handlers stable) */
export const ReelTileView = memo(function ReelTileView({ t, id, media: first, square: squareAsked, phone, open, library, select = false, selected = false, onOpen, onToggle, onHold, onDownload, onDragStart, canPick, paint = null, wrapMedia, onSavedTag, onUnsave, unsaveWords, ofm = null, mix: mixAsked = null, under, pics }: TileProps) {
  // CB-NAV: the slide on show (a carousel with more than one slide); the rest of the tile draws `media` as before
  const nav = useSlideNav(pics && pics.length > 1 ? pics.length : 0);
  const media = nav.n ? (pics?.[nav.at] ?? first) : first;
  const corner = nav.n ? `${nav.at + 1}/${nav.n}` : t.corner;
  const sound = audibleOf(useAppVolume());
  const mix = ofm ? null : mixAsked;
  // the OFM preview is drawn on the 9:16 media (never the square crop)
  const square = squareAsked && !ofm;
  const [hover, setHover] = useState(false);
  const [audible, setAudible] = useState(false);
  const [prog, setProg] = useState(0);
  const playing = hover && !phone && media?.kind === "video" && !!media.url;
  const box = square ? "1 / 1" : t.carousel ? "3 / 4" : "9 / 16";
  const mark = t.mark && !(library && t.mark.kind === "done") ? t.mark : null;
  const doneUnder = library && t.mark?.kind === "done";
  const may = canPick ?? !t.carousel;
  const pickable = select && may;
  const on = pickable && selected;
  // a hold — in Select mode the toggle (= a click); outside it the page's onHold, on a tile it could pick
  const holds = holdAction({ select, may, enter: !!onHold });
  const held = holds === "toggle" ? () => onToggle?.(id) : holds === "enter" ? () => onHold?.(id) : null;
  // a mouse drag from the media paints — this tile first (its hold's own action), then every tile entered
  const value = paintAction({ select, may, enter: !!onHold, picked: on });
  const startPaint =
    paint && held && value !== null
      ? (p: HoldPointer) => {
          if (held() === false) return false;
          paint.start(id, value, p);
        }
      : null;
  const paints = !!startPaint;
  // Saved's draggable cell: the mouse press on the media, for dragAction (null = none: the line under it always drags)
  const drags = !!onDragStart && !phone;
  const press = useRef<DragPress | null>(null);
  const hold = useHold(held && drags && select ? () => holdOnDragTile(press.current, held) : held, {
    paint: startPaint && drags ? (p) => (dragAction(press.current, performance.now()) === "drag" ? false : startPaint(p)) : startPaint,
  });
  // the hover box (desktop, outside the mode, a tile the view could pick)
  const pickBox = !phone && !select && may && !!onHold;
  return (
    <div
      ref={nav.n ? nav.wheelRef : undefined}
      className={`tr-cell${library ? " lib" : ""}${select ? " sel" : ""}${select && !may ? " off" : ""}${ofm ? " ofm" : ""}${mix ? " mix" : ""}`}
      data-id={id}
      draggable={drags ? true : undefined}
      onPointerDownCapture={
        drags
          ? (e) => {
              press.current = paints && (e.target as Element).closest?.(".tr-tile") ? dragPressOf(e, on, performance.now()) : null;
            }
          : undefined
      }
      onDragStart={
        drags
          ? (e) => {
              // a paint, not a drag onto a folder (the clock read here: Chrome builds dragstart from the mousedown, so its
              // timeStamp is the press's own)
              if (dragAction(press.current, performance.now()) === "paint") {
                e.preventDefault();
                return;
              }
              onDragStart(id, e);
            }
          : undefined
      }
      onMouseEnter={
        phone
          ? undefined
          : () => {
              setProg(0);
              setHover(true);
              if (nav.n) preloadSlide(pics?.[nav.at + 1]);
            }
      }
      onMouseLeave={phone ? undefined : () => setHover(false)}
    >
      <MediaWrap wrap={wrapMedia} id={id}>
      <button
        type="button"
        className={`tr-tile${open && !select ? " open" : ""}${on ? " on" : ""}`}
        data-id={id}
        style={{ aspectRatio: box }}
        aria-label={pickable ? (on ? TR_COPY.unselectTile(t.handle) : TR_COPY.selectTile(t.handle)) : t.aria}
        aria-pressed={pickable ? on : undefined}
        aria-disabled={select && !may ? true : undefined}
        onClick={(e) => {
          if (select) {
            if (pickable) onToggle?.(id);
          } else if (pickBox && (e.target as Element).closest?.("[data-pickbox]")) onHold?.(id);
          else onOpen?.(id, nav.at);
        }}
        onKeyDown={
          pickBox
            ? (e) => {
                // Space picks (the mode on with this tile), Enter opens
                if (e.key === " ") {
                  e.preventDefault();
                  onHold?.(id);
                }
              }
            : undefined
        }
        onKeyUp={pickBox ? (e) => e.key === " " && e.preventDefault() : undefined}
        {...hold}
      >
        {media?.url && media.kind === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element -- own-storage pictures use Cloudflare Image Transformations; external URLs pass through unchanged
          <img className="tr-media" src={thumbUrl(media.url, TILE_THUMB_WIDTH)} onError={thumbFallback} alt="" loading="lazy" decoding="async" />
        ) : media?.url ? (
          <VideoStill
            key={media.url}
            src={media.url}
            poster={media.poster_url}
            thumbWidth={TILE_THUMB_WIDTH}
            hoverPlay={!phone}
            playing={playing}
            onAudible={setAudible}
            onProgress={setProg}
            className="tr-media"
          />
        ) : null}
        {playing && (
          <span className="tr-prog" aria-hidden="true">
            <span style={{ width: `${Math.round(prog * 1000) / 10}%` }} />
          </span>
        )}
        <span className="tr-shade t" aria-hidden="true" />
        <span className="tr-shade b" aria-hidden="true" />
        {pickBox && <span className="tr-chk hov" aria-hidden="true" data-pickbox title={TR_COPY.select} />}
        {pickable && (
          <span className={`tr-chk${on ? " on" : ""}`} aria-hidden="true" data-selbox={drags ? "" : undefined}>
            {on && <Svg d={TICK} size={phone ? 13 : 12} sw={3.4} />}
          </span>
        )}
        {ofm && <OfmOverlay t={t} v={ofm} />}
        {!ofm && (t.region || t.by) && (
          <span className="tr-rg">
            {t.region && regionTag(t.region)}
            {t.by && (
              <span className={`by${t.by.trending ? " tg" : ""}`} title={t.by.tip}>
                {t.by.trending && <Svg d={STRIP_MARKS.trending} size={10} sw={2.6} />}
                <span className="nm">{t.by.name}</span>
                {t.by.date && <span className="dt">· {t.by.date}</span>}
              </span>
            )}
          </span>
        )}
        {!ofm && (corner || (playing && sound)) && (
          <span className="tr-dur">
            {playing && sound && <Svg d={audible ? SPEAKER_PATH.on : SPEAKER_PATH.off} size={13} sw={2} cls="spk" />}
            {corner}
          </span>
        )}
        {nav.n > 0 && !phone && !select && <SlideArrows nav={nav} />}
        {!ofm && t.saved > 0 && (
          <span className="tr-bm" title={TR_COPY.savedTip(t.saved)} aria-label={TR_COPY.savedTip(t.saved)} data-saved-mark>
            <Svg d={BOOKMARK_PATH} size={phone ? 14 : 13} sw={2} />
          </span>
        )}
        {!ofm && !phone && !select && onUnsave && (t.saved > 0 || !!t.savedBy || !!unsaveWords) && (
          <UnsaveMark inside className="tr-unsave" onPress={() => onUnsave(id)} label={unsaveWords?.label ?? UNSAVE_COPY.unsave} tip={unsaveWords?.tip ?? UNSAVE_COPY.tip} size={12} />
        )}
        {mix && <MixTopLeft t={t} solo={!(t.region || t.by)} />}
        {!ofm && !mix && t.chip && (
          <span className="tr-ch" title={t.chip.tip}>
            {t.chip.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(t.chip.avatar, 64)} onError={thumbFallback} alt="" loading="lazy" />
            ) : (
              <i />
            )}
            <span className="nm">{t.chip.name}</span>
          </span>
        )}
        {!ofm && t.platform && (
          <span className="tr-pf" title={phone ? undefined : t.platformName}>
            <PlatformGlyph platform={t.platform} size={15} />
          </span>
        )}
        {!ofm && t.savedBy && (
          <TileTag
            tag={t.savedBy}
            className={`tr-sv${mark ? " m" : ""}`}
            icon={<Svg d={BOOKMARK_PATH} size={10} sw={2.6} />}
            onPress={onSavedTag && !select ? (e) => onSavedTag(id, e.currentTarget) : undefined}
            inside
          />
        )}
        {!ofm && !mix && mark && <MarkTag mark={mark} />}
        {mix && (t.stats || mark) && (
          <span className="tr-x-br">
            {t.stats && <OfmStats s={t.stats} />}
            {mark && <MarkTag mark={mark} />}
          </span>
        )}
        {on && <span className="tr-ring" aria-hidden="true" />}
      </button>
      </MediaWrap>
      {ofm ? (
        !select && (
          <span className={`tr-o-acts${pickBox ? " pk" : ""}`}>
            {media?.kind === "video" && media.url && (
              <button type="button" className="tr-o-ic" draggable={false} aria-label={sound ? TR_COPY.mute : TR_COPY.unmute} title={sound ? TR_COPY.mute : TR_COPY.unmute} onClick={() => toggleVolumeMuted()}>
                <Svg d={sound ? SPEAKER_PATH.on : SPEAKER_PATH.off} size={phone ? 15 : 14} sw={2} />
              </button>
            )}
            {onDownload && (
              <button type="button" className="tr-o-ic" draggable={false} aria-label={TR_COPY.downloadOriginal} title={TR_COPY.downloadOriginal} onClick={() => onDownload(id)}>
                <Svg d={DOWN_PATH} size={phone ? 15 : 14} sw={2} />
              </button>
            )}
            {t.href && (
              <a className="tr-o-ic" href={t.href} target="_blank" rel="noopener noreferrer" draggable={false} aria-label={TR_COPY.openOriginal} title={t.host ? `${TR_COPY.openOriginal} · ${t.host}` : TR_COPY.openOriginal}>
                <Svg d={OPEN_PATH} size={phone ? 15 : 13} sw={1.9} />
              </a>
            )}
          </span>
        )
      ) : library ? (
        <div className="tr-under">
          {under}
          <span className="cap2">{t.caption}</span>
          <div className="row">
            <span className="dt">{t.date}</span>
            {t.stats && !mix && <StatLine s={t.stats} phone={phone} />}
            {doneUnder && (
              <span className="ok" title={t.mark?.tip} aria-label={t.mark?.tip}>
                <Svg d={TICK} size={9} sw={3.6} />
              </span>
            )}
            <span className="sp" />
            {t.href && (
              <a className="ic" href={t.href} target="_blank" rel="noopener noreferrer" aria-label={TR_COPY.openOriginal} title={TR_COPY.openOriginal}>
                <Svg d={OPEN_PATH} size={phone ? 15 : 13} sw={1.9} />
              </a>
            )}
            <button type="button" className="ic" aria-label={TR_COPY.downloadOriginal} title={TR_COPY.downloadOriginal} onClick={() => onDownload?.(id)}>
              <Svg d={DOWN_PATH} size={phone ? 15 : 13} sw={2} />
            </button>
          </div>
        </div>
      ) : (
        <div className="tr-under">
          <span className="hd">{t.handle}</span>
          {t.href && (
            <a className="og" href={t.href} target="_blank" rel="noopener noreferrer">
              <Svg d="M7 17L17 7 M9 7h8v8" size={11} sw={2} />
              {TR_COPY.openOriginal}
              {!phone && t.host && <span className="host">· {t.host}</span>}
            </a>
          )}
          {t.stats && !mix && <StatLine s={t.stats} phone={phone} />}
          {t.caption && <span className="cap">{t.caption}</span>}
        </div>
      )}
    </div>
  );
}, sameTile);

/** the ↗ badge (OF1's): the CRM's multiplier (below 1 — TU1: ↘, `.down`); TB2: its colour is its tier (`.v-viral` …
 *  `.v-poor`, green / glass / red); TB3: the tooltip = the tier's short label only (VIRAL_TIER_TIP), whatever the Sort.
 *  TT1 (2026-12-05 — Adam: "nothing on hover"): the browser's own `title` tooltip did not show over the tile's hover
 *  preview (the video starts under the pointer), so the label is ALSO the page's HoverTips tip (`data-tip`, 300 ms,
 *  the Lab's tip glass; the title is set aside while it shows — the Studio's embedded hub keeps the title).
 *  Nothing when the multiplier is not known */
function BigBadge({ t }: { t: ReelTile }) {
  const big = t.ofm.multiplier;
  if (!big) return null;
  const down = !!t.ofm.down;
  const tier = t.ofm.tier;
  return (
    <span className={`tr-o-p big${down ? " down" : ""}${tier ? ` v-${tier}` : ""}`} title={t.ofm.multiplierTip} {...tipAttrs(t.ofm.multiplierTip ? { name: t.ofm.multiplierTip } : null)} data-ofm="multiplier">
      <Svg d={down ? TREND_DOWN_PATH : TREND_PATH} size={14} sw={2} />
      {big}
    </span>
  );
}

/** OF1's stacked numbers: views, likes, comments (each only when known), the full numbers in the tooltip */
function OfmStats({ s }: { s: NonNullable<ReelTile["stats"]> }) {
  const stat = (d: string, val: string | null, k: string) =>
    val === null ? null : (
      <span className="tr-o-p" data-stat={k}>
        <Svg d={d} size={14} sw={2} />
        {val}
      </span>
    );
  return (
    <span className="tr-o-r" title={s.tip}>
      {stat(PLAY_PATH, s.views, "views")}
      {stat(HEART_PATH, s.likes, "likes")}
      {stat(BUBBLE_PATH, s.comments, "comments")}
    </span>
  );
}

/** EN1's Done / Queued mark (bottom-right on the media) */
function MarkTag({ mark }: { mark: NonNullable<ReelTile["mark"]> }) {
  return mark.kind === "done" ? (
    <span className="tr-mark done" title={mark.tip}>
      <Svg d={TICK} size={9} sw={3.4} />
      {TR_COPY.done}
    </span>
  ) : (
    <span className="tr-mark queued" title={mark.tip}>
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 7.5V12l3 2" />
      </svg>
      {TR_COPY.queued}
    </span>
  );
}

/** the mix preview's top-left stack, under EN1's region / who-added row (`solo` = no such row: it takes the corner):
 *  the ↗ badge, then our character's chip (EN1's, in the stack's flow) */
function MixTopLeft({ t, solo }: { t: ReelTile; solo: boolean }) {
  if (!t.ofm.multiplier && !t.chip) return null;
  return (
    <span className={`tr-x-tl${solo ? " solo" : ""}`}>
      <BigBadge t={t} />
      {t.chip && (
        <span className="tr-ch" title={t.chip.tip}>
          {t.chip.avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbUrl(t.chip.avatar, 64)} onError={thumbFallback} alt="" loading="lazy" />
          ) : (
            <i />
          )}
          <span className="nm">{t.chip.name}</span>
        </span>
      )}
    </span>
  );
}

/** the OFM preview's overlays inside the media's <button> (nothing pressable here — the buttons are the cell's .tr-o-acts) */
function OfmOverlay({ t, v }: { t: ReelTile; v: OfmView }) {
  const o = t.ofm;
  const ago = agoOf(o.posted, v.now);
  const day = dayOf(o.posted);
  const dateTip = [day ? (o.postedReal ? TR_COPY.postedTip(day) : TR_COPY.addedTip(day)) : "", t.by?.tip ?? ""].filter(Boolean).join(" · ");
  const s = t.stats;
  const soundLine = o.sound || o.duration;
  return (
    <>
      <span className="tr-o-tl">
        {(ago || t.region || t.corner) && (
          <span className="tr-o-p sm" title={dateTip || undefined} data-ofm="posted">
            {ago && <Svg d={CAL_PATH} size={12} sw={2} />}
            {ago && <span className="ag">{ago}</span>}
            {ago && <span className="ag2">{ageShort(o.posted, v.now)}</span>}
            {t.region && <span className="rg">{ago ? "· " : ""}{t.region}</span>}
            {t.ofm.duration === null && t.corner && <span className="rg">· {t.corner}</span>}
            {t.saved > 0 && (
              <span className="bm" title={TR_COPY.savedTip(t.saved)} data-saved-mark>
                <Svg d={BOOKMARK_PATH} size={11} sw={2.2} />
              </span>
            )}
          </span>
        )}
        {t.chip && (
          <span className="tr-ch" title={t.chip.tip}>
            {t.chip.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={thumbUrl(t.chip.avatar, 64)} onError={thumbFallback} alt="" loading="lazy" />
            ) : (
              <i />
            )}
            <span className="nm">{t.chip.name}</span>
          </span>
        )}
        {t.mark?.kind === "done" && (
          <span className="tr-mark done" title={t.mark.tip}>
            <Svg d={TICK} size={9} sw={3.4} />
            {TR_COPY.done}
          </span>
        )}
        {t.mark?.kind === "queued" && (
          <span className="tr-mark queued" title={t.mark.tip}>
            {TR_COPY.queued}
          </span>
        )}
        {t.savedBy && <TileTag tag={t.savedBy} className="tr-sv" icon={<Svg d={BOOKMARK_PATH} size={10} sw={2.6} />} />}
      </span>
      <span className="tr-o-b">
        <span className="tr-o-row">
          <span className="tr-o-l">
            <BigBadge t={t} />
            <span className="tr-o-p hd" title={t.platformName ? `${t.platformName} · ${t.handle}` : t.handle} data-ofm="handle">
              {t.platform && <PlatformGlyph platform={t.platform} size={14} sw={2} />}
              <span className="nm">{t.handle}</span>
            </span>
          </span>
          {s && <OfmStats s={s} />}
        </span>
        {soundLine && (
          <span className="tr-o-snd" data-ofm="sound">
            <Svg d={NOTE_PATH} size={12} sw={2} />
            <span className="nm">
              {o.sound ? `${TR_COPY.sound}: ${o.sound}` : ""}
              {o.sound && o.duration ? " · " : ""}
              {o.duration}
            </span>
          </span>
        )}
      </span>
    </>
  );
}

/** one more slide of a carousel strip (a bare tile: the picture and its `{n}/{N}`); `n` = its 0-based index */
function SlideTile({ id, n, total, media, open, off, onOpen }: { id: string; n: number; total: number; media: NonNullable<TileProps["media"]>; open: boolean; off: boolean; onOpen?: (key: string) => void }) {
  const key = `${id}#${n}`;
  return (
    <div className={`tr-cell tr-slide${off ? " off" : ""}`}>
      <button
        type="button"
        className={`tr-tile${open ? " open" : ""}`}
        data-id={key}
        style={{ aspectRatio: "3 / 4" }}
        aria-label={TR_COPY.openSlide(n + 1, total)}
        aria-disabled={off ? true : undefined}
        onClick={off ? undefined : () => onOpen?.(key)}
      >
        {media.kind === "image" ? (
          // eslint-disable-next-line @next/next/no-img-element -- own-storage pictures use Cloudflare Image Transformations; external URLs pass through unchanged
          <img className="tr-media" src={thumbUrl(media.url, 400)} onError={thumbFallback} alt="" loading="lazy" decoding="async" />
        ) : (
          <VideoStill src={media.url} poster={media.poster_url} thumbWidth={400} className="tr-media" />
        )}
        <span className="tr-shade t" aria-hidden="true" />
        <span className="tr-dur">
          {n + 1}/{total}
        </span>
      </button>
    </div>
  );
}

/** `pick`: Select mode may pick it (absent = the tile's default rule); `slides` = a carousel's slides past the first
 *  (strips only) */
export type GridRow = { id: string; t: ReelTile; media: TileProps["media"]; pick?: boolean; slides?: TileProps["media"][]; /** CB-NAV: a carousel's slides, flipped through on the tile */ pics?: TileProps["media"][]; /** TH-AC1: All content's profile chip */ under?: ReactNode };

/** the tile's media under the pointer (its data-id — the line under the media is not the tile) */
const tileIdOf = (el: Element): string | null => el.closest(".tr-tile[data-id]")?.getAttribute("data-id") ?? null;

/** OP3: memoized as a whole too — a page state the grid does not take (a menu, the set bar, a sheet) skips it */
export default memo(function TrendingReels({ rows, cols, shape, phone, openKey, library = false, select = false, selected, onOpen, onToggle, onHold, onPaint, onDownload, onDragStart, strips = false, openSlideKey = null, onOpenSlide, wrapMedia, onSavedTag, onUnsave, unsaveWords, ofm = null, mix = null }: {
  rows: readonly GridRow[];
  /** each row as a strip of all its slides (the Trending tab's Carousels) */
  strips?: boolean;
  /** the lightbox's whole key (`<id>#<n>` past slide 1) — strips mark the open slide by it */
  openSlideKey?: string | null;
  /** a strip's slide past the first opens the lightbox at its key */
  onOpenSlide?: (key: string) => void;
  /** the desktop's column count (9 · 8 · 7 · 6 · 5 · 4) */
  cols: number;
  shape: "rows" | "square";
  phone: boolean;
  openKey: string | null;
  library?: boolean;
  /** Select mode: the selected ids; a click toggles through onToggle */
  select?: boolean;
  selected?: ReadonlySet<string>;
  onOpen: (id: string) => void;
  onToggle?: (id: string) => void;
  /** a hold outside Select mode (undefined = the view has no Select mode) */
  onHold?: (id: string) => boolean | void;
  /** a paint sets a tile it enters in (true) or out (false); absent = nothing paints */
  onPaint?: (id: string, value: boolean) => void;
  onDownload?: (id: string) => void;
  /** the Saved tab's drag onto a folder */
  onDragStart?: TileProps["onDragStart"];
  /** ST1: each tile's media wrapped by the host (the Studio's drag into the bar, +) */
  wrapMedia?: WrapMedia;
  /** SL5: the saved tag's press (Saved) — the tile's onSavedTag */
  onSavedTag?: TileProps["onSavedTag"];
  /** UN1: a saved tile's one-click Unsave — the tile's onUnsave (stable) */
  onUnsave?: TileProps["onUnsave"];
  /** UN1: the Unsave mark's words (stable) */
  unsaveWords?: TileProps["unsaveWords"];
  /** the OFM tile preview (`?tile=ofm`); null = the tiles as they are */
  ofm?: OfmView | null;
  /** the mix tile (the default since MX1b); null = EN1's tiles (the Studio's right side) */
  mix?: OfmView | null;
}) {
  // the paint — over this grid's tiles Select may pick (the tile's own rule: `pick`, else not a carousel)
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r] as const)), [rows]);
  const paint = usePaint(onPaint, (key) => {
    const r = byId.get(key);
    return !!r && (r.pick ?? !r.t.carousel);
  }, tileIdOf);
  // the phone's corner control carries Rows / Squares on Saved — the 2-up grid crops to 1:1 too (Trending's phone
  // passes rows: it has no shape tool there)
  const square = shape === "square" && !ofm;
  const tile = (r: GridRow, open: boolean) => (
    <ReelTileView
      key={r.id}
      t={r.t}
      id={r.id}
      media={r.media}
      square={square && !strips}
      phone={phone}
      open={open}
      library={library}
      select={select}
      selected={!!selected?.has(r.id)}
      onOpen={onOpen}
      onToggle={onToggle}
      onHold={onHold}
      onDownload={onDownload}
      onDragStart={onDragStart}
      canPick={r.pick}
      paint={paint}
      wrapMedia={wrapMedia}
      onSavedTag={onSavedTag}
      onUnsave={onUnsave}
      unsaveWords={unsaveWords}
      ofm={ofm}
      mix={mix}
      under={r.under}
      pics={strips ? undefined : r.pics}
    />
  );
  const colStyle = phone ? undefined : { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` };
  if (strips) {
    // one line per carousel: the columns stretch to the longest carousel shown, so every strip keeps one slide size
    const longest = rows.reduce((n, r) => Math.max(n, (r.slides?.length ?? 0) + 1), 1);
    const stripStyle = phone ? undefined : { gridTemplateColumns: `repeat(${Math.max(cols, longest)}, minmax(0, 1fr))` };
    return (
      <div className={`tr-grid tr-strips${phone ? " phone" : ""}`}>
        {rows.map((r) => {
          const slides = r.slides ?? [];
          const total = slides.length + 1;
          const off = select && !(r.pick ?? !r.t.carousel);
          return (
            <div key={r.id} className="tr-strip" style={stripStyle} data-strip={r.id}>
              {tile(r, openSlideKey === r.id)}
              {slides.map((m, i) =>
                m?.url ? <SlideTile key={i} id={r.id} n={i + 1} total={total} media={m} open={openSlideKey === `${r.id}#${i + 1}`} off={off} onOpen={onOpenSlide} /> : null,
              )}
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div className={`tr-grid${phone ? " phone" : ""}${square ? " square" : ""}${ofm ? " ofm" : ""}`} style={colStyle}>
      {rows.map((r) => tile(r, r.id === openKey))}
    </div>
  );
});

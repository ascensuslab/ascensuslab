"use client";

// Trending's tiles (round 9 "Trending as the hub", slice H1, 2026-10-14 — design/handoff-trending-2026-10-14/CHANGES.md §1
// "Grid and tiles", §3 "Sound", §7 "Tiles", §8 phone; Trending.dc.html / P-Trending.dc.html's tile, verbatim values).
// The grid: `repeat({n}, minmax(0,1fr))`, gap 2, padding 2 — 6 columns by default, − / + step 9 · 8 · 7 · 6 · 5 · 4; the
// squares switch crops to 1:1 at 50% 22%. The phone: 2 across (§8 "Grid: 2-up").
// A tile = the media (a <button>, 9:16, carousels 3:4; radius 2) and the info under it (padding 7px 8px 12px, gap 2).
// On the media, white: the top shade 56 / bottom shade 48; the region code (left 8, top 9); the duration or a carousel's
// `1/{N}` (right 8, top 8); OUR character's chip (left 6, top 32); the network glyph (left 8, bottom 8); Done (white) or
// Queued (dark glass, a clock) at right 7, bottom 7 — "Done for {character}" / "Queued in run {run}, for {character}".
// Under it (Trending): the handle, `↗ Open original · {host}` (a new tab), the caption (when the item has one). The library
// (§7): no chip; the caption on two lines, then the date, the done check (16 × 16), ↗ Open original and ↓ Download
// original (24 × 24; the phone 36). Queued stays on the library's media; its Done is the check under it.
// Hover (desktop): the reel plays in place over the still with a 2 px progress line, at the app's ONE volume (VT2,
// 2026-10-25 — src/lib/ui/volume.ts; Trending's own Sound toggle is gone: the sound button in the floating control). A
// muted play is always allowed; an unmuted one only after a gesture on the page — when the browser refuses, the clip plays
// muted, quietly (no error, no toast); the 13 px speaker glyph before the duration says which while the app is not muted
// (on = it plays with sound). Only the hovered tile plays. The clip is VideoStill's hover video (its `onAudible` /
// `onProgress`, driven by this tile's hover through `playing` — the overlays never stop it); the tile draws the progress
// line. The still never probes the mp4 when the agency gives a poster.
// The hover box (VT2 — Daniel's change A): outside Select mode, on a pointer that hovers, a tile the view could pick wears
// Select mode's checkbox (the region code moves over to 34, as in the mode) — its click enters the mode with the tile
// picked (`onHold`); the picture still opens the lightbox; Space on a focused tile picks it, Enter opens.
// Select mode (slice H3 — CHANGES §2 "Tiles in Select mode", §8): a 20 × 20 checkbox at left 7, top 7 (the phone 24 × 24 at
// 6, 6), the region code moved to left 34 (the phone 36); a selected tile wears `inset 0 0 0 2px var(--m-ink)` over the
// media; a click toggles the reel instead of opening the lightbox (hover play still works); carousels drop to opacity
// .45 and cannot be selected (copying carousels is not in this round).
// AR3 (2026-10-24): a profile's library also picks its posts (Recreate … with Qwen) — the page hands each tile `canPick`
// (recreateModel.libraryPick); without it a carousel stays unpickable as above.
// Press and hold (HS1, 2026-10-25 — src/lib/ui/useHold.ts): 450 ms held still on the media of a tile Select could pick
// calls `onHold` (the page enters Select mode with it picked; no onHold = a view without the mode — Highlights,
// Profiles); in Select mode a hold is the media's click (a toggle). The click after a hold is swallowed.
// Paint (SP1, 2026-10-25 — useHold.ts usePaint / paintAction): a mouse press on the media of a tile Select could pick that
// moves past 8 px sets it as its hold would (in the mode its toggle; outside it `onHold` — the mode on with it) and every
// pickable tile's media the pointer then enters takes the same value through `onPaint(id, value)` (never toggled back,
// each tile once); the release ends it, its click swallowed. Touch: unchanged. On Saved the cell is draggable (onto a
// folder): a press on the media that moves before the hold's 450 ms paints — the browser's drag is refused at its
// start; held first (450 ms), the drag carries the reel (or the set) onto a folder as before; the line under the media
// drags as before.
// Saved (SV1, 2026-10-19): a reel in one of the user's Saved folders wears a small white bookmark under the duration
// (right 8, top 30; tooltip "Saved" / "Saved in 2 folders"). The Saved tab's tiles can be dragged onto a folder (desktop,
// mouse — `drag`): the cell is draggable and hands the page the reel's id.

import { useRef, useState } from "react";
import VideoStill from "@/components/ui/VideoStill";
import { HOLD_MS, holdAction, paintAction, usePaint, useHold, type HoldPointer, type Paint } from "@/lib/ui/useHold";
import { audibleOf, useAppVolume } from "@/lib/ui/volume";
import { PLATFORM_PATH, SPEAKER_PATH, TR_COPY, type Platform, type ReelTile } from "@/components/trending/trendingModel";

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
  /** Select mode is on (§2) — `selected` = this reel is in the set; `onToggle` replaces `onOpen` */
  select?: boolean;
  selected?: boolean;
  onOpen?: (id: string) => void;
  onToggle?: (id: string) => void;
  /** HS1: a hold outside Select mode (the page enters it with this tile; false = not taken) */
  onHold?: (id: string) => boolean | void;
  onDownload?: (id: string) => void;
  /** SV1: the Saved tab's drag onto a folder (desktop) */
  onDragStart?: (id: string, e: React.DragEvent<HTMLDivElement>) => void;
  /** AR3: whether Select mode may pick this tile (default: anything but a carousel) */
  canPick?: boolean;
  /** SP1: the grid's paint (TrendingReels' usePaint — null: a drag does nothing) */
  paint?: Paint | null;
};

export function ReelTileView({ t, id, media, square, phone, open, library, select = false, selected = false, onOpen, onToggle, onHold, onDownload, onDragStart, canPick, paint = null }: TileProps) {
  const sound = audibleOf(useAppVolume());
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
  // HS1: a hold — in Select mode the toggle (= a click); outside it the page's onHold, on a tile it could pick
  const holds = holdAction({ select, may, enter: !!onHold });
  const held = holds === "toggle" ? () => onToggle?.(id) : holds === "enter" ? () => onHold?.(id) : null;
  // SP1: a mouse drag from the media paints — this tile first (its hold's own action), then every tile entered
  const value = paintAction({ select, may, enter: !!onHold, picked: on });
  const startPaint =
    paint && held && value !== null
      ? (p: HoldPointer) => {
          if (held() === false) return false;
          paint.start(id, value, p);
        }
      : null;
  const paints = !!startPaint;
  const hold = useHold(held, { paint: startPaint });
  // SP1 (Saved's draggable cell): when the press on the media began — a drag before the hold's 450 ms is a paint
  const pressAt = useRef<number | null>(null);
  // VT2: the hover box (desktop, outside the mode, a tile the view could pick)
  const pickBox = !phone && !select && may && !!onHold;
  return (
    <div
      className={`tr-cell${library ? " lib" : ""}${select ? " sel" : ""}${select && !may ? " off" : ""}`}
      data-id={id}
      draggable={onDragStart && !phone ? true : undefined}
      onPointerDown={
        onDragStart && !phone
          ? (e) => {
              pressAt.current = paints && e.pointerType === "mouse" && (e.target as Element).closest?.(".tr-tile") ? performance.now() : null;
            }
          : undefined
      }
      onDragStart={
        onDragStart && !phone
          ? (e) => {
              // SP1: a press on the media that moves before the hold is a paint, not a drag onto a folder (the clock read
              // here: Chrome builds dragstart from the mousedown, so its timeStamp is the press's own)
              if (pressAt.current !== null && performance.now() - pressAt.current < HOLD_MS) {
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
            }
      }
      onMouseLeave={phone ? undefined : () => setHover(false)}
    >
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
          else onOpen?.(id);
        }}
        onKeyDown={
          pickBox
            ? (e) => {
                // VT2: Space picks (the mode on with this tile), Enter opens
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
          // eslint-disable-next-line @next/next/no-img-element -- the agency's picture, lazy; never re-encoded
          <img className="tr-media" src={media.url} alt="" loading="lazy" decoding="async" />
        ) : media?.url ? (
          <VideoStill
            src={media.url}
            poster={media.poster_url}
            thumbWidth={400}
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
          <span className={`tr-chk${on ? " on" : ""}`} aria-hidden="true">
            {on && <Svg d={TICK} size={phone ? 13 : 12} sw={3.4} />}
          </span>
        )}
        {t.region && <span className="tr-rg">{t.region}</span>}
        {(t.corner || (playing && sound)) && (
          <span className="tr-dur">
            {playing && sound && <Svg d={audible ? SPEAKER_PATH.on : SPEAKER_PATH.off} size={13} sw={2} cls="spk" />}
            {t.corner}
          </span>
        )}
        {t.saved > 0 && (
          <span className="tr-bm" title={TR_COPY.savedTip(t.saved)} aria-label={TR_COPY.savedTip(t.saved)} data-saved-mark>
            <Svg d="M6.5 3.5h11v17l-5.5-4-5.5 4z" size={phone ? 14 : 13} sw={2} />
          </span>
        )}
        {t.chip && (
          <span className="tr-ch" title={t.chip.tip}>
            {t.chip.avatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.chip.avatar} alt="" loading="lazy" />
            ) : (
              <i />
            )}
            <span className="nm">{t.chip.name}</span>
          </span>
        )}
        {t.platform && (
          <span className="tr-pf" title={phone ? undefined : t.platformName}>
            <PlatformGlyph platform={t.platform} size={15} />
          </span>
        )}
        {mark?.kind === "done" && (
          <span className="tr-mark done" title={mark.tip}>
            <Svg d={TICK} size={9} sw={3.4} />
            {TR_COPY.done}
          </span>
        )}
        {mark?.kind === "queued" && (
          <span className="tr-mark queued" title={mark.tip}>
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
              <circle cx="12" cy="12" r="8.5" />
              <path d="M12 7.5V12l3 2" />
            </svg>
            {TR_COPY.queued}
          </span>
        )}
        {on && <span className="tr-ring" aria-hidden="true" />}
      </button>
      {library ? (
        <div className="tr-under">
          <span className="cap2">{t.caption}</span>
          <div className="row">
            <span className="dt">{t.date}</span>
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
          {t.caption && <span className="cap">{t.caption}</span>}
        </div>
      )}
    </div>
  );
}

/** `pick` (AR3): Select mode may pick it (absent = the tile's default rule) */
export type GridRow = { id: string; t: ReelTile; media: TileProps["media"]; pick?: boolean };

/** SP1: the tile's media under the pointer (its data-id — the line under the media is not the tile) */
const tileIdOf = (el: Element): string | null => el.closest(".tr-tile[data-id]")?.getAttribute("data-id") ?? null;

export default function TrendingReels({ rows, cols, shape, phone, openKey, library = false, select = false, selected, onOpen, onToggle, onHold, onPaint, onDownload, onDragStart }: {
  rows: readonly GridRow[];
  /** the desktop's column count (9 · 8 · 7 · 6 · 5 · 4) */
  cols: number;
  shape: "rows" | "square";
  phone: boolean;
  openKey: string | null;
  library?: boolean;
  /** Select mode (§2): the selected ids; a click toggles through onToggle */
  select?: boolean;
  selected?: ReadonlySet<string>;
  onOpen: (id: string) => void;
  onToggle?: (id: string) => void;
  /** HS1: a hold outside Select mode (undefined = the view has no Select mode) */
  onHold?: (id: string) => boolean | void;
  /** SP1: a paint sets a tile it enters in (true) or out (false); absent = nothing paints */
  onPaint?: (id: string, value: boolean) => void;
  onDownload?: (id: string) => void;
  /** SV1: the Saved tab's drag onto a folder */
  onDragStart?: TileProps["onDragStart"];
}) {
  // SP1: the paint — over this grid's tiles Select may pick (the tile's own rule: `pick`, else not a carousel)
  const byId = new Map(rows.map((r) => [r.id, r] as const));
  const paint = usePaint(onPaint, (key) => {
    const r = byId.get(key);
    return !!r && (r.pick ?? !r.t.carousel);
  }, tileIdOf);
  // VT2: the phone's corner control carries Rows / Squares on Saved — the 2-up grid crops to 1:1 too (Trending's phone
  // passes rows: it has no shape tool there)
  const square = shape === "square";
  return (
    <div className={`tr-grid${phone ? " phone" : ""}${square ? " square" : ""}`} style={phone ? undefined : { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {rows.map((r) => (
        <ReelTileView
          key={r.id}
          t={r.t}
          id={r.id}
          media={r.media}
          square={square}
          phone={phone}
          open={r.id === openKey}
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
        />
      ))}
    </div>
  );
}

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
// On Saved the cell is draggable (onto a folder): a press that moves before the hold's 450 ms paints — the browser's
// drag is refused at its start; held first, the drag carries the reel (or the set) onto a folder.
// On Saved (team mode) a white tag bottom-left, after the network glyph: a bookmark, who saved it into the folder and the
// day — apart from the top tag (who added the trend to the app).
// Saved: a reel in one of the user's Saved folders wears a small white bookmark under the duration (tooltip "Saved" /
// "Saved in 2 folders").
// A carousel's slides (`slides`, all of them, the Trending page's carousels): the tile steps through them in place — ‹ ›
// on hover (desktop), a sideways swipe (phone), ← → on a focused tile — with the corner reading `{n}/{N}` and a row of
// dots at the foot; a click opens the lightbox at the slide shown (`onOpenAt`, key `<id>#<n>`, 0-based past the first).

import { useRef, useState } from "react";
import VideoStill from "@/components/ui/VideoStill";
import TileTag from "@/components/ui/TileTag";
import { HOLD_MS, holdAction, paintAction, usePaint, useHold, type HoldPointer, type Paint } from "@/lib/ui/useHold";
import { audibleOf, useAppVolume } from "@/lib/ui/volume";
import { PLATFORM_PATH, regionTag, SPEAKER_PATH, TR_COPY, type Platform, type ReelTile } from "@/components/trending/trendingModel";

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
  onOpen?: (id: string) => void;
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
  /** a carousel's slides, the first included (2 or more: the tile steps through them) */
  slides?: readonly TileProps["media"][];
  /** a click on a stepped carousel opens the lightbox at the slide shown (its key; absent = onOpen) */
  onOpenAt?: (key: string) => void;
};

const CHEV = { prev: "M15 5l-7 7 7 7", next: "M9 5l7 7-7 7" } as const;

export function ReelTileView({ t, id, media: first, square, phone, open, library, select = false, selected = false, onOpen, onToggle, onHold, onDownload, onDragStart, canPick, paint = null, slides, onOpenAt }: TileProps) {
  const sound = audibleOf(useAppVolume());
  // a carousel's slides: the one shown (`at`), stepped in place; a swipe's click is swallowed
  const many = slides && slides.length > 1 ? slides : null;
  const [at, setAt] = useState(0);
  const cur = many ? Math.min(at, many.length - 1) : 0;
  const media = many ? (many[cur] ?? first) : first;
  const step = (d: number) => many && setAt((cur + d + many.length) % many.length);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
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
  const hold = useHold(held, { paint: startPaint });
  // Saved's draggable cell: when the press on the media began — a drag before the hold's 450 ms is a paint
  const pressAt = useRef<number | null>(null);
  // the hover box (desktop, outside the mode, a tile the view could pick)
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
              // a press on the media that moves before the hold is a paint, not a drag onto a folder (the clock read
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
          if (swiped.current) {
            swiped.current = false;
            return;
          }
          const dir = (e.target as Element).closest?.("[data-step]")?.getAttribute("data-step");
          if (dir) {
            step(Number(dir));
            return;
          }
          if (select) {
            if (pickable) onToggle?.(id);
          } else if (pickBox && (e.target as Element).closest?.("[data-pickbox]")) onHold?.(id);
          else if (many && onOpenAt) onOpenAt(cur ? `${id}#${cur}` : id);
          else onOpen?.(id);
        }}
        onKeyDown={
          pickBox || many
            ? (e) => {
                // ← → step a carousel; Space picks (the mode on with this tile), Enter opens
                if (many && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
                  e.preventDefault();
                  step(e.key === "ArrowLeft" ? -1 : 1);
                } else if (pickBox && e.key === " ") {
                  e.preventDefault();
                  onHold?.(id);
                }
              }
            : undefined
        }
        onTouchStart={many ? (e) => (swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }) : undefined}
        onTouchEnd={
          many
            ? (e) => {
                const s0 = swipe.current;
                swipe.current = null;
                if (!s0) return;
                const dx = e.changedTouches[0].clientX - s0.x;
                const dy = e.changedTouches[0].clientY - s0.y;
                if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                  swiped.current = true;
                  step(dx < 0 ? 1 : -1);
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
        {(t.region || t.by) && (
          <span className="tr-rg">
            {t.region && regionTag(t.region)}
            {t.by && (
              <span className="by" title={t.by.tip}>
                <span className="nm">{t.by.name}</span>
                {t.by.date && <span className="dt">· {t.by.date}</span>}
              </span>
            )}
          </span>
        )}
        {(t.corner || (playing && sound)) && (
          <span className="tr-dur">
            {playing && sound && <Svg d={audible ? SPEAKER_PATH.on : SPEAKER_PATH.off} size={13} sw={2} cls="spk" />}
            {many ? `${cur + 1}/${many.length}` : t.corner}
          </span>
        )}
        {many && (
          <>
            {!phone && (
              <>
                <span className="tr-step prev" data-step="-1" title={TR_COPY.prevSlide} aria-hidden="true">
                  <Svg d={CHEV.prev} size={14} sw={2.4} />
                </span>
                <span className="tr-step next" data-step="1" title={TR_COPY.nextSlide} aria-hidden="true">
                  <Svg d={CHEV.next} size={14} sw={2.4} />
                </span>
              </>
            )}
            <span className="tr-dots" aria-hidden="true">
              {many.map((_, i) => (
                <i key={i} className={i === cur ? "on" : undefined} />
              ))}
            </span>
          </>
        )}
        {t.saved > 0 && (
          <span className="tr-bm" title={TR_COPY.savedTip(t.saved)} aria-label={TR_COPY.savedTip(t.saved)} data-saved-mark>
            <Svg d={BOOKMARK_PATH} size={phone ? 14 : 13} sw={2} />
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
        {t.savedBy && <TileTag tag={t.savedBy} className={`tr-sv${mark ? " m" : ""}`} icon={<Svg d={BOOKMARK_PATH} size={10} sw={2.6} />} />}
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

/** `pick`: Select mode may pick it (absent = the tile's default rule) */
export type GridRow = { id: string; t: ReelTile; media: TileProps["media"]; pick?: boolean; slides?: TileProps["slides"] };

/** the tile's media under the pointer (its data-id — the line under the media is not the tile) */
const tileIdOf = (el: Element): string | null => el.closest(".tr-tile[data-id]")?.getAttribute("data-id") ?? null;

export default function TrendingReels({ rows, cols, shape, phone, openKey, library = false, select = false, selected, onOpen, onOpenAt, onToggle, onHold, onPaint, onDownload, onDragStart }: {
  rows: readonly GridRow[];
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
  /** a stepped carousel opens the lightbox at the slide shown (its key) */
  onOpenAt?: (key: string) => void;
  onToggle?: (id: string) => void;
  /** a hold outside Select mode (undefined = the view has no Select mode) */
  onHold?: (id: string) => boolean | void;
  /** a paint sets a tile it enters in (true) or out (false); absent = nothing paints */
  onPaint?: (id: string, value: boolean) => void;
  onDownload?: (id: string) => void;
  /** the Saved tab's drag onto a folder */
  onDragStart?: TileProps["onDragStart"];
}) {
  // the paint — over this grid's tiles Select may pick (the tile's own rule: `pick`, else not a carousel)
  const byId = new Map(rows.map((r) => [r.id, r] as const));
  const paint = usePaint(onPaint, (key) => {
    const r = byId.get(key);
    return !!r && (r.pick ?? !r.t.carousel);
  }, tileIdOf);
  // the phone's corner control carries Rows / Squares on Saved — the 2-up grid crops to 1:1 too (Trending's phone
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
          slides={r.slides}
          onOpenAt={onOpenAt}
        />
      ))}
    </div>
  );
}

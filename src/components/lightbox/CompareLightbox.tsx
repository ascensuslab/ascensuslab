"use client";

// Compare (CP1, 12-03 — the owner: "when we select stuff … another option … compare or side by side … lightbox opens and
// it displays all our content, organized … we can also change the sizes"). The Lightbox's compare mode: a page's
// selected items in one grid over the app, opened from any set bar's Compare (saved/SetButtons.tsx SetCompareButton).
//   - The grid: the items in the page's order, every tile the same height (the items' common shape, compareModel
//     boxArOf), each contained on black. "Fit" (the default) picks the per-row count that shows every item on one screen
//     at the biggest size; − / + and the slider set the count by hand (then the grid scrolls).
//   - Videos play in their tiles, muted and looped, all at once; only the ones on screen decode (an IntersectionObserver
//     pauses the rest). Play all / Pause all (space) and From the start (every video at 0, together).
//   - Pictures: a 400 px variant while a tile is small, the original once it is wider than that.
//   - A click on a tile opens it alone in THE Lightbox (Lightbox.tsx — Details, Download, Side by side, ← → among the
//     compared items); its esc / × comes back here, where the grid was. The grid's own esc closes compare.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Lightbox from "@/components/lightbox/Lightbox";
import { tabWrapOf, type LbDownload, type LbItem, type LbVariant } from "@/components/lightbox/lightboxModel";
import { CMP_COPY, CMP_GAP, CMP_MAX_COLS, boxArOf, clampCols, fitColsOf, tileHeightOf } from "@/components/lightbox/compareModel";
import type { LbSaved } from "@/components/saved/SaveRows";
import { posterUrlOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";
import "@/components/lightbox/lightbox.css";
// the Lightbox opened on a tile can show Save to… (its picker): styled on every page that opens compare
import "@/components/saved/saved.css";

const Svg = ({ size, d, sw = 1.8, fill }: { size: number; d: string; sw?: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
const I_X = "M6 6l12 12 M18 6L6 18";
const I_MINUS = "M6 12h12";
const I_PLUS = "M12 6v12 M6 12h12";
const I_PLAY = "M7 4.5v15l12-7.5z";
const I_PAUSE = "M7 5h3.5v14H7z M13.5 5H17v14h-3.5z";
const I_RESTART = "M4 12a8 8 0 1 0 2.4-5.7 M4 4v4.5h4.5";

/** a window over the compare grid that owns the keys (the Lightbox's own list) */
const OVER = "[data-library-host] > *, .cs-menu, [data-save-picker], .rs-modal-ov";

/** an item's kind and its Lightbox props (CompareLightbox's kindOf) */
export type CompareKind = {
  kind: string;
  props: { variant?: LbVariant; onDownload?: LbDownload; saved?: LbSaved; actions?: (item: LbItem) => ReactNode; characterHint?: string | null };
};

/** one tile: the picture (a variant while small) or the video (muted, looped, played by the grid) */
function Tile({ item, no, h, w, onOpen, onVideo, onShape }: { item: LbItem; no: number; h: number; w: number; onOpen: () => void; onVideo: (key: string, v: HTMLVideoElement | null) => void; onShape: (key: string, ar: number) => void }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const { key, video } = item;
  useEffect(() => {
    if (!video) return;
    onVideo(key, ref.current);
    return () => onVideo(key, null);
  }, [key, video, onVideo]);
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const small = w * dpr <= 400;
  return (
    <button type="button" className="lbc-tile" style={{ height: h }} title={CMP_COPY.openTip} onClick={onOpen} data-compare-tile={item.key}>
      {item.video ? (
        <video ref={ref} src={item.url} poster={item.poster ?? posterUrlOf(item.url) ?? undefined} muted loop playsInline preload="metadata" onLoadedMetadata={item.ar > 0 ? undefined : (e) => onShape(item.key, e.currentTarget.videoWidth / e.currentTarget.videoHeight)} />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={small ? thumbUrl(item.thumb ?? item.url, 400) : item.url} alt="" loading="lazy" decoding="async" draggable={false} onError={thumbFallback} onLoad={item.ar > 0 ? undefined : (e) => onShape(item.key, e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
      )}
      <span className="no">{no}</span>
      {item.name ? <span className="nm">{item.name}</span> : null}
    </button>
  );
}

export default function CompareLightbox({
  items,
  onClose,
  variant = "feed",
  onDownload,
  saved,
  actions,
  characterHint = null,
  kindOf,
}: {
  /** the selected items, in the page's order */
  items: readonly LbItem[];
  onClose: () => void;
  /** what the Lightbox opened on one tile shows (the page's own Lightbox props) */
  variant?: LbVariant;
  onDownload?: LbDownload;
  saved?: LbSaved;
  actions?: (item: LbItem) => ReactNode;
  characterHint?: string | null;
  /** a set of two kinds (Saved: reels and outputs) — an item's own Lightbox props; the one opened alone walks the compared
   *  items of its kind. Absent = every item takes the props above. */
  kindOf?: (item: LbItem) => CompareKind;
}) {
  const phone = useIsPhone();
  const n = items.length;
  // the one opened alone (null = the grid)
  const [focus, setFocus] = useState<string | null>(null);
  const focusItem = focus ? items.find((x) => x.key === focus) : undefined;
  const focused = !!focusItem;
  // null = Fit; else the per-row count the viewer chose
  const [cols, setCols] = useState<number | null>(null);
  const [playing, setPlaying] = useState(true);
  const hasVideo = items.some((x) => x.video);

  // the grid's space (its scroller's inner size)
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [space, setSpace] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const read = () => {
      // hidden (a tile open alone): keep the last size, so the tiles and the scroll stay as they were
      if (el.clientWidth === 0) return;
      const cs = getComputedStyle(el);
      const px = (v: string) => parseFloat(v) || 0;
      setSpace({ w: el.clientWidth - px(cs.paddingLeft) - px(cs.paddingRight), h: el.clientHeight - px(cs.paddingTop) - px(cs.paddingBottom) });
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // a shape the page did not know (ar 0) is read from the file once it loads
  const [shapes, setShapes] = useState<ReadonlyMap<string, number>>(() => new Map());
  const onShape = useCallback((key: string, a: number) => {
    if (Number.isFinite(a) && a > 0) setShapes((m) => (m.get(key) === a ? m : new Map(m).set(key, a)));
  }, []);
  // the items with every shape read so far (the Lightbox opened on a tile draws it at its real shape)
  const sized = useMemo(() => items.map((x) => (x.ar > 0 || !shapes.get(x.key) ? x : { ...x, ar: shapes.get(x.key) ?? 0 })), [items, shapes]);
  // the Lightbox's walk: the compared items (of the open one's kind)
  const walk = useMemo(() => (kindOf && focusItem ? sized.filter((x) => kindOf(x).kind === kindOf(focusItem).kind) : sized), [sized, kindOf, focusItem]);
  const ar = useMemo(() => boxArOf(sized), [sized]);
  const fitCols = fitColsOf(n, space.w, space.h, ar);
  const per = cols === null ? fitCols : clampCols(cols, n);
  const rows = Math.ceil(n / per);
  const tileH = tileHeightOf(per, rows, space.w, space.h, ar, cols === null);
  const tileW = Math.max(40, (space.w - (per - 1) * CMP_GAP) / per);
  const maxCols = Math.max(1, Math.min(n, CMP_MAX_COLS));
  const bigger = useCallback(() => setCols(Math.max(1, per - 1)), [per]);
  const smaller = useCallback(() => setCols(Math.min(maxCols, per + 1)), [per, maxCols]);

  // the videos: on screen and Play all → playing; off screen, Pause all, or a tile open alone → paused
  const vids = useRef(new Map<string, HTMLVideoElement>());
  const seen = useRef(new Set<HTMLVideoElement>());
  const io = useRef<IntersectionObserver | null>(null);
  const live = playing && !focused;
  const liveRef = useRef(live);
  const sync = useCallback((v: HTMLVideoElement) => {
    if (liveRef.current && seen.current.has(v)) void v.play().catch(() => {});
    else v.pause();
  }, []);
  useEffect(() => {
    liveRef.current = live;
    vids.current.forEach(sync);
  }, [live, sync]);
  useEffect(() => {
    const root = gridRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const v = e.target as HTMLVideoElement;
          if (e.isIntersecting) seen.current.add(v);
          else seen.current.delete(v);
          sync(v);
        }
      },
      { root, rootMargin: "200px 0px" },
    );
    io.current = obs;
    vids.current.forEach((v) => obs.observe(v));
    return () => {
      obs.disconnect();
      io.current = null;
    };
  }, [sync]);
  // a tile's video joins (v) or leaves (null) the grid — called from the tile's effect, never in render
  const onVideo = useCallback((key: string, v: HTMLVideoElement | null) => {
    const old = vids.current.get(key);
    if (old && old !== v) {
      io.current?.unobserve(old);
      seen.current.delete(old);
      vids.current.delete(key);
    }
    if (v) {
      vids.current.set(key, v);
      io.current?.observe(v);
    }
  }, []);
  const restart = () => {
    for (const v of vids.current.values()) v.currentTime = 0;
    setPlaying(true);
    vids.current.forEach(sync);
  };

  // focus: into the dialog on open, back to the opener on close
  const rootRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  // back from a tile opened alone: the grid takes the focus again
  useEffect(() => {
    if (!focused) rootRef.current?.focus({ preventScroll: true });
  }, [focused]);

  // the grid's keys (not while a tile is open alone — the Lightbox owns them then)
  useEffect(() => {
    if (focused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector(OVER)) return;
      const t = e.target as HTMLElement | null;
      const root = rootRef.current;
      if (e.key === "Tab" && root) {
        const stops = Array.from(root.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled])")).filter((el) => el.getClientRects().length > 0);
        const at = document.activeElement;
        const k = tabWrapOf(stops.length, at instanceof HTMLElement ? stops.indexOf(at) : -1, e.shiftKey);
        if (k !== null) {
          e.preventDefault();
          e.stopPropagation();
          (k < 0 ? root : stops[k]).focus();
        }
        return;
      }
      const own = () => {
        e.preventDefault();
        e.stopPropagation();
      };
      if (e.key === "Escape") {
        own();
        onClose();
      } else if (e.key === "-" || e.key === "_") {
        own();
        smaller();
      } else if (e.key === "+" || e.key === "=") {
        own();
        bigger();
      } else if (e.key === " " && !(t && t.closest("button, input"))) {
        own();
        if (hasVideo) setPlaying((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [focused, onClose, smaller, bigger, hasVideo]);

  // on <body>: a set bar may sit inside glass (a backdrop-filter makes a fixed child relative to it)
  if (typeof document === "undefined") return null;
  return createPortal(
    <>
      <div ref={rootRef} className="lbc-root" role="dialog" aria-modal="true" aria-label={CMP_COPY.title} tabIndex={-1} data-lightbox data-compare hidden={focused}>
        <div className="lbc-top">
          <span className="t">{CMP_COPY.title}</span>
          <span className="meta">{CMP_COPY.count(n)}</span>
          <span className="sp" />
          <div className="lbc-size" role="group" aria-label={CMP_COPY.size}>
            <button type="button" className={`lb-btn lbc-fit${cols === null ? " on" : ""}`} title={CMP_COPY.fitTip} aria-pressed={cols === null} onClick={() => setCols(null)} data-compare-fit>
              {CMP_COPY.fit}
            </button>
            <button type="button" className="lb-btn" title={CMP_COPY.bigger} aria-label={CMP_COPY.bigger} disabled={per <= 1} onClick={bigger}>
              <Svg size={14} d={I_PLUS} sw={2} />
            </button>
            {!phone && (
              <input
                type="range"
                className="lbc-range"
                min={1}
                max={maxCols}
                step={1}
                // left = bigger (fewer per row), right = smaller
                value={maxCols + 1 - per}
                aria-label={CMP_COPY.size}
                aria-valuetext={CMP_COPY.perRow(per)}
                onChange={(e) => setCols(maxCols + 1 - Number(e.currentTarget.value))}
                disabled={maxCols <= 1}
                data-compare-size
              />
            )}
            <button type="button" className="lb-btn" title={CMP_COPY.smaller} aria-label={CMP_COPY.smaller} disabled={per >= maxCols} onClick={smaller}>
              <Svg size={14} d={I_MINUS} sw={2} />
            </button>
            <span className="per" data-compare-per>
              {CMP_COPY.perRow(per)}
            </span>
          </div>
          {hasVideo && (
            <>
              <button type="button" className="lb-btn" title={playing ? CMP_COPY.pauseAll : CMP_COPY.playAll} aria-label={playing ? CMP_COPY.pauseAll : CMP_COPY.playAll} onClick={() => setPlaying((p) => !p)} data-compare-play>
                <Svg size={12} d={playing ? I_PAUSE : I_PLAY} fill />
              </button>
              <button type="button" className="lb-btn" title={CMP_COPY.restartTip} aria-label={CMP_COPY.restart} onClick={restart} data-compare-restart>
                <Svg size={15} d={I_RESTART} />
              </button>
            </>
          )}
          {!phone && <span className="keys">{CMP_COPY.keys}</span>}
          <button type="button" className="lb-btn" title={CMP_COPY.close} aria-label={CMP_COPY.close} onClick={onClose} data-compare-close>
            <Svg size={12} d={I_X} sw={2.4} />
          </button>
        </div>
        <div ref={gridRef} className={`lbc-grid${cols === null ? " fit" : ""}`} style={{ gridTemplateColumns: `repeat(${per}, minmax(0, 1fr))`, gap: CMP_GAP }}>
          {space.w > 0 &&
            items.map((x, i) => <Tile key={x.key} item={x} no={i + 1} h={tileH} w={tileW} onOpen={() => setFocus(x.key)} onVideo={onVideo} onShape={onShape} />)}
        </div>
      </div>
      {focused && focusItem && (
        <Lightbox items={walk} openKey={focus} onOpen={setFocus} {...{ variant, onDownload, saved, actions, characterHint, ...(kindOf ? kindOf(focusItem).props : {}) }} />
      )}
    </>,
    document.body,
  );
}

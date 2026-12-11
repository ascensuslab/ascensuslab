"use client";

// Compare's grid (CP1): the Lightbox's stage in compare mode (Lightbox.tsx draws its top bar, Details and strip around
// it). Every cell has the same size; each picture / video sits in it at its OWN shape (no black bars), rounded like the
// Lightbox's stage, numbered. The current item (the one Details and Download are on) wears the ring.
//   - Fit (cols null): the per-row count that shows every item on one screen at the biggest size; else `cols` per row and
//     the grid scrolls. The count used is reported to the Lightbox (onLayout) for its size control.
//   - Videos play muted and looped, all at once; only the ones on screen decode (an IntersectionObserver pauses the rest).
//     `playing` false pauses them all; `restart` bumping starts them all at 0, together.
//   - Pictures: the 400 px variant while a cell is small, the original once it is wider than that.
//   - PZ2: a pinch (ctrl + wheel, Safari's gesture) over any tile zooms every tile the same, toward the pointer; zoomed
//     in, a drag moves them all (that click does not open the tile); pinching out gives them back whole.
//     The plain wheel still scrolls the grid.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { LbItem } from "@/components/lightbox/lightboxModel";
import ZoomBox from "@/components/lightbox/ZoomBox";
import { ZOOM_WHOLE, type Zoom } from "@/components/lightbox/zoomModel";
import { CMP_COPY, CMP_GAP, CMP_MAX_COLS, boxArOf, clampCols, fitColsOf, tileHeightOf } from "@/components/lightbox/compareModel";
import { displayStillOf } from "@/lib/poster";
import { releaseWhenGone } from "@/components/lightbox/stageVideo";
import { displayUrl, thumbFallback, thumbUrl } from "@/lib/thumb";

/** the media's box inside a cell: its own shape, as big as the cell allows */
function boxOf(ar: number, w: number, h: number): { w: number; h: number } {
  const a = ar > 0 ? ar : 9 / 16;
  const bw = Math.min(w, h * a);
  return { w: Math.round(bw), h: Math.round(bw / a) };
}

function Tile({ item, no, ar, cellW, cellH, on, zoom, onZoom, onOpen, onPick, onVideo, onShape }: {
  item: LbItem;
  no: number;
  /** its shape (the item's, the one read from the file, or the grid's common one until then) */
  ar: number;
  cellW: number;
  cellH: number;
  on: boolean;
  /** PZ2: the grid's one zoom, shared by every tile */
  zoom: Zoom;
  onZoom: (z: Zoom) => void;
  onOpen: () => void;
  onPick: () => void;
  onVideo: (key: string, v: HTMLVideoElement | null) => void;
  onShape: (key: string, ar: number) => void;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const { key, video } = item;
  useEffect(() => {
    if (!video) return;
    const v = ref.current;
    onVideo(key, v);
    return () => {
      onVideo(key, null);
      if (v) releaseWhenGone(v); // the tile's download released when it leaves (stageVideo.ts)
    };
  }, [key, video, onVideo]);
  const box = boxOf(ar, cellW, cellH);
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  // zoomed in, the picture is drawn bigger than its tile: the display variant, not the small one
  const small = box.w * dpr * zoom.s <= 400;
  const rawPoster = item.poster ?? displayStillOf(item.url);
  const poster = rawPoster ? thumbUrl(rawPoster, 400) : undefined;
  return (
    <div className="lbc-cell" style={{ height: cellH }}>
      <button
        type="button"
        className={`lbc-media${on ? " on" : ""}`}
        style={{ width: box.w, height: box.h }}
        title={CMP_COPY.openTip}
        aria-current={on || undefined}
        onClick={onOpen}
        onFocus={onPick}
        data-compare-tile={key}
      >
        <ZoomBox zoom={zoom} onZoom={onZoom} wheel="page" className="soft">
          {video ? (
            <video ref={ref} src={item.url} poster={poster} muted loop playsInline preload="metadata" onLoadedMetadata={item.ar > 0 ? undefined : (e) => onShape(key, e.currentTarget.videoWidth / e.currentTarget.videoHeight)} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={small ? thumbUrl(item.thumb ?? item.url, 400) : displayUrl(item.url)} alt="" loading="lazy" decoding="async" draggable={false} onError={thumbFallback} onLoad={item.ar > 0 ? undefined : (e) => onShape(key, e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
          )}
        </ZoomBox>
        <span className="no">{no}</span>
      </button>
    </div>
  );
}

export default function CompareGrid({ items, current, cols, playing, restart, onOpen, onPick, onShape, onLayout }: {
  items: readonly LbItem[];
  /** the current item's key (the ring; scrolled into view when it changes) */
  current: string | null;
  /** per row; null = Fit */
  cols: number | null;
  playing: boolean;
  /** bumped = every video from the start */
  restart: number;
  /** a click: that item alone */
  onOpen: (key: string) => void;
  /** a tile focused (Tab): it becomes the current one */
  onPick: (key: string) => void;
  /** a shape read from a file the page had none for */
  onShape: (key: string, ar: number) => void;
  /** the count used and the most offered (the Lightbox's size control) */
  onLayout: (l: { per: number; max: number }) => void;
}) {
  const n = items.length;
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [space, setSpace] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const read = () => {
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

  const ar = useMemo(() => boxArOf(items), [items]);
  // PZ2: one zoom for every tile — a pinch (or ctrl + wheel) over one zooms all of them toward the same spot, a drag moves all
  const [zoom, setZoom] = useState<Zoom>(ZOOM_WHOLE);
  const per = cols === null ? fitColsOf(n, space.w, space.h, ar) : clampCols(cols, n);
  const max = Math.max(1, Math.min(n, CMP_MAX_COLS));
  const rows = Math.ceil(n / per);
  const cellH = tileHeightOf(per, rows, space.w, space.h, ar, cols === null);
  const cellW = Math.max(40, (space.w - (per - 1) * CMP_GAP) / per);
  useEffect(() => onLayout({ per, max }), [per, max, onLayout]);

  // the current one stays in view (the strip, ← →)
  useEffect(() => {
    if (!current) return;
    gridRef.current?.querySelector(`[data-compare-tile="${CSS.escape(current)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);

  // the videos (see the header)
  const vids = useRef(new Map<string, HTMLVideoElement>());
  const seen = useRef(new Set<HTMLVideoElement>());
  const io = useRef<IntersectionObserver | null>(null);
  const liveRef = useRef(playing);
  const sync = useCallback((v: HTMLVideoElement) => {
    if (liveRef.current && seen.current.has(v)) void v.play().catch(() => {});
    else v.pause();
  }, []);
  useEffect(() => {
    liveRef.current = playing;
    vids.current.forEach(sync);
  }, [playing, sync]);
  useEffect(() => {
    if (!restart) return;
    for (const v of vids.current.values()) v.currentTime = 0;
    vids.current.forEach(sync);
  }, [restart, sync]);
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

  return (
    <div
      ref={gridRef}
      className={`lbc-grid${cols === null ? " fit" : ""}`}
      style={{ gridTemplateColumns: `repeat(${per}, minmax(0, 1fr))`, gap: CMP_GAP }}
      onClick={(e) => e.stopPropagation()}
      data-compare-grid
    >
      {space.w > 0 &&
        items.map((x, i) => (
          <Tile key={x.key} item={x} no={i + 1} ar={x.ar > 0 ? x.ar : ar} cellW={cellW} cellH={cellH} on={x.key === current} zoom={zoom} onZoom={setZoom} onOpen={() => onOpen(x.key)} onPick={() => onPick(x.key)} onVideo={onVideo} onShape={onShape} />
        ))}
    </div>
  );
}

"use client";

// The composer's pictures grid (Create · Studio, 2026-12-01 — handoff section 3): 72×128 cells (9:16), as many columns
// as fit, more rows as needed. In: drop files, drag from the feed / the lightbox / the library sheet, or the + cell (the
// library sheet). Each tile: a tick (used or not — unticked stays, dimmed, without a number), × on hover, drag to
// reorder. The numbers are places among the ticked tiles per kind (img1, img2…, vid1…) and follow a drag live.

import { useMemo, type CSSProperties } from "react";
import type { StudioPic } from "@/lib/studio/play";
import { tagsOf } from "@/lib/studio/tags";
import { moved, useReorder } from "@/components/ui/useReorder";
import { DropHint, type MediaDrop } from "@/components/ui/useMediaDrop";
import { dragPicProps } from "@/lib/mediaDrop";
import { Icon } from "@/components/blueprints/bits";
import { Media } from "@/components/studio/play/shared";
import { fmtClock } from "@/components/feed/feedItems";

/** a reel's small ▶ (drawn, not a character: some fonts paint ▶ as an emoji) */
export function PlayMark() {
  return (
    <svg width={6} height={7} viewBox="0 0 6 7" aria-hidden>
      <path d="M0 0l6 3.5L0 7z" fill="currentColor" />
    </svg>
  );
}

export default function PicGrid({ pics, seconds, refused, drop, onTick, onRemove, onMove, onAdd, onOpen, holes = 0, cell, numbering = tagsOf }: {
  pics: readonly StudioPic[];
  /** a reel's length (its tile shows it) */
  seconds: (url: string) => number | null;
  /** a kind the model never takes: greyed, the reason in its tooltip */
  refused: (p: StudioPic) => string | null;
  drop: MediaDrop;
  onTick: (url: string) => void;
  onRemove: (url: string) => void;
  onMove: (from: number, to: number) => void;
  /** the + cell (the library sheet) */
  onAdd: () => void;
  /** a click on a tile (see it big) */
  onOpen?: (url: string) => void;
  /** empty dashed cells after the + (the room the design shows) */
  holes?: number;
  /** the cell size (the helper's grid is bigger) */
  cell?: { w: number; h: number };
  /** each ticked tile's number (the composer's img1 / vid1; the helper's 1, 2…) */
  numbering?: (pics: readonly { kind: "image" | "video"; off?: boolean }[]) => string[];
}) {
  const reorder = useReorder(onMove);
  // the numbers while a tile is dragged: as if it were dropped where it hovers
  const order = useMemo(() => (reorder.dragging !== null && reorder.target !== null ? moved(pics, reorder.dragging, reorder.target) : pics), [pics, reorder.dragging, reorder.target]);
  const tags = useMemo(() => {
    const t = numbering(order);
    return new Map(order.map((p, i) => [p.url, t[i]] as const));
  }, [order, numbering]);
  const style = (cell ? { "--cw": `${cell.w}px`, "--ch": `${cell.h}px` } : undefined) as CSSProperties | undefined;
  return (
    <div className={`cs-grid${drop.over ? " over" : ""}`} style={style} {...drop.bind} data-pics>
      <DropHint drop={drop} />
      {pics.map((p, i) => {
        const tag = tags.get(p.url) ?? "";
        const why = refused(p);
        const s = p.kind === "video" ? seconds(p.url) : null;
        return (
          <div
            key={p.url}
            className={`cs-cell${p.off ? " off" : ""}${why ? " no" : ""}${reorder.dragging === i ? " lift" : ""}${reorder.target === i && reorder.dragging !== i ? " target" : ""}`}
            title={why ?? `${p.label || "Picture"}${p.from ? ` · ${p.from}` : ""}${p.off ? " · not used" : ""} · drag to move it`}
            {...reorder.itemProps(i, dragPicProps(p).onDragStart)}
          >
            <button type="button" className="m" onClick={() => onOpen?.(p.url)} aria-label={`See ${p.label || tag || "it"} bigger`} tabIndex={-1}>
              <Media url={p.url} kind={p.kind} />
            </button>
            <button
              type="button"
              className={`ck${p.off ? "" : " on"}`}
              onClick={() => onTick(p.url)}
              aria-pressed={!p.off}
              aria-label={p.off ? "Not used: tick to use it" : `${tag}: used, untick to leave it out`}
              title={why ?? (p.off ? "Not used: tick to use it" : "Used: untick to leave it out")}
            >
              {p.off ? null : Icon.check(10)}
            </button>
            {tag ? (
              <span className="at">
                {tag}
                {s ? (
                  <span className="len">
                    <PlayMark />
                    {fmtClock(s)}
                  </span>
                ) : null}
              </span>
            ) : s ? (
              <span className="at">{fmtClock(s)}</span>
            ) : null}
            <button type="button" className="rx" onClick={() => onRemove(p.url)} aria-label={`Remove ${p.label || "it"}`} title="Remove">
              {Icon.x(9)}
            </button>
          </div>
        );
      })}
      <button type="button" className="cs-cell add" onClick={onAdd} aria-label="Add a picture" title="Characters, Library, Saved, Trending, your results, Upload">
        {Icon.plus(18)}
      </button>
      {Array.from({ length: holes }, (_, i) => (
        <span key={i} className="cs-cell hole" aria-hidden />
      ))}
    </div>
  );
}

"use client";

// A ×n swap row as ONE joined group in a 9:16 grid (grid-groups / uniform 2026-09-29 — design/handoff-image
// 3/GALLERY-BATCH.md, turn 6 "Joined, no bars"). Moved here out of SwapTile / VideoGallery unchanged
// (cap3-history, 2026-09-29 — Daniel: "history tab doesn't show all variations from a batch") so History ›
// Videos and the character page's row draw the Studio's group with their own cards:
//   batchCount    — how many cards a swap row takes in the Studio (done: its graded images; before that and
//                   failed: the batch it asked for, ≤ 8); 0 = one tile. pageBatchCount — the same outside
//                   the Studio, but a failed row stays ONE tile (the red card: there is no picture to show).
//   batchPieces   — the grid's row flow: the newest-first list walked with the column cursor, every tile one
//                   column, a batch of n cut where a row ends — [min(n, cols left), then whole rows, …].
//   useGridCols   — the grid's column count, read off its computed template on mount and every resize.
//   GroupPieces   — the pieces as grid items: one .st-vgroup per piece (`span k`, --k = k), the page's cards
//                   in it (`cell(k, at)` — its track, and whether the piece's outside corners fall on its
//                   left / right), the .sz row sizer last. The look is stone.css's .st-vgroup / .sz / .st-gpic:
//                   3 px joins, 4 px where two pictures touch, the grid's --vrad outside; --vgap = its gap.

import { Fragment, useCallback, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { swapOf } from "@/components/studio/studioJobs";
import { isSwapJob, type Job } from "@/lib/jobs";

/** How many cards a swap row shows as ONE joined group in the gallery: once it is done, its graded
 *  images; before that (the optimistic card, pending, processing — and failed) the batch it asked
 *  for (params.swap.batch, ≤ 8); 0 for one picture (a single tile). The gallery's row flow
 *  (batchPieces) and the tile agree through this. */
export function batchCount(j: Job): number {
  const n = j.status === "done" ? (j.images?.length ?? 0) : Math.min(8, Math.floor(swapOf(j)?.batch ?? 1));
  return n > 1 ? n : 0;
}

/** batchCount on the pages outside the Studio (History, the character page): a swap row only, and a
 *  failed one stays one tile (the red card with its reason — a failed row has no pictures). */
export const pageBatchCount = (j: Job): number => (isSwapJob(j) && j.status !== "error" ? batchCount(j) : 0);

/** The Studio gallery's count: a swap row's batchCount, 0 for everything else. */
const studioCount = (j: Job): number => (isSwapJob(j) ? batchCount(j) : 0);

/** The row flow of a grid (GALLERY-BATCH.md "Rows"): walk the newest-first list with the column
 *  cursor; every tile takes one column, a batch of n (`count` — the Studio's batchCount by default)
 *  takes n and is cut where a row ends — [min(n, cols left), then whole rows, …]. → per batch (job id),
 *  its pieces' sizes in order. */
export function batchPieces(list: readonly Job[], cols: number, count: (j: Job) => number = studioCount): Map<string, number[]> {
  const out = new Map<string, number[]>();
  const w = Math.max(1, Math.floor(cols));
  let at = 0; // the column the next cell starts in
  for (const j of list) {
    const n = count(j);
    if (!n) {
      at = (at + 1) % w;
      continue;
    }
    const pieces: number[] = [];
    for (let left = n; left > 0; ) {
      const take = Math.min(left, w - at);
      pieces.push(take);
      left -= take;
      at = (at + take) % w;
    }
    out.set(j.id, pieces);
  }
  return out;
}

/** The grid's column count, read off its computed template ("190px 190px …" — one length per track)
 *  when it mounts and on every resize (the phone breakpoint changes 7 → 3). `fallback` until then. */
export function useGridCols(fallback: number): [(el: HTMLDivElement | null) => void, number] {
  const [cols, setCols] = useState<number | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el) return;
    const read = () => {
      const tracks = getComputedStyle(el).gridTemplateColumns;
      if (!tracks || tracks === "none" || tracks.includes("(")) return; // not laid out as a grid yet
      const n = tracks.trim().split(/\s+/).length;
      if (n > 0) setCols(n);
    };
    read();
    observer.current = new ResizeObserver(read);
    observer.current.observe(el);
  }, []);
  return [ref, cols ?? fallback];
}

/** Where a card sits in its piece: its track (1-based — placed explicitly: the row sizer spans the
 *  whole piece) and whether the piece's outside corners fall on its left / right side. */
export type PieceSpot = { col: number; edgeL: boolean; edgeR: boolean };

/** A batch's pieces as given by the row flow when they add up to `count`; else the whole batch. */
export const pieceSizes = (pieces: readonly number[] | undefined, count: number): readonly number[] =>
  pieces?.length && pieces.reduce((a, b) => a + b, 0) === count ? pieces : [count];

/** The joined group of one ×n row as grid items (see the header): one .st-vgroup per piece, card k
 *  (0-based, output order across the pieces) drawn by the page's `cell`. `className` goes on every
 *  piece (History's "cur" / "pk" rings). */
export function GroupPieces({
  id,
  count,
  pieces,
  className,
  cell,
}: {
  /** data-id on each piece (the row's id) */
  id: string;
  count: number;
  /** the row flow's pieces (batchPieces); absent / not adding up = [count] */
  pieces?: readonly number[];
  className?: string;
  cell: (k: number, at: PieceSpot) => ReactNode;
}) {
  const sizes = pieceSizes(pieces, count);
  const starts = sizes.map((_, p) => sizes.slice(0, p).reduce((a, b) => a + b, 0));
  return (
    <>
      {sizes.map((size, p) => (
        <div
          key={p}
          className={className ? `st-vgroup ${className}` : "st-vgroup"}
          data-id={id}
          data-piece={`${p + 1}/${sizes.length}`}
          style={{ gridColumn: `span ${size}`, "--k": size } as CSSProperties}
        >
          {Array.from({ length: size }, (_, q) => (
            <Fragment key={starts[p] + q}>{cell(starts[p] + q, { col: q + 1, edgeL: q === 0, edgeR: q === size - 1 })}</Fragment>
          ))}
          {/* sizes the row: one normal card (the grid's column) at 9:16 */}
          <i className="sz" aria-hidden />
        </div>
      ))}
    </>
  );
}

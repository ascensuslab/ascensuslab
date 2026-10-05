"use client";

// Bulk › Photos grid (2026-09-29): ClipGrid's twin for pictures — 8 columns of 9:16 tiles (radius
// 12, gap 8; the photo cover, faces kept near the top), its size top-right ("1080×1350", once
// read), ✕ on hover; caption "p-001 · IMG_3649.jpg". A photo uploads as soon as it is added
// (useBulkPhotos): the shimmer + "uploading" until its storage URL is back; a failed upload rings
// the tile red with "upload failed · retry" (the reason in its tooltip and in the caption, red).
// While Queue creates the batch (locked) nothing is added or removed. The last cell is the dashed
// "Add photos · n / 50" tile.
// Selection (bulk-l, 2026-09-29 — the clips grid's R8 selection): click = that photo alone (again =
// none), ⌘/ctrl-click toggles, shift-click = a range — the parent owns the set (useRangeSelect) and
// the bar edits the selection's clothing / notes. A selected tile wears the --select ring. Each tile
// shows what it runs with: an "own notes" badge when it has its own notes, and bottom-right the
// clothing as a 26 px 1:1 thumb (its own at full opacity, the batch's at 55 %, none = nothing).

import type { KeyboardEvent } from "react";
import type { PhotoLook, StagedPhoto } from "@/components/bulk/useBulkPhotos";
import { MAX_SWAP_PHOTOS } from "@/components/bulk/useBulkPhotos";
import { LookThumbs, type ClickMods } from "@/components/bulk/ClipGrid";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

const modsOf = (e: { metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }): ClickMods => ({
  toggle: e.metaKey || e.ctrlKey,
  range: e.shiftKey,
});

/** "p-001" — a staged photo's id in the grid (and, later, the monitor). */
export const photoId = (i: number) => `p-${String(i + 1).padStart(3, "0")}`;

function PhotoTile({
  p,
  index,
  look,
  selected,
  locked,
  onOpen,
  onRemove,
  onRetry,
  hint,
}: {
  p: StagedPhoto;
  index: number;
  /** what it runs with (its own clothing / notes, else the batch's) */
  look: PhotoLook | undefined;
  selected: boolean;
  locked: boolean;
  onOpen: (mods: ClickMods) => void;
  onRemove: () => void;
  onRetry: () => void;
  /** the tile's tooltip after the name (default: Bulk › Photos' "click to give it its own clothing or notes") */
  hint?: string;
}) {
  const failed = !p.url && !p.uploading && !!p.error;
  return (
    <div className={`st-clipcell${selected ? " st-clipsel" : ""}`}>
      <div
        className={`st-tile st-cliptile st-phototile${failed ? " bad" : ""}`}
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        aria-label={`${photoId(index)} · ${p.name}${p.uploading ? " · uploading" : failed ? " · upload failed" : ""}`}
        title={failed ? p.error : `${p.name} — ${hint ?? "click to give it its own clothing or notes"}`}
        onMouseDown={(e) => {
          if (e.shiftKey) e.preventDefault(); // no text selection on a shift-click range
        }}
        onClick={(e) => onOpen(modsOf(e))}
        onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen(modsOf(e));
          }
        }}
      >
        {/* a blob: preview passes thumbUrl untouched; our storage gets the 400 px preview */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={thumbUrl(p.preview, 400)} alt="" onError={thumbFallback} draggable={false} />
        {p.width && p.height && !p.uploading && !failed ? (
          <span className="st-cliplen">
            {p.width}×{p.height}
          </span>
        ) : null}
        {p.uploading && (
          <>
            <span className="st-shimmer" />
            <span className="st-clipflag mid">uploading</span>
          </>
        )}
        {failed && (
          <button
            type="button"
            className="st-clipflag err"
            title={`${p.error} — click to try again`}
            disabled={locked}
            onClick={(e) => {
              e.stopPropagation();
              onRetry();
            }}
          >
            upload failed · retry
          </button>
        )}
        {look?.taskOwn && (
          <span className="st-clipown" title={`Its own notes: ${look.task}`}>
            own notes
          </span>
        )}
        {look?.clothing && !failed && (
          <LookThumbs outfit={{ item: look.clothing, own: look.clothingOwn }} background={null} unit="this photo" />
        )}
        {!locked && (
          <button
            type="button"
            className="st-x"
            title="Remove"
            aria-label={`Remove ${p.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
          >
            ✕
          </button>
        )}
      </div>
      <span className={`st-clipcap${failed ? " bad" : ""}`} title={failed ? p.error : p.name}>
        <span className="num">{photoId(index)}</span> · {failed ? p.error : p.name}
      </span>
    </div>
  );
}

export default function PhotoGrid({
  photos,
  looks,
  selected,
  locked,
  onOpen,
  onRemove,
  onRetry,
  onAdd,
  tileHint,
  addHint = "jpg · png · webp — drop, click or paste; each becomes one swap",
}: {
  photos: readonly StagedPhoto[];
  /** what each photo runs with (the store's looks) */
  looks: Readonly<Record<string, PhotoLook>>;
  /** the selected photos (ringed) */
  selected: ReadonlySet<string>;
  /** mid-queue: nothing is added or removed */
  locked: boolean;
  onOpen: (id: string, mods: ClickMods) => void;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
  onAdd: () => void;
  /** Bulk › Carousels (2026-10-04): the tile's tooltip after the name, and the add tile's */
  tileHint?: string;
  addHint?: string;
}) {
  const full = photos.length >= MAX_SWAP_PHOTOS;
  return (
    <div className="st-clipgrid st-photogrid">
      {photos.map((p, i) => (
        <PhotoTile
          key={p.id}
          p={p}
          index={i}
          look={looks[p.id]}
          selected={selected.has(p.id)}
          locked={locked}
          onOpen={(mods) => onOpen(p.id, mods)}
          onRemove={() => onRemove(p.id)}
          onRetry={() => onRetry(p.id)}
          hint={tileHint}
        />
      ))}
      <button
        type="button"
        className="st-dash st-clipadd"
        disabled={full || locked}
        title={full ? `A batch takes at most ${MAX_SWAP_PHOTOS} photos` : addHint}
        onClick={onAdd}
      >
        <span className="plus">+</span>
        <span>{full ? "Full" : "Add photos"}</span>
        <span className="num">
          {photos.length} / {MAX_SWAP_PHOTOS}
        </span>
      </button>
    </div>
  );
}

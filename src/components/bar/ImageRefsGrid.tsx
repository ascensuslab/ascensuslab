"use client";

// Studio › Image's "More references" (2026-09-29 — design/…/handoff-image/IMAGE.md §1 "Middle
// left", with Daniel's override: per run, never stored on the character). The optional pictures
// after the canvas and the character's three, in <imageN> order. Uniform (2026-09-29): the column
// takes the 330 px of the video bar's Outfit · Background · Props, in their heading style and slot
// width:
//   head    — "More references" (13/700 on the 22 px line) + the 22 px folder button "Open wardrobe"
//             (the finder in outfit kind; picking one makes it the Clothing and turns it on) +
//             "optional";
//   grid    — slots 102 px wide, 3 a row (the wardrobe slots' width and radius 12, cover on white):
//             up to 3 tiles = one row of full-height slots (102 × 180, the Outfit / Background slot);
//             4–6 = two rows (102 × 84):
//             Clothing first — the picked outfit with a 26×16 on / off switch top-right (off = the
//             photo's own clothes stay; the picture dims, "Clothing off"; its token is in the
//             tooltip and the hover peek — the tile has no room for both), ✕ top-left on hover
//             (none), a click on it opens the wardrobe again; nothing picked = the dashed
//             "+ clothing" tile (→ the wardrobe). Then the extras in order (≤ 5, ✕ on hover,
//             tooltip "Mention it in your notes to use it", like Props), then a dashed "+" while
//             there is room (a file input; pictures dropped anywhere on the grid are added too).
//   Tokens on the tiles are the ones the server gives them: clothing <image5> when on, the extras
//   right after it (so they start at @Image5 when the clothing is off).
// Bulk › Photos (bulk-l, 2026-09-29 — R8's per-clip looks for photos), all optional: `scope` = the line
//   under the head ("every photo" / "for p-003" / "for 4 selected photos"; a selection reads --text)
//   with the "Batch’s" link at its end (`onBatch`: the selection back to the batch's clothing); the
//   Clothing tile then shows the selection's — `clothingInherited` = the batch's at 55 % with a
//   "batch’s" badge, `clothingSwitch` false = no on / off switch (a selection's pick is on by being
//   picked), `clothingEmpty` = the dashed tile's words ("Mixed · pick to set all", "No clothing").
// Pure and props-driven (the bar owns the form, the finder and the hover peek).

import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { FolderIcon } from "@/components/bar/WardrobeRow";
import { thumbFallback, thumbUrl } from "@/lib/thumb";

export type ImageRefTile = { key: string; src: string; name: string; token?: string; uploading?: boolean };

export type ImageRefsGridProps = {
  /** the picked outfit (null = none) */
  clothing: { src: string; name: string } | null;
  clothingOn: boolean;
  /** "@Image5" — only while it is on */
  clothingToken?: string;
  onClothingOn: (on: boolean) => void;
  onClothingClear: () => void;
  onOpenWardrobe: () => void;
  extras: ImageRefTile[];
  max: number;
  onAddFiles: (files: File[]) => void;
  /** a picture dragged in by link (our storage) */
  onAddUrl: (url: string) => void;
  onRemoveExtra: (key: string) => void;
  /** a tile hovered ("clothing" / an extra's key) + its element, or left (null) — the bar peeks it */
  onHover?: (key: string | null, el?: HTMLElement | null) => void;
  /** Bulk: what the Clothing tile edits, under the head ("every photo" / "for p-003") */
  scope?: ReactNode;
  /** Bulk: the scope is a selection (the line reads --text) */
  scopeSel?: boolean;
  /** Bulk: a note after the scope ("2 use their own") */
  scopeNote?: string;
  /** Bulk: given → the "Batch’s" link at the scope line's end */
  onBatch?: () => void;
  /** Bulk: the clothing shown is the batch's (55 %, "batch’s") */
  clothingInherited?: boolean;
  /** the on / off switch on the Clothing tile (default shown) */
  clothingSwitch?: boolean;
  /** the dashed tile's words when there is no clothing (default "+ clothing") */
  clothingEmpty?: { label: ReactNode; sub?: ReactNode; title?: string };
};

const imagesOf = (list: FileList | null | undefined): File[] => Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
const USE = "Mention it in your notes to use it";

export default function ImageRefsGrid({
  clothing,
  clothingOn,
  clothingToken,
  onClothingOn,
  onClothingClear,
  onOpenWardrobe,
  extras,
  max,
  onAddFiles,
  onAddUrl,
  onRemoveExtra,
  onHover,
  scope,
  scopeSel,
  scopeNote,
  onBatch,
  clothingInherited,
  clothingSwitch = true,
  clothingEmpty,
}: ImageRefsGridProps) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const room = max - extras.length;
  // up to 3 tiles (the clothing, ≤ 1 extra, the "+"): one row of full-height slots — the Outfit /
  // Background slot to the pixel; more: two rows
  const tiles = 1 + extras.length + (room > 0 ? 1 : 0);
  const add = (files: File[]) => {
    const take = files.slice(0, Math.max(0, room));
    if (take.length) onAddFiles(take);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const files = imagesOf(e.dataTransfer.files);
    if (files.length) return add(files);
    const url = e.dataTransfer.getData("text/uri-list") || e.dataTransfer.getData("text/plain");
    if (url && room > 0) onAddUrl(url);
  };
  return (
    <div className="st-irefs">
      <div className="st-irefs-head">
        <span className="st-h">More references</span>
        <button type="button" className="st-fold" title="Open wardrobe" aria-label="Open wardrobe" onClick={onOpenWardrobe}>
          <FolderIcon />
        </button>
        <span className="st-spacer" />
        <span className="o">optional</span>
      </div>
      {scope !== undefined && (
        <div className="st-irefs-scope">
          <span className={`st-bslot-scope${scopeSel ? " on" : ""}`} title={typeof scope === "string" ? scope : undefined}>
            {scope}
            {scopeNote && <span className="n"> · {scopeNote}</span>}
          </span>
          {onBatch && (
            <button type="button" className="st-link" title="Back to the batch’s clothing" onClick={onBatch}>
              Batch’s
            </button>
          )}
        </div>
      )}
      <div
        className={`st-irefs-grid${tiles <= 3 ? " one" : ""}${over ? " over" : ""}`}
        onDragOver={(e) => {
          if (room > 0 && (e.dataTransfer.types.includes("Files") || e.dataTransfer.types.includes("text/uri-list"))) {
            e.preventDefault();
            if (!over) setOver(true);
          }
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        {clothing ? (
          <div
            className={`st-iref cloth${clothingOn ? "" : " off"}${clothingInherited ? " inh" : ""}`}
            role="button"
            tabIndex={0}
            title={`${clothing.name}${clothingInherited ? " · the batch’s" : ""}${clothingOn && clothingToken ? ` · ${clothingToken}` : " · off: the photo’s clothes stay"} · click to change`}
            onClick={onOpenWardrobe}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpenWardrobe();
              }
            }}
            onMouseEnter={(e) => onHover?.("clothing", e.currentTarget)}
            onMouseLeave={() => onHover?.(null)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(clothing.src, 200)} alt="" onError={thumbFallback} draggable={false} />
            <span className="bd">{clothingInherited ? "batch’s" : clothingOn ? "Clothing" : "Clothing off"}</span>
            {clothingSwitch && (
              <button
                type="button"
                role="switch"
                aria-checked={clothingOn}
                className={`st-toggle xs${clothingOn ? " on" : ""}`}
                title={clothingOn ? "Clothing on · click to keep the photo’s clothes" : "Clothing off · click to use it"}
                aria-label="Use the clothing reference"
                onClick={(e) => {
                  e.stopPropagation();
                  onClothingOn(!clothingOn);
                }}
              />
            )}
            <button
              type="button"
              className="st-x sm l"
              title="No clothing"
              aria-label="Remove the clothing"
              onClick={(e) => {
                e.stopPropagation();
                onHover?.(null); // the tile unmounts with the pick: no mouseleave would ever close the peek
                onClothingClear();
              }}
            >
              ✕
            </button>
          </div>
        ) : clothingEmpty ? (
          <button type="button" className="st-dash st-iref-none" title={clothingEmpty.title ?? "Pick the clothing from the wardrobe"} onClick={onOpenWardrobe}>
            <b>{clothingEmpty.label}</b>
            {clothingEmpty.sub && <span>{clothingEmpty.sub}</span>}
          </button>
        ) : (
          <button type="button" className="st-dash" title="Pick the clothing from the wardrobe" onClick={onOpenWardrobe}>
            + clothing
          </button>
        )}
        {extras.map((x) => (
          <div
            key={x.key}
            className={`st-iref${x.uploading ? " up" : ""}`}
            title={`${x.name}${x.token && !x.uploading ? ` · ${x.token}` : ""} · ${USE}`}
            onMouseEnter={(e) => onHover?.(x.key, e.currentTarget)}
            onMouseLeave={() => onHover?.(null)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={thumbUrl(x.src, 200)} alt={x.name} onError={thumbFallback} draggable={false} />
            {x.uploading ? <span className="st-shimmer" aria-label="uploading" /> : x.token && <span className="bd num">{x.token}</span>}
            <button
              type="button"
              className="st-x sm"
              title="Remove"
              aria-label={`Remove ${x.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onHover?.(null); // same: the removed tile can't fire mouseleave
                onRemoveExtra(x.key);
              }}
            >
              ✕
            </button>
          </div>
        ))}
        {room > 0 && (
          <button type="button" className="st-dash add" title={`Add an extra picture. ${USE}.`} aria-label="Add an extra picture" onClick={() => input.current?.click()}>
            +
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          add(imagesOf(e.target.files));
          e.target.value = "";
        }}
      />
    </div>
  );
}

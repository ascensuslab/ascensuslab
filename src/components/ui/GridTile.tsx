"use client";

// THE media tile (drop 12 §4/§9) — one class, one renderer, always a <button>.
// Replaces the .rs-hc triple (History <button> / Imports <button> / Models
// <div>): every grid gets the same slot set — CardMedia media, .rs-skel
// loading, TileFail failure, .ov hover meta, .pick/.on selection, .rs-addb,
// .rs-prov — inside one box that never reflows.

import type { DragEvent, KeyboardEvent, ReactNode } from "react";
import CardMedia from "@/components/CardMedia";
import { TileFail } from "@/components/ui/unified";
import type { ThumbWidth } from "@/lib/thumb";

export type GridTileFail = { word: string; reason?: string; money?: string };

export default function GridTile({
  url,
  alt,
  aspect = 3 / 4,
  thumbWidth = 400,
  selected,
  current,
  meta,
  skel,
  fail,
  draggable,
  generationId,
  dragUrl,
  onOpen,
  onPick,
  pickVisible,
  onAdd,
  prov,
  renderMedia,
  title,
  testId,
  children,
}: {
  url?: string | null;
  alt?: string;
  aspect?: number;
  thumbWidth?: ThumbWidth;
  /** .on — picked/selected look (check + inset outline) */
  selected?: boolean;
  /** .cur — the inspector's current item */
  current?: boolean;
  /** mono meta line inside the hover scrim */
  meta?: ReactNode;
  skel?: boolean;
  fail?: GridTileFail | null;
  draggable?: boolean;
  generationId?: string;
  /** button-level drag payload for non-generation grids (uri-list + plain) */
  dragUrl?: string;
  /** primary activation: open/inspect */
  onOpen?: () => void;
  /** selection entry — receives shift for range */
  onPick?: (shift: boolean) => void;
  /** keep the check visible even unhovered (some picked-adjacent states) */
  pickVisible?: boolean;
  onAdd?: (anchor: DOMRect) => void;
  /** provenance badge content (Models) */
  prov?: ReactNode;
  /** media override (e.g. LazyVideo poster-first grids); default = CardMedia */
  renderMedia?: () => ReactNode;
  title?: string;
  testId?: string;
  children?: ReactNode;
}) {
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "Enter" && onOpen) {
      e.preventDefault();
      onOpen();
    }
  };
  return (
    <button
      type="button"
      className={["rs-tile", selected && "on", current && "cur"].filter(Boolean).join(" ")}
      style={{ aspectRatio: String(aspect) }}
      title={title}
      data-testid={testId}
      draggable={Boolean(dragUrl)}
      onDragStart={dragUrl ? (e) => {
        e.dataTransfer.setData("text/uri-list", dragUrl);
        e.dataTransfer.setData("text/plain", dragUrl);
      } : undefined}
      onClick={(e) => {
        if (e.shiftKey && onPick) {
          e.preventDefault();
          onPick(true);
          return;
        }
        if ((e.metaKey || e.ctrlKey) && onPick) {
          onPick(false);
          return;
        }
        onOpen?.();
      }}
      onKeyDown={onKey}
    >
      {!skel && (renderMedia
        ? renderMedia()
        : url && <CardMedia url={url} alt={alt} thumbWidth={thumbWidth}
            draggable={draggable} generationId={generationId} />)}
      {skel && <span className="rs-skel" />}
      {fail && <TileFail word={fail.word} reason={fail.reason} money={fail.money} />}
      {meta != null && !fail && (
        <span className="ov"><span className="meta">{meta}</span></span>
      )}
      {onPick && !fail && (
        <span
          className="pick"
          style={pickVisible ? { opacity: 1 } : undefined}
          role="checkbox"
          aria-checked={selected ?? false}
          tabIndex={-1}
          onClick={(e) => {
            e.stopPropagation();
            onPick(e.shiftKey);
          }}
        >
          {selected ? "✓" : ""}
        </span>
      )}
      {onAdd && !fail && (
        <span
          className="rs-addb"
          role="button"
          title="Add to model"
          onClick={(e) => {
            e.stopPropagation();
            onAdd((e.currentTarget as HTMLElement).getBoundingClientRect());
          }}
        >
          +
        </span>
      )}
      {prov != null && <span className="rs-prov">{prov}</span>}
      {children}
    </button>
  );
}

/** drag payload helper for grids whose items aren't generations */
export function urlDragProps(url: string) {
  return {
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData("text/uri-list", url);
      e.dataTransfer.setData("text/plain", url);
    },
  };
}

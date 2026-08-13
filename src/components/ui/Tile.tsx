"use client";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import LazyVideo from "@/components/ui/LazyVideo";
import { TileFail } from "@/components/ui/unified";

// Result tile — sheet.css .rs-tile. THE load-bearing component of the gallery:
// a fixed aspect-ratio 3/4 box that renders all five job states INSIDE the same
// geometry, so the grid never reflows as jobs land (Addendum 01 warning #1).
// Hover reveals the scrim overlay with mono meta + glass action chips.

import type { DragEvent, ReactNode } from "react";
import { GEN_DRAG_TYPE, VIDEO_URL_RE } from "@/components/CardMedia";

export type TileStatus = "submitting" | "queued" | "generating" | "done" | "failed";

export type TileAction = { label: string; onClick: () => void; title?: string };

export default function Tile({
  status,
  url,
  selected,
  meta,
  actions,
  elapsed,
  progress,
  error,
  subLabel,
  generationId,
  onClick,
  onOpen,
  picked,
  onPick,
  pickVisible,
  aspect,
}: {
  status: TileStatus;
  url?: string;
  selected?: boolean;
  /** mono meta line in the hover overlay, e.g. "0412 · 1288×1712 · 9.4s" */
  meta?: string;
  actions?: TileAction[];
  /** mono elapsed for generating, e.g. "00:08" */
  elapsed?: string;
  /** 0..1 while generating; omit to hide the bar */
  progress?: number;
  error?: string;
  /** small second line on failed tiles, e.g. "refunded" */
  subLabel?: string;
  generationId?: string;
  onClick?: (e: React.MouseEvent) => void;
  /** double-click / Open action (lightbox) */
  onOpen?: () => void;
  /** drop 12 §6 — grid selection: glass check top-left, hover-revealed */
  picked?: boolean;
  onPick?: (shift: boolean) => void;
  pickVisible?: boolean;
  /** override the box ratio (default 3/4) so real dims are honoured */
  aspect?: number;
}) {
  function onDragStart(e: DragEvent) {
    if (!url) return;
    e.dataTransfer.setData("text/uri-list", url);
    e.dataTransfer.setData("text/plain", url);
    if (generationId) e.dataTransfer.setData(GEN_DRAG_TYPE, generationId);
  }

  let body: ReactNode;
  if (status === "done" && url) {
    // Videos play muted and only while hovered (LazyVideo); the ▶ badge is
    // the video/image tell. LazyVideo also mounts them only while visible.
    body = VIDEO_URL_RE.test(url) ? (
      <>
        <LazyVideo src={url} thumbWidth={400} />
        <span className="rs-vbadge">▶</span>
      </>
    ) : (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={thumbUrl(url, 400)} onError={thumbFallback} alt={meta ?? ""} loading="lazy" />
    );
  } else if (status === "failed") {
    // The reason IS the content — `subLabel ?? error` used to mask every
    // message behind "refunded", which made real failures undiagnosable from
    // the gallery (2026-08-08). Reason as label, refund note as second line.
    body = (
      <TileFail
        word="failed"
        reason={error}
        money={subLabel === "refunded" ? "REFUNDED" : subLabel?.toUpperCase()}
      />
    );
  } else {
    body = (
      <div className="rs-tile-state">
        {elapsed && <span className="elapsed rs-mono">{elapsed}</span>}
        <span className="lbl">{status === "generating" ? "generating" : status}</span>
        {status === "generating" && progress != null && (
          <span className="rs-progress">
            <i style={{ width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%` }} />
          </span>
        )}
      </div>
    );
  }

  return (
    <figure
      className={`rs-tile ${selected ? "sel" : ""} ${picked ? "on" : ""}`}
      style={aspect ? { aspectRatio: aspect } : undefined}
      title={status === "failed" ? error : undefined}
      draggable={status === "done" && Boolean(url)}
      onDragStart={onDragStart}
      onClick={onClick}
      onDoubleClick={onOpen}
    >
      {body}
      {onPick && status === "done" && (
        <span
          className="pick"
          style={pickVisible ? { opacity: 1 } : undefined}
          role="checkbox"
          aria-checked={picked ?? false}
          onClick={(e) => {
            e.stopPropagation();
            onPick(e.shiftKey);
          }}
        >
          {picked ? "✓" : ""}
        </span>
      )}
      {status === "done" && (meta || actions?.length) && (
        <div className="rs-tile-ov">
          <div className="m">
            {meta && <span className="meta">{meta}</span>}
            {actions && actions.length > 0 && (
              <div className="rs-glassacts">
                {actions.map((a) => (
                  <span
                    key={a.label}
                    title={a.title}
                    onClick={(e) => {
                      e.stopPropagation();
                      a.onClick();
                    }}
                  >
                    {a.label}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </figure>
  );
}

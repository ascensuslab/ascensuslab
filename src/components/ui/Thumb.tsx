"use client";

// Pinboard tray thumbs — sheet.css .rs-thumb (62×82, 1px ring, bottom badge
// ONLY when media is present — Addendum 01) and .rs-dropzone (dashed target).

import type { DragEvent, ReactNode } from "react";
import { VIDEO_URL_RE } from "@/components/CardMedia";

export function Thumb({
  url,
  badge,
  title,
  onClick,
  draggable,
  onDragStart,
}: {
  url?: string;
  /** rendered only when url is present (badge collides with the empty box) */
  badge?: string;
  title?: string;
  onClick?: () => void;
  draggable?: boolean;
  onDragStart?: (e: DragEvent) => void;
}) {
  return (
    <div
      className="rs-thumb"
      title={title}
      onClick={onClick}
      draggable={draggable}
      onDragStart={onDragStart}
    >
      {url &&
        (VIDEO_URL_RE.test(url) ? (
          <video src={url} autoPlay muted loop playsInline preload="metadata" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" loading="lazy" />
        ))}
      {url && badge && <span className="badge">{badge}</span>}
    </div>
  );
}

export function DropzoneThumb({
  over,
  children,
  onDragOver,
  onDragLeave,
  onDrop,
  onClick,
  title,
}: {
  over?: boolean;
  children: ReactNode;
  onDragOver?: (e: DragEvent) => void;
  onDragLeave?: (e: DragEvent) => void;
  onDrop?: (e: DragEvent) => void;
  onClick?: () => void;
  title?: string;
}) {
  return (
    <div
      className={`rs-dropzone ${over ? "over" : ""}`}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onClick={onClick}
      title={title}
    >
      {children}
    </div>
  );
}

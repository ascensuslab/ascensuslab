"use client";

// The ONE place a result URL becomes a media element — img vs video by
// extension, lazy images, drag-source payload, optional link-out. Used by the
// studio grid, history rows and batch rows, so "how outputs
// render" is defined once. Layout/placeholder chrome stays with the callers —
// those are deliberately different per surface.
// INSTANT (2026-10-06, docs/INSTANT.md): a video is its poster still (VideoStill — hover plays it muted;
// no controls at rest, the lightbox has them); it was a <video controls loop> loading its mp4 in the grid.
// The drag contract is the image's: the original URL (+ the generation id).

import VideoStill from "@/components/ui/VideoStill";
import { thumbFallback, thumbUrl, type ThumbWidth } from "@/lib/thumb";
import { GEN_DRAG_TYPE, VIDEO_URL_RE } from "@/lib/media";

// Constants live in @/lib/media (drop 12); re-exported here so existing
// importers keep working until the Phase-E sweep converts them.
export { VIDEO_URL_RE };

type Props = {
  url: string;
  alt?: string;
  // wrap in a link that opens the asset in a new tab (history/batch surfaces)
  linkOut?: boolean;
  // dragstart carries the URL (text/uri-list + text/plain) — every dropzone
  // in the app (i2i source, video slots) accepts this payload
  draggable?: boolean;
  generationId?: string; // rides along on drag via GEN_DRAG_TYPE
  onClick?: () => void;
  title?: string;
  // render a Cloudflare-resized variant at this width; drag payload and
  // linkOut keep the original URL
  thumbWidth?: ThumbWidth;
};

export default function CardMedia({
  url,
  alt,
  linkOut,
  draggable,
  generationId,
  onClick,
  title,
  thumbWidth,
}: Props) {
  const media = VIDEO_URL_RE.test(url) ? (
    <VideoStill
      src={url}
      thumbWidth={thumbWidth}
      onClick={onClick}
      title={title}
      draggable={draggable}
      generationId={generationId}
    />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={thumbWidth ? thumbUrl(url, thumbWidth) : url}
      onError={thumbWidth ? thumbFallback : undefined}
      alt={alt ?? ""}
      loading="lazy"
      draggable={draggable}
      title={title}
      onClick={onClick}
      onDragStart={
        draggable
          ? (e) => {
              e.dataTransfer.setData("text/uri-list", url);
              e.dataTransfer.setData("text/plain", url);
              if (generationId) e.dataTransfer.setData(GEN_DRAG_TYPE, generationId);
            }
          : undefined
      }
    />
  );
  if (linkOut) {
    return (
      <a href={url} target="_blank" rel="noreferrer">
        {media}
      </a>
    );
  }
  return media;
}

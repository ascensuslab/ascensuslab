"use client";

// The ONE place a result URL becomes a media element — img vs video by
// extension, lazy images, drag-source payload, optional link-out. Used by the
// studio grid, history rows, batch rows and the pinboard, so "how outputs
// render" is defined once. Layout/placeholder chrome stays with the callers —
// those are deliberately different per surface.

export const VIDEO_URL_RE = /\.(mp4|webm)(\?|$)/i;

type Props = {
  url: string;
  alt?: string;
  // wrap in a link that opens the asset in a new tab (history/batch surfaces)
  linkOut?: boolean;
  // dragstart carries the URL (text/uri-list + text/plain) — every dropzone
  // in the app (i2i source, video slots, pinboard) accepts this payload
  draggable?: boolean;
  onClick?: () => void;
  title?: string;
};

export default function CardMedia({ url, alt, linkOut, draggable, onClick, title }: Props) {
  const media = VIDEO_URL_RE.test(url) ? (
    <video src={url} controls loop playsInline onClick={onClick} title={title} />
  ) : (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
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

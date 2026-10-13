"use client";

// The Agent tab's small parts (Hairline A1, 2026-10-12): the icons as drawn (round 7 CHANGES §4–§6: the sparkle, the
// plug, the tick / ×, the chevrons, the hanger, the folder, the three dots), a media cell that shows a still for a clip
// (VideoStill — no <video> at rest, INSTANT) and a picture through the thumb CDN, the id with mono runs, and the copy
// chip ("rv_3c1a" → "Copied" for 1.4 s).
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import VideoStill from "@/components/ui/VideoStill";
import { thumbUrl } from "@/lib/thumb";
import { idParts, REVIEW_COPY } from "@/lib/reviews/logic";

const svg = (size: number, sw: number, d: string, fill = false) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth={sw}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={d} />
  </svg>
);
export const Icon = {
  sparkle: (s = 12) => svg(s, 0, "M12 2.5l2.2 6.3 6.3 2.2-6.3 2.2L12 19.5l-2.2-6.3L3.5 11l6.3-2.2z M19 16l.9 2.1 2.1.9-2.1.9L19 22l-.9-2.1L16 19l2.1-.9z", true),
  plug: (s = 14) => svg(s, 1.8, "M9 2v5 M15 2v5 M7 7h10v4a5 5 0 0 1-10 0z M12 16v6"),
  tick: (s = 13, sw = 2.6) => svg(s, sw, "M5 12.5l4.5 4.5L19 7"),
  cross: (s = 11, sw = 2.6) => svg(s, sw, "M6 6l12 12 M18 6L6 18"),
  chevR: (s = 11, sw = 2.2) => svg(s, sw, "M9 5l7 7-7 7"),
  chevL: (s = 14, sw = 2.2) => svg(s, sw, "M15 5l-7 7 7 7"),
  chevD: (s = 10, sw = 2.2) => svg(s, sw, "M6 9l6 6 6-6"),
  arrowUp: (s = 11) => svg(s, 2.2, "M12 19V5 M6 11l6-6 6 6"),
  plus: (s = 16) => svg(s, 1.8, "M12 5v14 M5 12h14"),
  hanger: (s = 22, sw = 1.6) => svg(s, sw, "M12 7.5a2 2 0 1 1 2-2 M12 7.5v1.5 M12 9L3 16.5h18z"),
  folder: (s = 14) => svg(s, 1.8, "M3.5 6.5a1.5 1.5 0 0 1 1.5-1.5h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z"),
  dots: (s = 16, sw = 3) => svg(s, sw, "M6 12h.01 M12 12h.01 M18 12h.01"),
  download: (s = 13) => svg(s, 2, "M12 4v11 M7 10l5 5 5-5 M5 20h14"),
  note: (s = 13) => svg(s, 1.8, "M5 4h14v11l-5 5H5z M14 20v-5h5"),
  insta: (s = 16, sw = 1.8) => svg(s, sw, "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z M17.5 6.5h.01"),
  play: (s = 10) => (
    <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden><path d="M2 1l7 4-7 4z" fill="#fff" /></svg>
  ),
  pause: (s = 10) => (
    <svg width={s} height={s} viewBox="0 0 10 10" aria-hidden><path d="M2 1h2v8H2z M6 1h2v8H6z" fill="#fff" /></svg>
  ),
};

export const isVideo = (u: string | null | undefined) => !!u && /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(u);

/** One media cell's content: a clip's still (its poster, else derived) or a picture through the thumb CDN. */
export function Media({ url, poster, alt = "", width = 400, title }: { url: string; poster?: string | null; alt?: string; width?: 64 | 200 | 400; title?: string }) {
  if (!url) return null;
  if (isVideo(url)) return <VideoStill src={url} poster={poster ?? null} thumbWidth={width} hoverPlay={false} title={title} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={thumbUrl(poster || url, width)} alt={alt} title={title} loading="lazy" draggable={false} />;
}

/** Text with its ids in mono (CHANGES §4 Open: "the app needs to detect ids in text"). */
export function WithIds({ text }: { text: string }) {
  return (
    <>
      {idParts(text).map((p, i) => (p.id ? <span key={i} className="ag-mono">{p.t}</span> : <span key={i}>{p.t}</span>))}
    </>
  );
}

/** Copy something; the label reads "Copied" for 1.4 s (CHANGES §4 "Review id chip"). */
export function useCopy(): [string | null, (key: string, text: string) => void] {
  const [copied, setCopied] = useState<string | null>(null);
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (t.current) clearTimeout(t.current);
  }, []);
  const copy = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopied(key);
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(() => setCopied(null), 1400);
  };
  return [copied, copy];
}

/** The review id chip ("rv_3c1a" → "Copied"). */
export function IdChip({ id, label, className = "ag-chip", children }: { id: string; label: string; className?: string; children?: (text: string) => ReactNode }) {
  const [copied, copy] = useCopy();
  const text = copied ? REVIEW_COPY.copied : label;
  return (
    <button type="button" className={className} title={REVIEW_COPY.copyReviewId} aria-label={REVIEW_COPY.copyReviewId}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); copy(id, label); }}>
      {children ? children(text) : text}
    </button>
  );
}

export const ellipsis: CSSProperties = { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 };

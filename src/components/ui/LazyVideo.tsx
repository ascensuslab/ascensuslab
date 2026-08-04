"use client";

// Grid video that only exists while visible (Phase S2 perf). Off-screen it
// renders the poster still (or nothing over the tile's media-empty bg);
// entering the viewport mounts the real autoplaying <video> with the house
// hover-unmute; leaving unmounts back to the poster. Detail/stage players
// should NOT use this — it's for grids with many simultaneous videos.

import { useEffect, useRef, useState } from "react";
import { thumbFallback, thumbUrl, type ThumbWidth } from "@/lib/thumb";

export default function LazyVideo({
  src,
  poster,
  thumbWidth = 400,
  className,
}: {
  src: string;
  /** R2 poster still — shown before the video mounts (and as <video poster>) */
  poster?: string | null;
  thumbWidth?: ThumbWidth;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") {
      queueMicrotask(() => setVisible(true)); // ancient browser: behave like before
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { rootMargin: "120px" }, // start loading just before it scrolls in
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const posterThumb = poster ? thumbUrl(poster, thumbWidth) : undefined;

  return (
    <span ref={ref} style={{ position: "absolute", inset: 0, display: "block" }} className={className}>
      {visible ? (
        <video
          src={src}
          poster={posterThumb}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
          onMouseEnter={(e) => {
            e.currentTarget.muted = false;
          }}
          onMouseLeave={(e) => {
            e.currentTarget.muted = true;
          }}
        />
      ) : posterThumb ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={posterThumb}
          onError={thumbFallback}
          alt=""
          loading="lazy"
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
        />
      ) : null}
    </span>
  );
}

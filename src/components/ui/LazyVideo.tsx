"use client";

// Grid video that only exists while visible (Phase S2 perf) and only PLAYS
// while hovered (2026-08-13 — nothing autoplays in grids). Off-screen it
// renders the poster still (or nothing over the tile's media-empty bg);
// entering the viewport mounts a PAUSED <video> showing its first frame;
// mouseenter plays muted, mouseleave pauses and rewinds — tiles never play
// sound (Daniel, 2026-08-05; sound lives in the lightbox controls).
// Detail/stage players should NOT use this — it's for grids with many
// simultaneous videos. `onReady` (tint-everywhere, 2026-09-29): the first frame
// is there (loadeddata) or never will be (error) — GenCard's reveal waits on it.

import { useEffect, useRef, useState } from "react";
import { thumbFallback, thumbUrl, type ThumbWidth } from "@/lib/thumb";

export default function LazyVideo({
  src,
  poster,
  thumbWidth = 400,
  className,
  onReady,
}: {
  src: string;
  /** R2 poster still — shown before the video mounts (and as <video poster>) */
  poster?: string | null;
  thumbWidth?: ThumbWidth;
  className?: string;
  /** the mounted video's first frame is drawn (or it failed to load) */
  onReady?: () => void;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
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

  const play = () => {
    void videoRef.current?.play().catch(() => {});
  };
  const stop = () => {
    const v = videoRef.current;
    if (!v) return;
    v.pause();
    v.currentTime = 0;
  };

  return (
    <span
      ref={ref}
      style={{ position: "absolute", inset: 0, display: "block" }}
      className={className}
      onMouseEnter={play}
      onMouseLeave={stop}
    >
      {visible ? (
        <video
          ref={videoRef}
          src={src}
          poster={posterThumb}
          muted
          loop
          playsInline
          preload="metadata"
          onLoadedData={onReady}
          onError={onReady}
          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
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

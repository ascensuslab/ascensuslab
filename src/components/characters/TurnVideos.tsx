"use client";

// Her 360° videos (`characters.turn.videos` = [{ url, poster?, label, h264? }] — VID1 2026-12-12, VID2, VID4 2026-12-13).
//   VID4 (Adam): the videos are the References' left panels, in the image turn's old place (that turn — the cut-out frames
//   you dragged round — is gone from the page): her full-body video first (slotsModel.videoPanels), the other (her face)
//   right beside it, then the sheet. Each panel is the old stage's size — 300 wide, at least 472 high, as high as the sheet
//   beside it (characters.css .ch-vpanel) — on --m-tile with the hairline, the video contained, its label under it.
//   A panel plays muted, looped and inline, only while it is on screen (an IntersectionObserver: play when it comes in,
//   pause when it leaves; preload="metadata", so nothing more loads before then), its poster until it plays. A click
//   (Enter / Space) opens it larger (.ch-vbig on document.body, through Portal): the same sources with the browser's
//   controls, still muted — sound stays impossible (a volume change is turned back to muted), Escape, the backdrop or ×
//   close it.
//   SO1 (2026-12-13): with the person's "reduce motion" setting on (lib/ui/useReducedMotion.ts) nothing plays by itself —
//   a panel plays while the pointer is over it, and pauses when it leaves.
//   A character with no video draws nothing: References has no left panel then, the sheet takes the full width.
// VID2 (2026-12-12): the originals are 10-bit HEVC, which Firefox and many Windows browsers cannot decode. A video with an
//   `h264` copy (8-bit 4:2:0, faststart, CRF 18 — derived, the original stays as stored) lists it as the FIRST <source>,
//   the original second: a browser takes the first source it says it can play and does not fall back once a source it
//   chose fails to decode (Windows can claim HEVC and fail on 10-bit), and at CRF 18 the copy looks the same. Without a
//   copy the original is the only source.

import { useEffect, useRef, useState, type SyntheticEvent } from "react";
import { useReducedMotion } from "@/lib/ui/useReducedMotion";
import Portal from "./Portal";
import { SLOT_COPY, videoPanels, type TurnVideo } from "./slotsModel";

/** sound is impossible: a volume change that unmutes (the controls' speaker) is turned back */
const keepMuted = (e: SyntheticEvent<HTMLVideoElement>) => {
  const v = e.currentTarget;
  if (!v.muted) v.muted = true;
};

function Sources({ v }: { v: TurnVideo }) {
  return (
    <>
      {v.h264 && <source src={v.h264} type="video/mp4" />}
      <source src={v.url} type="video/mp4" />
    </>
  );
}

/** one panel: plays muted and looped while on screen, paused off it (reduce motion: while hovered) */
function Panel({ v, onOpen }: { v: TurnVideo; onOpen: (ar: number | null) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) void el.play().catch(() => {});
        else el.pause();
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      el.pause();
    };
  }, [reduced]);
  return (
    <figure
      className="ch-vpanel"
      data-video={v.label}
      onMouseEnter={reduced ? () => void ref.current?.play().catch(() => {}) : undefined}
      onMouseLeave={reduced ? () => ref.current?.pause() : undefined}
    >
      <video
        ref={ref}
        poster={v.poster}
        muted
        loop
        playsInline
        preload="metadata"
        aria-label={SLOT_COPY.videoAria(v.label)}
        disablePictureInPicture
        onVolumeChange={keepMuted}
      >
        <Sources v={v} />
      </video>
      <button type="button" className="hit" title={SLOT_COPY.videoOpen(v.label)} aria-label={SLOT_COPY.videoOpen(v.label)} data-video-open=""
        onClick={() => {
          // its shape, when the panel has read it: the larger one opens at that ratio at once
          const el = ref.current;
          onOpen(el && el.videoWidth > 0 && el.videoHeight > 0 ? el.videoWidth / el.videoHeight : null);
        }}
      />
      <figcaption className="tag">{v.label}</figcaption>
    </figure>
  );
}

/** the open video, larger, with the browser's controls (still muted) */
function Big({ v, ar, onClose }: { v: TurnVideo; ar: number | null; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <Portal>
      <div className="ch-vbig" role="dialog" aria-modal="true" aria-label={v.label} data-video-big={v.label} onClick={(e) => e.target === e.currentTarget && onClose()}>
        <figure>
          <video
            poster={v.poster}
            muted
            loop
            playsInline
            autoPlay
            controls
            preload="auto"
            style={ar ? { aspectRatio: String(ar) } : undefined}
            aria-label={SLOT_COPY.videoAria(v.label)}
            controlsList="nodownload noremoteplayback"
            disablePictureInPicture
            onVolumeChange={keepMuted}
          >
            <Sources v={v} />
          </video>
          <figcaption className="tag">{v.label}</figcaption>
        </figure>
        <button type="button" className="x" aria-label={SLOT_COPY.videoClose} title={SLOT_COPY.videoClose} onClick={onClose} autoFocus>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </div>
    </Portal>
  );
}

export default function TurnVideos({ videos }: { videos: readonly TurnVideo[] }) {
  const [open, setOpen] = useState<{ url: string; ar: number | null } | null>(null);
  if (!videos.length) return null;
  const panels = videoPanels(videos);
  const big = open === null ? null : (panels.find((v) => v.url === open.url) ?? null);
  return (
    <div className="ch-vpanels" data-role="videos">
      {panels.map((v) => (
        <Panel key={v.url} v={v} onOpen={(ar) => setOpen({ url: v.url, ar })} />
      ))}
      {big && <Big v={big} ar={open?.ar ?? null} onClose={() => setOpen(null)} />}
    </div>
  );
}

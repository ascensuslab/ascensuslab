"use client";

// The clip, large, above the bar (docs/REDESIGN_2026-09.md §5 R1 · Studio Photo Stack): hover the
// clip card → a 220×390 player (round 2) plays it muted on loop; click → pinned, with native controls and
// ✕. "Replace clip" (a file) and "Trim": a clip over 14 s was already cut to its first 14 s on
// the server; Trim re-cuts CLIP_MAX_SECONDS from a start picked on the ORIGINAL file
// (VideoScrubber) → /api/video/trim with that start (useWanVideo.retrimClip).

import { useEffect, useRef, useState } from "react";
import { posterUrlOf } from "@/lib/poster";
import VideoScrubber from "@/components/VideoScrubber";
import { fmtClock } from "@/components/bar/RunColumn";
import { CLIP_MAX_SECONDS } from "@/lib/wan/compose";
import { probeVideo, type WanVideoState } from "@/components/studio/useWanVideo";
import { useIsPhone } from "@/lib/useIsPhone";

function TrimPop({ src, start, onCut, onClose }: {
  src: string;
  start: number;
  onCut: (start: number) => void;
  onClose: () => void;
}) {
  const [dur, setDur] = useState(0);
  const [at, setAt] = useState(start);
  const elRef = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    let on = true;
    void probeVideo(src).then((m) => on && setDur(m.seconds));
    return () => {
      on = false;
    };
  }, [src]);
  // VideoScrubber hands its <video> over on every render: wire it once
  const onEl = (el: HTMLVideoElement | null) => {
    if (!el || el === elRef.current) return;
    elRef.current = el;
    const read = () => setAt(el.currentTime);
    el.addEventListener("timeupdate", read);
    el.addEventListener("seeked", read);
    const seek = () => {
      if (start > 0) el.currentTime = start;
    };
    if (el.readyState >= 1) seek();
    else el.addEventListener("loadedmetadata", seek, { once: true });
  };
  const end = dur ? Math.min(dur, at + CLIP_MAX_SECONDS) : at + CLIP_MAX_SECONDS;
  const tooLate = dur > 0 && at >= dur - 0.5;
  return (
    <div className="st-pop st-trim" role="dialog" aria-label="Trim the clip">
      <div className="hd">
        <b>Trim</b>
        <span className="s">pick where the {CLIP_MAX_SECONDS} s start</span>
        <span className="st-spacer" />
        <button type="button" className="st-x plain" title="Close" aria-label="Close" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="player">
        <VideoScrubber src={src} duration={dur} onEl={onEl} />
      </div>
      <div className="ft">
        <span className="num">
          {fmtClock(at)} → {fmtClock(end)}
        </span>
        <span className="st-spacer" />
        <button type="button" className="st-btn" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="st-btn primary" disabled={tooLate} onClick={() => onCut(elRef.current ? elRef.current.currentTime : at)}>
          Cut from here
        </button>
      </div>
    </div>
  );
}

export default function ClipPanel({ v, pinned, onPin, onClose, onKeep, onLeave, onReplace }: {
  v: WanVideoState;
  pinned: boolean;
  /** keep the panel open (Trim needs it pinned) */
  onPin: () => void;
  onClose: () => void;
  onKeep: () => void;
  onLeave: () => void;
  onReplace: () => void;
}) {
  const [trimOpen, setTrimOpen] = useState(false);
  const phone = useIsPhone();
  const clip = v.job.clip;
  if (!clip) return null;
  const src = clip.preview || clip.url;
  const name = clip.name || "clip";
  const secs = clip.seconds ?? 0;
  return (
    <div className="st-pop above-bar st-clippop" role="dialog" aria-label="The clip" onMouseEnter={onKeep} onMouseLeave={onLeave}>
      {/* the panel hugs the player (R7): the header never widens it — the name truncates and the
          length goes on a second line */}
      <div className="hd">
        {phone ? (
          // phone (M3): "Clip" over the length and the file name
          <div className="t">
            <b>Clip</b>
            <span className="num" title={name}>
              {secs ? fmtClock(secs) : "—"} · {name}
            </span>
          </div>
        ) : (
          <div className="t">
            <b title={name}>{name}</b>
            <span className="num">
              {secs ? fmtClock(secs) : "—"} · ≤ {CLIP_MAX_SECONDS} s
            </span>
          </div>
        )}
        {pinned && (
          <button type="button" className="st-x plain" title="Close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        )}
      </div>
      <div className="player">
        {src && (
          <video
            key={`${src}-${pinned ? "p" : "h"}`}
            src={src}
            poster={posterUrlOf(src) ?? undefined}
            autoPlay
            loop
            muted
            playsInline
            controls={pinned}
            ref={(el) => {
              if (el) el.muted = true;
            }}
          />
        )}
        {clip.trimming && <span className="st-shimmer" />}
      </div>
      <span className="cap">muted · sound in the lightbox</span>
      <div className="acts">
        <button type="button" className="st-link" onClick={onReplace}>
          Replace clip
        </button>
        <button
          type="button"
          className="st-link"
          disabled={!clip.url || clip.uploading || clip.trimming}
          onClick={() => {
            onPin();
            setTrimOpen((o) => !o);
          }}
        >
          Trim
        </button>
        {clip.trimming && <span className="m">trimming…</span>}
        {!clip.trimming && clip.originalUrl && (
          <span className="m">
            trimmed · from <span className="num">{fmtClock(clip.trimStart ?? 0)}</span>
          </span>
        )}
        {!clip.trimming && clip.trimError && <span className="bad">{clip.trimError}</span>}
      </div>
      {trimOpen && (clip.originalUrl || clip.url) && (
        <TrimPop
          src={clip.originalUrl || clip.url}
          start={clip.trimStart ?? 0}
          onClose={() => setTrimOpen(false)}
          onCut={(start) => {
            setTrimOpen(false);
            v.retrimClip(start);
          }}
        />
      )}
    </div>
  );
}

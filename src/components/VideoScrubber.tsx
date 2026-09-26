"use client";

import { useRef, useState } from "react";

// The video scrubber (Phase Q, extracted for reuse): the player IS the selector — scrub/step
// to the frame you want and leave it paused there. Used by the Studio clip panel's Trim. (Its
// captureFrame() served Bulk's video-frames mode, removed with the image pipeline 2026-09-26.)

const FRAME = 1 / 30; // scrub step — assume 30 fps, close enough for picking

function fmtTime(t: number): string {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

type Props = {
  src: string; // object URL (or any playable URL)
  duration: number; // from metadata (0 = unknown)
  onEl?: (el: HTMLVideoElement | null) => void;
};

export default function VideoScrubber({ src, duration, onEl }: Props) {
  const ref = useRef<HTMLVideoElement | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const dur = duration;

  function seek(t: number) {
    const el = ref.current;
    if (!el) return;
    el.pause();
    const clamped = Math.min(Math.max(t, 0), dur || 0);
    el.currentTime = clamped;
    setTime(clamped);
  }

  function toggle() {
    const el = ref.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  }

  return (
    <>
      <video
        ref={(el) => {
          ref.current = el;
          onEl?.(el);
        }}
        src={src}
        preload="auto"
        playsInline
        muted
        onClick={toggle}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <div className="video-scrub">
        <button type="button" className="chip" onClick={toggle}>
          {playing ? "❚❚" : "▶"}
        </button>
        <input
          type="range"
          min={0}
          max={dur || 0}
          step={0.01}
          value={Math.min(time, dur || 0)}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <span className="video-time">
          {fmtTime(time)} / {fmtTime(dur || 0)}
        </span>
      </div>
      <div className="video-scrub">
        <button type="button" className="chip" onClick={() => seek(time - 1)}>
          −1s
        </button>
        <button type="button" className="chip" onClick={() => seek(time - FRAME)}>
          −1f
        </button>
        <button type="button" className="chip" onClick={() => seek(time + FRAME)}>
          +1f
        </button>
        <button type="button" className="chip" onClick={() => seek(time + 1)}>
          +1s
        </button>
      </div>
    </>
  );
}

"use client";

import { useRef, useState } from "react";

// The video-frame selector (Phase Q, extracted for reuse): the player IS the
// selector — scrub/step to the frame you want and leave it paused there; the
// caller captures the displayed frame with captureFrame(). Used by /bulk's
// video-frames mode and the Studio clip panel's Trim.

export const FRAME = 1 / 30; // scrub step — assume 30 fps, close enough for picking

export async function captureFrame(v: HTMLVideoElement): Promise<Blob> {
  // A scrub the instant before capture can leave the seek in flight — wait for
  // the chosen frame to actually be decoded before drawing it.
  if (v.seeking) {
    await new Promise((r) => v.addEventListener("seeked", r, { once: true }));
  }
  if (v.readyState < 2) {
    await new Promise((r) => v.addEventListener("loadeddata", r, { once: true }));
  }
  const canvas = document.createElement("canvas");
  canvas.width = v.videoWidth;
  canvas.height = v.videoHeight;
  canvas.getContext("2d")!.drawImage(v, 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("frame capture failed"))),
      "image/jpeg",
      0.92,
    ),
  );
}

export function fmtTime(t: number): string {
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

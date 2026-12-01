"use client";

// The Reel tab's frame picker: the reel big (a click plays / pauses), and under it a filmstrip timeline — tap or drag
// anywhere on it to land on that moment, the playhead follows — with one-frame steps (the buttons, ← / →; Shift = 10
// frames; Space plays). The frames already taken sit on the strip as marks. The filmstrip: ui/useFilmstrip.ts.

import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./bits";
import { useFilmstrip } from "@/components/ui/useFilmstrip";

const FPS = 30;
const TILE_W = 40;

export const frameClock = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = s - m * 60;
  return `${m}:${sec.toFixed(2).padStart(5, "0")}`;
};

export default function FramePicker({ url, poster, onVideo, at, setAt, marks, inUse, onJump, action, side }: {
  url: string;
  poster: string | null;
  /** the reel's <video>, for the caller's "Use this frame" (it reads the exact time) */
  onVideo: (el: HTMLVideoElement | null) => void;
  at: number;
  setAt: (s: number) => void;
  /** the frames taken so far (their times) */
  marks: { at: number; url: string }[];
  inUse: string | null;
  onJump?: (url: string) => void;
  /** at the right end of the play bar (the caller's "Use this frame") */
  action?: ReactNode;
  /** beside the reel, on its right (the frames taken) */
  side?: ReactNode;
}) {
  const video = useRef<HTMLVideoElement | null>(null);
  const [dur, setDur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const strip = useRef<HTMLDivElement>(null);
  const { count, canvasRef } = useFilmstrip(strip, url, dur, TILE_W);
  const dragging = useRef(false);

  const seek = useCallback(
    (t: number) => {
      const v = video.current;
      if (!v || !dur) return;
      const x = Math.max(0, Math.min(dur - 0.001, t));
      v.pause();
      v.currentTime = x;
      setAt(x);
    },
    [dur, setAt],
  );
  const step = useCallback((frames: number) => seek((video.current?.currentTime ?? at) + frames / FPS), [seek, at]);
  const toggle = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  }, []);

  // ← / → one frame (Shift: 10), Space plays — not while typing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        step((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1));
      } else if (e.key === " " && !(t && t.tagName === "BUTTON")) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, toggle]);

  const timeAt = (clientX: number) => {
    const r = strip.current?.getBoundingClientRect();
    if (!r || !dur) return 0;
    return ((clientX - r.left) / r.width) * dur;
  };

  const pct = (t: number) => `${dur ? (Math.min(t, dur) / dur) * 100 : 0}%`;

  return (
    <div className="bp-picker">
      <div className="bp-pstage">
        <button type="button" className="bp-media vid" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          <video
            ref={(el) => {
              video.current = el;
              onVideo(el);
            }}
            key={url}
            src={url}
            poster={poster ?? undefined}
            playsInline
            muted
            preload="auto"
            onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
            onTimeUpdate={(e) => !dragging.current && setAt(e.currentTarget.currentTime)}
            onSeeked={(e) => setAt(e.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          />
        </button>
        {side}
      </div>
      <div className="bp-tl">
        <div className="bp-tlbar">
          <button type="button" className="bp-ib" onClick={toggle} aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause (Space)" : "Play (Space)"}>
            {playing ? Icon.pause(14) : Icon.play(14)}
          </button>
          <button type="button" className="bp-ib" onClick={() => step(-1)} aria-label="Back one frame" title="Back one frame (←, Shift ← = 10)">
            {Icon.prev(14)}
          </button>
          <button type="button" className="bp-ib" onClick={() => step(1)} aria-label="Forward one frame" title="Forward one frame (→, Shift → = 10)">
            {Icon.next(14)}
          </button>
          <span className="tc">
            <b>{frameClock(at)}</b> / {frameClock(dur)}
          </span>
          <span className="fr">frame {Math.round(at * FPS) + 1}</span>
          <span className="sp" />
          {action}
        </div>
        <div
          ref={strip}
          className="bp-film"
          role="slider"
          tabIndex={0}
          aria-label="Timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(dur * 100) / 100}
          aria-valuenow={Math.round(at * 100) / 100}
          aria-valuetext={frameClock(at)}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            seek(timeAt(e.clientX));
          }}
          onPointerMove={(e) => dragging.current && seek(timeAt(e.clientX))}
          onPointerUp={(e) => {
            dragging.current = false;
            e.currentTarget.releasePointerCapture(e.pointerId);
          }}
          onPointerCancel={() => (dragging.current = false)}
        >
          <div className="tiles">
            {Array.from({ length: count }, (_, i) => (
              <canvas
                key={`${url}-${count}-${i}`}
                ref={canvasRef(i)}
                width={72}
                height={128}
              />
            ))}
          </div>
          {marks.map((m) => (
            <button
              key={m.url}
              type="button"
              className={`mark${inUse === m.url ? " on" : ""}`}
              style={{ left: pct(m.at) }}
              title={`Frame at ${frameClock(m.at)}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                seek(m.at);
                onJump?.(m.url);
              }}
            />
          ))}
          <span className="head" style={{ left: pct(at) }}>
            <span className="knob" />
          </span>
        </div>
      </div>
    </div>
  );
}

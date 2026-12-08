"use client";

// The Keyframe tool's player (CSW3, 2026-12-01 — the handoff's section 6): the reel's frame big (9:16, a click plays /
// pauses, Remove on it when given); beside it "This frame", the time to a hundredth, "of" the length, "Frame n of
// total", a frame back · play · a frame on (← → and the space bar); the filmstrip across with its playhead, drag to
// scrub. CSW8: its own file, so the bar's frame picker (../frame/FramePick.tsx) shows the same player.

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/blueprints/bits";
import { useFilmstrip } from "@/components/ui/useFilmstrip";
import { displayStillOf } from "@/lib/poster";
import type { StudioPic } from "@/lib/studio/play";
import { FPS, frameCount, frameNo, hundredthClock, lengthClock } from "@/lib/studio/tools";

const TILE_W = 34;

export function KeyframePlayer({ reel, at, setAt, len, setLen, onRemove }: {
  reel: Pick<StudioPic, "url">;
  /** the playhead, seconds */
  at: number;
  setAt: (s: number) => void;
  /** the reel's length, seconds (0 = not read yet) */
  len: number;
  setLen: (s: number) => void;
  onRemove?: () => void;
}) {
  const video = useRef<HTMLVideoElement | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const dragging = useRef(false);
  const { count, canvasRef } = useFilmstrip(strip, reel.url, len, TILE_W);

  const seek = useCallback(
    (x: number) => {
      const v = video.current;
      if (!v || !len) return;
      const s = Math.max(0, Math.min(len - 0.001, x));
      v.pause();
      v.currentTime = s;
      setAt(s);
    },
    [len, setAt],
  );
  const step = useCallback((frames: number) => seek((video.current?.currentTime ?? 0) + frames / FPS), [seek]);
  const toggle = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  }, []);
  // ← → and the space bar while the reel is shown (not while typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName)) && !(el.tagName === "BUTTON" && el.closest(".tl-kf"))) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        step((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1));
      } else if (e.key === " ") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, toggle]);
  const timeAt = (clientX: number) => {
    const r = strip.current?.getBoundingClientRect();
    return r && len ? ((clientX - r.left) / r.width) * len : 0;
  };
  const pct = (x: number) => `${len ? (Math.min(x, len) / len) * 100 : 0}%`;
  const ticks = len ? [0, len / 4, len / 2, (3 * len) / 4] : [];
  return (
    <>
      <div className="tl-kfrow">
        <div className="tl-kfp">
          <video
            ref={video}
            key={reel.url}
            src={reel.url}
            poster={displayStillOf(reel.url) ?? undefined}
            playsInline
            muted
            preload="auto"
            onClick={toggle}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setLen(v.duration || 0);
              if (at > 0 && v.duration) v.currentTime = Math.min(at, v.duration - 0.001);
            }}
            onTimeUpdate={(e) => !dragging.current && setAt(e.currentTarget.currentTime)}
            onSeeked={(e) => setAt(e.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          />
          {onRemove ? (
            <button type="button" className="cs-rm" onClick={onRemove} aria-label="Remove the reel" title="Remove the reel">
              {Icon.x(9)}
            </button>
          ) : null}
        </div>
        <div className="tl-kfside">
          <span className="k">This frame</span>
          <span className="tc">{hundredthClock(at)}</span>
          <span className="of">of {lengthClock(len)}</span>
          <span className="of">
            Frame {frameNo(at)} of {frameCount(len)}
          </span>
          <span className="sp" />
          <div className="tl-ibs" role="group" aria-label="Step through the reel">
            <button type="button" onClick={() => step(-1)} aria-label="A frame back" title="A frame back (←)">
              {Icon.prev(13)}
            </button>
            <button type="button" onClick={toggle} aria-label={playing ? "Pause" : "Play"} title={`${playing ? "Pause" : "Play"} (space)`}>
              {playing ? Icon.pause(12) : Icon.play(12)}
            </button>
            <button type="button" onClick={() => step(1)} aria-label="A frame on" title="A frame on (→)">
              {Icon.next(13)}
            </button>
          </div>
        </div>
      </div>
      <div className="tl-tline">
        <div
          ref={strip}
          className="tl-tstrip"
          role="slider"
          tabIndex={0}
          aria-label="Scrub the reel"
          aria-valuemin={0}
          aria-valuemax={Math.round(len * 100) / 100}
          aria-valuenow={Math.round(at * 100) / 100}
          aria-valuetext={hundredthClock(at)}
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
              <canvas key={`${reel.url}-${count}-${i}`} ref={canvasRef(i)} width={68} height={132} />
            ))}
          </div>
          <span className="tph" style={{ left: pct(at) }} />
        </div>
        <div className="tl-tru">
          {ticks.map((x) => (
            <span key={x} style={{ left: pct(x) } as CSSProperties}>
              {lengthClock(x).replace(/\.\d$/, "")}
            </span>
          ))}
          <span className="end">{lengthClock(len)}</span>
        </div>
      </div>
    </>
  );
}

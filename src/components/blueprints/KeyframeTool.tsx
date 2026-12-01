"use client";

// Blueprints · the Keyframe tool for one reel (CSW5 — the handoff's README 13, screen 14): the reel big, "This frame"
// with its time, "Neon picked 0:00.50", one frame back · play · one frame on, the filmstrip with its playhead (drag
// along it) and a blue mark at Neon's pick, and the black "Take this frame for Reel n · Free" (ffmpeg on our server).
// ← / → step a frame while the tool has the focus (Shift: 10).

import { useCallback, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Icon } from "@/components/blueprints/bits";
import { useFilmstrip } from "@/components/ui/useFilmstrip";
import type { ReelRead } from "@/lib/blueprintMode/view";

const FPS = 30;
const TILE_W = 26;
/** "0:04.00" */
export const frameTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, "0")}`;

export function KeyframeTool({ reel, busy, onTake }: { reel: ReelRead; busy: boolean; onTake: (at: number) => void }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [dur, setDur] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const dragging = useRef(false);
  const picked = reel.steps.keyframe?.at ?? reel.steps.sceneCheck?.at ?? null;
  const { count, canvasRef } = useFilmstrip(strip, reel.clip || null, dur, TILE_W);
  const now = at ?? picked ?? 0;

  const seek = useCallback((t: number) => {
    const v = video.current;
    if (!v || !dur) return;
    const x = Math.max(0, Math.min(dur - 0.001, t));
    v.pause();
    v.currentTime = x;
    setAt(x);
  }, [dur]);
  const fromX = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    seek(((e.clientX - r.left) / r.width) * dur);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    seek(now + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1) / FPS);
  };
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };

  return (
    <>
      <div className="bp-scroll bps-kf" tabIndex={0} onKeyDown={onKey} aria-label="Keyframe">
        <div className="top">
          <video
            ref={video}
            className="pl"
            src={reel.clip}
            muted
            playsInline
            preload="auto"
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              setDur(Number.isFinite(d) ? d : 0);
              if (picked !== null) e.currentTarget.currentTime = Math.min(picked, Math.max(0, d - 0.001));
            }}
            onTimeUpdate={(e) => !dragging.current && setAt(e.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          />
          <div className="side">
            <span className="k">This frame</span>
            <span className="t">{frameTime(now)}</span>
            <span className="s">of {dur ? frameTime(dur).replace(/0$/, "") : "…"}</span>
            {picked !== null ? <span className="s">Neon picked {frameTime(picked)}</span> : null}
            <span className="sp" />
            <div className="btns" role="group" aria-label="Frames">
              <button type="button" aria-label="One frame back" title="One frame back" onClick={() => seek(now - 1 / FPS)}>
                {Icon.prev(12)}
              </button>
              <button type="button" aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause" : "Play"} onClick={toggle}>
                {playing ? Icon.pause(12) : Icon.play(12)}
              </button>
              <button type="button" aria-label="One frame on" title="One frame on" onClick={() => seek(now + 1 / FPS)}>
                {Icon.next(12)}
              </button>
            </div>
          </div>
        </div>
        <div
          ref={strip}
          className="strip"
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            fromX(e);
          }}
          onPointerMove={(e) => dragging.current && fromX(e)}
          onPointerUp={() => {
            dragging.current = false;
          }}
        >
          {Array.from({ length: count }, (_, i) => (
            <canvas key={i} ref={canvasRef(i)} width={TILE_W * 2} height={66 * 2} />
          ))}
          {dur && picked !== null ? <span className="nm" style={{ left: `${(picked / dur) * 100}%` }} title={`Neon picked ${frameTime(picked)}`} /> : null}
          {dur ? <span className="ph" style={{ left: `${(now / dur) * 100}%` }} /> : null}
        </div>
        <div className="ticks">
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <span key={f}>{dur ? frameTime(f * dur).replace(/\.\d+$/, (x) => (f === 1 ? x.slice(0, 2) : "")) : ""}</span>
          ))}
        </div>
      </div>
      <div className="bp-foot bps-foot">
        <button type="button" className="bp-go bps-gen wide" disabled={busy || reel.status !== "paused" || !dur} onClick={() => onTake(now)}>
          {Icon.image(14)} {busy ? "Taking…" : `Take this frame for Reel ${reel.index + 1}`} <span className="pr">Free</span>
        </button>
      </div>
    </>
  );
}

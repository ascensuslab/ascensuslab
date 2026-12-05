"use client";
// The stage of the lightbox's quick video retouch (LE2, 2026-12-05): the retouched video as the CRM engine's Player
// draws it (WebGL2 retouch per frame, fx-bridge previewFx) on a canvas contained in the stage's box (object-fit:
// contain), the poster under it until the first frame; the lightbox's own controls (.lb-ctl: play / pause, the time,
// the app's one volume, a bar to click or drag). "Original" over the corner while Compare shows the untouched video.
import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { clockOf } from "@/components/lightbox/lightboxModel";
import { audibleOf, toggleVolumeMuted, useAppVolume } from "@/lib/ui/volume";
import type { Player } from "@/lib/videoEditor/v2/player";

const I_PLAY = "M7 4.5v15l12-7.5z";
const I_PAUSE = "M7 5h3.5v14H7z M13.5 5H17v14h-3.5z";
const I_VOL = "M4 9.5h4l5-4v13l-5-4H4z M16.5 9a4 4 0 0 1 0 6";
const I_MUTE = "M4 9.5h4l5-4v13l-5-4H4z M16.5 9.5l5 5 M21.5 9.5l-5 5";

function Glyph({ d, fill, size }: { d: string; fill?: boolean; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"}
      strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

/** The playhead, outside React's render of the hook (the Player reports it every frame). */
export class StageClock {
  private snap = { t: 0, playing: false, duration: 0 };
  private ls = new Set<() => void>();
  subscribe = (fn: () => void): (() => void) => { this.ls.add(fn); return () => { this.ls.delete(fn); }; };
  get = () => this.snap;
  set(p: Partial<{ t: number; playing: boolean; duration: number }>): void {
    const n = { ...this.snap, ...p };
    if (n.t === this.snap.t && n.playing === this.snap.playing && n.duration === this.snap.duration) return;
    this.snap = n;
    for (const fn of [...this.ls]) fn();
  }
}

export type StageProps = {
  poster?: string;
  /** the source's width / height */
  aspect: number;
  /** the source's frame size: the preview never draws more pixels than that */
  maxW: number;
  /** the canvas, handed to the hook (it makes the Player on it) */
  setCanvas: (c: HTMLCanvasElement | null) => void;
  player: () => Player | null;
  /** the hook keeps the preview's pixel size, for a Player made after the first fit */
  onPixelSize: (w: number, h: number) => void;
  clock: StageClock;
  ready: boolean;
  shown: boolean;
  original: boolean;
};

export function RetouchStage({ poster, aspect, maxW, setCanvas, player, onPixelSize, clock, ready, shown, original }: StageProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fitRef = useRef<() => void>(() => undefined);

  // the largest rectangle at the video's shape that fits the stage
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const fit = () => {
      const c = canvasRef.current;
      const bw = box.clientWidth, bh = box.clientHeight;
      if (!c || !bw || !bh || !(aspect > 0)) return;
      let w = bw, h = w / aspect;
      if (h > bh) { h = bh; w = h * aspect; }
      w = Math.floor(w); h = Math.floor(h);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pw = Math.max(2, Math.min(maxW > 0 ? maxW : Infinity, Math.round(w * dpr)));
      const ph = Math.max(2, Math.round(pw / aspect));
      onPixelSize(pw, ph);
      player()?.setSize(pw, ph);
    };
    fitRef.current = fit;
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    return () => ro.disconnect();
  }, [aspect, maxW, player, onPixelSize]);

  const ref = useCallback((c: HTMLCanvasElement | null) => {
    canvasRef.current = c;
    setCanvas(c);
    if (c) fitRef.current();
  }, [setCanvas]);

  return (
    <div ref={boxRef} className="vr-stage" data-video-retouch-stage="">
      {/* eslint-disable-next-line @next/next/no-img-element -- the item's own still, shown until the first frame */}
      {poster && !shown && <img className="vr-poster" src={poster} alt="" draggable={false} />}
      <canvas ref={ref} className={shown ? "vr-canvas on" : "vr-canvas"} onClick={() => player()?.toggle()} />
      {original && shown && <span className="vr-tag">Original</span>}
      {ready && <Controls clock={clock} player={player} />}
    </div>
  );
}

function Controls({ clock, player }: { clock: StageClock; player: () => Player | null }) {
  const { t, playing, duration } = useSyncExternalStore(clock.subscribe, clock.get, clock.get);
  const muted = !audibleOf(useAppVolume());
  const dragging = useRef(false);
  const seekAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    if (!(duration > 0) || r.width <= 0) return;
    player()?.seek(Math.max(0, Math.min(duration, ((e.clientX - r.left) / r.width) * duration)));
  };
  return (
    <div className="lb-ctl" onClick={(e) => e.stopPropagation()}>
      <div className="row">
        <button type="button" className="b" aria-label={playing ? "Pause" : "Play"} onClick={() => player()?.toggle()}>
          <Glyph size={12} d={playing ? I_PAUSE : I_PLAY} fill />
        </button>
        <span className="tm">
          {clockOf(t)} / {clockOf(duration)}
        </span>
        <span className="sp" />
        <button type="button" className="b" aria-label={muted ? "Sound on" : "Sound off"} onClick={() => toggleVolumeMuted()}>
          <Glyph size={14} d={muted ? I_MUTE : I_VOL} />
        </button>
      </div>
      <div
        className="bar"
        onPointerDown={(e) => {
          dragging.current = true;
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* already released */ }
          seekAt(e);
        }}
        onPointerMove={(e) => { if (dragging.current) seekAt(e); }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerCancel={() => { dragging.current = false; }}
      >
        <i style={{ width: `${duration > 0 ? Math.min(100, (t / duration) * 100) : 0}%` }} />
      </div>
    </div>
  );
}

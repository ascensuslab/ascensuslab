"use client";

// VC1 (2026-12-18) — the bar's video cut: a right-click on a video in the Studio's inputs → Cut video (the content menu,
// contentMenu/inputCut.ts) opens this over the page, on that video. The frame picker's sheet (../frame/FramePick.tsx) and
// the Keyframe tool's player look (../tools/tools.css .tl-kf…): the video big on the left (a click plays the cut, looping
// inside it, with the app's one volume); beside it the Start, the End and the Length to a hundredth, "of" the clip's
// length, the place's limit when it has one ("Up to 15 s here" — it opens on the first 15 s of a longer clip); under it
// the filmstrip with the cut drawn on it: its two handles (drag, or ← → once focused: a tenth, Shift a second), the
// part between them dragged whole, a click anywhere seeks. Cut · Free = /api/video/trim (a NEW frame-accurate mp4 under
// the account's uploads, the original untouched) → the cut takes the video's place in the bar (`ask.put`); Cancel, Esc
// or the scrim cut nothing. Pure rules: lib/studio/cut.ts.

import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Icon } from "@/components/blueprints/bits";
import { toast } from "@/components/ui/feedback";
import { useFilmstrip } from "@/components/ui/useFilmstrip";
import { displayStillOf } from "@/lib/poster";
import { CUT_WORDS as W, cutBlocked, cutPicOf, firstRange, lengthOf, mostOf, movedRange, shiftedRange, trimBodyOf, type CutRange } from "@/lib/studio/cut";
import type { StudioPic } from "@/lib/studio/play";
import { hundredthClock, lengthClock } from "@/lib/studio/tools";
import { followVolume } from "@/lib/ui/volume";
import { ToolIcon } from "../toolIcons";
import "../frame/frame.css";
import "./cut.css";

const TILE_W = 34;

/** what the editor is open on: the bar's video, the place's limit (seconds; null = none), where the cut goes (false =
 *  the video is no longer in the bar) */
export type CutAsk = { pic: StudioPic; limit: number | null; put: (cut: StudioPic) => boolean };

type Drag = { kind: "start" | "end" | "move" | "head"; from: number; r0: CutRange; moved: boolean };

export function CutPick({ ask, onClose }: { ask: CutAsk; onClose: () => void }) {
  const video = useRef<HTMLVideoElement | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [len, setLen] = useState(0);
  const [range, setRange] = useState<CutRange>({ start: 0, end: 0 });
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const drag = useRef<Drag | null>(null);
  const most = mostOf(ask.limit);
  const { count, canvasRef } = useFilmstrip(strip, ask.pic.url, len, TILE_W);
  // the rAF loop and the key handler read the range as it is now
  const rangeNow = useRef(range);
  useEffect(() => {
    rangeNow.current = range;
  }, [range]);

  // the app's one volume while it is mounted (stable: a new callback each render would follow and unfollow every frame)
  const videoRef = useCallback((el: HTMLVideoElement | null) => {
    video.current = el;
    if (el) return followVolume(el);
  }, []);

  const seek = useCallback(
    (s: number) => {
      const v = video.current;
      if (!v || !len) return;
      const t = Math.max(0, Math.min(len - 0.001, s));
      v.pause();
      v.currentTime = t;
      setAt(t);
    },
    [len],
  );
  const toggle = useCallback(() => {
    const v = video.current;
    if (!v || !len) return;
    if (!v.paused) return v.pause();
    const r = rangeNow.current;
    if (v.currentTime < r.start || v.currentTime >= r.end - 0.03) v.currentTime = r.start;
    void v.play().catch(() => {});
  }, [len]);

  // while it plays: the playhead follows, and the cut loops (a frame's precision, not timeupdate's quarter second)
  useEffect(() => {
    if (!playing) return;
    let id = 0;
    const tick = () => {
      const v = video.current;
      if (v) {
        const r = rangeNow.current;
        if (v.currentTime >= r.end - 0.01 || v.currentTime < r.start - 0.05) v.currentTime = r.start;
        setAt(v.currentTime);
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [playing]);

  // Esc closes (not while cutting); the space bar plays / pauses (not while typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!busy) onClose();
        return;
      }
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.key === " " && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose, toggle]);

  const timeAt = (clientX: number) => {
    const r = strip.current?.getBoundingClientRect();
    return r && len ? Math.max(0, Math.min(len, ((clientX - r.left) / r.width) * len)) : 0;
  };
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!len || busy) return;
    const t = timeAt(e.clientX);
    const hit = (e.target as HTMLElement).closest<HTMLElement>("[data-h]")?.dataset.h;
    const kind: Drag["kind"] = hit === "start" || hit === "end" ? hit : hit === "range" ? "move" : "head";
    drag.current = { kind, from: t, r0: range, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (kind === "head") seek(t);
    else if (kind !== "move") seek(kind === "start" ? range.start : range.end);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const t = timeAt(e.clientX);
    if (Math.abs(t - d.from) > 0.02) d.moved = true;
    if (d.kind === "head") return seek(t);
    if (d.kind === "move") {
      if (!d.moved) return;
      const r = shiftedRange(d.r0, t - d.from, len);
      setRange(r);
      return seek(r.start);
    }
    const r = movedRange(d.r0, d.kind, t, len, most);
    setRange(r);
    seek(d.kind === "start" ? r.start : r.end);
  };
  const onUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    // a click inside the cut (no drag) seeks there
    if (d?.kind === "move" && !d.moved) seek(timeAt(e.clientX));
  };
  /** a focused handle: ← → a tenth of a second, Shift a second */
  const onHandleKey = (which: "start" | "end") => (e: ReactKeyboardEvent<HTMLSpanElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    e.stopPropagation();
    const by = (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 1 : 0.1);
    const r = movedRange(range, which, range[which] + by, len, most);
    setRange(r);
    seek(r[which]);
  };

  const blocked = busy ? null : cutBlocked(range, len);
  const cut = () => {
    if (busy || cutBlocked(range, len)) return;
    setBusy(true);
    video.current?.pause();
    fetch("/api/video/trim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(trimBodyOf(ask.pic.url, range)) })
      .then(async (res) => {
        const b = (await res.json().catch(() => null)) as { url?: unknown; seconds?: unknown; error?: unknown } | null;
        if (!res.ok || typeof b?.url !== "string") throw new Error(typeof b?.error === "string" ? b.error : `HTTP ${res.status}`);
        if (!ask.put(cutPicOf(ask.pic, b.url))) throw new Error(W.gone);
        toast({ kind: "ok", title: W.done(typeof b.seconds === "number" ? b.seconds : lengthOf(range)), detail: W.doneDetail });
        onClose();
      })
      .catch((e: unknown) => {
        setBusy(false);
        toast({ kind: "err", title: W.failed, detail: e instanceof Error ? e.message : String(e) });
      });
  };

  const n = lengthOf(range);
  const over = !!ask.limit && n > ask.limit + 0.001;
  const pct = (x: number) => `${len ? (Math.min(Math.max(0, x), len) / len) * 100 : 0}%`;
  const ticks = len ? [0, len / 4, len / 2, (3 * len) / 4] : [];
  const handle = (which: "start" | "end") => (
    <span
      className={`vc-h ${which}`}
      data-h={which}
      role="slider"
      tabIndex={0}
      aria-label={which === "start" ? W.startHandle : W.endHandle}
      aria-valuemin={0}
      aria-valuemax={Math.round(len * 100) / 100}
      aria-valuenow={range[which]}
      aria-valuetext={hundredthClock(range[which])}
      style={{ left: pct(range[which]) }}
      onKeyDown={onHandleKey(which)}
    >
      <i aria-hidden />
    </span>
  );
  return (
    <div className="bp-ov fp-ov vc-ov" onClick={() => !busy && onClose()} role="dialog" aria-modal="true" aria-label={W.title}>
      <div className="bp-sheet fp-sheet vc-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="hd">
          <span className="t">{W.title}</span>
          <span className="m">{ask.pic.label || ask.pic.from}</span>
        </div>
        <div className="bd tl-kf">
          <p className="vc-note">{W.note}</p>
          <div className="tl-kfrow">
            <div className="tl-kfp">
              <video
                ref={videoRef}
                key={ask.pic.url}
                src={ask.pic.url}
                poster={displayStillOf(ask.pic.url) ?? undefined}
                playsInline
                preload="auto"
                onClick={toggle}
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  const l = Number.isFinite(d) && d > 0 ? d : 0;
                  setLen(l);
                  setRange(firstRange(l, ask.limit));
                }}
                onSeeked={(e) => !playing && setAt(e.currentTarget.currentTime)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
              />
            </div>
            <div className="tl-kfside vc-side">
              <span className="k">{W.start}</span>
              <span className="vc-t">{hundredthClock(range.start)}</span>
              <span className="k">{W.end}</span>
              <span className="vc-t">{hundredthClock(range.end)}</span>
              <span className="k">{W.length}</span>
              <span className={`tc${over ? " over" : ""}`}>{hundredthClock(n)}</span>
              <span className="of">{len ? W.of(len) : W.reading}</span>
              {ask.limit ? <span className={`of vc-lim${over ? " over" : ""}`}>{W.limit(ask.limit)}</span> : null}
              <span className="sp" />
              <div className="tl-ibs" role="group" aria-label={W.play}>
                <button type="button" onClick={toggle} disabled={!len} aria-label={playing ? W.pause : W.play} title={`${playing ? W.pause : W.play} (space)`}>
                  {playing ? Icon.pause(12) : Icon.play(12)}
                </button>
              </div>
            </div>
          </div>
          <div className="tl-tline">
            <div ref={strip} className={`tl-tstrip vc-strip${busy ? " busy" : ""}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => (drag.current = null)}>
              <div className="tiles">
                {Array.from({ length: count }, (_, i) => (
                  <canvas key={`${ask.pic.url}-${count}-${i}`} ref={canvasRef(i)} width={68} height={132} />
                ))}
              </div>
              {len ? (
                <>
                  <span className="vc-out l" style={{ left: 0, width: pct(range.start) }} aria-hidden />
                  <span className="vc-out r" style={{ left: pct(range.end), right: 0 }} aria-hidden />
                  <span className="vc-win" data-h="range" title={W.range} style={{ left: pct(range.start), width: `calc(${pct(range.end)} - ${pct(range.start)})` } as CSSProperties} />
                  {handle("start")}
                  {handle("end")}
                </>
              ) : null}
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
        </div>
        <div className="ft">
          <span className="vc-most">{W.most}</span>
          <button type="button" className="bp-hbtn" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className="bp-gen fp-go" onClick={cut} disabled={busy || !!blocked} title={blocked ?? W.goTip}>
            {busy ? <span className="tl-spin" aria-hidden /> : ToolIcon.cutout(14)}
            {busy ? W.going : W.go}
            <span className="pr">{W.free}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

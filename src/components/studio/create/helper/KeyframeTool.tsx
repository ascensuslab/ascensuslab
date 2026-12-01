"use client";

// The helper's Keyframe tool (Create · Studio slice 3 — handoff 4b, board CB-H1): the reel big (144×256; ⇄ swaps it),
// the time ("0:04.0 / 0:08"), one frame back · play · one frame on, the filmstrip with its playhead (drag along it);
// Take this frame puts the full-size still in the tray (54×96, its time on it). + on a still adds it to the composer as
// the next picture; a drag puts it into any picture area. ← / → step a frame while the tool has the focus (Shift: 10).

import { useCallback, useRef, useState, type KeyboardEvent } from "react";
import { Icon } from "@/components/blueprints/bits";
import { fmtClock } from "@/components/feed/feedItems";
import { useFilmstrip } from "@/components/ui/useFilmstrip";
import { useMediaDrop } from "@/components/ui/useMediaDrop";
import { dragPicProps } from "@/lib/mediaDrop";
import { posterUrlOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { stillPic, tenthClock } from "@/lib/studio/helperTools";
import type { StudioPic } from "@/lib/studio/play";
import { ToolIcon } from "./toolIcons";
import type { KeyframeApi } from "./useKeyframe";

const FPS = 30;
const TILE_W = 28;

export const KEYFRAME_COPY = {
  take: "Take this frame",
  taking: "Taking…",
  empty: "Add a reel",
  emptyLine: "Drop one here, or pick it from Trending, Saved or your results.",
  another: "Use another reel",
  add: "Add to the box",
  none: "Pick a reel",
} as const;

export function KeyframePanel({ kf, primary, onPick, onOpenPicture, toComposer, inComposer }: {
  kf: KeyframeApi;
  primary: boolean;
  onPick: () => void;
  onOpenPicture: (url: string) => void;
  toComposer: (p: StudioPic) => void;
  inComposer: (url: string) => string | null;
}) {
  const video = useRef<HTMLVideoElement | null>(null);
  const strip = useRef<HTMLDivElement>(null);
  const [dur, setDur] = useState(0);
  const [playing, setPlaying] = useState(false);
  const dragging = useRef(false);
  const url = kf.reel?.url ?? null;
  const { count, canvasRef } = useFilmstrip(strip, url, dur, TILE_W);
  const drop = useMediaDrop({ accept: "media", onPics: (ps) => ps[0] && kf.setReel(ps[0]) });
  const { setAt } = kf;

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
  const step = (frames: number) => seek((video.current?.currentTime ?? kf.at) + frames / FPS);
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    step((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1));
  };
  const timeAt = (clientX: number) => {
    const r = strip.current?.getBoundingClientRect();
    return r && dur ? ((clientX - r.left) / r.width) * dur : 0;
  };
  const pct = (t: number) => `${dur ? (Math.min(t, dur) / dur) * 100 : 0}%`;

  if (!kf.reel) {
    return (
      <div className="hb-kf">
        <button type="button" className={`hb-drop hb-kfdrop${drop.over ? " over" : ""}`} onClick={onPick} {...drop.bind}>
          <span className="ic">{Icon.film(22)}</span>
          <span className="t">{KEYFRAME_COPY.empty}</span>
          <span className="s">{KEYFRAME_COPY.emptyLine}</span>
        </button>
      </div>
    );
  }
  return (
    <div className="hb-kf" onKeyDown={onKey}>
      <div className="hb-kfrow">
        <div className={`hb-kfp${drop.over ? " over" : ""}`} {...drop.bind}>
          <video
            ref={video}
            key={kf.reel.url}
            src={kf.reel.url}
            poster={posterUrlOf(kf.reel.url) ?? undefined}
            playsInline
            muted
            preload="auto"
            onClick={toggle}
            onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
            onTimeUpdate={(e) => !dragging.current && setAt(e.currentTarget.currentTime)}
            onSeeked={(e) => setAt(e.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
          />
          <button type="button" className="xp" onClick={onPick} aria-label={KEYFRAME_COPY.another} title={KEYFRAME_COPY.another}>
            {ToolIcon.swap(14)}
          </button>
        </div>
        <div className="hb-kfside">
          <div className="hb-kft">
            <span className="tc">{tenthClock(kf.at)}</span>
            <span className="of">/ {fmtClock(dur)}</span>
          </div>
          <div className="hb-ibs" role="group" aria-label="Step">
            <button type="button" className="hb-ib" onClick={() => step(-1)} aria-label="One frame back" title="One frame back (←, Shift ← = 10)">
              {Icon.prev(14)}
            </button>
            <button type="button" className="hb-ib" onClick={toggle} aria-label={playing ? "Pause" : "Play"} title={playing ? "Pause" : "Play"}>
              {playing ? Icon.pause(13) : Icon.play(13)}
            </button>
            <button type="button" className="hb-ib" onClick={() => step(1)} aria-label="One frame on" title="One frame on (→, Shift → = 10)">
              {Icon.next(14)}
            </button>
          </div>
          <span className="sp" />
          <button type="button" className={`hb-btn wide${primary ? " on" : ""}`} onClick={() => void kf.take(video.current?.currentTime ?? kf.at)} aria-disabled={kf.taking} title="The frame at full size, on our server (free)">
            {kf.taking ? <span className="spin" aria-hidden /> : ToolIcon.keyframe(14)}
            {kf.taking ? KEYFRAME_COPY.taking : KEYFRAME_COPY.take}
          </button>
          {kf.stills.length ? (
            <div className="hb-stills" aria-label="Taken frames">
              {kf.stills.map((s) => {
                const pic = stillPic(s);
                const tag = inComposer(s.url);
                return (
                  <div key={s.url} className="cs-cell hb-still" {...dragPicProps(pic)}>
                    <button type="button" className="m" onClick={() => onOpenPicture(s.url)} aria-label={`The frame at ${tenthClock(s.at)}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={thumbUrl(s.url, 200)} alt="" draggable={false} onError={thumbFallback} />
                    </button>
                    <span className="at">{tag || tenthClock(s.at)}</span>
                    {!tag ? (
                      <button type="button" className="put" onClick={() => toComposer(pic)} aria-label={KEYFRAME_COPY.add} title={KEYFRAME_COPY.add}>
                        {Icon.plus(11)}
                      </button>
                    ) : null}
                    <button type="button" className="rx" onClick={() => kf.removeStill(s.url)} aria-label="Remove" title="Remove">
                      {Icon.x(9)}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
      <div className="hb-tline">
        <div
          ref={strip}
          className="hb-tstrip"
          role="slider"
          tabIndex={0}
          aria-label="Timeline"
          aria-valuemin={0}
          aria-valuemax={Math.round(dur * 10) / 10}
          aria-valuenow={Math.round(kf.at * 10) / 10}
          aria-valuetext={tenthClock(kf.at)}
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
              <canvas key={`${url}-${count}-${i}`} ref={canvasRef(i)} width={56} height={116} />
            ))}
          </div>
          {kf.stills.map((s) => (
            <span key={s.url} className="mk" style={{ left: pct(s.at) }} aria-hidden />
          ))}
          <span className="tph" style={{ left: pct(kf.at) }} />
        </div>
        <div className="hb-tru">
          <span>0:00</span>
          <span>{fmtClock(dur / 2)}</span>
          <span>{fmtClock(dur)}</span>
        </div>
      </div>
    </div>
  );
}

/** folded: the reel's time; then how many frames are in the tray */
export function keyframeFolded({ kf }: { kf: KeyframeApi }) {
  return {
    head: (
      <>
        <span className="hb-mk">{ToolIcon.keyframe(11)}</span>
        <span className="hb-fname">{kf.reel ? `Keyframe · ${tenthClock(kf.at)}` : "Keyframe"}</span>
      </>
    ),
    state: <span className="hb-st mute">{!kf.reel ? KEYFRAME_COPY.none : kf.stills.length ? `${kf.stills.length} frame${kf.stills.length === 1 ? "" : "s"} taken` : "No frame taken"}</span>,
  };
}

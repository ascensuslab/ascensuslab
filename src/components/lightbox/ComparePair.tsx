"use client";

// The lightbox's "Side by side" (slice U9, 2026-10-13 — Daniel chose option A from design/showcase/sbs-mock/; the brief
// opus5-changes/2026-10-12-hairline/u9/BRIEF.md). Lightbox.tsx (desktop) and PhoneLightbox.tsx draw it in place of the
// single player while compare is on:
//   - "⇄ Swap sides" above (26 px, radius 5, the glass + the hairline edge, 12 / 600), centred.
//   - Two players of the same height, 14 px apart (8 on the phone): Original on the left, Output on the right (swapped
//     by the button — the row is reversed, never remounted, so neither restarts). Each keeps its own shape at that
//     height (the original's shape is read from its file once it loads; the output's until then). A tag at the
//     top-left: 22 px, radius 4, rgba(0,0,0,.5), white 11.5 / 600 — "Original" + the file's short name (mono 11 at
//     80 %), "Output" + the item's id.
//   - One shared control bar under the pair, its full width (36 px, radius 6, the glass + the edge): play / pause (both),
//     "0:02 / 0:14" (mono 12, the OUTPUT's time and length), one track (a click seeks both), "both play together ·" and
//     the sound control — the sound is the output's; the original is always muted. The original is re-synced to the
//     output's time on play, on every seek (a loop is a seek too) and every 2 s while playing (drift). When the two
//     lengths differ the bar follows the output; the original stops at its end and starts again with the output's loop.
//   - Pictures: the same two-up with the two files (the originals, never thumbs), no bar.
// Nothing is re-encoded: each video plays its own file from our storage (compareSourceOf only admits own-storage URLs);
// the original's still is `<url>.poster.jpg` (posterUrlOf — never a probe of the mp4).

import { useCallback, useEffect, useRef, useState } from "react";
import { posterUrlOf } from "@/lib/poster";
import { LB_COPY, clockOf, shortNameOf, type LbItem, type LbSource } from "@/components/lightbox/lightboxModel";

const Svg = ({ size, d, sw = 1.8, fill }: { size: number; d: string; sw?: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
// the lightbox's own paths (SharpLightbox.dc.html)
const I_PLAY = "M7 4.5v15l12-7.5z";
const I_PAUSE = "M7 5h3.5v14H7z M13.5 5H17v14h-3.5z";
const I_VOL = "M4 9.5h4l5-4v13l-5-4H4z M16.5 9a4 4 0 0 1 0 6";
const I_MUTE = "M4 9.5h4l5-4v13l-5-4H4z M16.5 9.5l5 5 M21.5 9.5l-5 5";

/** the drift the 2 s check tolerates before it re-seeks the original (a seek stalls a frame or two, so not 0) */
const DRIFT_S = 0.12;
/** the room the Swap button (26 + 8 desktop / 26 + 6 phone) and the shared bar (18 + 36 / 14 + 36) take — the mock */
const ROOM = { desk: { swap: 34, bar: 54, gap: 14 }, phone: { swap: 32, bar: 50, gap: 8 } } as const;

export default function ComparePair({ item, source, phone = false, maxH, startAt = 0 }: {
  item: LbItem;
  /** compareSourceOf(item) — the original */
  source: LbSource;
  phone?: boolean;
  /** the players' height before the room clamps it (desktop: compareHeightOf; the phone: what the width allows) */
  maxH: number;
  /** where the output starts (the time the single player was at when compare was switched on) */
  startAt?: number;
}) {
  const room = phone ? ROOM.phone : ROOM.desk;
  const box = useRef<HTMLDivElement | null>(null);
  const outRef = useRef<HTMLVideoElement | null>(null);
  const srcRef = useRef<HTMLVideoElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const xar = item.ar > 0 ? item.ar : 9 / 16;
  const [oar, setOar] = useState(xar);
  const [flip, setFlip] = useState(false);
  const [t, setT] = useState(0);
  const [len, setLen] = useState(item.seconds);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);

  // the room the pair has (the stage between the arrows / the phone's media area)
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** the original follows the output: the same time (when it is off by more than `tol`), playing while it plays —
   *  except past its own end, where it rests on its last frame */
  const sync = useCallback((tol = 0) => {
    const o = outRef.current;
    const s = srcRef.current;
    if (!o || !s) return;
    const at = o.currentTime;
    const end = Number.isFinite(s.duration) && s.duration > 0 ? s.duration : Infinity;
    if (at >= end - 0.05) {
      if (!s.paused) s.pause();
      return;
    }
    if (Math.abs(s.currentTime - at) > tol) s.currentTime = at;
    if (o.paused) {
      if (!s.paused) s.pause();
    } else if (s.paused) void s.play().catch(() => {});
  }, []);

  // the drift check: every 2 s while playing (brief "every 2 s while playing")
  useEffect(() => {
    if (!item.video) return;
    const id = setInterval(() => {
      if (outRef.current && !outRef.current.paused) sync(DRIFT_S);
    }, 2000);
    return () => clearInterval(id);
  }, [item.video, sync]);

  const toggle = () => {
    const o = outRef.current;
    if (!o) return;
    if (o.paused) void o.play().catch(() => {});
    else o.pause();
  };
  const total = len > 0 ? len : item.seconds;
  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const o = outRef.current;
    const r = e.currentTarget.getBoundingClientRect();
    if (!o || !(total > 0) || r.width <= 0) return;
    o.currentTime = Math.max(0, Math.min(total, ((e.clientX - r.left) / r.width) * total));
    // the original follows on the output's `seeked`
  };

  // the height: the same for both, never more than the room (the Swap button and the bar included) or the width allows
  const chrome = room.swap + (item.video ? room.bar : 0);
  let H = maxH;
  if (size && size.w > 0 && size.h > 0) H = Math.min(H, size.h - chrome, (size.w - room.gap) / (oar + xar));
  H = Math.max(60, Math.floor(H));
  const wOf = (ar: number) => Math.round(H * ar);

  const tag = (word: string, meta: string) => (
    <span className="lb-tag">
      {word}
      <i>{meta}</i>
    </span>
  );
  const url = source.url ?? "";
  const original = (
    <div className="lb-one" data-side="original" style={{ width: wOf(oar), height: H }}>
      {item.video ? (
        <video
          ref={srcRef}
          className="lb-ovid"
          src={url}
          poster={posterUrlOf(url) ?? undefined}
          muted
          playsInline
          onClick={toggle}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (v.videoWidth > 0 && v.videoHeight > 0) setOar(v.videoWidth / v.videoHeight);
            sync();
          }}
        />
      ) : (
        // the original picture's own file (never a thumb)
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          className="lb-oimg"
          draggable={false}
          onLoad={(e) => {
            const im = e.currentTarget;
            if (im.naturalWidth > 0 && im.naturalHeight > 0) setOar(im.naturalWidth / im.naturalHeight);
          }}
        />
      )}
      {tag(LB_COPY.original, shortNameOf(url))}
    </div>
  );
  const output = (
    <div className="lb-one" data-side="output" style={{ width: wOf(xar), height: H }}>
      {item.video ? (
        <video
          ref={outRef}
          className="lb-vid"
          src={item.url}
          poster={item.poster ?? posterUrlOf(item.url) ?? undefined}
          autoPlay
          loop
          playsInline
          muted={muted}
          onClick={toggle}
          onTimeUpdate={(e) => setT(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration)) setLen(v.duration);
            if (startAt > 0 && startAt < v.duration) v.currentTime = startAt;
          }}
          onPlay={() => {
            setPaused(false);
            sync();
          }}
          onPause={() => {
            setPaused(true);
            sync();
          }}
          onSeeked={() => sync()}
        />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={item.url} alt="" className="lb-img" draggable={false} />
      )}
      {tag(LB_COPY.output, item.id)}
    </div>
  );

  return (
    <div className={`lb-cmp${phone ? " phone" : ""}`} ref={box} data-compare>
      <div className="lb-col" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="lb-swap" data-swap onClick={() => setFlip((f) => !f)}>
          {LB_COPY.swapSides}
        </button>
        <div className={`lb-two${flip ? " flip" : ""}`}>
          {original}
          {output}
        </div>
        {item.video && (
          <div className="lb-shared">
            <button type="button" className="b" aria-label={paused ? "Play" : "Pause"} onClick={toggle}>
              <Svg size={12} d={paused ? I_PLAY : I_PAUSE} fill />
            </button>
            <span className="tm">
              {clockOf(t)} / {clockOf(total)}
            </span>
            <div className="trk" onClick={seek}>
              <i style={{ width: `${total > 0 ? Math.min(100, (t / total) * 100) : 0}%` }} />
            </div>
            <span className="both">{LB_COPY.bothPlay}</span>
            <button type="button" className="b snd" aria-label={muted ? "Sound on" : "Sound off"} onClick={() => setMuted((m) => !m)}>
              <Svg size={14} d={muted ? I_MUTE : I_VOL} sw={1.9} />
              {LB_COPY.soundFrom}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

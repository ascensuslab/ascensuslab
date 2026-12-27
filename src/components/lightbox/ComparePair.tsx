"use client";

// The lightbox's "Side by side". Lightbox.tsx (desktop) and PhoneLightbox.tsx draw it in place of the single player
// while compare is on:
//   - "⇄ Swap sides" above, centred. It never changes the link.
//   - Two players of the same height: Original on the left, Output on the right (swapped by the button — the row is
//     reversed, never remounted, so neither restarts). Each keeps its own shape at that height, with a tag.
//   - Each player has its OWN controls; they move that player only. Both play at the app's one volume (ui/volume.ts):
//     the output's speaker is the app's mute, the original's keeps its own (starts muted) and is silent while the app
//     is. Play / pause / seek on a player's own controls (or a click on the picture) UNLINKS the two; the sound does not.
//   - The shared bar under the pair is the "together" control: ▶ / ⏸ act on both, its track seeks both, its time and
//     track follow the OUTPUT, its word reads "Together" while linked, "Separate" once unlinked. ▶ there re-links them
//     and plays both from where they are — the original re-synced to the output — or both from 0 when either has ended.
//   - While linked: the original follows the output — on play, on pause, on every seek, and every 2 s while playing.
//     Neither loops (a pair's output does: SB1 below). The original past its end rests paused on its last frame while
//     the output goes on; the output ending first leaves the original going on.
//   - SB1 · a pair (LbItem.pair — the Studio's video swap, whose new video is the reel's first seconds): they go round
//     together as on the Studio's stage — the output loops and, while linked, the original starts over with it (on the
//     output's seek back to 0, and on its time jumping back, in case a browser loops without a seek event).
//   - ZL1 (12-24, Adam): a pinch / wheel on either side zooms both pictures or videos the same, on the same spot, each over
//     its own half of the stage; a drag moves both (one zoomMotion() given to both ZoomBoxes). PZ3 had zoomed one alone.
//   - Pictures: the same two-up with the two files (the originals, never thumbs), no controls, no bar. RD1f: a picture
//     whose item / source carries `display` (thumb.ts displayUrl) shows that resized variant instead, over its small cached
//     thumb blurred on --m-tile while it loads (never a black block); the tag still names the original.
// Nothing is re-encoded: each video plays its own file from our storage (compareSourceOf only admits own-storage URLs);
// the original's still is `<url>.poster.jpg` (displayStillOf — never a probe of the mp4).

import { useCallback, useEffect, useRef, useState } from "react";
import { displayStillOf } from "@/lib/poster";
import { thumbFallback, thumbUrl } from "@/lib/thumb";
import { audibleOf, clampLevel, toggleVolumeMuted, useAppVolume } from "@/lib/ui/volume";
import { releaseWhenGone, stageVideo } from "@/components/lightbox/stageVideo";
import ZoomBox from "@/components/lightbox/ZoomBox";
import { zoomMotion } from "@/components/lightbox/zoomMotion";
import { knownIdOf, useMediaIdsVersion } from "@/components/lightbox/mediaIdStore";
import { LB_COPY, clockOf, compareLayoutOf, followOf, linkWordOf, shortNameOf, togetherStartOf, type LbItem, type LbSource } from "@/components/lightbox/lightboxModel";

const Svg = ({ size, d, sw = 1.8, fill }: { size: number; d: string; sw?: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
// the lightbox's own icon paths
const I_PLAY = "M7 4.5v15l12-7.5z";
const I_PAUSE = "M7 5h3.5v14H7z M13.5 5H17v14h-3.5z";
const I_VOL = "M4 9.5h4l5-4v13l-5-4H4z M16.5 9a4 4 0 0 1 0 6";
const I_MUTE = "M4 9.5h4l5-4v13l-5-4H4z M16.5 9.5l5 5 M21.5 9.5l-5 5";

/** a picture of the pair: its own file as before, or (RD1f) its `display` variant over its 200 px thumb blurred — the
 *  thumb the strip and the Details row already loaded — until the variant has drawn. RD1h: the variant stays invisible
 *  until it has fully loaded AND decoded (no top-to-bottom paint over the blur), then fades in (.lb-disp.on, 150 ms) while
 *  the blur fades out. Also the desktop stage's picture when its item carries `display` (Lightbox.tsx). */
export function Still({ url, display, className, onShape }: { url: string; display?: string | null; className: string; onShape?: (ar: number) => void }) {
  const [drawn, setDrawn] = useState<string | null>(null);
  const shape = (im: HTMLImageElement) => {
    if (onShape && im.naturalWidth > 0 && im.naturalHeight > 0) onShape(im.naturalWidth / im.naturalHeight);
  };
  if (!display) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" className={className} draggable={false} onLoad={(e) => shape(e.currentTarget)} />;
  }
  const on = drawn === display;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={thumbUrl(url, 200)} alt="" aria-hidden="true" className={`lb-ph${on ? " off" : ""}`} draggable={false} onError={thumbFallback} />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={display}
        alt=""
        className={`${className} lb-disp${on ? " on" : ""}`}
        draggable={false}
        decoding="async"
        data-display
        onError={thumbFallback}
        onLoad={(e) => {
          const im = e.currentTarget;
          shape(im);
          // shown only once the whole picture is decoded; a decode refusal (the fallback swap) still shows what loaded
          const shown = display;
          (typeof im.decode === "function" ? im.decode() : Promise.resolve()).catch(() => undefined).then(() => setDrawn(shown));
        }}
      />
    </>
  );
}

/** the drift the 2 s check leaves alone; above it the original's rate is nudged so it meets the output by the next
 *  check (a seek stalls a video for 0.2–0.3 s, so it is kept for a drift over SEEK_S) */
const DRIFT_S = 0.04;
const SEEK_S = 1;
/** the time a media event sees: `ended` is not yet true in the `pause` that comes with the end (Chrome) */
const atEnd = (v: HTMLVideoElement): boolean => v.ended || (Number.isFinite(v.duration) && v.duration > 0 && v.currentTime >= v.duration - 0.05);
/** the room the Swap button (26 + 8 desktop / 26 + 6 phone) and the shared bar (18 + 36 / 14 + 36) take */
const ROOM = { desk: { swap: 34, bar: 54, gap: 14 }, phone: { swap: 32, bar: 50, gap: 8 } } as const;

/** one player's clock, as its own controls show it */
type Clock = { t: number; len: number; paused: boolean; muted: boolean };

/** a track click → the time it points at */
const timeAt = (e: React.MouseEvent<HTMLDivElement>, len: number): number | null => {
  const r = e.currentTarget.getBoundingClientRect();
  if (!(len > 0) || r.width <= 0) return null;
  return Math.max(0, Math.min(len, ((e.clientX - r.left) / r.width) * len));
};

/** A player's own controls (the single player's .lb-ctl look) */
function OwnControls({ c, onToggle, onSeek, onSound }: { c: Clock; onToggle: () => void; onSeek: (e: React.MouseEvent<HTMLDivElement>) => void; onSound: () => void }) {
  return (
    <div className="lb-ctl" onClick={(e) => e.stopPropagation()}>
      <div className="row">
        <button type="button" className="b" aria-label={c.paused ? "Play" : "Pause"} data-own="play" onClick={onToggle}>
          <Svg size={12} d={c.paused ? I_PLAY : I_PAUSE} fill />
        </button>
        <span className="tm">
          {clockOf(c.t)} / {clockOf(c.len)}
        </span>
        <span className="sp" />
        <button type="button" className="b" aria-label={c.muted ? "Sound on" : "Sound off"} data-own="sound" onClick={onSound}>
          <Svg size={14} d={c.muted ? I_MUTE : I_VOL} sw={1.9} />
        </button>
      </div>
      <div className="bar" data-own="track" onClick={onSeek}>
        <i style={{ width: `${c.len > 0 ? Math.min(100, (c.t / c.len) * 100) : 0}%` }} />
      </div>
    </div>
  );
}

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
  // MI1: the output's tag names its id (the row that stores it), read with the Lightbox's
  useMediaIdsVersion();
  const outId = knownIdOf(item) ?? LB_COPY.idReading;
  const box = useRef<HTMLDivElement | null>(null);
  const outRef = useRef<HTMLVideoElement | null>(null);
  const srcRef = useRef<HTMLVideoElement | null>(null);
  // the output follows the app's volume (its speaker = the app's mute); the original plays at the app's level, muted by
  // its own speaker (it starts muted) or while the app is
  const setOutRef = useCallback((v: HTMLVideoElement | null) => {
    outRef.current = v;
    if (v) return stageVideo(v); // volume while mounted, the download released on unmount
  }, []);
  // the original: its own volume rule (below); its download released on unmount like the output's
  const setSrcRef = useCallback((v: HTMLVideoElement | null) => {
    srcRef.current = v;
    if (v) return () => releaseWhenGone(v);
  }, []);
  const vol = useAppVolume();
  const [orgOwnMuted, setOrgOwnMuted] = useState(true);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  // each at its file's own shape once it is read
  const [xar, setXar] = useState(item.ar > 0 ? item.ar : 9 / 16);
  const [oar, setOar] = useState(xar);
  const [flip, setFlip] = useState(false);
  // ZL1: one zoom for both sides
  const [zoom] = useState(zoomMotion);
  // paused until the media says it plays (the output autoplays; the original follows it)
  const [out, setOut] = useState<Clock>({ t: 0, len: item.seconds, paused: true, muted: false });
  // SB1: a pair loops (the output's own loop; the original follows it round) — the output's last time, to see the wrap
  const loop = !!item.pair;
  const lastOut = useRef(0);
  const [org, setOrg] = useState<Clock>({ t: 0, len: 0, paused: true, muted: true });
  // linked: the original follows the output. The ref is what the media events read (they fire between renders).
  const [linked, setLinkedState] = useState(true);
  const linkRef = useRef(true);
  // "both start together": while linked, the output waits for the original to be able to play — set when the output's
  // play was held back, cleared on the original's canplay (which starts the output again)
  const held = useRef(false);
  const setLinked = (v: boolean) => {
    linkRef.current = v;
    setLinkedState(v);
  };

  // the original: the app's level; muted by its own speaker or the app's mute
  useEffect(() => {
    const v = srcRef.current;
    if (!v) return;
    v.volume = clampLevel(vol.level);
    v.muted = orgOwnMuted || !audibleOf(vol);
  }, [vol, orgOwnMuted, item.video]);

  // the room the pair has (the stage between the arrows / the phone's media area)
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** while linked, the original follows the output: the same time (when off by more than `tol`), playing while it
   *  plays — resting past its own end; when the OUTPUT has ended first, the original goes on */
  const follow = useCallback((tol = 0.05) => {
    const o = outRef.current;
    const s = srcRef.current;
    if (!o || !s || !linkRef.current) return;
    if (atEnd(o)) return;
    const f = followOf(o.currentTime, s.duration);
    if (f.rest) {
      if (!s.paused) s.pause();
      return;
    }
    if (Math.abs(s.currentTime - f.t) > tol) s.currentTime = f.t;
    if (o.paused) {
      if (!s.paused) s.pause();
    } else if (s.paused) void s.play().catch(() => {});
  }, []);

  // the drift check: every 2 s while linked and both play — a small drift is taken up by the original's rate over the
  // next 2 s (rate = 1 − drift / 2, within ±25 %), a big one by a seek; unlinked or resting, the rate is 1 again
  useEffect(() => {
    if (!item.video) return;
    const id = setInterval(() => {
      const o = outRef.current;
      const s = srcRef.current;
      if (!o || !s) return;
      if (!linkRef.current || o.paused || s.paused) {
        if (s.playbackRate !== 1) s.playbackRate = 1;
        return;
      }
      const d = s.currentTime - o.currentTime;
      if (Math.abs(d) > SEEK_S) {
        s.playbackRate = 1;
        follow(0);
      } else s.playbackRate = Math.abs(d) > DRIFT_S ? Math.max(0.75, Math.min(1.25, 1 - d / 2)) : 1;
    }, 2000);
    return () => clearInterval(id);
  }, [item.video, follow]);

  // ── the shared bar ("together") ──
  const anyPlaying = !out.paused || !org.paused;
  const playBoth = () => {
    const o = outRef.current;
    const s = srcRef.current;
    if (!o || !s) return;
    const at = togetherStartOf({ t: o.currentTime, ended: atEnd(o) }, { ended: atEnd(s) });
    setLinked(true);
    o.currentTime = at;
    const f = followOf(at, s.duration);
    s.currentTime = f.t;
    void o.play().catch(() => {});
    if (!f.rest) void s.play().catch(() => {});
  };
  const pauseBoth = () => {
    held.current = false;
    outRef.current?.pause();
    srcRef.current?.pause();
  };
  // Space (Lightbox.tsx) clicks this button: the shared ▶ / ⏸
  const together = () => (anyPlaying ? pauseBoth() : playBoth());
  const seekBoth = (e: React.MouseEvent<HTMLDivElement>) => {
    const o = outRef.current;
    const s = srcRef.current;
    const at = timeAt(e, out.len > 0 ? out.len : item.seconds);
    if (!o || !s || at === null) return;
    o.currentTime = at;
    const f = followOf(at, s.duration);
    s.currentTime = f.t;
    if (f.rest && !s.paused) s.pause();
  };

  // ── a player's own controls: they move that player only, and unlink (the sound does not) ──
  const videoOf = (side: "out" | "org") => (side === "out" ? outRef.current : srcRef.current);
  const ownToggle = (side: "out" | "org") => {
    const v = videoOf(side);
    if (!v) return;
    setLinked(false);
    held.current = false;
    if (srcRef.current) srcRef.current.playbackRate = 1;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  };
  const ownSeek = (side: "out" | "org", e: React.MouseEvent<HTMLDivElement>) => {
    const v = videoOf(side);
    const at = v ? timeAt(e, Number.isFinite(v.duration) ? v.duration : 0) : null;
    if (!v || at === null) return;
    setLinked(false);
    v.currentTime = at;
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
  // RD5c: the item's own tags and starting side (the Library's raw ↔ clean: raw left); ⇄ Swap sides turns it over
  const layout = compareLayoutOf(item, flip);
  const clockEvents = (set: React.Dispatch<React.SetStateAction<Clock>>) => ({
    onTimeUpdate: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const t = e.currentTarget.currentTime;
      set((c) => ({ ...c, t }));
    },
    onPlay: () => set((c) => ({ ...c, paused: false })),
    onPause: () => set((c) => ({ ...c, paused: true })),
    onVolumeChange: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const muted = e.currentTarget.muted;
      set((c) => ({ ...c, muted }));
    },
  });
  const orgEv = clockEvents(setOrg);
  const outEv = clockEvents(setOut);
  const original = (
    <div className={`lb-one${!item.video && source.display ? " disp" : ""}`} data-side="original" style={{ width: wOf(oar), height: H }}>
      {item.video ? (
        <>
          <ZoomBox link={zoom} className={phone ? "soft" : undefined}>
            <video
              ref={setSrcRef}
              className="lb-ovid"
              src={url}
              poster={displayStillOf(url) ?? undefined}
              muted
              playsInline
              onClick={() => ownToggle("org")}
              {...orgEv}
              onCanPlay={() => {
                const o = outRef.current;
                if (!held.current || !o) return;
                held.current = false;
                if (linkRef.current) void o.play().catch(() => {});
              }}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) setOar(v.videoWidth / v.videoHeight);
                const len = Number.isFinite(v.duration) ? v.duration : 0;
                setOrg((c) => ({ ...c, len }));
                follow();
              }}
            />
          </ZoomBox>
          <OwnControls c={org} onToggle={() => ownToggle("org")} onSeek={(e) => ownSeek("org", e)} onSound={() => setOrgOwnMuted((m) => !m)} />
        </>
      ) : (
        // the original picture's own file (never a thumb) — or its `display` variant (RD1f)
        <ZoomBox link={zoom} className={phone ? "soft" : undefined}>
          <Still url={url} display={source.display} className="lb-oimg" onShape={setOar} />
        </ZoomBox>
      )}
      {tag(layout.originalTag, shortNameOf(url))}
    </div>
  );
  const output = (
    <div className={`lb-one${!item.video && item.display ? " disp" : ""}`} data-side="output" style={{ width: wOf(xar), height: H }}>
      {item.video ? (
        <>
          <ZoomBox link={zoom} className={phone ? "soft" : undefined}>
            <video
              ref={setOutRef}
              className="lb-vid"
              src={item.url}
              poster={item.poster ?? displayStillOf(item.url) ?? undefined}
              autoPlay
              loop={loop}
              playsInline
              onClick={() => ownToggle("out")}
              {...outEv}
              onTimeUpdate={(e) => {
                outEv.onTimeUpdate(e);
                // SB1: the output went round (its time jumped back) — the linked original starts over with it
                const t = e.currentTarget.currentTime;
                if (loop && t < lastOut.current - 0.5) follow(0);
                lastOut.current = t;
              }}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0 && v.videoHeight > 0) setXar(v.videoWidth / v.videoHeight);
                if (Number.isFinite(v.duration)) {
                  const len = v.duration;
                  setOut((c) => ({ ...c, len }));
                }
                if (startAt > 0 && startAt < v.duration) v.currentTime = startAt;
              }}
              onPlay={(e) => {
                const o = e.currentTarget;
                const s = srcRef.current;
                // linked and the original not ready yet (it loads after the output): hold the output, start both on its canplay
                if (linkRef.current && s && s.readyState < 3 && !followOf(o.currentTime, s.duration).rest) {
                  held.current = true;
                  o.pause();
                  return;
                }
                outEv.onPlay();
                follow(0.12);
              }}
              onPause={() => {
                outEv.onPause();
                follow();
              }}
              onSeeked={() => follow()}
            />
          </ZoomBox>
          <OwnControls c={{ ...out, len: out.len > 0 ? out.len : item.seconds }} onToggle={() => ownToggle("out")} onSeek={(e) => ownSeek("out", e)} onSound={() => toggleVolumeMuted()} />
        </>
      ) : (
        <ZoomBox link={zoom} className={phone ? "soft" : undefined}>
          <Still url={item.url} display={item.display} className="lb-img" onShape={setXar} />
        </ZoomBox>
      )}
      {tag(layout.outputTag, outId)}
    </div>
  );
  const total = out.len > 0 ? out.len : item.seconds;

  return (
    <div className={`lb-cmp${phone ? " phone" : ""}`} ref={box} data-zoom-room={phone ? "" : undefined} data-compare data-linked={linked ? "1" : "0"}>
      <div className="lb-col" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="lb-swap" data-swap onClick={() => setFlip((f) => !f)}>
          {LB_COPY.swapSides}
        </button>
        <div className={`lb-two${layout.flip ? " flip" : ""}`}>
          {original}
          {output}
        </div>
        {item.video && (
          <div className="lb-shared">
            <button type="button" className="b" title={anyPlaying ? LB_COPY.pauseBoth : LB_COPY.playBoth} aria-label={anyPlaying ? LB_COPY.pauseBoth : LB_COPY.playBoth} data-together onClick={together}>
              <Svg size={12} d={anyPlaying ? I_PAUSE : I_PLAY} fill />
            </button>
            <span className="tm">
              {clockOf(out.t)} / {clockOf(total)}
            </span>
            <div className="trk" onClick={seekBoth}>
              <i style={{ width: `${total > 0 ? Math.min(100, (out.t / total) * 100) : 0}%` }} />
            </div>
            <span className={`link${linked ? "" : " off"}`}>{linkWordOf(linked)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

// VideoStill (docs/INSTANT.md): THE way a grid, a rail, a strip, a chip, a peek or a monitor row shows a video — its
// poster still, never the mp4. Every video on our storage has `<key>.poster.jpg` beside it (src/lib/poster.ts); the
// still is that file through thumbUrl (a ~10 KB Cloudflare variant, edge-cached) in an <img loading="lazy">. A
// <video preload> per tile instead means a range request into an uncached R2 mp4 per tile (slow, and 503s under load).
// The still's error chain, each step once, in order:
//   1. thumbUrl(poster, thumbWidth)            the resized variant
//   2. the bare poster                         (thumbFallback's step: the transform failed)
//   3. GET /api/media/poster?src= (ours only)  makes a missing poster, 302 → `<poster>?v=…` → step 1 on that URL;
//      only for a video in someone's folder (inUserFolder — Trending's reels without a still would only get a 403)
//   4. the probe: <video preload="metadata" muted playsInline src="…#t=0.5">, so a video with no poster (yet) still
//      shows its frame. A remote probe waits for the viewport and one of PROBE_MAX slots (a page of poster-less videos
//      never bursts the CDN); a local blob:/data: preview (a file being uploaded) mounts at once, as it is (no
//      fragment), no slot.
// `src` not ours and no explicit `poster` (Trending's reels without one) → straight to the probe. The ensure step
// is capped too (ENSURE_MAX) and remembered per video for the page's life.
// Hover (`hoverPlay`, default on; never on the phone): a looping <video preload="auto"> mounts OVER the
// still and goes on mouseleave — the still never leaves the DOM (no flash). `playing` hands the hover to the
// parent (a tile whose overlays — ↓, chips — must not stop the clip): it then decides, the still only plays.
// Keyboard focus never plays; nothing autoplays at rest. The hover clip plays at the app's ONE volume
// (src/lib/ui/volume.ts — muted when the app is muted or at 0; it follows the floating control's slider while it
// plays). A refused unmuted play (the autoplay rule: no gesture on the page yet) plays muted instead, quietly, and
// `onAudible` says which; `onProgress` hands the clip's fraction to the tile (it draws its own 2 px line).
// `silent` keeps the clip muted whatever the app's volume (SO1: her 360° videos, which play by themselves).
// `touchPlay` lets the parent's `playing` play it on the phone too (a tap on the tile's ▶ — the phone has no hover);
// `paused` holds that video at its frame (the second tap) instead of taking it away.
// `onReady` fires once: the still is drawn, or the chain ended (GenCard / the Studio tile reveal on it).
// `onDuration`: the length, when the probe or the hover video reads it (old rows carry none).
// A still that does nothing (no own hover, click, drag or title) is transparent to the pointer — the parent's
// hover, click and file-drop keep their target (no dragleave flicker on a drop card).
// The box: `.rs-vstill` (stone.css, :where — any page's own rule wins) is absolute over its tile; `.flow` puts it
// in the parent's flow (a chip whose box is not positioned). The <img> / <video> fill it inline (cover).
// Not for lightbox stages or players — those keep their <video>.

import { useEffect, useEffectEvent, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { GEN_DRAG_TYPE } from "@/lib/media";
import { POSTER_AT_SECONDS, displayStillOf, inUserFolder, isPosterUrl, posterEnsureUrl, posterUrlOf, storeStillOf, videoOfPoster } from "@/lib/poster";
import { thumbUrl, type ThumbWidth } from "@/lib/thumb";
import { useIsPhone } from "@/lib/useIsPhone";
import { audibleOf, followVolume, useAppVolume } from "@/lib/ui/volume";

/** Probes (step 4) loading at once, app-wide — ~26 metadata loads at once reset the CDN. */
export const PROBE_MAX = 4;
/** Ensure calls (step 3) in flight at once — each may run ffmpeg on the server. */
export const ENSURE_MAX = 4;
const ENSURE_TIMEOUT_MS = 30_000;

/** A FIFO gate of `max` slots: request(go) runs `go` once a slot is free → cancel (a no-op once granted);
 *  release() hands the slot to the next waiter. Module-level, shared by every still on the page. */
export function makeGate(max: number) {
  let held = 0;
  const waiting: (() => void)[] = [];
  return {
    request(go: () => void): () => void {
      if (held < max) {
        held++;
        go();
        return () => {};
      }
      waiting.push(go);
      return () => {
        const k = waiting.indexOf(go);
        if (k >= 0) waiting.splice(k, 1);
      };
    },
    release() {
      const next = waiting.shift();
      if (next) next();
      else held = Math.max(0, held - 1);
    },
    stats: () => ({ held, waiting: waiting.length }),
  };
}
const probeGate = makeGate(PROBE_MAX);
const ensureGate = makeGate(ENSURE_MAX);

/** One step of the still's chain (see the header). */
export type StillStep = { kind: "img"; url: string } | { kind: "ensure" } | { kind: "probe" };

/** The chain for a video: the poster (explicit, else displayStillOf: the store's still or ours by convention) resized, then bare; the ensure route
 *  when the video is ours and in someone's folder (the route refuses the rest); the probe last. Pure. */
export function stillSteps(src: string, poster: string | null | undefined, width: ThumbWidth): StillStep[] {
  const own = posterUrlOf(src);
  // a store file (trends/…) shows the store's `<name>.jpg`, never our `.mp4.poster.jpg` it has not got (lib/poster.ts)
  const still = poster || displayStillOf(src);
  const steps: StillStep[] = [];
  if (still) {
    const t = thumbUrl(still, width);
    steps.push({ kind: "img", url: t });
    if (t !== still) steps.push({ kind: "img", url: still });
  }
  // a store file with no carried poster: a few (15 of 323,874) have only our own `.mp4.poster.jpg` — one more step
  if (!poster && own && storeStillOf(src)) steps.push({ kind: "img", url: thumbUrl(own, width) });
  if (own && inUserFolder(src)) steps.push({ kind: "ensure" });
  steps.push({ kind: "probe" });
  return steps;
}

/** A preview in this browser (a file being uploaded): no network, no slot, no fragment. */
const isLocal = (src: string) => src.startsWith("blob:") || src.startsWith("data:");
/** The probe's URL: the frame at `at` seconds (a media fragment), a local preview as it is. */
export const probeSrc = (src: string, at: number = POSTER_AT_SECONDS): string =>
  isLocal(src) ? src : `${src.split("#")[0]}#t=${at}`;

const ensured = new Map<string, Promise<string | null>>();
/** Step 3: the route makes the missing poster and redirects to it (`?v=` defeats the edge's cached 404).
 *  → the poster's URL, or null (refused / failed / not a poster). Once per video for the page's life. */
function ensurePoster(src: string): Promise<string | null> {
  const own = posterUrlOf(src);
  if (!own) return Promise.resolve(null);
  const hit = ensured.get(own);
  if (hit) return hit;
  const p = new Promise<string | null>((resolve) => {
    ensureGate.request(() => {
      // the route gives ffmpeg 20 s inside a 60 s function: a hung call must not hold its slot for good
      const signal = typeof AbortSignal !== "undefined" && "timeout" in AbortSignal ? AbortSignal.timeout(ENSURE_TIMEOUT_MS) : undefined;
      fetch(posterEnsureUrl(videoOfPoster(own)), { redirect: "follow", credentials: "same-origin", signal })
        .then((res) => {
          void res.body?.cancel().catch(() => {}); // the URL is all we need — the <img> loads it
          return res.ok && isPosterUrl(res.url.split("?")[0]) ? res.url : null;
        })
        .catch(() => null)
        .then((url) => {
          ensureGate.release();
          resolve(url);
        });
    });
  });
  ensured.set(own, p);
  return p;
}

/** A video's length and size read by a DETACHED metadata probe (never a <video> in the page), under the same
*  PROBE_MAX cap as the stills' probes. `done` once (zeros = unreadable); → cancel (no `done` after it). Browser only. */
export function readVideoMeta(src: string, done: (m: { duration: number; width: number; height: number }) => void): () => void {
  let v: HTMLVideoElement | null = null;
  let granted = false;
  let over = false;
  const stop = () => {
    over = true;
    if (v) {
      v.removeAttribute("src");
      v.load(); // drop the download
      v = null;
    }
    if (granted) probeGate.release();
  };
  const cancelSlot = probeGate.request(() => {
    granted = true;
    const el = document.createElement("video");
    v = el;
    el.preload = "metadata";
    el.muted = true;
    el.onloadedmetadata = () => {
      if (over) return;
      const m = { duration: el.duration || 0, width: el.videoWidth, height: el.videoHeight };
      stop();
      done(m);
    };
    el.onerror = () => {
      if (over) return;
      stop();
      done({ duration: 0, width: 0, height: 0 });
    };
    el.src = src;
  });
  return () => {
    if (over) return;
    cancelSlot();
    stop();
  };
}

const FILL: CSSProperties ={ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" };

export type VideoStillProps = {
  /** the video (our storage, another host, or a blob: preview) — the hover plays it, drags carry it */
  src: string;
  /** an explicit still (Trending's poster_url); default posterUrlOf(src) */
  poster?: string | null;
  thumbWidth?: ThumbWidth;
  /** added to `rs-vstill` (the page's reveal classes, `flow`) */
  className?: string;
  style?: CSSProperties;
  /** mouseenter plays it over the still at the app's volume (default on; never on the phone) */
  hoverPlay?: boolean;
  /** the parent's hover instead of the still's own (a tile with overlays); needs hoverPlay */
  playing?: boolean;
  /** the phone too: the parent's `playing` plays it there (a tap-to-play tile; needs hoverPlay + playing) */
  touchPlay?: boolean;
  /** the clip is never heard, whatever the app's volume (her 360° videos) */
  silent?: boolean;
  /** whether the hover clip is heard (false when the app is muted, or the browser refused the unmuted play) */
  onAudible?: (audible: boolean) => void;
  /** the hover clip's place, 0–1 (the tile's progress line) */
  onProgress?: (fraction: number) => void;
  /** while playing: hold the video at its frame (it stays over the still) */
  paused?: boolean;
  /** once: the still is drawn, or the chain ended */
  onReady?: () => void;
  /** the video's length, when the probe or the hover video reads it */
  onDuration?: (seconds: number) => void;
  /** the probe's frame (seconds) */
  at?: number;
  title?: string;
  onClick?: (e: MouseEvent<HTMLSpanElement>) => void;
  /** dragstart carries the VIDEO's URL (text/uri-list + text/plain) — CardMedia's drag contract */
  draggable?: boolean;
  /** rides along on drag (GEN_DRAG_TYPE) */
  generationId?: string;
};

export default function VideoStill({
  src,
  poster,
  thumbWidth = 400,
  className,
  style,
  hoverPlay = true,
  playing,
  touchPlay = false,
  paused = false,
  silent = false,
  onAudible,
  onProgress,
  onReady,
  onDuration,
  at = POSTER_AT_SECONDS,
  title,
  onClick,
  draggable,
  generationId,
}: VideoStillProps) {
  const key = `${src}|${poster ?? ""}|${thumbWidth}`;
  // where the chain is (reset when the video changes) and the ensured poster's URL
  const [chain, setChain] = useState<{ key: string; i: number; ensured: string | null }>({ key, i: 0, ensured: null });
  if (chain.key !== key) setChain({ key, i: 0, ensured: null });
  const i = chain.key === key ? chain.i : 0;
  const ensuredUrl = chain.key === key ? chain.ensured : null;
  const steps = stillSteps(src, poster, thumbWidth);
  const step = steps[Math.min(i, steps.length - 1)];
  const next = () => setChain((c) => (c.key === key ? { ...c, i: c.i + 1 } : c));

  const readyFor = useRef<string | null>(null);
  const ready = () => {
    if (readyFor.current === key) return;
    readyFor.current = key;
    onReady?.();
  };
  const duration = (d: number) => {
    if (Number.isFinite(d) && d > 0) onDuration?.(d);
  };

  // step 3: ask the route (once per video, capped); a failure moves on to the probe
  const asking = !!src && step.kind === "ensure" && !ensuredUrl;
  useEffect(() => {
    if (!asking) return;
    let alive = true;
    void ensurePoster(src).then((url) => {
      if (!alive) return;
      setChain((c) => (c.key !== key ? c : url ? { ...c, ensured: url } : { ...c, i: c.i + 1 }));
    });
    return () => {
      alive = false;
    };
  }, [asking, src, key]);

  // step 4, remote: near the viewport AND a slot → the probe mounts; its frame (or error) or the unmount frees it
  const rootRef = useRef<HTMLSpanElement | null>(null);
  const holding = useRef(false);
  const [grant, setGrant] = useState<string | null>(null);
  const local = isLocal(src);
  const probing = !!src && step.kind === "probe";
  const waitSlot = probing && !local && grant !== key;
  useEffect(() => {
    const el = rootRef.current;
    if (!waitSlot || !el) return;
    let cancel: (() => void) | null = null;
    const go = () => {
      holding.current = true;
      setGrant(key);
    };
    const ask = () => {
      if (!cancel) cancel = probeGate.request(go);
    };
    if (typeof IntersectionObserver === "undefined") {
      queueMicrotask(ask);
      return () => cancel?.();
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) ask();
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => {
      io.disconnect();
      cancel?.();
    };
  }, [waitSlot, key]);
  const release = () => {
    if (holding.current) {
      holding.current = false;
      probeGate.release();
    }
  };
  useEffect(
    () => () => {
      if (holding.current) {
        holding.current = false;
        probeGate.release();
      }
    },
    [key],
  );

  // hover: a loop over the still (the parent's hover when `playing` is given).
  // Desktop hover waits HOVER_DELAY_MS so sweeping across a 6-column grid doesn't fire 8 parallel 9 MB MP4 downloads;
  // phone tap-to-play starts immediately. Cleanup explicitly aborts the <video> stream so abandoned downloads stop.
  const phone = useIsPhone();
  const canPlay = hoverPlay && (!phone || (touchPlay && playing !== undefined)) && !!src;
  const ownHover = canPlay && playing === undefined;
  const [hovering, setHovering] = useState(false);
  const wantOn = canPlay && (playing ?? hovering);
  const instantPlay = phone && touchPlay;
  const [prevWant, setPrevWant] = useState(wantOn);
  const [hoverIntent, setHoverIntent] = useState(0);
  if (wantOn !== prevWant) {
    setPrevWant(wantOn);
    if (wantOn) setHoverIntent((n) => n + 1);
  }
  const [readyIntent, setReadyIntent] = useState(0);
  useEffect(() => {
    if (!wantOn || instantPlay) return;
    const target = hoverIntent;
    const t = setTimeout(() => setReadyIntent(target), 160);
    return () => clearTimeout(t);
  }, [wantOn, instantPlay, hoverIntent]);
  const on = wantOn && (instantPlay || (hoverIntent > 0 && readyIntent === hoverIntent));
  // at the app's volume — unmuted when the app is heard and the browser allows it, else muted (reported, never an
  // error); it follows the slider while it plays; `paused` holds the frame (a tap-to-play tile's second tap)
  const heard = audibleOf(useAppVolume());
  const hoverRef = useRef<HTMLVideoElement | null>(null);
  const audible = useEffectEvent((a: boolean) => onAudible?.(a));
  useEffect(() => {
    const v = hoverRef.current;
    if (!on || !v) return;
    let alive = true;
    // `silent`: muted and kept so (no following the app's volume)
    if (silent) v.muted = true;
    const unfollow = silent ? () => {} : followVolume(v);
    if (paused) {
      v.pause();
      audible(!v.muted);
    } else {
      v.play()
        .then(() => {
          if (alive) audible(!v.muted);
        })
        .catch(() => {
          if (!alive) return;
          v.muted = true;
          audible(false);
          v.play().catch(() => {});
        });
    }
    return () => {
      alive = false;
      unfollow();
    };
  }, [on, heard, paused, silent]);
  useEffect(() => {
    if (!on) return;
    const v = hoverRef.current;
    return () => {
      if (!v) return;
      try {
        v.pause();
        v.removeAttribute("src");
        v.load();
      } catch {
        // ignore detached video cleanup errors
      }
    };
  }, [on]);

  const imgUrl = step.kind === "img" ? step.url : step.kind === "ensure" && ensuredUrl ? thumbUrl(ensuredUrl, thumbWidth) : null;
  const clean = src.split("#")[0];
  const inert = !ownHover && !onClick && !draggable && !title;
  return (
    <span
      ref={rootRef}
      className={className ? `rs-vstill ${className}` : "rs-vstill"}
      data-vs={step.kind}
      style={inert ? { pointerEvents: "none", ...style } : style}
      title={title}
      onClick={onClick}
      draggable={draggable || undefined}
      onDragStart={
        draggable
          ? (e) => {
              e.dataTransfer.setData("text/uri-list", clean);
              e.dataTransfer.setData("text/plain", clean);
              if (generationId) e.dataTransfer.setData(GEN_DRAG_TYPE, generationId);
            }
          : undefined
      }
      onMouseEnter={ownHover ? () => setHovering(true) : undefined}
      onMouseLeave={ownHover ? () => setHovering(false) : undefined}
    >
      {src && imgUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={imgUrl}
          src={imgUrl}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          style={FILL}
          onLoad={ready}
          onError={next}
        />
      )}
      {probing && (local || grant === key) && (
        <video
          key={`probe:${key}`}
          src={probeSrc(src, at)}
          preload="metadata"
          muted
          playsInline
          style={FILL}
          onLoadedMetadata={(e) => duration(e.currentTarget.duration)}
          onLoadedData={() => {
            release();
            ready();
          }}
          onError={() => {
            release();
            ready();
          }}
        />
      )}
      {on && (
        <video
          key="hover"
          src={clean}
          preload="auto"
          muted
          loop
          playsInline
          style={FILL}
          ref={hoverRef}
          onLoadedMetadata={(e) => duration(e.currentTarget.duration)}
          onTimeUpdate={
            onProgress
              ? (e) => {
                  const v = e.currentTarget;
                  if (v.duration > 0) onProgress(v.currentTime / v.duration);
                }
              : undefined
          }
        />
      )}
    </span>
  );
}

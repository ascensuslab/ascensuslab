"use client";

// Pieces the Studio and the Edit page share: the run's inputs as the Playground builds them, a price, a ticking clock,
// and a result's picture or video.

import { createContext, useContext, useEffect, useState, type KeyboardEvent } from "react";
import { displayStillOf } from "@/lib/poster";
import type { StudioPic } from "@/lib/studio/play";
import { useMediaDrag } from "./source/dragMedia";
import { displayUrl, thumbFallback, thumbUrl, type ThumbWidth } from "@/lib/thumb";
import VideoStill from "@/components/ui/VideoStill";
import { usePlaySrc } from "@/components/lightbox/playCopyStore";
import { ago, clock } from "@/components/blueprints/bits";

// RD2a: moved to a pure module (the server builds the same inputs) — re-exported for the page and the goldens
export { buildStudioInputs } from "@/lib/studio/studioInputs";

export const money = (usd: number) => `$${usd < 1 ? usd.toFixed(3).replace(/0$/, "") : usd.toFixed(2)}`;

export function useNow(on: boolean, ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") setNow(Date.now());
    }, ms);
    return () => clearInterval(t);
  }, [on, ms]);
  return now;
}

/** PF-6 (OP3): a try's running clock ("1:07") as a leaf — it ticks itself each second, never the page around it */
export function Elapsed({ since }: { since: number }) {
  const now = useNow(true);
  return <>{clock(Math.max(0, now - since) / 1000)}</>;
}

/** a try's age ("3 min ago") as a leaf — re-read each half minute by itself */
export function Ago({ at }: { at: number }) {
  const now = useNow(true, 30_000);
  return <>{ago(at, now)}</>;
}

/** LB1 (the owner, 12-02: "Every time we wanna open a media fully, Lightbox"): what makes an output's media open THE
 *  lightbox — a click, or Enter / Space when focused; `cursor: zoom-in` from [data-zoom] (play.css) */
export function zoomProps(open: () => void, label: string) {
  return {
    role: "button" as const,
    tabIndex: 0,
    "aria-label": label,
    title: "Open it big",
    "data-zoom": "",
    onClick: open,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      open();
    },
  };
}

/** a picture a try was sent with ("Sent with it", "Made from") */
export type SentPic = { url: string; kind: "image" | "video"; label?: string; from?: string };
const SentZoomCtx = createContext<((pics: readonly SentPic[], url: string) => void) | null>(null);
/** LB2 (12-11, Bartolic: the "Sent with it" thumbs "can't be clicked, and no lightbox is displayed"): the page opens THE
 *  lightbox over the pictures a try was sent with, ← → through them */
export const SentZoomProvider = SentZoomCtx.Provider;
/** spread on a sent picture's thumb: a click (Enter) opens it big among `pics`; outside the provider, nothing — so only a
 *  child of the page reads it; the page that renders the provider calls its own opener (StudioPlay, LB3) */
export function useSentZoom() {
  const open = useContext(SentZoomCtx);
  return (pics: readonly SentPic[], url: string, label: string) => (open ? zoomProps(() => open(pics, url), label) : {});
}

/** the preview width a small picture asks for (thumbUrl): unified at 400 so Studio strip, full session, Feed and Saved
 *  hit the exact same Cloudflare edge cache entry (one transform per image instead of two). Previews only: original untouched. */
export const ThumbWidthContext = createContext<ThumbWidth>(400);

/** the Output's big video: VL1 — a heavy original's light playback copy when there is one (playCopyStore); keyed by
 *  the file at the call site, so a new try starts afresh */
function BigVideo({ url, poster, controls, drag }: { url: string; poster?: string; controls: boolean; drag: ReturnType<typeof useMediaDrag>["props"] }) {
  const play = usePlaySrc(url);
  return <video key={url} src={play.src} poster={poster} loop playsInline autoPlay muted controls={controls} preload="auto" onLoadedData={play.drawn} onError={play.onError} {...drag} />;
}

/** `controls` false: a big video plays as a preview (muted, looped) — its click opens the lightbox (LB1). DM1: on the
 *  Output's side (source/dragMedia.tsx <MediaDrags>) it drags into the bar like a Trending tile; `pic` = the picture it
 *  is, when the caller knows it (its identity: the Trending original) */
export function Media({ url, kind, big, controls = true, pic }: { url: string; kind: "image" | "video"; big?: boolean; controls?: boolean; pic?: StudioPic | null }) {
  const w = useContext(ThumbWidthContext);
  const drag = useMediaDrag(url, kind, pic).props;
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  if (kind === "video") {
    const rawPoster = displayStillOf(url);
    const poster = rawPoster ? thumbUrl(rawPoster, 400) : undefined;
    return big ? (
      <BigVideo url={url} poster={poster} controls={controls} drag={drag} />
    ) : (
      <span style={{ position: "relative", display: "block", width: "100%", height: "100%" }} {...drag}>
        <VideoStill src={url} thumbWidth={w} hoverPlay={false} />
      </span>
    );
  }
  const src = big ? displayUrl(url) : thumbUrl(url, w);
  const placeholder = big ? thumbUrl(url, 400) : null;
  const showPlaceholder = !!placeholder && placeholder !== src && loadedSrc !== src;
  const bgStyle = showPlaceholder
    ? { backgroundImage: `url("${placeholder.replace(/"/g, '\\"')}")`, backgroundSize: "contain", backgroundPosition: "center", backgroundRepeat: "no-repeat" }
    : undefined;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      onLoad={big ? () => setLoadedSrc(src) : undefined}
      onError={thumbFallback}
      alt=""
      loading={big ? "eager" : "lazy"}
      decoding="async"
      style={bgStyle}
      {...drag}
    />
  );
}

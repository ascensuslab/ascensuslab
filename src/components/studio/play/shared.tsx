"use client";

// Pieces the Studio and the Edit page share: the run's inputs as the Playground builds them, a price, a ticking clock,
// and a result's picture or video.

import { createContext, useContext, useEffect, useState, type KeyboardEvent } from "react";
import { buildInputs, type BuiltInputs } from "@/lib/blueprints/model";
import { initialValues, inputsOf } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import type { FieldSpec } from "@/lib/models/types";
import { posterUrlOf } from "@/lib/poster";
import { studioDefaults, type StudioPic, type StudioValue } from "@/lib/studio/play";
import { useMediaDrag } from "./source/dragMedia";
import { displayUrl, thumbFallback, thumbUrl, type ThumbWidth } from "@/lib/thumb";
import VideoStill from "@/components/ui/VideoStill";

/** the run's inputs: the prompt and the files (each into the field that takes its kind — buildInputs) and the model's
 *  own settings sent as the Playground sends them (inputsOf over panelOf's rows) */
export function buildStudioInputs(fields: readonly FieldSpec[], prompt: string, settings: Record<string, StudioValue>, media: readonly { url: string; kind: "image" | "video" }[]): BuiltInputs {
  const b = buildInputs(fields, { prompt, settings: {} }, media, null);
  if (!b.ok) return b;
  const panel = panelOf({ fields: [...fields] }, settings);
  const own = [...panel.settings.map((r) => r.field), ...panel.fixed, ...(panel.seed ? [panel.seed] : [])];
  // the model's defaults sent as the Playground sends them (its form starts from them), then what was set here
  const { inputs, bad } = inputsOf(own, { ...initialValues(own), ...studioDefaults(own), ...settings });
  const k = Object.keys(bad)[0];
  if (k) return { ok: false, error: `${own.find((f) => f.name === k)?.label ?? k}: ${bad[k]}` };
  return { ok: true, inputs: { ...inputs, ...b.inputs } };
}

export const money = (usd: number) => `$${usd < 1 ? usd.toFixed(3).replace(/0$/, "") : usd.toFixed(2)}`;

export function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") setNow(Date.now());
    }, 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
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

/** the preview width a small picture asks for (thumbUrl): unified at 400 so Studio strip, full session, Feed and Saved
 *  hit the exact same Cloudflare edge cache entry (one transform per image instead of two). Previews only: original untouched. */
export const ThumbWidthContext = createContext<ThumbWidth>(400);

/** `controls` false: a big video plays as a preview (muted, looped) — its click opens the lightbox (LB1). DM1: on the
 *  Output's side (source/dragMedia.tsx <MediaDrags>) it drags into the bar like a Trending tile; `pic` = the picture it
 *  is, when the caller knows it (its identity: the Trending original) */
export function Media({ url, kind, big, controls = true, pic }: { url: string; kind: "image" | "video"; big?: boolean; controls?: boolean; pic?: StudioPic | null }) {
  const w = useContext(ThumbWidthContext);
  const drag = useMediaDrag(url, kind, pic).props;
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  if (kind === "video") {
    const rawPoster = posterUrlOf(url);
    const poster = rawPoster ? thumbUrl(rawPoster, 400) : undefined;
    return big ? (
      <video key={url} src={url} poster={poster} loop playsInline autoPlay muted controls={controls} preload="auto" {...drag} />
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

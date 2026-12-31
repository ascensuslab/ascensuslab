"use client";
// OP12 (D1, the owner's answer of 12-08: "a lighter picture first, then the full-size one"). The stage's picture for an
// item whose stagePictureOf names a `light` picture — LS1 (2026-12-14): every picture on our storage, its screen-sized
// 1200 px WebP (the Studio's stage already shows it): the light picture draws at once, then, once the step has rested
// ORIGINAL_REST_MS AND the light picture is in, the ORIGINAL loads hidden on top and shows only when it is fully decoded —
// no half-drawn paint, no size jump (all fill the same box with object-fit: contain), and inside ZoomBox, so a zoom or pan
// already made stays. The original waits for the light picture so the two never share the line (measured 12-14 at
// 40 Mbit/s: a 5.5 MB PNG took 1.3–1.7 s alone, the 1200 px WebP 0.1–0.2 s). `tile` (the page's tile preview, already
// in the browser's cache: the Feed's 400 px variant) draws under the light picture until that one is decoded, so a light
// picture not loaded yet never leaves the stage blank. A step away before the rest asks for nothing; a step away while the
// original loads cancels its download (the src is taken away, as VideoStill does for a video). An original that already
// loaded on this page (loadedOriginals: a step back, the Raw toggle, the one loaded ahead) is drawn at once — no rest, no
// fade, no wait for decode — over its light picture until its load event, in case the browser freed it. One that finishes
// loading ahead while the light picture shows is asked for at once (no rest, no wait); if the rest ends first, the stage
// asks for the same url while that request runs. A refused transformation falls back to the original (thumbFallback).
import { useEffect, useRef, useState } from "react";
import { ORIGINAL_REST_MS } from "@/components/lightbox/lightboxModel";
import { isOriginalLoaded, markOriginalLoaded, useOriginalLoaded } from "@/components/lightbox/loadedOriginals";
import { thumbFallback } from "@/lib/thumb";

/** shown once the picture has loaded and decoded (a decode refusal still shows what loaded) */
const whenDecoded = (im: HTMLImageElement, then: () => void) => {
  (typeof im.decode === "function" ? im.decode() : Promise.resolve()).catch(() => undefined).then(then);
};

// SP-W5 3 (2026-12-12): `rest` false = no rest — the item the Lightbox OPENS on: there is no step to rest from (the one
// loaded ahead still waits for this one's load), so its original is asked for right after the first paint (once its light
// picture is in), ~0.25 s sooner sharp. Every item stepped to keeps the rest (the Lightbox clears its opening key on the
// first step); the phone keeps it.
export default function StagePicture({ url, light, tile = null, className, alt = "", rest = true }: { url: string; light: string; tile?: string | null; className: string; alt?: string; rest?: boolean }) {
  // already loaded on this page → the original at once over its light picture (a remount per file, so read once)
  const [seen] = useState(() => isOriginalLoaded(url));
  // the rest is over (`rest` false: in the next task, once the light picture is in)
  const [want, setWant] = useState(seen);
  // the light picture has loaded and decoded: the tile under it goes, the original may be asked for
  const [lit, setLit] = useState(false);
  // the Lightbox's load ahead of this very picture finished while the light picture shows: take it over at once
  const ahead = useOriginalLoaded(url);
  const ask = ahead || (want && lit);
  // the original is decoded and on show
  const [on, setOn] = useState(false);
  const orig = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (want) return;
    // a timer even with no rest: asked in a render (or in the effect's body), the dev double effect's cleanup below would
    // take its src away
    const t = window.setTimeout(() => setWant(true), rest ? ORIGINAL_REST_MS : 0);
    return () => window.clearTimeout(t);
    // the rest starts once, on the step (a remount per file)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // leaving (a step, the close) while the original still loads: drop its download
  useEffect(() => {
    const im = orig.current;
    // BK1: the dev double effect took the src of an original drawn at once (`seen`) that was still loading: put it back
    if (im && !im.hasAttribute("src")) im.src = url;
    return () => {
      if (im && !im.complete) im.removeAttribute("src");
    };
  }, [ask, url]);

  if (seen) {
    // the original at once, over the light picture until its load event (a browser may have freed it since: a far jump, a
    // reopen minutes later) — no rest, no fade, no wait for decode; the light picture goes the moment it has loaded
    return (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={light} alt="" aria-hidden="true" className={`${className} lb-light${on ? " gone" : ""}`} draggable={false} onError={thumbFallback} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={orig} src={url} alt={alt} className={`${className} lb-seen`} draggable={false} data-original onLoad={() => setOn(true)} />
      </>
    );
  }
  return (
    <>
      {tile && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={tile} alt="" aria-hidden="true" className={`${className} lb-light lb-tile${lit ? " off" : ""}`} draggable={false} onError={thumbFallback} />
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={light}
        alt={on ? "" : alt}
        aria-hidden={on ? "true" : undefined}
        className={`${className} lb-light${tile ? ` lb-fade${lit ? " in" : ""}` : ""}${on ? " off" : ""}`}
        draggable={false}
        decoding="async"
        data-light
        onError={thumbFallback}
        onLoad={(e) => whenDecoded(e.currentTarget, () => setLit(true))}
      />
      {ask && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={orig}
          src={url}
          alt={on ? alt : ""}
          className={`${className} lb-orig${on ? " on" : ""}`}
          draggable={false}
          decoding="async"
          data-original
          onLoad={(e) => {
            markOriginalLoaded(url);
            whenDecoded(e.currentTarget, () => setOn(true));
          }}
        />
      )}
    </>
  );
}

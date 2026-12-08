"use client";
// OP12 (D1, the owner's answer of 12-08: "a lighter picture first, then the full-size one"). The desktop stage's picture
// for an item that carries `light` (the preview its page's tile already shows — the Feed's 400 px variant, in the
// browser's cache and already made at Cloudflare, so it costs no new transformation): the light picture draws at once,
// then, once the step has rested ORIGINAL_REST_MS, the ORIGINAL loads hidden on top and shows only when it is fully
// decoded — no half-drawn paint, no size jump (both fill the same box with object-fit: contain), and inside ZoomBox, so
// a zoom or pan already made stays. A step away before the rest asks for nothing; a step away while the original loads
// cancels its download (the src is taken away, as VideoStill does for a video). An original that already loaded on this
// page (loadedOriginals: a step back, the Raw toggle, the one loaded ahead) is drawn at once — no rest, no fade, no wait
// for decode — over its preview until its load event, in case the browser freed it. One that finishes loading ahead
// while the preview shows is asked for at once (no rest); if the rest ends first, the stage asks for the same url while
// that request runs.
import { useEffect, useRef, useState } from "react";
import { ORIGINAL_REST_MS } from "@/components/lightbox/lightboxModel";
import { isOriginalLoaded, markOriginalLoaded, useOriginalLoaded } from "@/components/lightbox/loadedOriginals";
import { thumbFallback } from "@/lib/thumb";

export default function StagePicture({ url, light, className, alt = "" }: { url: string; light: string; className: string; alt?: string }) {
  // already loaded on this page → the original at once over its preview (a remount per item, so read once)
  const [seen] = useState(() => isOriginalLoaded(url));
  // the original is asked for only after the rest; `on` once it is decoded
  const [want, setWant] = useState(seen);
  // the Lightbox's load ahead of this very picture finished while the preview shows: take it over at once (no rest)
  const ahead = useOriginalLoaded(url);
  const ask = want || ahead;
  const [on, setOn] = useState(false);
  const orig = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (want) return;
    const t = window.setTimeout(() => setWant(true), ORIGINAL_REST_MS);
    return () => window.clearTimeout(t);
    // the rest starts once, on the step (a remount per item)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // leaving (a step, the close) while the original still loads: drop its download
  useEffect(() => {
    const im = orig.current;
    return () => {
      if (im && !im.complete) im.removeAttribute("src");
    };
  }, [ask]);

  if (seen) {
    // the original at once, over the preview until its load event (a browser may have freed it since: a far jump, a
    // reopen minutes later) — no rest, no fade, no wait for decode; the preview goes the moment it has loaded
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
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={light} alt={on ? "" : alt} aria-hidden={on ? "true" : undefined} className={`${className} lb-light${on ? " off" : ""}`} draggable={false} onError={thumbFallback} />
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
            const im = e.currentTarget;
            markOriginalLoaded(url);
            // shown only once the whole picture is decoded; a decode refusal still shows what loaded
            (typeof im.decode === "function" ? im.decode() : Promise.resolve()).catch(() => undefined).then(() => setOn(true));
          }}
        />
      )}
    </>
  );
}

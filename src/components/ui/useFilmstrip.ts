"use client";

// A reel's filmstrip (the old Blueprints page's frame picker, the Studio helper's Keyframe): as many stills as fit the
// strip's width (one per `tileW` px), each painted into its own canvas from a second, hidden copy of the reel seeked to
// the middle of its tile. No pixels are read back, so the storage needs no CORS.

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export function useFilmstrip(strip: RefObject<HTMLElement | null>, url: string | null, dur: number, tileW: number) {
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const [count, setCount] = useState(0);

  // how many stills fit the strip's width
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const fit = () => setCount(Math.max(6, Math.min(40, Math.round(el.clientWidth / tileW))));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [strip, tileW, url]);

  // the stills: the hidden copy, seeked to the middle of each tile in turn
  useEffect(() => {
    if (!url || !count || !dur) return;
    let live = true;
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    v.src = url;
    let i = 0;
    const draw = () => {
      if (!live) return;
      const c = canvases.current[i];
      if (c && v.videoWidth) {
        const ctx = c.getContext("2d");
        if (ctx) {
          const w = c.width;
          const h = c.height;
          const s = Math.max(w / v.videoWidth, h / v.videoHeight);
          ctx.drawImage(v, (w - v.videoWidth * s) / 2, (h - v.videoHeight * s) / 2, v.videoWidth * s, v.videoHeight * s);
        }
      }
      i++;
      if (i < count) v.currentTime = ((i + 0.5) * dur) / count;
    };
    v.addEventListener("seeked", draw);
    v.addEventListener("loadeddata", () => {
      if (live) v.currentTime = (0.5 * dur) / count;
    }, { once: true });
    return () => {
      live = false;
      v.removeEventListener("seeked", draw);
      v.removeAttribute("src");
      v.load();
    };
  }, [url, dur, count]);

  /** the ref for still `i`'s canvas */
  const canvasRef = useCallback((i: number) => (c: HTMLCanvasElement | null) => {
    canvases.current[i] = c;
  }, []);
  return { count, canvasRef };
}

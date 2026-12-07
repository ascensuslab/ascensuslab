"use client";

// The ambient: each screen has a heavily blurred copy of a media still behind everything (inset:-140px;
// background-size:cover; filter: blur(80px) saturate(1.5) brightness(1.05)) under a veil (--m-veil), fixed per screen —
// it does not change on hover.
// The still: a page may set its own with useAmbient(src) (on navigation only — never from a hover); otherwise the
// default the (app) layout read on the server (the account's newest finished output's still). No still → nothing is
// drawn here and the body's veil (hairline.css) is the ground on its own.

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { bakeScale, bakedFilter, coverRect } from "./ambientBake";

type SetAmbient = (src: string | null) => void;
const SetAmbientCtx = createContext<SetAmbient>(() => {});
const AmbientCtx = createContext<string | null>(null);

/** A page's own still for the ambient while it is mounted (null = the default). Call it with a stable value per
 *  screen — the ambient never follows a hover. */
export function useAmbient(src: string | null | undefined): void {
  const set = useContext(SetAmbientCtx);
  useEffect(() => {
    if (!src) return;
    set(src);
    return () => set(null);
  }, [src, set]);
}

/** Holds the page's still (the setter in its own context, so a page that sets it never re-renders from it) and the
 *  default (`fallback`, the (app) layout's read). */
export function AmbientProvider({ fallback, children }: { fallback: string | null; children: ReactNode }) {
  const [src, setSrc] = useState<string | null>(null);
  return (
    <SetAmbientCtx.Provider value={setSrc}>
      <AmbientCtx.Provider value={src ?? fallback}>{children}</AmbientCtx.Provider>
    </SetAmbientCtx.Provider>
  );
}

/** The still the ambient shows now (the page's, else the default); null = the veil alone. */
export function useAmbientSrc(): string | null {
  return useContext(AmbientCtx);
}

/** The fixed layer behind everything: the blurred still + its veil; nothing without a still. The phone's full-screen
 *  layers (Search) draw it again inside themselves, so they never show the page through. On the phone (hairline.css)
 *  the layer is `inset:-100px` with blur 60. */
export default function Ambient() {
  const src = useAmbientSrc();
  if (!src) return null;
  return (
    <>
      <AmbientLayer src={src} />
      <div className="hl-veil" aria-hidden />
    </>
  );
}

/** OP8 (2026-12-07, D0): the blurred still, BAKED once. A live `filter: blur(80px)` on a layer bigger than the window
 *  makes the compositor blur it again for every frame the page paints: a caret blink, a key, a hover. Measured on the
 *  live Studio in Chromium without a GPU: every key 112–336 ms to its paint, 24–40 ms with the filter off. So the
 *  still is drawn ONCE into a small canvas with the same filter (blur scaled to the canvas, `ambientBake.ts`) and the
 *  canvas is stretched over the layer — the same picture, no filter left to run per frame. Until the bake is done (or
 *  where a canvas cannot filter: old Safari) the layer is exactly what it was: the background + the CSS filter.
 *  Re-baked when the filter changes (the theme, the phone's blur 60) or the layer's shape does. */
export function AmbientLayer({ src }: { src: string }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [baked, setBaked] = useState<string | null>(null);
  useEffect(() => {
    const el = box.current;
    const c = canvas.current;
    if (!el || !c) return;
    const ctx = c.getContext("2d");
    if (!ctx || !("filter" in ctx)) return;
    ctx.filter = "blur(1px)";
    if (ctx.filter !== "blur(1px)") return; // the canvas cannot filter: keep the CSS filter
    let img: HTMLImageElement | null = null;
    let gone = false;
    let raf = 0;
    const bake = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (gone || !img || !img.naturalWidth) return;
        const r = el.getBoundingClientRect();
        const f = getComputedStyle(el).getPropertyValue("--m-amb-f").trim();
        const s = bakeScale(f);
        const w = Math.max(1, Math.round(r.width / s));
        const h = Math.max(1, Math.round(r.height / s));
        if (c.width !== w) c.width = w;
        if (c.height !== h) c.height = h;
        const g = c.getContext("2d");
        if (!g) return;
        g.clearRect(0, 0, w, h);
        g.filter = bakedFilter(f, s);
        const d = coverRect(img.naturalWidth, img.naturalHeight, w, h);
        g.drawImage(img, d.x, d.y, d.w, d.h);
        g.filter = "none";
        setBaked(src);
      });
    };
    const load = new Image();
    load.decoding = "async";
    load.onload = () => {
      img = load;
      bake();
    };
    load.src = src;
    // the filter follows the theme and the phone's width; the layer's shape follows the window
    const mo = new MutationObserver(bake);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    const ro = new ResizeObserver(bake);
    ro.observe(el);
    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      load.onload = null;
      mo.disconnect();
      ro.disconnect();
    };
  }, [src]);
  const on = baked === src;
  return (
    <div ref={box} className="hl-amb" aria-hidden data-baked={on ? "" : undefined} style={on ? undefined : { backgroundImage: `url(${JSON.stringify(src)})` }}>
      <canvas ref={canvas} />
    </div>
  );
}

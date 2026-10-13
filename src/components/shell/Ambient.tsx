"use client";

// The ambient (slice U0, 2026-10-12 — Hairline README "Global look": "each screen has a heavily blurred copy of a media
// still behind everything (inset:-140px; background-size:cover; filter: blur(80px) saturate(1.5) brightness(1.05))
// under a veil (--m-veil). It is fixed per screen and does not change on hover.")
// The still: a page may set its own with useAmbient(src) (on navigation only — never from a hover); otherwise the
// default the (app) layout read on the server (the account's newest finished output's still). No still → nothing is
// drawn here and the body's veil (hairline.css) is the ground on its own.

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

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
 *  the layer is `inset:-100px` with blur 60 (the phone package's README "Frame"). */
export default function Ambient() {
  const src = useAmbientSrc();
  if (!src) return null;
  return (
    <>
      <div className="hl-amb" aria-hidden style={{ backgroundImage: `url(${JSON.stringify(src)})` }} />
      <div className="hl-veil" aria-hidden />
    </>
  );
}

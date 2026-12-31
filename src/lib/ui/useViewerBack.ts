"use client";

// BK1 (2026-12-31): a page come BACK to opens its viewer again on the item it was left on (Open in Studio, Open in
// Playground, Open in Carousel, then Back). The Lightbox runs it for every page that names it (`back="feed"`).
//   - Kept while the viewer is open (lib/viewerPlace.ts); closed by the person = forgotten.
//   - Put back only on a return (lib/scrollPlace.ts cameBack: the browser's Back / Forward, an in-app Back), once the item
//     is among the page's items (a list that reads on mount), and never after the person did something else first (a
//     click, a key, a scroll) or WAIT_MS.

import { useEffect, useRef } from "react";
import { cameBack } from "@/lib/scrollPlace";
import { keepViewer, viewerAt, viewerLeftOn } from "@/lib/viewerPlace";

const WAIT_MS = 15_000;
const ACTS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/** `name` null = off. `has(item)`: the page can open it now; `onOpen(item)` opens it. */
export function useViewerBack(name: string | null, openKey: string | null, has: (item: string) => boolean, onOpen: (item: string) => void): void {
  // the item to open again: undefined = not looked up yet (the first effect does), null = none (or no longer)
  const want = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!name) return;
    if (want.current === undefined) want.current = cameBack() ? viewerLeftOn(viewerAt(name, window.location)) : null;
    if (!want.current) return;
    const stop = () => {
      want.current = null;
    };
    for (const e of ACTS) window.addEventListener(e, stop, { passive: true, capture: true });
    const t = setTimeout(stop, WAIT_MS);
    return () => {
      for (const e of ACTS) window.removeEventListener(e, stop, { capture: true });
      clearTimeout(t);
    };
  }, [name]);
  useEffect(() => {
    if (!name) return;
    if (openKey) {
      want.current = null;
      return keepViewer(viewerAt(name, window.location), openKey);
    }
    const item = want.current;
    if (!item) return keepViewer(viewerAt(name, window.location), null);
    if (!has(item)) return;
    want.current = null;
    onOpen(item);
  }, [name, openKey, has, onOpen]);
}

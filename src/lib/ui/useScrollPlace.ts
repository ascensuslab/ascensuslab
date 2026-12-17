"use client";

// KS1 (2026-12-17, Bartolic: "make sure the scroll position is saved wherever it was, so we don't have to scroll again if
// we go back. That should apply to a lot of things"): ONE way for a scroller to keep its place and get it back. The app's
// pages scroll inside their own boxes (never the document), so the browser's Back never puts their place back; this does.
//
//   const placeRef = useScrollPlace("feed");                 // <div className="fd-scroll" ref={placeRef}>
//
// - Kept: every scroll of the box (not its own putting back) is kept under `key` (lib/scrollPlace.ts: memory + the tab's
//   storage). `key` null = nothing kept or put back now (the box shows something else: a Studio's strip under its output).
// - Put back, `when`:
//     "back"   (pages) — the key comes back while the page is open (a view or folder seen before, a "← Profiles"), or the
//              page is come back to: the browser's Back / Forward (noted by the shell), an in-app Back (`markReturn`).
//              A fresh visit (a top-bar link) starts at the top.
//     "always" (a view the page keeps as left: the Studio's Sessions) — whenever the key comes, on a fresh visit too; a
//              key with no place yet starts at the top.
//   The place is put back as the content arrives (useScrollBack: again on each growth until reached, the person scrolls,
//   or 15 s), so a page whose list reads on mount lands where it was left once enough of it is in.

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { cameBack, keepPlace, placeOf } from "@/lib/scrollPlace";
import { useScrollBack } from "./useScrollBack";

export type PlaceWhen = "back" | "always";

/** → the scroller's ref (a callback ref: the box may come and go) */
export function useScrollPlace<T extends HTMLElement = HTMLDivElement>(key: string | null, when: PlaceWhen = "back"): (el: T | null) => void {
  const [el, setEl] = useState<T | null>(null);
  const { apply, stop, busy } = useScrollBack();
  // the key the box's scroll events count for — set in the commit, before any scroll the new layout causes (a box that
  // turns into a sideways strip scrolls to 0 as it is drawn: that is not the person's place)
  const live = useRef<string | null>(null);
  // the keys shown while this page is open (a "back" key that comes AGAIN, after another, is put back) and the one shown
  // now (the same key in a new box — a page's loading box, then its own — is not "again")
  const seen = useRef(new Set<string>());
  const shown = useRef<string | null>(null);

  useLayoutEffect(() => {
    live.current = key;
    if (!key) shown.current = null;
    if (!el || !key) return;
    const again = key !== shown.current && seen.current.has(key);
    seen.current.add(key);
    shown.current = key;
    const top = placeOf(key);
    // "always": a key with no place yet starts at the top (another session than the one scrolled)
    if (when === "always") apply(el, top ?? 0);
    else if (top !== null && (again || cameBack())) apply(el, top);
    return stop;
  }, [el, key, when, apply, stop]);

  useLayoutEffect(() => {
    if (!el) return;
    const onScroll = () => {
      const k = live.current;
      // a hidden box reads 0: not a place
      if (k && !busy() && el.clientHeight > 0) keepPlace(k, el.scrollTop);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [el, busy]);

  return useCallback((n: T | null) => setEl(n), []);
}

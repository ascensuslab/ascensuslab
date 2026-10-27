"use client";

// The "read older" sentinel (MP1, 2026-10-27 — opus5-changes/2026-10-27-made-with-paging/BRIEF.md §A + §B): an empty
// element after a grid, watched by ONE IntersectionObserver whose root is the enclosing scroller (`el.closest(root)`),
// 800 px below its bottom edge. While it is in that zone and the page says there is more (`ask`), the next page is read;
// a page that left the sentinel in the zone reads the next one (until `ask` goes false or the sentinel leaves).
// The zone is MEASURED before every read (inMoreZone), and asked about on three occasions: the observer's word, the
// scroller's scroll (one look per frame), and a change of `ask` / `load` / a page landing. The observer alone was not
// enough (the walk): its last word can be a layout behind — "in view" of the empty grid just before its first 200 rows
// land (400 read where 200 fill the screen) — and it says nothing while the sentinel stays inside the zone, so a page
// that landed while the zone was briefly out of reach (the scroller's anchoring moves the view as older rows go in above
// it) left the next scroll unanswered. A FAILED read (`load` resolves to false) asks nothing more until the sentinel has
// left the zone and come back — no retry loop. Used by the character page's "Made with" (MadeWith.tsx) and the Feed
// (FeedNext.tsx).

import { useEffect, useRef, useState } from "react";

/** how far below the scroller's bottom edge the next page is asked for */
export const MORE_AHEAD_PX = 800;
export const MORE_ROOT_MARGIN = `0px 0px ${MORE_AHEAD_PX}px 0px`;

/** the sentinel's top within the scroller's box + MORE_AHEAD_PX below it (the observer's zone, measured now) */
export function inMoreZone(el: Element, root: Element | null): boolean {
  const e = el.getBoundingClientRect();
  const r = root ? root.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  return e.top <= r.bottom + MORE_AHEAD_PX && e.bottom >= r.top;
}

/** `root` = the scroller's selector; `ask` = more can be read now (not reading, not done); `load` resolves false only
 *  when the read failed. Returns the sentinel's ref. */
export function useMoreSentinel(root: string, ask: boolean, load: () => Promise<boolean>): (el: HTMLElement | null) => void {
  const [el, setEl] = useState<HTMLElement | null>(null);
  // "reading" = a read in flight; "failed" = the last read failed and the sentinel has not left the zone since
  const held = useRef<"no" | "reading" | "failed">("no");
  const inZone = useRef(false);
  const [tick, setTick] = useState(0);
  // the latest `ask` / `load`, for the observer's and the scroll's looks (set before the look below runs)
  const askRef = useRef(ask);
  const loadRef = useRef(load);
  useEffect(() => {
    askRef.current = ask;
    loadRef.current = load;
  }, [ask, load]);
  const look = useRef<() => void>(() => undefined);
  useEffect(() => {
    look.current = () => {
      if (!el || !askRef.current || held.current !== "no" || !inMoreZone(el, el.closest(root))) return;
      held.current = "reading";
      const failed = () => {
        // until the sentinel leaves the zone (the observer lets go); already out of it → asked again on the way back in
        held.current = inZone.current ? "failed" : "no";
      };
      loadRef.current().then((ok) => {
        if (!ok) return failed();
        held.current = "no";
        setTick((t) => t + 1); // the page landed: look again (still in the zone → the next page)
      }, failed);
    };
  }, [el, root]);
  useEffect(() => {
    if (!el) return;
    const scroller = el.closest(root);
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        look.current();
      });
    };
    scroller?.addEventListener("scroll", onScroll, { passive: true });
    const io =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              const on = entries.some((e) => e.isIntersecting);
              inZone.current = on;
              if (!on && held.current === "failed") held.current = "no";
              if (on) look.current();
            },
            { root: scroller, rootMargin: MORE_ROOT_MARGIN },
          );
    io?.observe(el);
    return () => {
      io?.disconnect();
      scroller?.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [el, root]);
  useEffect(() => {
    look.current();
  }, [ask, load, tick, el, root]);
  return setEl;
}

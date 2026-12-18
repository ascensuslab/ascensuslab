"use client";

// A scroll place put back (CSW7; shared since KS1, lib/ui/useScrollPlace.ts): the box is scrolled to `top`, and again
// each time its content grows (a feed's pictures arriving, its next page loading, a tile added) until the place is
// reached, the person scrolls, or 15 s pass. While it works, the box's own scroll events are not the person's (`busy`).

import { useCallback, useEffect, useRef } from "react";

export function useScrollBack() {
  const job = useRef<(() => void) | null>(null);
  const stop = useCallback(() => {
    job.current?.();
    job.current = null;
  }, []);
  useEffect(() => stop, [stop]);
  const apply = useCallback(
    (el: HTMLElement, top: number) => {
      stop();
      el.scrollTop = top;
      if (top <= 0 || Math.abs(el.scrollTop - top) < 2 || typeof ResizeObserver === "undefined") return;
      const again = () => {
        el.scrollTop = top;
        if (Math.abs(el.scrollTop - top) < 2) stop();
      };
      // the box grows by its children growing (a grid's rows arriving) or by children added (a strip's tiles)
      const ro = new ResizeObserver(again);
      for (const c of Array.from(el.children)) ro.observe(c);
      const mo =
        typeof MutationObserver === "undefined"
          ? null
          : new MutationObserver((list) => {
              for (const m of list) for (const n of Array.from(m.addedNodes)) if (n instanceof Element) ro.observe(n);
              again();
            });
      mo?.observe(el, { childList: true });
      const opts = { passive: true } as const;
      const user = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
      for (const e of user) el.addEventListener(e, stop, opts);
      const t = setTimeout(stop, 15_000);
      job.current = () => {
        ro.disconnect();
        mo?.disconnect();
        for (const e of user) el.removeEventListener(e, stop);
        clearTimeout(t);
      };
    },
    [stop],
  );
  return { apply, stop, busy: useCallback(() => job.current !== null, []) };
}

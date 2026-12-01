"use client";

// A scroll place put back (CSW7): the box is scrolled to `top`, and again each time its content grows (a feed's pictures
// arriving, its next page loading) until the place is reached, the person scrolls, or 15 s pass. While it works, the
// box's own scroll events are not the person's (`busy`).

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
      const ro = new ResizeObserver(again);
      for (const c of Array.from(el.children)) ro.observe(c);
      const opts = { passive: true } as const;
      const user = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
      for (const e of user) el.addEventListener(e, stop, opts);
      const t = setTimeout(stop, 15_000);
      job.current = () => {
        ro.disconnect();
        for (const e of user) el.removeEventListener(e, stop);
        clearTimeout(t);
      };
    },
    [stop],
  );
  return { apply, stop, busy: useCallback(() => job.current !== null, []) };
}

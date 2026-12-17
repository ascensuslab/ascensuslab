"use client";

// The Studio's work kept when leaving it (CSW7 — lib/studio/keep.ts is the shape): whose it is (`useKeeper`), the
// browser storage per account (`readKept` / `writeKept`), and the view as left (`useKeptView`: read once on arrival and
// put back by the page, then written a moment after each change, and at once when the page is left or reloaded).

import { useCallback, useEffect, useRef, useState, type UIEvent } from "react";
import { useTeam } from "@/lib/useTeam";
import { keeperOf, keptKey, newKeptView, readAdopt, readKeptView, type Feed, type KeptView } from "@/lib/studio/keep";
import type { StudioKind } from "@/lib/studio/play";
import { useScrollBack } from "@/lib/ui/useScrollBack";

/** whose work this browser keeps: the account and the person signed in */
export const useKeeper = (): string => keeperOf(useTeam());

const local = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
/** `base`'s JSON for this keeper (a key from before accounts — `base` itself, or the `legacy` ones — taken over once) */
export function readKept(base: string, who: string, legacy: readonly string[] = [base]): unknown {
  const s = local();
  return s ? readAdopt(s, keptKey(base, who), legacy) : null;
}
export function writeKept(base: string, who: string, v: unknown) {
  try {
    local()?.setItem(keptKey(base, who), JSON.stringify(v));
  } catch {
    // a private window or full storage: this visit only
  }
}

/** what the page tracks (the rest comes in through the bar's and the feeds' callbacks) */
type Tracked = Pick<KeptView, "sel" | "side" | "tplShow" | "her" | "at">;

export function useKeptView(studio: StudioKind, who: string, now: Tracked) {
  const base = `studio-keep:v1:${studio}`;
  const cur = useRef<KeptView>(newKeptView());
  /** the view as read on arrival (the feeds' and the bar's starting places) */
  const [view, setView] = useState<KeptView | null>(null);
  /** the read view is on the page: changes are kept from now on */
  const [armed, setArmed] = useState(false);
  const armedRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (armedRef.current) writeKept(base, who, cur.current);
  }, [base, who]);
  const save = useCallback(
    (patch: Partial<KeptView>) => {
      if (!armedRef.current) return;
      cur.current = { ...cur.current, ...patch };
      if (!timer.current) timer.current = setTimeout(flush, 250);
    },
    [flush],
  );
  // left (another page) or reloaded: written at once
  useEffect(() => {
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  /** read the view as left once, and hand it to `put` (the page's states), then keep what changes */
  const done = useRef(false);
  const restore = useCallback(
    (put: (v: KeptView) => void) => {
      if (done.current) return;
      done.current = true;
      const v = readKeptView(readKept(base, who, []));
      cur.current = v;
      queueMicrotask(() => {
        put(v);
        setView(v);
        armedRef.current = true;
        setArmed(true);
      });
    },
    [base, who],
  );

  const { sel, side, tplShow, her, at } = now;
  useEffect(() => {
    if (armed) save({ sel, side, tplShow, her, at });
  }, [armed, save, sel, side, tplShow, her, at]);

  // the bar's scroll place: put back when the bar is there, kept as it scrolls
  const { apply: scrollBack, busy: scrolling } = useScrollBack();
  const barEl = useRef<HTMLElement | null>(null);
  const barWant = useRef(0);
  const barRef = useCallback(
    (el: HTMLDivElement | null) => {
      barEl.current = el;
      if (el && barWant.current) scrollBack(el, barWant.current);
      if (el) barWant.current = 0;
    },
    [scrollBack],
  );
  const barTop = view?.bar ?? 0;
  useEffect(() => {
    if (!barTop) return;
    if (barEl.current) scrollBack(barEl.current, barTop);
    else barWant.current = barTop;
  }, [barTop, scrollBack]);
  const onBarScroll = useCallback((e: UIEvent<HTMLDivElement>) => void (!scrolling() && save({ bar: e.currentTarget.scrollTop })), [scrolling, save]);

  return {
    restore,
    /** the view as read on arrival; null until then */
    view,
    bar: { ref: barRef, onScroll: onBarScroll },
    /** a feed's scroll place */
    place: useCallback((f: Feed, top: number) => save({ places: { ...cur.current.places, [f]: Math.max(0, Math.round(top)) } }), [save]),
    /** the Trending Hub's query (ST1), Saved's folder and (SL2) its whole query */
    filter: useCallback((p: Partial<Pick<KeptView, "trq" | "folder" | "svq">>) => save(p), [save]),
  };
}

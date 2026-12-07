"use client";

// SF1 (2026-12-07, Bartolic: "I can't see the inputs"): a folded block (the Studio's Settings) that stays as it was left.
// Kept per browser in localStorage under one key per place, shared by every block of that place (each engine's Settings);
// a private window or full storage keeps it for the visit only.

import { useCallback, useSyncExternalStore } from "react";

const keyOf = (place: string) => `studio-play:v1:fold:${place}`;
const EVENT = "studio-fold";
/** the visit's own value when storage can't be written */
const memo = new Map<string, boolean>();

function read(place: string, start: boolean): boolean {
  try {
    const v = window.localStorage.getItem(keyOf(place));
    if (v === "1" || v === "0") return v === "1";
  } catch {
    // nothing saved can be read
  }
  return memo.get(place) ?? start;
}

function subscribe(on: () => void) {
  window.addEventListener(EVENT, on);
  window.addEventListener("storage", on);
  return () => {
    window.removeEventListener(EVENT, on);
    window.removeEventListener("storage", on);
  };
}

/** [open, toggle] — `open` starts at `start` (also on the server) and follows the saved choice in the browser */
export function useFold(place: string, start = false): [boolean, () => void] {
  const open = useSyncExternalStore(subscribe, () => read(place, start), () => start);
  const toggle = useCallback(() => {
    const next = !read(place, start);
    memo.set(place, next);
    try {
      window.localStorage.setItem(keyOf(place), next ? "1" : "0");
    } catch {
      // kept for this visit only (memo)
    }
    window.dispatchEvent(new Event(EVENT));
  }, [place, start]);
  return [open, toggle];
}

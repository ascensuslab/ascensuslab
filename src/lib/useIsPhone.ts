"use client";

// The phone layout (2026-09-27, docs/REDESIGN_2026-09.md "Mobile — as built"): ONE breakpoint,
// `(max-width: 700px)`, the same one stone.css's phone section uses. Components use this only where
// the markup has to differ (the dock → the bottom tab bar, the generation bar's collapsed row, a
// sheet's ✕); everything else is CSS. SSR-safe: the server and the hydration pass read false (the
// desktop markup), the client corrects it right after.

import { useSyncExternalStore } from "react";

export const PHONE_QUERY = "(max-width: 700px)";

function subscribe(cb: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const snapshot = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(PHONE_QUERY).matches;
const serverSnapshot = () => false;

/** true at phone width (≤ 700 px); false on the server, while hydrating, and on desktop. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

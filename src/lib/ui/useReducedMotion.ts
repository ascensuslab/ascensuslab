// The person's "reduce motion" setting (prefers-reduced-motion: reduce), live: true while it is on. The server and the
// first client render read false, then the browser's answer (useSyncExternalStore). Used where a video would play by
// itself (her 360° videos — the Studio's Her photos, her character page): with it on, a video plays only on hover.

import { useSyncExternalStore } from "react";

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const subscribe = (change: () => void): (() => void) => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const m = window.matchMedia(REDUCED_MOTION_QUERY);
  m.addEventListener("change", change);
  return () => m.removeEventListener("change", change);
};
const read = (): boolean => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(REDUCED_MOTION_QUERY).matches;

export const useReducedMotion = (): boolean => useSyncExternalStore(subscribe, read, () => false);

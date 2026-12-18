"use client";

// VC1 · the content menu's « Cut video »: the Studio's bar registers its videos while it is mounted (as it registers its
// paste target, clip.ts), so a right-click on one of its inputs can open the cut editor on it. The menu offers the row
// only on a video right-clicked inside the bar ([data-studio-inputs]) that the newest Studio holds.

import { useEffect, useRef } from "react";

/** the input at this file (contentModel fileKeyOf of its address) → its cut editor's opener; null = not one of its videos */
type CutOf = (url: string) => (() => void) | null;
const targets: { cutOf: CutOf }[] = [];

/** the element a right-click must land in for the row: the Studio's bar */
export const STUDIO_INPUTS = "[data-studio-inputs]";

/** the opener of the cut editor on the bar's video at `url` (the newest mounted Studio); null = none */
export function inputCutOf(url: string): (() => void) | null {
  for (let i = targets.length - 1; i >= 0; i--) {
    const open = targets[i].cutOf(url);
    if (open) return open;
  }
  return null;
}

/** the Studio: its bar's videos can be cut from the content menu while it is mounted */
export function useInputCut(cutOf: CutOf): void {
  const ref = useRef(cutOf);
  useEffect(() => {
    ref.current = cutOf;
  });
  useEffect(() => {
    const t = { cutOf: (url: string) => ref.current(url) };
    targets.push(t);
    return () => {
      const i = targets.indexOf(t);
      if (i >= 0) targets.splice(i, 1);
    };
  }, []);
}

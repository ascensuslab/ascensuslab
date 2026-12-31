"use client";

// BK1 (2026-12-31): a page's state that Back gives again — for what has no place in the address (History's opened rows,
// the Playground's filters with the words being typed). useState, but a page come BACK to (lib/scrollPlace.ts cameBack)
// starts from what it held when it was left; a fresh visit starts from `initial`. Kept in memory, per address and name.

import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { cameBack } from "@/lib/scrollPlace";
import { viewerAt } from "@/lib/viewerPlace";

const KEEP_MAX = 40;
const held = new Map<string, unknown>();

export function useBackState<T>(name: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    if (cameBack()) {
      const at = viewerAt(name, window.location);
      if (held.has(at)) return held.get(at) as T;
    }
    return typeof initial === "function" ? (initial as () => T)() : initial;
  });
  useEffect(() => {
    const at = viewerAt(name, window.location);
    held.delete(at); // the newest last
    held.set(at, value);
    for (const k of held.keys()) {
      if (held.size <= KEEP_MAX) break;
      held.delete(k);
    }
  }, [name, value]);
  return [value, setValue];
}

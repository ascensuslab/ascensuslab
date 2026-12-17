"use client";

// CX1 · the clip: what the content menu's Copy keeps, in this browser's storage (every tab sees it — copy on Trending in
// one tab, paste in the Studio in another), until the next Copy or its ×. The Studio registers its bar as the paste target
// (ClipPaste.tsx); the menu's « Put in the bar » uses the same target. Nothing leaves the browser: the system clipboard is
// left alone (Copy link and Copy ID are the rows that write there).

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { BarItem } from "@/lib/studio/source";
import { clipOf, readClip, type Clip, type ClipItem } from "./contentModel";

const KEY = "ascensus:clip:v1";
const listeners = new Set<() => void>();
let cache: { raw: string | null; clip: Clip | null } = { raw: null, clip: null };

const rawNow = (): string | null => {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
/** the clip now (null = empty) */
export function clipNow(): Clip | null {
  if (typeof window === "undefined") return null;
  const raw = rawNow();
  if (raw !== cache.raw) cache = { raw, clip: readClip(raw, Date.now()) };
  return cache.clip;
}
const emit = () => listeners.forEach((l) => l());

/** Copy: these items become the clip (the old one is replaced) */
export function setClip(items: readonly ClipItem[]): Clip | null {
  if (!items.length) return null;
  const clip = clipOf(items, Date.now());
  try {
    window.localStorage.setItem(KEY, JSON.stringify(clip));
  } catch {
    return null;
  }
  emit();
  return clip;
}
export function clearClip(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    // nothing kept
  }
  emit();
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY || e.key === null) l();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}
/** the clip, re-rendering on a Copy here or in another tab */
export function useClip(): Clip | null {
  return useSyncExternalStore(subscribe, clipNow, () => null);
}

// ── the paste target: the Studio's bar ──
type Target = (items: readonly BarItem[]) => void;
const targets: { seq: number; land: Target }[] = [];
let targetSeq = 0;

/** the newest mounted target (the Studio open now); null = no Studio on this page */
export const clipTargetNow = (): Target | null => targets[targets.length - 1]?.land ?? null;

/** the Studio: its bar takes the clip (and the menu's Put in the bar) while it is mounted */
export function useClipTarget(land: Target): void {
  const ref = useRef(land);
  useEffect(() => {
    ref.current = land;
  });
  useEffect(() => {
    const t = { seq: ++targetSeq, land: (items: readonly BarItem[]) => ref.current(items) };
    targets.push(t);
    return () => {
      const i = targets.indexOf(t);
      if (i >= 0) targets.splice(i, 1);
    };
  }, []);
}

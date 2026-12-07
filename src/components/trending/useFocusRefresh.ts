"use client";

// OP3 / TR-8 (2026-12-07): ONE window-focus refresh for Trending's reads. Each read used to listen to `focus` itself
// (the feed's poll, the other kind's count, the profiles, the done marks), so every return to the tab fired four or five
// requests and as many whole-grid redraws, however short the absence. Now they subscribe here: a return to the tab
// (focus, or the page becoming visible) refreshes every subscriber at once, and at most once a minute.

import { useEffect, useEffectEvent } from "react";

/** the shortest time between two focus refreshes */
export const FOCUS_GAP_MS = 60_000;

const subscribers = new Set<() => void>();
let last = Date.now();
let wired = false;
let later: ReturnType<typeof setTimeout> | null = null;

function onReturn() {
  if (document.visibilityState !== "visible") return;
  const now = Date.now();
  if (now - last < FOCUS_GAP_MS) {
    // a return inside the gap is not dropped: it runs once at the gap's end if the tab is still shown
    if (!later) {
      later = setTimeout(() => {
        later = null;
        onReturn();
      }, FOCUS_GAP_MS - (now - last));
    }
    return;
  }
  if (later) {
    clearTimeout(later);
    later = null;
  }
  last = now;
  for (const s of subscribers) s();
}

function wire() {
  if (wired) return;
  wired = true;
  window.addEventListener("focus", onReturn);
  document.addEventListener("visibilitychange", onReturn);
}

/** the plain subscription (for an effect that owns its own timers): `fn` on each return to the tab; → unsubscribe */
export function onTabReturn(fn: () => void): () => void {
  wire();
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

/** `refresh` runs when the person comes back to the tab (focus / visible), at most once a minute for all of Trending;
 *  `on` false = not subscribed (a read that is not shown) */
export function useFocusRefresh(refresh: () => void, on = true): void {
  const run = useEffectEvent(refresh);
  useEffect(() => {
    if (!on) return;
    return onTabReturn(() => run());
  }, [on]);
}

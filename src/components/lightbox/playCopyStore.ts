"use client";

// VL1 · which videos have a playback copy (the light file shown instead of a heavy original: lib/playCopy.ts). One store
// per page load, MI1's shape (mediaIdStore.ts): a player or the Lightbox WANTS the videos around it, every want of a
// moment goes out together after WAIT_MS in ONE request (POST /api/media/play, ≤ PLAY_ASK_MAX), and the answers are
// kept: a copy for the page's life (it never changes), a "none" for NONE_TTL_MS only (a copy is made a few seconds after
// its video settles). Only candidates are asked (playCopyCandidate: our own folders' videos — never a Trending reel).
// usePlaySrc(url) is what a <video> plays: the copy when it is known at once; else the original starts, and the copy
// takes over only if its answer comes before the original's first frame (a heavy original is slow to its first frame, a
// light one has no copy). A copy that fails to load falls back to the original.

import { useEffect, useState, useSyncExternalStore } from "react";
import { PLAY_ASK_MAX, playCopyCandidate } from "@/lib/playCopy";

const WAIT_MS = 20;
/** how long a "no copy" answer holds before the next want asks again */
export const NONE_TTL_MS = 60_000;
type Answer = { copy: string | null; at: number };
const known = new Map<string, Answer>();
const toAsk = new Set<string>();
const inFlight = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  for (const l of listeners) l();
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

const cleanOf = (url: string): string => url.split("#")[0].split("?")[0];

/** the copy as far as it is known: a URL, null = none (recently asked), undefined = not known (or not a candidate) */
export function knownPlayCopy(url: string, now = Date.now()): string | null | undefined {
  const a = known.get(cleanOf(url));
  if (!a) return undefined;
  if (a.copy === null && now - a.at > NONE_TTL_MS) return undefined;
  return a.copy;
}

async function flush(): Promise<void> {
  timer = null;
  const urls = [...toAsk].slice(0, PLAY_ASK_MAX);
  if (!urls.length) return;
  for (const u of urls) {
    toAsk.delete(u);
    inFlight.add(u);
  }
  try {
    const res = await fetch("/api/media/play", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ urls }) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const b = (await res.json()) as { copies?: Record<string, unknown> };
    const at = Date.now();
    for (const u of urls) {
      const c = b.copies?.[u];
      known.set(u, { copy: typeof c === "string" && c.startsWith("https://") ? c : null, at });
    }
  } catch (e) {
    // the original plays; the next want asks again
    console.warn("player: the playback copies could not be read", e instanceof Error ? e.message : e);
  } finally {
    for (const u of urls) inFlight.delete(u);
    emit();
  }
  if (toAsk.size) schedule();
}
function schedule(): void {
  if (!timer) timer = setTimeout(() => void flush(), WAIT_MS);
}

/** these videos may be played soon (the one on show first): the unknown candidates are asked together */
export function wantPlayCopies(urls: readonly (string | null | undefined)[]): void {
  for (const raw of urls) {
    if (!raw || !playCopyCandidate(raw)) continue;
    const u = cleanOf(raw);
    if (knownPlayCopy(u) === undefined && !inFlight.has(u)) toAsk.add(u);
  }
  if (toAsk.size) schedule();
}

/** `drawn`: the original showed its first frame (it keeps playing); `off`: the copy failed to load (the original only) */
type Pick = { url: string; src: string; drawn: boolean; off: boolean };
const firstPick = (url: string): Pick => {
  const c = knownPlayCopy(url);
  return { url, src: typeof c === "string" ? c : url, drawn: false, off: false };
};

/** What a <video> of `url` plays (see the header), with the two handlers that steer it: spread `onLoadedData` and
 *  `onError` on the element (a caller's own onLoadedData calls `drawn()` itself). */
export function usePlaySrc(url: string): { src: string; drawn: () => void; onError: () => void } {
  useSyncExternalStore(subscribe, () => version, () => 0);
  const [pick, setPick] = useState<Pick>(() => firstPick(url));
  let p = pick;
  if (p.url !== url) {
    p = firstPick(url);
    setPick(p);
  }
  // the answer came before the original's first frame: the copy takes over
  const c = knownPlayCopy(url);
  if (!p.drawn && !p.off && p.src === url && typeof c === "string") {
    p = { ...p, src: c };
    setPick(p);
  }
  useEffect(() => {
    wantPlayCopies([url]);
  }, [url]);
  return {
    src: p.src,
    drawn: () => setPick((q) => (q.url === url && !q.drawn ? { ...q, drawn: true } : q)),
    onError: () => setPick((q) => (q.url === url && q.src !== url ? { ...q, src: url, off: true } : q)),
  };
}

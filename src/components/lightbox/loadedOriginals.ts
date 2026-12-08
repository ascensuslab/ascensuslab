// OP12 (D1): the originals this page has fully loaded — the stage's (StagePicture) and the ONE loaded ahead
// (Lightbox's `nextOriginal`). A picture in it is in the browser's cache: its stage draws it from the first frame, never
// the soft preview first. Kept for the page's life (a Set of URLs); the Lightbox reads it through useOriginalLoaded.
import { useSyncExternalStore } from "react";

const loaded = new Set<string>();
const listeners = new Set<() => void>();

export const isOriginalLoaded = (url: string): boolean => loaded.has(url);

export function markOriginalLoaded(url: string): void {
  if (loaded.has(url)) return;
  loaded.add(url);
  for (const f of listeners) f();
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};

/** true once `url` (null = none) has fully loaded on this page; re-renders when it does */
export function useOriginalLoaded(url: string | null): boolean {
  return useSyncExternalStore(
    subscribe,
    () => (url ? loaded.has(url) : false),
    () => false,
  );
}

/** Which original the Lightbox loads ahead once the one on show has loaded: the next in the direction of the last step
 *  (forward when there was none), only when that item's stage would draw a light picture first (stageLight non-null),
 *  and not one already loaded. Pure: `light` is stagePictureOf's answer for that neighbour. */
export function nextOriginalOf(index: number, dir: 1 | -1, count: number, pictureAt: (i: number) => { url: string; light: string | null } | null, isLoaded: (url: string) => boolean): string | null {
  const i = index + dir;
  if (i < 0 || i >= count) return null;
  const p = pictureAt(i);
  if (!p || !p.light || isLoaded(p.url)) return null;
  return p.url;
}

/** What the ONE load ahead does on a change of the stage (pure): `cancel` the request in flight, `start` a new one.
 *  - a step TO the picture in flight keeps its request while that picture is not loaded (the stage takes it over:
 *    StagePicture shows it once loaded); once loaded, the leftover is cancelled and the next starts;
 *  - once the one on show has loaded, the next original starts (unless it is the one already in flight);
 *  - a request in flight for a picture neither on show nor next (a step elsewhere) is cancelled.
 *  Close and saveData cancel outside this rule (the Lightbox's effects). */
export function aheadActionOf(o: { shown: string | null; shownLoaded: boolean; next: string | null; inflight: string | null }): { cancel: boolean; start: string | null } {
  const { shown, shownLoaded, next, inflight } = o;
  // kept only while the stage still waits for it; once loaded (the stage's own request may land first) fall through
  if (inflight && inflight === shown && !shownLoaded) return { cancel: false, start: null };
  const want = shownLoaded ? next : null;
  if (want && want === inflight) return { cancel: false, start: null };
  return { cancel: !!inflight, start: want };
}

/** the request in flight (one at most) */
let inflight: { url: string; im: HTMLImageElement } | null = null;
/** the last original loaded ahead, still referenced after its load (a live Image keeps it in the browser's memory
 *  cache, so the step to it draws from frame 1) until the next one replaces it or the Lightbox closes */
let held: HTMLImageElement | null = null;
export const aheadInFlight = (): string | null => inflight?.url ?? null;
/** a step elsewhere: the request in flight is cancelled (the one already loaded stays held) */
export function cancelAhead(): void {
  if (inflight && !inflight.im.complete) {
    inflight.im.src = "";
    if (held === inflight.im) held = null;
  }
  inflight = null;
}
/** the close: nothing in flight, nothing held */
export function releaseAhead(): void {
  cancelAhead();
  held = null;
}
export const aheadHeld = (): HTMLImageElement | null => held;
export function startAhead(url: string): void {
  cancelAhead();
  const im = new window.Image();
  im.decoding = "async";
  const mine = { url, im };
  im.onload = () => {
    markOriginalLoaded(url);
    if (inflight === mine) inflight = null;
  };
  im.onerror = () => {
    if (inflight === mine) inflight = null;
    if (held === im) held = null;
  };
  im.src = url;
  inflight = mine;
  held = im;
}

/** What the neighbour preload asks for (pure): the neighbour's ORIGINAL when this page has already loaded it (a cache
 *  hit, no download — it keeps the picture just left in memory, as production's preload did), else what its stage
 *  asks first (stageRequestOf: the display variant or the light picture, or the original when it has neither). */
export function preloadRequestOf(pic: { url: string; display: string | null; light: string | null } | null, isLoaded: (url: string) => boolean): string | null {
  if (!pic) return null;
  if (pic.light && isLoaded(pic.url)) return pic.url;
  return pic.display ?? pic.light ?? pic.url;
}

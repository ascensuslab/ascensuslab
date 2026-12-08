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

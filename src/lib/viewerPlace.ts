// BK1 (2026-12-31, Adam: "send me back exactly to the page I was on"): which item the viewer (the Lightbox) had open on a
// page when the person left it, so Back opens it again. Kept in memory per address and per viewer; closing the viewer
// forgets it. The hook is lib/ui/useViewerBack.ts. Pure but for the module memory.

/** how many the tab remembers (the oldest go first) */
export const VIEWER_KEEP_MAX = 40;

const open = new Map<string, string>();

/** the memory's key: a page can hold several viewers (each its own name) */
export const viewerAt = (name: string, loc: Pick<Location, "pathname" | "search">): string => `${name}|${loc.pathname}${loc.search}`;

/** `item` is open there now; null = closed: forgotten */
export function keepViewer(at: string, item: string | null): void {
  open.delete(at); // the newest last
  if (item === null) return;
  open.set(at, item);
  for (const k of open.keys()) {
    if (open.size <= VIEWER_KEEP_MAX) break;
    open.delete(k);
  }
}

/** the item left open there, or null */
export const viewerLeftOn = (at: string): string | null => open.get(at) ?? null;

/** for the goldens: forget everything */
export const resetViewers = (): void => open.clear();

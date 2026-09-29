// Another page → Studio › Image's canvas (bulk-k, 2026-09-29): the Bulk › Photos monitor's "Reuse
// source" (the photo) and its lightbox's "Reuse as canvas" (a graded output) open the Studio on the
// Image tab with that picture as the canvas. There is no Studio store off the Studio page, so the hand-off
// is the Image tab's own draft (useSwapImage: localStorage["rs.image.draft"], read when the Studio
// mounts) and its bar tab (useStudioState: localStorage["rs.bar.mode"]): the canvas is replaced, the
// rest of the draft (character, picks, clothing, extras, notes, steps, batch, seed) stays as the user
// left it. Our storage URLs only (the draft drops anything else on read). The caller navigates to "/".

const DRAFT_KEY = "rs.image.draft";
const DRAFT_VERSION = 1;
const MODE_KEY = "rs.bar.mode";

export type StudioCanvas = { url: string; name?: string; width?: number; height?: number };

const posInt = (v: unknown): number | undefined => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : undefined);
/** a url's file name, decoded when it can be */
const baseName = (url: string): string => {
  const last = url.split("?")[0].split("/").pop() ?? "";
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

/** Put `c` in as the Image tab's canvas and open that tab on the next Studio mount. → false when the
 *  browser keeps no storage (a private window): the caller still navigates. */
export function sendStudioCanvas(c: StudioCanvas): boolean {
  try {
    let base: Record<string, unknown> = {};
    try {
      const d: unknown = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
      if (d && typeof d === "object" && !Array.isArray(d) && (d as { version?: unknown }).version === DRAFT_VERSION) {
        base = d as Record<string, unknown>;
      }
    } catch {
      // an unreadable draft: a fresh one with the canvas (the Studio would drop it on read anyway)
    }
    const width = posInt(c.width);
    const height = posInt(c.height);
    const canvas = {
      url: c.url,
      name: c.name || baseName(c.url) || "photo",
      ...(width && height ? { width, height } : {}),
    };
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...base, version: DRAFT_VERSION, canvas }));
    localStorage.setItem(MODE_KEY, "image");
    return true;
  } catch {
    return false;
  }
}

// The photo the Image and Carousel modes share (slice ST3, 2026-10-17 — the brief §1: "switching Image ↔ Carousel keeps
// the photo"). Pure module state for this visit: the last photo either mode TOOK (the picker, an address hand-off, an
// upload) and the character it was taken for. A mode that opens with no photo in its address takes it when its own draft
// holds another one (useImage.begin / useCarousel.begin) — the newest photo wins, whichever mode chose it. No React, no
// network; nothing persists (each mode's draft keeps its own photo in localStorage).

import type { StudioPhoto } from "@/components/studio/carouselView";

export type SharedPhoto = { photo: StudioPhoto; characterId: string | null; from: "image" | "carousel"; at: number };
let last: SharedPhoto | null = null;

/** a mode took a photo: it is the one the other mode opens with */
export function sharePhoto(from: SharedPhoto["from"], photo: StudioPhoto, characterId: string | null): void {
  last = { photo, characterId, from, at: Date.now() };
}
/** a mode opened with a photo of its own (its draft, a reload) and nothing was shared this visit yet: it is the one the
 *  other mode opens with (a reload keeps the switch's promise) */
export function seedPhoto(from: SharedPhoto["from"], photo: StudioPhoto | null, characterId: string | null): void {
  if (!last && photo) last = { photo, characterId, from, at: 0 };
}
/** the photo a mode should open with: the other mode's newer pick, or null (none, or the mode holds it already) */
export function sharedPhotoFor(mode: SharedPhoto["from"], current: string | null): SharedPhoto | null {
  if (!last || last.from === mode || last.photo.url === current) return null;
  return last;
}
/** the goldens' door */
export const photoShareTestHooks = { reset: (): void => void (last = null), get: (): SharedPhoto | null => last };

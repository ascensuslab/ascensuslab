// BK1 (2026-12-31, Adam: "I selected the picture, and when I change the image engine it takes away the picture I
// selected"): another engine picked in the Studio's bar. Every engine reads the page's pictures (draft.pictures) but the
// Carousel, which keeps its own (draft.settings["custom:carousel"], CB2) — so a picture opened with "Open in Carousel"
// was gone from the bar on GPT Image, Seedream, Character swap … Now the pictures on show go with the switch:
//   - from the Carousel to any other engine: its pictures join the page's (after them, so the prompt's @img1 stays the
//     same picture; one already there is used again, never twice). The Carousel keeps its own too.
//   - to the Carousel while its place is empty, from a page with exactly ONE picture in use: that one. With several
//     (her sheet, an outfit, a background) the page cannot say which is her photo, and each would be a carousel of its
//     own to pay: none goes. A Carousel that holds pictures keeps them.
// Pure: scripts/switch-engine-golden.mts pins it.

import { CAROUSEL_ENGINE, isCarouselEngine } from "@/lib/studio/characterSwap";
import { carouselSettingsOf, carouselStateOf } from "@/lib/studio/carouselEngine";
import { picUsed, studioKindOf, usedPictures, withPicture, type StudioDraft, type StudioPic } from "@/lib/studio/play";

/** the page's pictures with the Carousel's after them, each used (see the header) */
const withCarried = (list: readonly StudioPic[], carried: readonly StudioPic[]): StudioPic[] =>
  carried.reduce<StudioPic[]>((all, p) => (withPicture(all, p, null) ?? all).map((x) => (x.url === p.url ? picUsed(x, true) : x)), [...list]);

/** the page with the engine `id` picked (`vids` = the catalog's video models, studioKindOf) */
export function draftOnEngine(d: StudioDraft, id: string, vids?: ReadonlySet<string>): StudioDraft {
  // a picture engine takes no reel (one left from a video engine before "Open in Carousel" neither: the Carousel never shows it)
  const own = studioKindOf(id, vids) === "image" && (studioKindOf(d.model, vids) === "video" || isCarouselEngine(d.model)) ? d.pictures.filter((p) => p.kind === "image") : d.pictures;
  const next: StudioDraft = { ...d, model: id, pictures: own };
  if (d.model === id) return next;
  const held = carouselStateOf(d.settings[CAROUSEL_ENGINE]);
  if (isCarouselEngine(d.model)) return held.pictures.length ? { ...next, pictures: withCarried(own, held.pictures) } : next;
  if (!isCarouselEngine(id) || held.pictures.length) return next;
  const one = usedPictures(own).filter((p) => p.kind === "image");
  if (one.length !== 1) return next;
  const { url, label, from } = one[0];
  return { ...next, settings: { ...d.settings, [CAROUSEL_ENGINE]: carouselSettingsOf({ ...held, pictures: [{ url, kind: "image", label, from }] }) } };
}

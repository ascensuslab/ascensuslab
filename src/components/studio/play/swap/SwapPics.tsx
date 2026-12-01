"use client";

// Character swap's pictures in the bar (CSW8, 2026-12-01 — Bartolic: "the first design is better … we have a predefined
// set of what goes with the character reference, but it should be changeable for specific reels, because maybe the reels
// are more back focused or side focused"): the plain model's pictures panel (composer/PicsPanel.tsx, its fixed-places
// form), in a fixed order — the picture to reproduce (the Video Studio: the reel, ▶ and its length), then her face, bust
// and body from the character (lib/studio/characterSwap.ts herThree). The picture's place is the bar's place (CSW2:
// swap-picture / swap-reel); empty, it is the dashed "Drop the picture to reproduce" and a click shows the right side's
// last source; its Frame tag picks another frame (CSW3). Each of her three: a click opens Her photos on the right ("Pick
// her face for this bar", CSW2), a drag let go on it replaces it (an aimed bar place, source/useBar.tsx), Remove takes it
// out, ↶ puts hers back — for this bar only; switching her brings hers. One she has none of is a dashed tile named for it.
// BK1 (2026-12-01, the owner: "remove blueprint entirely and just use that engine but in like bulk mode"): the place
// takes several — every picture (or reel) in use is a tile of its own (its tag, ×, a reel's ▶ and length, a frame's Frame
// tag), in order, then the dashed "Drop more pictures" / "Drop more reels" with the count ("3 reels"), then her three.
// CB1 (2026-12-01): the Carousel engine's place holds a carousel's slides in order — the group reads "Slides", each tile
// is tagged by its place ("Slide 2/5"), the add tile "Drop more slides".

import type { StudioPic } from "@/lib/studio/play";
import { HER_LABELS, countOf, type HerThree } from "@/lib/studio/characterSwap";
import { placeSlideTag } from "@/lib/studio/carouselEngine";
import { pictureAccepts, placeTag } from "@/lib/studio/source";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import { useBarPlace } from "../source/useBar";

const HER_KEYS = ["face", "bust", "body"] as const;
/** her tile's bar place */
const herPlace = (k: keyof HerThree) => `swap-her-${k}`;

/** her three as aimed bar places (a drag let go on her tile lands in it): whether a drag is over each */
export function useHerDrops(on: boolean, put: (k: keyof HerThree, url: string) => void): Record<keyof HerThree, boolean> {
  const place = (k: keyof HerThree) => (on ? { id: herPlace(k), order: 1, aimed: true, accepts: pictureAccepts(), put: (p: StudioPic) => put(k, p.url) } : null);
  return { face: useBarPlace(place("face")), bust: useBarPlace(place("bust")), body: useBarPlace(place("body")) };
}

export function SwapPics({ video, slides = false, herName, items, seconds, max, her, swapped, herFor, ready, herOver, onAdd, onOpen, onRemove, onFrame, onPickHer, onHer, onHerSet }: {
  /** the Video Studio's: reels in the place */
  video: boolean;
  /** CB1: the Carousel engine's: a carousel's slides in the place, in order */
  slides?: boolean;
  /** the character's name, for her group's title */
  herName?: string | null;
  /** BK1: the pictures (or reels) in the place, in order — one run each */
  items: readonly StudioPic[];
  /** a reel's length */
  seconds: (url: string) => number | null;
  /** the most the place takes */
  max: number;
  /** her three as sent (hers, over them the bar's) */
  her: HerThree;
  /** the bar's own (a picture, or null = taken out) */
  swapped: Partial<HerThree>;
  /** the one Her photos is open for */
  herFor: keyof HerThree | null;
  /** a drag the place takes is on */
  ready: boolean;
  /** a drag is over one of her tiles */
  herOver: Record<keyof HerThree, boolean>;
  /** a click on the empty place: the right side's last source */
  onAdd: () => void;
  /** the picture or the reel bigger */
  onOpen: (url: string) => void;
  onRemove: (url: string) => void;
  /** a picture's Frame tag pressed (the frame picker on its reel); null = its reel is not known */
  onFrame: (pic: StudioPic) => (() => void) | null;
  /** no character picked: a click on her places asks for her */
  onPickHer: (() => void) | null;
  /** a click on one of her three: Her photos, the pick replaces it */
  onHer: (k: keyof HerThree) => void;
  /** one of her three for this bar: null = taken out, undefined = hers back */
  onHerSet: (k: keyof HerThree, v: null | undefined) => void;
}) {
  const what = video ? "reel" : slides ? "slide" : "picture";
  const source = "Trending, Saved and your tries on the right: drag one in, or press + on it";
  const placed = items.map((pic, i): PicSlot => {
    const frame = video ? null : placeTag(pic.label);
    return {
      key: `place:${pic.url}`,
      pic,
      tag: video ? "Reel" : slides ? placeSlideTag(i, items.length) : (frame ?? "Picture"),
      seconds: video ? seconds(pic.url) : null,
      onTag: frame && !slides ? onFrame(pic) : null,
      onClick: () => onOpen(pic.url),
      clickLabel: `The ${what} to reproduce${pic.from ? ` · ${pic.from}` : ""} — see it bigger`,
      empty: "",
      onRemove: () => onRemove(pic.url),
      onBack: null,
    };
  });
  const full = items.length >= max;
  const more: PicSlot = {
    key: "place:more",
    pic: null,
    tag: "",
    onClick: onAdd,
    clickLabel: full ? `At most ${max} ${what}s at once` : source,
    empty: items.length ? (full ? "The most at once" : `Drop more ${what}s`) : slides ? "Drop the carousel's slides" : `Drop the ${what} to reproduce`,
    count: items.length ? countOf(items.length, what) : null,
    onRemove: null,
    onBack: null,
    add: true,
    drop: true,
  };
  const hers = HER_KEYS.map((k): PicSlot => {
    const name = HER_LABELS[k].name;
    const url = her[k];
    return {
      key: k,
      pic: url ? { url, kind: "image", label: HER_LABELS[k].alt, from: "" } : null,
      // the owner, 12-01 13:27Z: "face, bust, body … Just remove this tag, it's kind of a useless tag" — the empty
      // place still says which one is missing
      tag: "",
      onClick: onPickHer ?? (() => onHer(k)),
      clickLabel: onPickHer ? "Pick her" : `Pick her ${name.toLowerCase()} for this bar in Her photos, or drop one here`,
      empty: name,
      onRemove: url ? () => onHerSet(k, null) : null,
      onBack: swapped[k] !== undefined ? () => onHerSet(k, undefined) : null,
      backLabel: `Put her own ${name.toLowerCase()} back`,
      on: herFor === k,
      place: onPickHer ? undefined : herPlace(k),
      over: herOver[k],
    };
  });
  // 12-01, the owner: the pictures to swap and her three must not read as one generation's references — two labelled
  // groups; several pictures are marked Bulk, one run each
  const bulk = items.length > 1;
  const groups: SlotGroup[] = [
    {
      key: "swap",
      title: slides ? "Slides" : bulk ? countOf(items.length, what) : `The ${what} to reproduce`,
      bulk: bulk && !slides,
      note: slides ? (items.length ? `${countOf(items.length, what)} in order, one run each` : null) : bulk ? "one run each" : null,
      slots: [...placed, more],
    },
    { key: "her", title: herName ? `${herName}'s references` : "Her references", note: bulk ? "used in every run" : null, slots: hers },
  ];
  return <SlotsPanel label={`The ${what}s to reproduce (${countOf(items.length, what)}), and her pictures`} groups={groups} ready={ready} />;
}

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

import type { StudioPic } from "@/lib/studio/play";
import { HER_LABELS, type HerThree } from "@/lib/studio/characterSwap";
import { pictureAccepts, placeTag } from "@/lib/studio/source";
import { SlotsPanel, type PicSlot } from "../composer/PicsPanel";
import { useBarPlace } from "../source/useBar";

const HER_KEYS = ["face", "bust", "body"] as const;
/** her tile's bar place */
const herPlace = (k: keyof HerThree) => `swap-her-${k}`;

/** her three as aimed bar places (a drag let go on her tile lands in it): whether a drag is over each */
export function useHerDrops(on: boolean, put: (k: keyof HerThree, url: string) => void): Record<keyof HerThree, boolean> {
  const place = (k: keyof HerThree) => (on ? { id: herPlace(k), order: 1, aimed: true, accepts: pictureAccepts(), put: (p: StudioPic) => put(k, p.url) } : null);
  return { face: useBarPlace(place("face")), bust: useBarPlace(place("bust")), body: useBarPlace(place("body")) };
}

export function SwapPics({ video, place, seconds, her, swapped, herFor, ready, herOver, onAdd, onOpen, onRemove, onFrame, onPickHer, onHer, onHerSet }: {
  /** the Video Studio's: a reel in the place */
  video: boolean;
  place: StudioPic | null;
  /** the reel's length */
  seconds: number | null;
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
  onRemove: () => void;
  /** the place's Frame tag pressed (Keyframe on its reel); null = its reel is not known */
  onFrame: (() => void) | null;
  /** no character picked: a click on her places asks for her */
  onPickHer: (() => void) | null;
  /** a click on one of her three: Her photos, the pick replaces it */
  onHer: (k: keyof HerThree) => void;
  /** one of her three for this bar: null = taken out, undefined = hers back */
  onHerSet: (k: keyof HerThree, v: null | undefined) => void;
}) {
  const what = video ? "reel" : "picture";
  const frame = !video && place ? placeTag(place.label) : null;
  const first: PicSlot = {
    key: "place",
    pic: place,
    tag: video ? "Reel" : (frame ?? "Picture"),
    seconds: video ? seconds : null,
    onTag: frame && onFrame ? onFrame : null,
    onClick: place ? () => onOpen(place.url) : onAdd,
    clickLabel: place ? `The ${what} to reproduce${place.from ? ` · ${place.from}` : ""} — see it bigger` : "Trending, Saved and your tries on the right: drag one in, or press + on it",
    empty: `Drop the ${what} to reproduce`,
    onRemove: place ? onRemove : null,
    onBack: null,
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
  return <SlotsPanel label={`The ${what} to reproduce, and her pictures`} slots={[first, ...hers]} ready={ready} />;
}

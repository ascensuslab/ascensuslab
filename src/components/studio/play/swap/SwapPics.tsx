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
// PC1 (2026-12-14, Pose control — the owner: "can we try even with custom clothes"): the Image Studio's bar has an Outfit
// group after her pictures, as Motion control's Outfits: one outfit, a Library outfit lands there by itself (+ on it),
// any picture let go over it too; a click on the empty place opens the Library.

import type { StudioPic } from "@/lib/studio/play";
import { HER_LABELS, countOf, type HerThree } from "@/lib/studio/characterSwap";
import { pictureAccepts, placeTag } from "@/lib/studio/source";
import { SlotsPanel, type PicSlot, type SlotGroup } from "../composer/PicsPanel";
import { useBarPlace } from "../source/useBar";

const HER_KEYS = ["face", "bust", "body"] as const;
/** her tile's bar place */
const herPlace = (k: keyof HerThree) => `swap-her-${k}`;
/** PC1: the Outfit tile's bar place */
export const SWAP_OUTFIT_PLACE = "swap-outfit";

/** PC1: the Outfit group as the bar draws it */
export type SwapOutfitSlot = {
  pic: StudioPic | null;
  /** a drag is over its tile */
  over: boolean;
  /** the empty place clicked: the Library on the right */
  onAdd: () => void;
  onOpen: (url: string) => void;
  onRemove: () => void;
};

/** her three as aimed bar places (a drag let go on her tile lands in it): whether a drag is over each */
export function useHerDrops(on: boolean, put: (k: keyof HerThree, url: string) => void): Record<keyof HerThree, boolean> {
  const place = (k: keyof HerThree) => (on ? { id: herPlace(k), order: 1, aimed: true, accepts: pictureAccepts(), put: (p: StudioPic) => put(k, p.url) } : null);
  return { face: useBarPlace(place("face")), bust: useBarPlace(place("bust")), body: useBarPlace(place("body")) };
}

/** BK1: the place's tiles — every picture (or reel) in use, in order, the ones on their way, then the dashed "Drop more"
 *  tile with the count; Character swap's and Describe & generate's (DG1) */
export function placeSlots({ video, items, incoming = 0, seconds, max, what: whatGiven, onAdd, onOpen, onRemove, onFrame }: {
  video: boolean;
  items: readonly StudioPic[];
  incoming?: number;
  seconds: (url: string) => number | null;
  max: number;
  /** the tile's word for what goes in ("picture", "original") */
  what?: string;
  onAdd: () => void;
  onOpen: (url: string) => void;
  onRemove: (url: string) => void;
  onFrame: (pic: StudioPic) => (() => void) | null;
}): PicSlot[] {
  const what = whatGiven ?? (video ? "reel" : "picture");
  const source = "Trending, Saved and your tries on the right: drag one in, or press + on it";
  const placed = items.map((pic): PicSlot => {
    const frame = video ? null : placeTag(pic.label);
    return {
      key: `place:${pic.url}`,
      pic,
      // HFD2, the owner 12-13: no name tag on a reference ("you can already see what it is"); a keyframe keeps its Frame
      // button (pick another frame), a reel its length
      tag: frame ?? "",
      seconds: video ? seconds(pic.url) : null,
      onTag: frame ? onFrame(pic) : null,
      onClick: () => onOpen(pic.url),
      clickLabel: `The ${what} to ${what === "original" ? "describe" : "reproduce"}${pic.from ? ` · ${pic.from}` : ""} — see it bigger`,
      empty: "",
      onRemove: () => onRemove(pic.url),
      onBack: null,
    };
  });
  const waiting = Array.from({ length: incoming }, (_, i): PicSlot => ({
    key: `place:incoming:${i}`,
    pic: null,
    tag: "",
    onClick: null,
    clickLabel: `Bringing the ${what} over`,
    empty: "Bringing it over…",
    onRemove: null,
    onBack: null,
    busy: true,
  }));
  const full = items.length >= max;
  const more: PicSlot = {
    key: "place:more",
    pic: null,
    tag: "",
    onClick: onAdd,
    clickLabel: full ? `At most ${max} ${what}s at once` : source,
    empty: items.length ? (full ? "The most at once" : `Drop more ${what}s`) : what === "original" ? "Drop the original to describe" : `Drop the ${what} to reproduce`,
    count: items.length ? countOf(items.length, what) : null,
    onRemove: null,
    onBack: null,
    add: true,
    drop: true,
  };
  return [...placed, ...waiting, more];
}

export function SwapPics({ video, items, incoming = 0, seconds, max, her, swapped, herFor, ready, herOver, outfit = null, onAdd, onOpen, onRemove, onFrame, onPickHer, onHer, onHerSet }: {
  /** the Video Studio's: reels in the place */
  video: boolean;
  /** the character's name, for her group's title */
  /** BK1: the pictures (or reels) in the place, in order — one run each */
  items: readonly StudioPic[];
  /** TR2: how many are being brought over into the place now (a waiting tile each, after the ones in it) */
  incoming?: number;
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
  /** PC1: Pose control's Outfit group (none = no group: the video swap) */
  outfit?: SwapOutfitSlot | null;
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
  const what = video ? "reel" : "picture";
  // HFD3 (the owner 12-13: "it should just be references", no place naming what is expected): her three as a plain list —
  // the ones there, then (one taken out) ONE plain place: a pick or a drop there fills what the swap still lacks
  const hers = HER_KEYS.flatMap((k): PicSlot[] => {
    const name = HER_LABELS[k].name;
    const url = her[k];
    if (!url) return [];
    return [{
      key: k,
      pic: { url, kind: "image", label: HER_LABELS[k].alt, from: "" },
      tag: "",
      onClick: () => onOpen(url),
      clickLabel: `${name} — see it bigger. Drop another picture on it to replace it`,
      empty: "",
      onRemove: () => onHerSet(k, null),
      onBack: swapped[k] !== undefined ? () => onHerSet(k, undefined) : null,
      backLabel: `Put her own ${name.toLowerCase()} back`,
      place: onPickHer ? undefined : herPlace(k),
      over: herOver[k],
    }];
  });
  const lacks = HER_KEYS.find((k) => !her[k]);
  if (lacks) {
    const taken = HER_KEYS.filter((k) => !her[k] && swapped[k] !== undefined);
    hers.push({
      key: "her:add",
      pic: null,
      tag: "",
      onClick: onPickHer ?? (() => onHer(lacks)),
      clickLabel: onPickHer ? "Pick her" : "Add a picture of her: drop one here, or pick one in Her photos",
      empty: onPickHer ? "Pick her" : herFor === lacks ? "Pick on the right" : "Drop a picture",
      onRemove: null,
      onBack: taken.length ? () => taken.forEach((k) => onHerSet(k, undefined)) : null,
      backLabel: "Put her own pictures back",
      on: herFor === lacks,
      add: true,
      place: onPickHer ? undefined : herPlace(lacks),
      over: herOver[lacks],
    });
  }
  // 12-01, the owner: the pictures to swap and her three must not read as one generation's references — two labelled
  // groups; several pictures are marked Bulk, one run each
  const bulk = items.length > 1;
  const groups: SlotGroup[] = [
    {
      key: "swap",
      title: bulk ? countOf(items.length, what) : `The ${what} to reproduce`,
      bulk,
      note: bulk ? "one run each" : null,
      slots: placeSlots({ video, items, incoming, seconds, max, onAdd, onOpen, onRemove, onFrame }),
    },
    { key: "her", title: "References", note: bulk ? "used in every run" : null, slots: hers },
    ...(outfit ? [{ key: "outfit", title: "Outfit", note: null, slots: [outfitSlot(outfit)] }] : []),
  ];
  return <SlotsPanel label={`The ${what}s to reproduce (${countOf(items.length, what)}), and her pictures`} groups={groups} ready={ready} />;
}

/** PC1: the Outfit group's one tile — the outfit (a click shows it bigger, × takes it out), else the dashed place */
function outfitSlot(o: SwapOutfitSlot): PicSlot {
  if (o.pic) {
    const pic = o.pic;
    return {
      key: `outfit:${pic.url}`,
      pic,
      tag: "",
      onClick: () => o.onOpen(pic.url),
      clickLabel: `Her outfit${pic.label ? ` · ${pic.label.split(" · ")[0]}` : ""} — see it bigger. Drop another outfit on it to replace it`,
      empty: "",
      onRemove: o.onRemove,
      onBack: null,
      place: SWAP_OUTFIT_PLACE,
      over: o.over,
    };
  }
  return {
    key: "outfit:add",
    pic: null,
    tag: "",
    onClick: o.onAdd,
    clickLabel: "Add an outfit from the Library: she wears it instead of the clothes in the picture (optional)",
    empty: "Drop an outfit",
    onRemove: null,
    onBack: null,
    add: true,
    place: SWAP_OUTFIT_PLACE,
    over: o.over,
  };
}

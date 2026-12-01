"use client";

// Character swap's presses (CSW1): Generate (one run, its tries as one swap step per try) and Swap again (a new try of
// one take that reuses what the try it came from already paid for). Seedream's own size options (its schema, read once)
// give the size the settings ask for; the price is the press's (≈, since Neon is in it). CSW6: her look (the character's
// settings.look) goes with the press; none = Aria's, which the try then says.
// BK1 (2026-12-01, the owner: "same goes for char swap in image studio, it should also be a bulk mode for that"): the
// place takes several pictures (a drop ADDS; at most SWAP_BULK_MAX); Generate = one run per picture (its takes = Tries),
// each at its own size ("the picture's shape" is each one's), the price summed; a refusal stops the rest.
// CB1 (2026-12-01): the Carousel engine is this press over a carousel's slides — the same bodies, each stamped with ONE
// set for the press and its slide (lib/studio/carouselEngine.ts carouselPressBodies); its settings are its own (kept
// under its engine id, as each model's are); a Swap again of a slide stays a slide of its set.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { readModelInfo } from "@/lib/models/readInfo";
import { SWAP_MODEL } from "@/lib/characterSwap/definition";
import {
  CAROUSEL_ENGINE, CAROUSEL_NAME, CHARACTER_SWAP, SWAP_BULK_MAX, bulkFull, bulkSwapUsd, herThree, isCarouselEngine, isCharacterSwap, readSwapSettings, swapBlocked, swapBody, swapPlaces, swapPressBodies, swapQualitiesOf, swapSize,
  type HerThree, type SwapQuality, type SwapReuse,
} from "@/lib/studio/characterSwap";
import { carouselPressBodies, readCarouselStamp } from "@/lib/studio/carouselEngine";
import type { StudioDraft, StudioPic } from "@/lib/studio/play";
import { readStudioStamp } from "@/lib/studio/play";
import type { CharacterWithAssets } from "@/lib/characters";
import { readStoredLook } from "@/lib/characterSwap/look";
import { runMatch } from "@/lib/studio/characterSwap";
import type { RunView } from "@/lib/workflows/types";
import { toast } from "@/components/ui/feedback";
import type { StudioTry } from "../useStudioRuns";
import { startSwap } from "./useSwapViews";

type Opt = { value: string | number; label: string };

export function useSwapPress({ on, draft, character, herSwap, sizeOf, add, drop, select }: {
  on: boolean;
  draft: StudioDraft | null;
  character: CharacterWithAssets | null;
  /** CSW2: her pictures replaced for this bar only (picked in Her photos), over the character's own */
  herSwap?: Partial<HerThree>;
  /** BK1: a picture's size (undefined = still reading, null = none) — "the picture's shape" is each picture's own */
  sizeOf: (url: string) => { w: number; h: number } | null | undefined;
  add: (t: StudioTry) => void;
  /** a refused press's try goes again (no run was made) */
  drop: (id: string) => void;
  select: (key: string) => void;
}) {
  const [options, setOptions] = useState<Opt[] | null>(null);
  // BK1: a press of several runs says how far it is ("Sending 3/8")
  const [sending, setSending] = useState<{ done: number; of: number } | null>(null);
  useEffect(() => {
    if (!on || options) return;
    let live = true;
    readModelInfo(SWAP_MODEL)
      .then((a) => live && setOptions((a?.model?.fields.find((f) => f.name === "size")?.options ?? []) as Opt[]))
      .catch(() => live && setOptions([]));
    return () => {
      live = false;
    };
  }, [on, options]);

  // CB1: Character swap's or the Carousel's (each engine keeps its own settings, under its id)
  const engine = draft && isCharacterSwap(draft.model) ? draft.model : CHARACTER_SWAP;
  const carousel = isCarouselEngine(engine);
  const settings = readSwapSettings(draft?.settings[engine]);
  const qualities: SwapQuality[] = useMemo(() => (options?.length ? swapQualitiesOf(options) : ["1K", "2K", "4K"]), [options]);
  // BK1: the pictures in the place (every picture in use, in order) — one run per picture, its takes = Tries
  const pics = draft?.pictures;
  const places = useMemo(() => (pics ? swapPlaces({ pictures: pics }) : []), [pics]);
  const her = useMemo(() => ({ ...herThree(character), ...herSwap }), [character, herSwap]);
  // each picture's size for Seedream ("the picture's shape" = that picture's own)
  const sized = places.map((place) => ({ place, size: options ? swapSize(options, settings, sizeOf(place.url) ?? null) : null }));
  const tries = draft?.tries ?? 1;
  const reading = options === null || (settings.shape === "picture" && places.some((p) => sizeOf(p.url) === undefined));
  const unsized = sized.findIndex((x) => !x.size);
  const blocked =
    (carousel && !places.length ? "Add the carousel's slides" : null) ??
    swapBlocked(places[0] ?? null, draft?.characterId ?? null, her, character?.name ?? null) ??
    (reading ? "Reading the sizes…" : unsized >= 0 ? `Seedream has no ${settings.quality} size in that shape${places.length > 1 ? ` (picture ${unsized + 1})` : ""}` : null);
  // the place's count, read by a drop before the page draws again (several land one after the other)
  const inPlace = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    inPlace.current = new Set(places.map((p) => p.url));
  }, [places]);

  /** one run on its way: false = refused (no run was made: its try goes, and the rest of the press stops there) */
  const send = async (body: ReturnType<typeof swapBody>, takes: number): Promise<boolean> => {
    add({ id: body.id, at: Date.now(), model: body.studio.model, template: null, original: null, takes, ...(body.studio.carousel ? { set: body.studio.carousel } : {}) });
    select(`${body.id}#1`);
    const no = await startSwap(body as unknown as Record<string, unknown>);
    if (!no) return true;
    if (!no.made) drop(body.id);
    toast({ kind: "err", title: "Not sent", detail: no.why });
    return no.made;
  };

  const generate = async () => {
    if (!draft || sending) return;
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    const look = readStoredLook(character?.settings?.look);
    const given = sized.map((x) => ({ place: x.place, size: x.size! }));
    const base = { characterId: draft.characterId!, her, tries, settings, look };
    // CB1: a Carousel press = the same runs, one set for all of them
    const bodies = carousel ? carouselPressBodies(given, base, () => crypto.randomUUID(), crypto.randomUUID()) : swapPressBodies(given, base, () => crypto.randomUUID());
    setSending({ done: 0, of: bodies.length });
    try {
      for (const [i, body] of bodies.entries()) {
        if (!(await send(body, tries))) break;
        setSending({ done: i + 1, of: bodies.length });
      }
    } finally {
      setSending(null);
    }
  };

  const full = carousel ? bulkFull("slides", CAROUSEL_NAME) : bulkFull("pictures");
  /** BK1: the place's drop contract — a picture ADDS (after the others); one already there stays where it is; a full
   *  place says so. `room` = how many more it takes (Put N in the bar lands that many). */
  const receive = (pic: StudioPic, put: (pic: StudioPic) => void): boolean => {
    const have = inPlace.current;
    if (!have.has(pic.url) && have.size >= SWAP_BULK_MAX) {
      toast({ kind: "err", title: "Not put in the bar", detail: full });
      return false;
    }
    have.add(pic.url);
    put(pic);
    return true;
  };
  const room = () => ({ left: SWAP_BULK_MAX - inPlace.current.size, why: full });

  /** a new try from a try's run, one take, with what it reuses */
  const swapAgain = async (view: RunView, take: number, no: number, reuse: SwapReuse) => {
    const st = readStudioStamp(view.studio);
    const i = view.inputs;
    const placeUrl = typeof i.place === "string" ? i.place : null;
    const pic: StudioPic | null = placeUrl ? (st?.pictures[0] ?? { url: placeUrl, kind: "image", label: "", from: "" }) : null;
    const body = (Array.isArray(i.bodyRefs) ? i.bodyRefs : []) as string[];
    const cid = typeof i.characterId === "string" ? i.characterId : (st?.characterId ?? null);
    if (!pic || !cid || typeof i.size !== "string" || typeof i.face !== "string") return toast({ kind: "err", title: "Not sent", detail: "That try does not hold what was sent." });
    await send(
      swapBody({
        id: crypto.randomUUID(),
        place: pic,
        characterId: cid,
        her: { face: i.face, bust: body[0] ?? null, body: body[1] ?? null },
        size: i.size,
        tries: 1,
        // the run's own match (a run of version 1 had none: Pose)
        settings: { ...readSwapSettings(st?.settings), match: runMatch(i) },
        look: readStoredLook(i.look),
        reuse,
        from: { runId: view.id, take, no },
        // CB1: a slide of a carousel swapped again stays that slide of its set
        ...(isCarouselEngine(st?.model) ? { engine: CAROUSEL_ENGINE, carousel: readCarouselStamp(view.studio) } : {}),
      }),
      1,
    );
  };

  return { engine, carousel, settings, qualities, places, her, price: bulkSwapUsd(Math.max(1, places.length), tries, settings.match), tries: places.length * Math.max(1, tries), blocked, sending, generate, swapAgain, receive, room };
}

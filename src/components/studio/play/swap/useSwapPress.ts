"use client";

// Character swap's presses (CSW1): Generate (one run, its tries as one swap step per try) and Swap again (a new try of
// one take that reuses what the try it came from already paid for). Seedream's own size options (its schema, read once)
// give the size the settings ask for; the price is the press's (≈, since Neon is in it). CSW6: her look (the character's
// settings.look) goes with the press; none = no look words (her pictures decide), which the try then says.
// BK1 (2026-12-01, the owner: "same goes for char swap in image studio, it should also be a bulk mode for that"): the
// place takes several pictures (a drop ADDS; at most SWAP_BULK_MAX); Generate = one run per picture (its takes = Tries),
// each at its own size ("the picture's shape" is each one's), the price summed; a refusal stops the rest.
// CB2 (2026-12-01): CB1's Carousel press (one swap per slide) is gone — the Carousel is the Nano Banana engine
// (play/carousel/); this press is Character swap's alone again.
// MS1 (2026-12-02): Match is a set — a press sends one run per picture per match picked (Body and Pose both = two runs
// a picture, each with Tries takes); Generate counts and prices them all.
// CS3 (2026-12-13, the owner: Character swap "is the same thing as Motion control, but for image … the user interface
// should be very similar"; his card pick: Motion control's foot): the Settings are Seedream 5.5 Edit's own rows from its
// Atlas schema (as a plain model's: Shape with Like picture 1 = each picture's own, Output format, Background …), less
// what the engine fills; each picture's size and those rows go with its run (`size`, `params`). The Inputs popup beside
// Generate shows what Seedream gets (swapSentView). "Stop before the swap" is gone (no step is edited any more).
// PC1 (2026-12-14, Pose control): the bar's Control is Depth map · Skeleton · Previs (a draft kept on Room only opens on
// Depth map); the Note and the Library outfit go with each run; the outfit is one more picture in Seedream's price.

import { samPromptFor } from "@/lib/characterSwap/templates";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { initialValues, type FieldValue } from "@/components/models/modelsView";
import { panelOf } from "@/components/playground/modelPageView";
import type { CatalogModel } from "@/lib/models/types";
import { readModelInfo } from "@/lib/models/readInfo";
import { SWAP_MODEL } from "@/lib/characterSwap/definition";
import {
  CHARACTER_SWAP, SWAP_BULK_MAX, SWAP_OWN_FIELDS, bulkFull, herThree, swapLikeFrom, swapSizedUsd, readSwapSettings, swapBlocked, swapBody, swapLegacySize, swapParamsOf, swapPlaces, swapPressBodies,
  swapControlOf, swapNoteFor, swapOutfitOf, swapOutfitsIn, swapQualitiesOf, swapSentView, type HerThree, type SwapQuality, type SwapReuse,
} from "@/lib/studio/characterSwap";
import { LIKE_PICTURE, isShapeField, nearestShape, readStudioStamp, sentSettings, studioStarts, type StudioDraft, type StudioPic, type StudioValue } from "@/lib/studio/play";
import { offeredSizeField } from "@/lib/models/sizeClass";
import type { CharacterWithAssets } from "@/lib/characters";
import { pressLook, readStoredLook } from "@/lib/characterSwap/look";
import { readKrea2Config } from "@/lib/krea2/loras";
import { runMatch } from "@/lib/studio/characterSwap";
import type { RunView } from "@/lib/workflows/types";
import { toast } from "@/components/ui/feedback";
import { studioFieldsOf } from "@/lib/studio/freeSize";
import type { NewTry } from "../useStudioRuns";
import { startSwap } from "./useSwapViews";

type Opt = { value: string | number; label: string };

/** Seedream 5.5 Edit's own size options (its schema, read once the engine is on): null = still reading. Character swap
 *  and Describe & generate (DG1) pick their size from them. */
export function useSeedreamSizes(on: boolean, model: string = SWAP_MODEL): Opt[] | null {
  // DG7: any model's sizes (Describe & generate's picked maker), read again when the model changes
  const [got, setGot] = useState<{ model: string; options: Opt[] } | null>(null);
  const options = got?.model === model ? got.options : null;
  useEffect(() => {
    if (!on || options) return;
    let live = true;
    readModelInfo(model)
      // the size as the Image Studio offers it (FM1/FM2: a free "W*H" text or Wan 2.7's 1K / 2K → a list of "W*H")
      .then((a) => live && setGot({ model, options: (studioFieldsOf(model, a?.model?.fields ?? [], "image").find((f) => f.name === "size")?.options ?? []) as Opt[] }))
      .catch(() => live && setGot({ model, options: [] }));
    return () => {
      live = false;
    };
  }, [on, options, model]);
  return options;
}

export function useSwapPress({ on, draft, character, herSwap, sizeOf, add, drop, select }: {
  on: boolean;
  draft: StudioDraft | null;
  character: CharacterWithAssets | null;
  /** CSW2: her pictures replaced for this bar only (picked in Her photos), over the character's own */
  herSwap?: Partial<HerThree>;
  /** BK1: a picture's size (undefined = still reading, null = none) — "the picture's shape" is each picture's own */
  sizeOf: (url: string) => { w: number; h: number } | null | undefined;
  add: (t: NewTry) => void;
  /** a refused press's try goes again (no run was made) */
  drop: (id: string) => void;
  select: (key: string) => void;
}) {
  // ── CS3: Seedream 5.5 Edit's own rows (its Atlas schema, as the Image Studio offers them), less what the engine fills ──
  const [info, setInfo] = useState<{ model: CatalogModel | null; err: string | null } | null>(null);
  useEffect(() => {
    if (!on || info?.model) return;
    let live = true;
    readModelInfo(SWAP_MODEL)
      .then((a) => live && setInfo({ model: a.model, err: a.model ? null : "Seedream 5.5 Edit is not in the catalog" }))
      .catch((e: unknown) => live && setInfo({ model: null, err: e instanceof Error ? e.message : String(e) }));
    return () => {
      live = false;
    };
  }, [on, info?.model]);
  const model0 = info?.model ?? null;
  const model = useMemo(
    () => (model0 ? { ...model0, fields: studioFieldsOf(SWAP_MODEL, model0.fields, "image").filter((f) => !SWAP_OWN_FIELDS.includes(f.name)) } : null),
    [model0],
  );
  const fields = useMemo(() => model?.fields ?? [], [model]);
  const options = useMemo(() => (model ? ((fields.find((f) => f.name === "size")?.options ?? []) as Opt[]) : null), [model, fields]);

  const kept = readSwapSettings(draft?.settings[CHARACTER_SWAP]);
  // PC1: one of the bar's three Controls (a draft kept on Room only, no longer offered, presses Depth map)
  const settings = { ...kept, matches: [swapControlOf(kept.matches)], stop: false };
  const qualities: SwapQuality[] = useMemo(() => (options?.length ? swapQualitiesOf(options) : ["1K", "2K", "4K"]), [options]);
  // BK1: the pictures in the place (every picture in use, in order) — one run per picture, its takes = Tries
  const pics = draft?.pictures;
  const places = useMemo(() => (pics ? swapPlaces({ pictures: pics }) : []), [pics]);
  // PC2: the outfit under each picture still in the bar (Describe & generate's clothing)
  const outfits = swapOutfitsIn(settings, places);
  const her = useMemo(() => ({ ...herThree(character), ...herSwap }), [character, herSwap]);
  // the rows as set: the Studio's starts, the size "Like picture 1" (each picture's own; a draft from before keeps the
  // shape its rows asked for), the bar's own picks over them
  const params = settings.params;
  const legacy = options ? swapLegacySize(options, settings) : null;
  const starts = studioStarts(fields, "image");
  for (const f of fields) if (isShapeField(f)) delete starts[f.name];
  const set: Record<string, StudioValue> = { ...starts, size: legacy ?? LIKE_PICTURE, ...params };
  const formValues: Record<string, FieldValue> = model ? { ...initialValues(model.fields), ...set } : {};
  const panel = model ? panelOf(model, formValues) : null;
  // each picture's size and rows for Seedream (Like picture 1 = that picture's own shape)
  // CS3: Like picture 1 picks among Seedream's 2K tier (swapLikeFrom), as the Shape row's note says
  const likeOpts = useMemo(() => {
    const f = fields.find((x) => x.name === "size");
    return swapLikeFrom(((f ? offeredSizeField(f, "image").options : null) ?? []) as Opt[]);
  }, [fields]);
  const sized = places.map((place) => {
    const got = model ? sentSettings(model.fields, set, sizeOf(place.url), undefined, "image") : null;
    const dims = sizeOf(place.url);
    const like = set.size === LIKE_PICTURE && dims ? nearestShape(likeOpts, dims.w, dims.h) : null;
    const raw = like ? like.value : got?.settings.size;
    const size = typeof raw === "string" ? raw : typeof raw === "number" ? String(raw) : null;
    return { place, size, params: got ? swapParamsOf(got.settings) : {}, waiting: got?.waiting ?? true };
  });
  const firstSent: Record<string, StudioValue> = model ? { ...sentSettings(model.fields, set, places[0] ? sizeOf(places[0].url) : null, undefined, "image").settings, ...(sized[0]?.size ? { size: sized[0].size } : {}) } : {};
  const tries = draft?.tries ?? 1;
  const reading = !model || sized.some((x) => x.waiting);
  const unsized = sized.findIndex((x) => !x.size);
  const blocked =
    swapBlocked(places[0] ?? null, draft?.characterId ?? null, her, character?.name ?? null) ??
    (!model ? (info?.err ?? "Reading Seedream…") : reading ? "Reading the sizes…" : unsized >= 0 ? `Seedream has no size in that shape${places.length > 1 ? ` (picture ${unsized + 1})` : ""}` : null);
  // HD1: her description alone (or none: switched off on her page) — the press's and the Inputs popup's
  const look = pressLook(readStoredLook(character?.settings?.look), "swap", readKrea2Config(character?.settings?.krea2)?.details);
  // EP2 · CS3: what Seedream gets from this press (the Inputs popup beside Generate)
  const sentView = model ? swapSentView({ place: places[0]?.url ?? null, her, match: settings.matches[0], look, outfit: (places[0] && outfits[places[0].url]) ?? null, note: swapNoteFor(settings, places[0]?.url), sent: firstSent, fields: model0?.fields, count: places.length }) : null;
  // the place's count, read by a drop before the page draws again (several land one after the other)
  const inPlace = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    inPlace.current = new Set(places.map((p) => p.url));
  }, [places]);

  /** one run on its way: false = refused (no run was made: its try goes, and the rest of the press stops there) */
  const send = async (body: ReturnType<typeof swapBody>, takes: number): Promise<boolean> => {
    add({ id: body.id, model: CHARACTER_SWAP, template: null, original: null, takes });
    select(`${body.id}#1`);
    const no = await startSwap(body as unknown as Record<string, unknown>);
    if (!no) return true;
    if (!no.made) drop(body.id);
    toast({ kind: "err", title: "Not sent", detail: no.why });
    return no.made;
  };

  const generate = async () => {
    if (!draft) return;
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    const given = sized.map((x) => ({ place: x.place, size: x.size!, params: x.params }));
    const base = { characterId: draft.characterId!, her, tries, settings: { ...settings, outfits }, look, samPrompt: samPromptFor(character?.gender) };
    const bodies = swapPressBodies(given, base, () => crypto.randomUUID());
    // GN1: never a lock — each press sends in the background (its tries show at once); the next press can follow straight away
    for (const body of bodies) if (!(await send(body, tries))) break;
  };

  const full = bulkFull("pictures");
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
        // CS3: Seedream's rows as that run sent them
        ...(i.params && typeof i.params === "object" && !Array.isArray(i.params) ? { sent: swapParamsOf(i.params as Record<string, unknown>) } : {}),
        tries: 1,
        // the run's own match (a run of version 1 had none: Pose)
        // PC1: the run's own Note and outfit
        settings: (({ quality, shape, params: p }) => ({ quality, shape, match: runMatch(i), params: p, note: typeof i.note === "string" ? i.note : "", outfit: swapOutfitOf(i.outfit, i.outfitWords) }))(readSwapSettings(st?.settings)),
        look: readStoredLook(i.look),
        ...(typeof i.samPrompt === "string" ? { samPrompt: i.samPrompt } : {}),
        reuse,
        from: { runId: view.id, take, no },
      }),
      1,
    );
  };

  return {
    settings, qualities, places, her, model, panel, formValues, set, sentView, firstSent,
    /** picture 1's size for Shape's Like picture 1 (undefined = still reading, null = none) */
    first: places[0] ? sizeOf(places[0].url) : null,
    // CS3: each picture at Seedream's price for its size (face, bust, body and the map = 4 pictures sent; PC2: + its outfit)
    price: places.length
      ? sized.reduce((sum, x) => sum + swapSizedUsd([x.size], tries, settings.matches[0], 1 + [her.face, her.bust, her.body].filter(Boolean).length + (outfits[x.place.url] ? 1 : 0)), 0)
      : swapSizedUsd([null], tries, settings.matches[0], 1 + [her.face, her.bust, her.body].filter(Boolean).length),
    outfits,
    tries: places.length * settings.matches.length * Math.max(1, tries),
    blocked, generate, swapAgain, receive, room,
  };
}

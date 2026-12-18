"use client";

// The Carousel engine's bar and press (CB2, 2026-12-01 — the owner: "you just put in the picture you want … then in the
// carousel you select different positions you want"; lib/studio/carouselEngine.ts holds the rules). Its state lives in
// the page under its own engine id (draft.settings["custom:carousel"]: her picture, the positions, her face picked), so
// the other engines' pictures stay as they were. The price: the dry run's per-slide rate (the run route with dryRun —
// nothing run, nothing spent), cached per plan + her; until it answers, $0.028 a slide + the read ≈ $0.004. Generate =
// ONE run of builtin:carousel with the Studio's stamp (POST /api/workflows/builtin:carousel/run) — nothing else spends.
// CB4: the Grid — its grids (four slides each) in the count, its rate from the same dry run ($0.056 at 4K until it
// answers), her bust picture (her “Bust, clothes grey” extra) sent by its id; without it Generate says so.
// CB5b: the positions are the Carousel templates (useCarouselTemplates — the bar's rows, the account's own positions in
// the plan); Generate sends the chosen ones' texts that differ from the code's as the run's `templates` (none → the
// inputs as before); until the account's templates are read, Generate waits.
// CM1 (2026-12-12 — the owner: "we should have freedom to … change the models"): the reader (Prompts with: an
// OpenRouter model that sees pictures and answers a JSON schema), the slides' model + quality and the grid's model +
// quality, picked as Describe & generate picks its models (useMakerPick: one of the table's, else read from its schema).
// The picks live in the page with the rest; the press sends only the ones that differ from the defaults (a default press
// = today's body); every reason a pick cannot go is said in plain words; a picked model's price = its rate × the slides
// (+ its rate × the grids), the dry run's rate for the defaults as before.
// CM1b (2026-12-12, the owner: "the price doesn't automatically update once we change parameters"): the dry run carries
// the picks and the server prices them as the recipe calls them (lib/carousel/makers.ts carouselPricedDefinition), so
// every call's rate is the run's own estimate, quoted on her key; it is asked again a moment after a model, a quality or
// the reader changes (carouselRateKey), a count multiplies at once; until it answers, the picked model's ≈ from the table.
// CB6 (2026-12-14): `sent` = what Generate sends, for the foot's Inputs popup; the remakes' `calls` are gone with them.
// CB7 (2026-12-16 — the owner: "it should just be able to do more at once, and then each one is a separate generation"):
// the place takes up to 20 of her pictures (Pose control's BK1 drop contract: a drop ADDS, one already there stays, a full
// place says so); Generate = one run per picture, each its own try, sent one after the other as Pose control's (a refused
// one stops the rest); the price and the count are the whole press's. "Use in Carousel" still puts that one picture alone.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { CAROUSEL_MAKER, CAROUSEL_READER, CAROUSEL_SLIDE_SIZE, CAROUSEL_GRID_SIZE, GRID_PICTURES, SLIDE_PICTURES, makerRefusedFor } from "@/lib/carousel/makers";
import { makerSpecOf, makerUsd } from "@/lib/describeGenerate/generators";
import { readerUsdOf } from "@/lib/studio/describeEngine";
import type { SwapQuality } from "@/lib/studio/characterSwap";
import { useLlms, useMakerPick, type MakerPick } from "../useMakerPick";
import type { CharacterWithAssets } from "@/lib/characters";
import { planSlides } from "@/lib/carousel/types";
import { GRID_SLIDES } from "@/lib/carousel/grid";
import { checkTemplatesInput } from "@/lib/carousel/templates";
import { templatesInputOf } from "@/lib/studio/carouselTemplates";
import { useCarouselTemplates } from "./useCarouselTemplates";
import { CAROUSEL_ENGINE, CAROUSEL_NAME } from "@/lib/studio/characterSwap";
import {
  CAROUSEL_MAX, CAROUSEL_READ_MODEL, CAROUSEL_SLIDE_MODEL, CAROUSEL_WORDS, DEFAULT_PLAN_STATE, GRID_QUALITY, NO_STYLES, SLIDE_QUALITY, bustOf, carouselBlocked, carouselModelInputs, carouselOfRun,
  callRateOf, carouselPressBodies, carouselPriceLines, carouselPriceOf, carouselRateKey, carouselSentView, withPicture, carouselSettingsOf, carouselSizeOf, carouselStateOf, copyPlanState, faceIdOf, gridRateFromEstimate, gridsOf, modelAt, ownStylesOf, planOf,
  qualityIn, slideRateFromEstimate, stepPlan, togglePlan, withPicks, type CarouselCallPick, type CarouselModelNames, type CarouselPicks, type CarouselPosition, type CarouselState, type FaceAsset,
} from "@/lib/studio/carouselEngine";
import type { StudioDraft, StudioPic } from "@/lib/studio/play";
import { linesTotal } from "@/lib/studio/priceLines";
import { WorkflowsApiError, runWorkflow } from "@/lib/workflows/client";
import { openProviderKeyDialog } from "@/components/shell/KeyMeta";
import { toast } from "@/components/ui/feedback";
import type { StudioTry } from "../useStudioRuns";
import type { ProviderId } from "@/lib/providers";

/** the dry run's per-slide and per-grid rates, per plan + grids + her (this visit) */
const rates = new Map<string, { slide: number | null; grid: number | null } | null>();

/** the Carousel's state in a page, and the page with it changed. Pure. */
export const carouselIn = (d: StudioDraft | null): CarouselState => carouselStateOf(d?.settings[CAROUSEL_ENGINE]);
export const withCarousel = (d: StudioDraft, f: (s: CarouselState) => CarouselState): StudioDraft => ({
  ...d,
  settings: { ...d.settings, [CAROUSEL_ENGINE]: carouselSettingsOf(f(carouselStateOf(d.settings[CAROUSEL_ENGINE]))) },
});
/** a carousel run (its view) back in the bar on the Carousel engine: her picture, the positions, her face, her. Pure. */
export function carouselDraftOf(base: StudioDraft, view: { inputs?: unknown; studio?: unknown }): StudioDraft | null {
  const c = carouselOfRun(view);
  if (!c) return null;
  return { ...withCarousel(base, () => c.state), model: CAROUSEL_ENGINE, characterId: c.characterId ?? base.characterId };
}

/** CM1: one call's model as the bar has it now — the maker, the quality it goes at, its size, its words, why it cannot go */
export type CarouselCallView = {
  pick: MakerPick;
  /** the default's (Nano Banana 2) or the model's own name */
  name: string;
  isDefault: boolean;
  asked: SwapQuality;
  /** the quality it goes at (null = it picks its own size) */
  quality: SwapQuality | null;
  /** the size sent (undefined = being read; null = none at that quality) */
  size: string | null | undefined;
  /** a plain line when it goes at another quality than asked */
  note: string | null;
  /** why it cannot go (null = it can) */
  why: string | null;
  /** ≈ one picture */
  usd: number;
  /** as the run takes it (null = it cannot go) */
  call: CarouselCallPick | null;
};
export function callView(pick: MakerPick, asked: SwapQuality, grid: boolean, dfltSize: string): CarouselCallView {
  const isNano = pick.maker.id === CAROUSEL_MAKER;
  const name = isNano ? CAROUSEL_SLIDE_MODEL : pick.maker.name;
  const row = grid ? CAROUSEL_WORDS.gridRow : CAROUSEL_WORDS.slidesRow;
  const quality = qualityIn(asked, pick.qualities);
  const size = carouselSizeOf(pick.maker, quality, pick.options);
  const why =
    pick.state === "reading" ? CAROUSEL_WORDS.readingModel
      : pick.state === "none" ? CAROUSEL_WORDS.noRefs(name, row)
        : makerRefusedFor(pick.maker, grid ? GRID_PICTURES : SLIDE_PICTURES, name)
          ?? (size === undefined ? CAROUSEL_WORDS.readingSizes : size === null ? CAROUSEL_WORDS.noSize(name, quality ?? asked) : null);
  const note = quality && quality !== asked && pick.maker.size !== "none" ? CAROUSEL_WORDS.otherQuality(name, asked, quality, grid) : null;
  return {
    pick, name, isDefault: isNano && size === dfltSize, asked, quality, size, note, why,
    usd: makerUsd(pick.maker, quality ?? "2K"),
    call: why || typeof size !== "string" ? null : { maker: pick.maker.id, spec: pick.tabled ? null : makerSpecOf(pick.maker), name, size },
  };
}

export function useCarousel({ on, draft, setDraft, character, add, drop, select }: {
  on: boolean;
  draft: StudioDraft | null;
  setDraft: (f: (d: StudioDraft) => StudioDraft) => void;
  character: CharacterWithAssets | null;
  add: (t: StudioTry) => void;
  drop: (id: string) => void;
  select: (key: string) => void;
}) {
  const state = useMemo(() => carouselIn(draft), [draft]);
  const set = useCallback((f: (s: CarouselState) => CarouselState) => setDraft((d) => withCarousel(d, f)), [setDraft]);
  const faces = useMemo((): readonly FaceAsset[] => character?.assets?.face ?? [], [character]);
  const face = faceIdOf(faces, state.face);
  // CB5b: the positions = the templates (a deleted built-in is not sent; the account's own ride in the plan)
  const tpl = useCarouselTemplates();
  const plan = useMemo(() => planOf(state.plan, tpl.defs), [state.plan, tpl.defs]);
  /** the styles' slides; CB4: the grids (four slides each); n = every slide the press makes */
  const styleSlides = plan ? planSlides(plan, ownStylesOf(plan)).length : 0;
  const grids = gridsOf(state.plan, tpl.defs);
  /** the chosen templates' texts that differ from the code's (null = none: the run's inputs as before) */
  const templates = useMemo(() => templatesInputOf(tpl.list, plan, grids), [tpl.list, plan, grids]);
  const templatesWhy = useMemo(() => {
    const c = checkTemplatesInput(templates);
    return "error" in c ? c.error : null;
  }, [templates]);
  const n = styleSlides + grids * GRID_SLIDES;
  const bust = useMemo(() => bustOf(character), [character]);

  // CM1: the models — the reader (both readings), the slides', the grid's
  const picks: CarouselPicks = state.picks ?? {};
  const allLlms = useLlms(on);
  /** the readers it may list: they see pictures and answer a JSON schema (both readings are strict json_schema) */
  const llms = useMemo(() => (allLlms ? allLlms.filter((m) => m.structuredOutputs || m.modelId === CAROUSEL_READER) : null), [allLlms]);
  const readerId = picks.reader ?? CAROUSEL_READER;
  const readerRow = llms?.find((m) => m.modelId === readerId) ?? null;
  const readerDefault = readerId === CAROUSEL_READER;
  const readerName = readerDefault ? CAROUSEL_READ_MODEL : (readerRow?.name ?? readerId.split("/").pop() ?? readerId);
  /** ≈ one reading (null = the default's, as before) */
  const readUsd = readerDefault ? null : readerUsdOf(readerId, readerRow?.pricing ?? null);
  const readerWhy = readerDefault || !llms || readerRow ? null : `${readerName} cannot answer a JSON schema with her picture: pick another in ${CAROUSEL_WORDS.readerRow}`;
  const slidePick = useMakerPick(on, picks.maker ?? CAROUSEL_MAKER);
  const gridPick = useMakerPick(on, picks.gridMaker ?? CAROUSEL_MAKER);
  const slide = callView(slidePick, picks.quality ?? SLIDE_QUALITY, false, CAROUSEL_SLIDE_SIZE);
  const grid = callView(gridPick, picks.gridQuality ?? GRID_QUALITY, true, CAROUSEL_GRID_SIZE);
  /** the models in words (the templates' parts, the foot) */
  const names: CarouselModelNames = { reader: readerName, slides: slide.name, grid: grid.name, slideQuality: slide.quality, gridQuality: grid.quality };
  const models = carouselModelInputs({ reader: { id: readerId, name: readerName }, slide: styleSlides > 0 ? slide.call : null, grid: grids > 0 ? grid.call : null });
  const cid = draft?.characterId ?? null;

  // CM1b: the dry run's rates (free: nothing is run), per her + the models as sent + which calls; the press's inputs as
  // Generate sends them (its models too), so the server prices the picked ones (a failed ask is asked again next time)
  // CB7: every picture's run asks the same models at the same rates: the first one's dry run prices them all
  const photo = state.pictures[0]?.url ?? null;
  const count = state.pictures.length;
  const rateKey = on && photo && (plan || grids) ? carouselRateKey({ characterId: cid, models, slides: styleSlides, grids }) : "";
  const [, bump] = useState(0);
  useEffect(() => {
    if (!rateKey || rates.has(rateKey) || !photo || !cid) return;
    const t = setTimeout(() => {
      rates.set(rateKey, null);
      const inputs = { photo, characterId: cid, plan: plan ?? NO_STYLES, ...(grids ? { grid: grids } : {}), ...(templates ? { templates } : {}), ...models };
      runWorkflow("builtin:carousel", { inputs, characterId: cid, dryRun: true })
        .then((a) => {
          const est = "estimate" in a ? (a.estimate as never) : null;
          rates.set(rateKey, est ? { slide: slideRateFromEstimate(est, styleSlides), grid: gridRateFromEstimate(est, grids) } : null);
          bump((x) => x + 1);
        })
        .catch(() => {
          rates.delete(rateKey);
        });
    }, 300);
    return () => clearTimeout(t);
    // the models, her and which calls are read through rateKey; the plan, counts and templates as they are when it asks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rateKey, photo]);
  const known = rateKey ? rates.get(rateKey) : null;
  // CM1b: each call's rate (the dry run's when it priced that call, else the picked model's ≈, else the list's) × its count
  const slideRate = callRateOf(slide, known?.slide);
  const gridRate = callRateOf(grid, known?.grid);
  const one = carouselPriceOf({
    n: styleSlides, rate: slideRate, grids, gridRate, readUsd,
    ...(slide.isDefault && grid.isDefault && readerDefault ? {} : {
      names: { reader: readerName, slides: slide.isDefault ? null : modelAt(slide.name, slide.quality), grid: grid.isDefault ? null : grid.name, gridQuality: grid.quality ?? "its own size" },
    }),
  });
  /** CB7: the whole press — one carousel per picture. PB1: step by step (Generate's hover), the price their total */
  const lines = carouselPriceLines({
    n: styleSlides, rate: slideRate, grids, gridRate, readUsd, pictures: Math.max(1, count),
    names: { reader: readerName, slides: slide.name, slideQuality: slide.quality ?? undefined, grid: grid.name, gridQuality: grid.quality ?? undefined },
  });
  const price = { ...one, usd: linesTotal(lines) ?? one.usd * Math.max(1, count), tip: CAROUSEL_WORDS.bulkTip(count, one.tip), lines };
  const blocked = carouselBlocked({ characterId: cid, picture: state.pictures[0] ?? null, face, slides: n, grids, bust: bust?.id ?? null })
    ?? (!tpl.loaded ? "Reading your positions' templates" : templatesWhy)
    ?? (styleSlides > 0 ? slide.why : null) ?? (grids > 0 ? grid.why : null) ?? readerWhy;

  // CB7: the place's count, read by a drop before the page draws again (several land one after the other)
  const inPlace = useRef<Set<string>>(new Set());
  useLayoutEffect(() => {
    inPlace.current = new Set(state.pictures.map((p) => p.url));
  }, [state.pictures]);
  /** CB7 (BK1's drop contract): a picture ADDS (after the others); one already there stays where it is; a full place says
   *  so. `room` = how many more it takes (Put N in the bar lands that many). */
  const receive = useCallback((pic: StudioPic): boolean => {
    const have = inPlace.current;
    if (!have.has(pic.url) && have.size >= CAROUSEL_MAX) {
      toast({ kind: "err", title: "Not put in the bar", detail: CAROUSEL_WORDS.full });
      return false;
    }
    have.add(pic.url);
    set((s) => {
      const next = withPicture(s.pictures, pic);
      return next ? { ...s, pictures: next } : s;
    });
    return true;
  }, [set]);
  const room = useCallback(() => ({ left: CAROUSEL_MAX - inPlace.current.size, why: CAROUSEL_WORDS.full }), []);
  /** a picture out of the place */
  const removePicture = (url: string) => set((s) => ({ ...s, pictures: s.pictures.filter((p) => p.url !== url) }));
  const chooseFace = (id: string) => set((s) => ({ ...s, face: id }));
  const toggle = (s: CarouselPosition) => set((x) => ({ ...x, plan: togglePlan(x.plan, s) }));
  const step = (s: CarouselPosition, by: 1 | -1) => set((x) => ({ ...x, plan: stepPlan(x.plan, s, by) }));
  const reset = () => set((x) => ({ ...x, plan: copyPlanState(DEFAULT_PLAN_STATE) }));
  /** CM1: a model or quality picked ("" or the default = back to it) */
  const setPick = (k: keyof CarouselPicks, v: string) => set((x) => withPicks(x, { [k]: v }));
  /** CM1: a position (or the Grid) on from the template manager's "Use this one" */
  const turnOn = (s: CarouselPosition) => set((x) => (positionOn(x, s) ? x : { ...x, plan: togglePlan(x.plan, s) }));

  /** one run on its way, a try of the strip: false = refused (its try goes, and the rest of the press stops there) */
  const send = async ({ ref, body }: ReturnType<typeof carouselPressBodies>[number]): Promise<boolean> => {
    add({ id: body.id, at: Date.now(), model: CAROUSEL_ENGINE, template: null, original: null });
    select(body.id);
    try {
      await runWorkflow(ref, body);
      return true;
    } catch (e) {
      const status = e instanceof WorkflowsApiError ? e.status : 0;
      if (status === 428) openProviderKeyDialog(((e as WorkflowsApiError).missing?.[0] ?? "atlas") as ProviderId);
      const refused = status >= 400 && status < 500;
      if (refused) drop(body.id);
      toast({ kind: "err", title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
      return !refused;
    }
  };
  /** Generate: ONE run of builtin:carousel per picture (CB7), each a try of the strip (refused = its try goes) */
  const generate = async () => {
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    if (!state.pictures.length || !cid || !face || (!plan && !grids)) return;
    const bodies = carouselPressBodies(state.pictures, { characterId: cid, faceAssetId: face, plan, grids, bust: bust?.id ?? null, templates, models }, () => crypto.randomUUID());
    // GN1: never a lock — each run is sent in the background (its try shows at once); another press can follow
    for (const b of bodies) if (!(await send(b))) break;
  };

  /** "Use in Carousel": the engine switched to the Carousel with this picture alone in its place (her and the positions stay) */
  const take = (pic: StudioPic) => {
    setDraft((d) => ({ ...withCarousel(d, (s) => ({ ...s, pictures: [{ url: pic.url, kind: "image", label: pic.label, from: pic.from }] })), model: CAROUSEL_ENGINE }));
    toast({ kind: "ok", title: `In the ${CAROUSEL_NAME}: her picture`, detail: "Choose the positions, then Generate. Nothing is spent until you press it." });
  };

  /** CB6: what Generate sends, for the foot's Inputs popup */
  const faceUrl = faces.find((f) => f.id === face)?.url ?? null;
  const sent = useMemo(
    () => carouselSentView({ photo, face: faceUrl, bust: bust?.url ?? null, slides: styleSlides, grids, names, pictures: count }),
    // names is rebuilt each render: its words are what it holds
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [photo, count, faceUrl, bust?.url, styleSlides, grids, names.reader, names.slides, names.grid, names.slideQuality, names.gridQuality],
  );

  return {
    state, faces, face, plan, n, count, slides: styleSlides, grids, bust, price, blocked, receive, room, removePicture, chooseFace, toggle, step, reset, turnOn, generate, take, tpl,
    llms, readerId, readerName, readUsd, slide, grid, names, setPick, sent,
  };
}
export type CarouselApi = ReturnType<typeof useCarousel>;
/** a position on in the bar's state */
export const positionOn = (x: CarouselState, s: CarouselPosition): boolean =>
  s === "grid" ? x.plan.grid : s in x.plan.on ? x.plan.on[s as keyof typeof x.plan.on] : !!x.plan.own[s]?.on;

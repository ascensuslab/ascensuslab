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

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CharacterWithAssets } from "@/lib/characters";
import { planSlides } from "@/lib/carousel/types";
import { GRID_SLIDES } from "@/lib/carousel/grid";
import { checkTemplatesInput } from "@/lib/carousel/templates";
import { templatesInputOf } from "@/lib/studio/carouselTemplates";
import { useCarouselTemplates } from "./useCarouselTemplates";
import { CAROUSEL_ENGINE, CAROUSEL_NAME } from "@/lib/studio/characterSwap";
import {
  DEFAULT_PLAN_STATE, NO_STYLES, bustOf, carouselBlocked, carouselOfRun, carouselPriceOf, carouselRunBody, carouselSettingsOf, carouselStateOf, copyPlanState,
  faceIdOf, gridRateFromEstimate, gridsOf, ownStylesOf, planOf, slideRateFromEstimate, stepPlan, togglePlan, type CarouselPosition, type CarouselState, type FaceAsset,
} from "@/lib/studio/carouselEngine";
import type { StudioDraft, StudioPic } from "@/lib/studio/play";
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
  const cid = draft?.characterId ?? null;

  // the dry run's rates (free), once per plan + grids + her
  const rateKey = on && (plan || grids) && cid && state.picture ? `${JSON.stringify(plan)}|${grids}|${cid}` : "";
  const [, bump] = useState(0);
  const photo = state.picture?.url ?? null;
  useEffect(() => {
    if (!rateKey || rates.has(rateKey) || !photo || !cid) return;
    const t = setTimeout(() => {
      rates.set(rateKey, null);
      const inputs = { photo, characterId: cid, plan: plan ?? NO_STYLES, ...(grids ? { grid: grids } : {}), ...(templates ? { templates } : {}) };
      runWorkflow("builtin:carousel", { inputs, characterId: cid, dryRun: true })
        .then((a) => {
          const est = "estimate" in a ? (a.estimate as never) : null;
          rates.set(rateKey, est ? { slide: slideRateFromEstimate(est, styleSlides), grid: gridRateFromEstimate(est, grids) } : null);
          bump((x) => x + 1);
        })
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
    // plan is read through rateKey (its JSON)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rateKey, photo, cid, styleSlides, grids]);
  const known = rateKey ? rates.get(rateKey) : null;
  const price = carouselPriceOf({ n: styleSlides, rate: known?.slide, grids, gridRate: known?.grid });
  const blocked = carouselBlocked({ characterId: cid, picture: state.picture, face, slides: n, grids, bust: bust?.id ?? null })
    ?? (!tpl.loaded ? "Reading your positions' templates" : templatesWhy);
  const [sending, setSending] = useState(false);

  /** her picture in the place (a drop replaces it) */
  const setPicture = useCallback((pic: StudioPic | null) => set((s) => ({ ...s, picture: pic ? { url: pic.url, kind: "image", label: pic.label, from: pic.from } : null })), [set]);
  const chooseFace = (id: string) => set((s) => ({ ...s, face: id }));
  const toggle = (s: CarouselPosition) => set((x) => ({ ...x, plan: togglePlan(x.plan, s) }));
  const step = (s: CarouselPosition, by: 1 | -1) => set((x) => ({ ...x, plan: stepPlan(x.plan, s, by) }));
  const reset = () => set((x) => ({ ...x, plan: copyPlanState(DEFAULT_PLAN_STATE) }));

  /** Generate: ONE run of builtin:carousel, a try of the strip (refused = its try goes) */
  const generate = async () => {
    if (sending) return;
    if (blocked) return toast({ kind: "err", title: "Not sent", detail: blocked });
    if (!state.picture || !cid || !face || (!plan && !grids)) return;
    const id = crypto.randomUUID();
    const { ref, body } = carouselRunBody({ picture: state.picture, characterId: cid, faceAssetId: face, plan, grids, bust: bust?.id ?? null, templates }, id);
    add({ id, at: Date.now(), model: CAROUSEL_ENGINE, template: null, original: null });
    select(id);
    setSending(true);
    try {
      await runWorkflow(ref, body);
    } catch (e) {
      const status = e instanceof WorkflowsApiError ? e.status : 0;
      if (status === 428) openProviderKeyDialog(((e as WorkflowsApiError).missing?.[0] ?? "atlas") as ProviderId);
      if (status >= 400 && status < 500) drop(id);
      toast({ kind: "err", title: "Not sent", detail: e instanceof Error ? e.message : String(e) });
    } finally {
      setSending(false);
    }
  };

  /** "Use in Carousel": the engine switched to the Carousel with this picture in its place (her and the positions stay) */
  const take = (pic: StudioPic) => {
    setDraft((d) => ({ ...withCarousel(d, (s) => ({ ...s, picture: { url: pic.url, kind: "image", label: pic.label, from: pic.from } })), model: CAROUSEL_ENGINE }));
    toast({ kind: "ok", title: `In the ${CAROUSEL_NAME}: her picture`, detail: "Choose the positions, then Generate. Nothing is spent until you press it." });
  };

  return { state, faces, face, plan, n, grids, bust, price, blocked, sending, setPicture, chooseFace, toggle, step, reset, generate, take, tpl };
}
export type CarouselApi = ReturnType<typeof useCarousel>;

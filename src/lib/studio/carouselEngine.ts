// The Carousel engine of the Image Studio (CB2, 2026-12-01 — the owner: "It was supposed to be Nanobanana 2.0 dev with my
// specific prompts"; "you just put in the picture you want, and that should already be a generated image of the model …
// if you don't have it, you first do a swap … after the swap, you put that picture in the carousel, and then in the
// carousel you select different positions you want"; "For now, just put those that we had before"). PURE: no React, no
// network — StudioPlay (play/carousel/), the /studio/carousel redirect, Trending's hand-offs, History's Open in Studio
// and scripts/character-swap-golden.mts read it.
//
// Carousel = the Nano Banana carousel (CR1's page, removed by CB1, as an engine): ONE picture of her in the bar, her face
// (her ★ Face asset, or another of her face pictures), the positions — the seven styles in CR1's order and words, each
// on / off with its count (1–6, now ≤ 2), DEFAULT_PLAN on start. One press = ONE run of builtin:carousel { photo,
// characterId, faceAssetId, plan } — the recipe, its prompts (lib/carousel/prompts.ts, the owner's) and its model (Nano
// Banana 2 edit-developer, 1k, 3:4) untouched — stamped as a try of the Image Studio (params.studio, model
// "custom:carousel"). The try shows its slides in plan order ("Pro 2"); Download carousel zips the originals.
// CB1 (the Character swap per slide, kept as one set) was not it: its runs (model "custom:carousel" WITH a swap stamp)
// read as Character swap tries (isCarouselRun says no).
// CB4 (2026-12-02 — the owner: "the Carousel engine's positions are exactly Now, Big, Moment, Pro + Grid"; "keep 1k only
// the 2x2 is 4k"): the positions are her pose's four (now · big · moment · pro, 1k as before) and the Grid (his 2×2
// template, lib/carousel/grid.ts: one 4K picture of four new views, cut into four slides; × 1–3 grids). Angle, Spot and
// Prop are not offered any more (lib/carousel, the MCP and the old runs keep them: an old run's slides still show). The
// default: the four × 2 + one grid = 12 slides. The grid's third picture is her "Bust, clothes grey" extra: without it
// Generate says so. The run: builtin:carousel version 4 with { grid, bust } (no grid → the four inputs as before).
// CB5b (2026-12-02 — the owner: "if we wanted to, we could realistically edit the template and do something else"): the
// positions are the Carousel templates (lib/studio/carouselTemplates.ts — Studio › Templates › Carousels): the built-ins
// in their order (one the account deleted leaves the bar), the account's own after Pro (a pose position each, its key in
// the plan, on / off with its count; PlanState.own), the Grid on its own row. The press sends the chosen templates' texts
// that differ from the code's as the run's `templates` (lib/carousel/templates.ts); none differ → the inputs as before.
// CM1 (2026-12-12 — the owner: "we should have freedom to … change the models: the prompt model and the actual model that
// does the carousels"): the bar picks the reader (both readings), the slides' model + quality and the grid's model +
// quality (CarouselPicks, kept in the page only where they differ from the defaults). The press sends the run's model
// inputs (lib/carousel/makers.ts) ONLY when they differ (carouselModelInputs) — a default press is today's body byte for
// byte; a run read back gives the picks (carouselOfRun) and its models' names (carouselModelsOf) for the try's words.
// CB7 (2026-12-16 — the owner: "it should just be able to do more at once, and then each one is a separate generation …
// it's just allowing us to run more at a time, so there's no special UI for the bulk"): the place takes up to 20 of her
// pictures (Pose control's BK1 cap); one press = one run of builtin:carousel PER picture, each its own try, exactly the
// run one picture makes (carouselPressBodies). Her face, bust, the positions and the models go with every one. The page
// keeps the first picture in today's keys and the rest in `morePictures` (one picture = today's keys only). The bar: her
// pictures on top, her face and bust-up below as before (the owner 10:03Z: "references below, just like before").
// CT1 (2026-12-18 — the owner: "we have the prompt, the method, right? And we assign that prompt a model … with carousels,
// I feel like this is even more important … we have a default model assigned to it. And obviously we should be able to
// change it"; 05:32Z: "change the … carousel engine"): each position has its model — its template's (PositionDef.model,
// lib/studio/carouselTemplates.ts), shown on its row and changeable there for this bar (CarouselPicks.pos, the page's
// `posModels`). The slides' and the grid's pickers left the foot (Prompts stays). The press sends a position whose model
// is not Nano Banana 2 at 1K in the run's `slideModels` (lib/carousel/makers.ts), the Grid's as gridMaker / gridSize as
// before; a default press is today's body. The old page keys maker / quality / gridMaker / gridQuality are read once into
// `pos` (every pose position / the Grid).

import { timesLine, type PriceLine } from "@/lib/studio/priceLines";
import {
  CAROUSEL_READ_USD, CAROUSEL_USD_PER_SLIDE, NOW_MAX, PER_STYLE, isCarouselStyle, isDeclinedReason, planSlides, readPlan, withCount,
  type CarouselPlan, type CarouselStyle,
} from "@/lib/carousel/types";
import { CAROUSEL_GRID_USD, GRID_MAX, GRID_READ_USD, GRID_SLIDES } from "@/lib/carousel/grid";
import { ownKeysOf, ownNameOf, type CarouselTemplatesInput } from "@/lib/carousel/templates";
import { herBustUp } from "@/lib/characterSwap/herBody";
import { CAROUSEL_ENGINE, CAROUSEL_NAME, SWAP_BULK_MAX, SWAP_QUALITIES, swapSize, type SwapQuality } from "@/lib/studio/characterSwap";
import type { StudioPic, StudioValue } from "@/lib/studio/play";
import { CAROUSEL_GRID_SIZE, CAROUSEL_MAKER, CAROUSEL_READER, CAROUSEL_SLIDE_SIZE, POSITION_STEP, slideModelsOf } from "@/lib/carousel/makers";
import { makerNameOf, ratioSize, type Maker } from "@/lib/describeGenerate/generators";
import { imageClassOf } from "@/lib/models/sizeClass";
import { studioHref } from "@/lib/studio/studioHref";
import type { SentView } from "@/lib/studio/sentView";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export const CAROUSEL_WORKFLOW = "builtin:carousel";
/** the models, as the menu's pane names them (lib/workflows/builtins/carousel.ts) */
export const CAROUSEL_READ_MODEL = "Gemini 3.8 Flash";
export const CAROUSEL_SLIDE_MODEL = "Nano Banana 2";

// ── the words (CR1's, carouselView.ts at 375eb55) ──────────────────────────────────────────────────────────────────────
export const STYLE_COPY: Readonly<Record<CarouselStyle, { name: string; meaning: string; phone: string }>> = {
  now: { name: "Now", meaning: "A small change: the same moment, a breath later.", phone: "The same moment, a breath later." },
  big: { name: "Big", meaning: "A clearly visible pose change.", phone: "A clearly visible pose change." },
  moment: { name: "Moment", meaning: "What she naturally does a few seconds later.", phone: "What she does a few seconds later." },
  pro: { name: "Pro", meaning: "The next pose a confident model would strike.", phone: "The next pose a confident model would strike." },
  // SC1: the scene styles — the same shoot, the camera and her place in it move
  angle: { name: "Angle", meaning: "The same moment from another camera angle: from above, low, from the side, closer.", phone: "Another camera angle on the same moment." },
  spot: { name: "Spot", meaning: "She moves to another place in the same room and poses there.", phone: "Another place in the same room." },
  prop: { name: "Prop", meaning: "She uses something from the scene: the foam, a towel, a glass.", phone: "She uses something from the scene." },
};
/** CB4: the positions the engine offers — her pose's four, in CR1's order (Angle · Spot · Prop: not offered; STYLE_COPY
 *  keeps their names for the old runs' slides) */
export const ENGINE_STYLES = ["now", "big", "moment", "pro"] as const satisfies readonly CarouselStyle[];
export type EngineStyle = (typeof ENGINE_STYLES)[number];
/** a position of the bar: one of her pose's four, the Grid, or (CB5b) an account's own position's key */
export type CarouselPosition = EngineStyle | "grid" | (string & {});
export const isEngineStyle = (s: unknown): s is EngineStyle => (ENGINE_STYLES as readonly unknown[]).includes(s);
/** the Grid's words (the owner's 2×2 template) */
export const GRID_COPY = { name: "Grid", meaning: "Four new views of the same place, from one 4K picture.", phone: "Four new views, from one 4K picture." } as const;
/** CT1: a position's model — the picture model its slides go on (its id and own name) and the quality asked */
export type PositionModel = { id: string; name: string; quality: SwapQuality };
/** CT1: the built-ins' model: Nano Banana 2, the slides at 1K, the Grid at 4K (today's) */
const nanoAt = (quality: SwapQuality): PositionModel => ({ id: CAROUSEL_MAKER, name: CAROUSEL_SLIDE_MODEL, quality });
/** CB5b: a row of the bar as the templates give it — a built-in (its key the style, or "grid") or the account's own
 *  (lib/studio/carouselTemplates.ts positionDefsOf); `edited` = the account's copy replaces the built-in; CT1: `model` =
 *  its template's model */
export type PositionDef = { key: string; name: string; meaning: string; phone: string; grid: boolean; own: boolean; edited: boolean; model: PositionModel };
/** the rows before the templates load (and with none of the account's): the four, then the Grid (CB4) */
export const BUILTIN_POSITIONS: readonly PositionDef[] = [
  ...ENGINE_STYLES.map((s) => ({ key: s, ...STYLE_COPY[s], grid: false, own: false, edited: false, model: nanoAt("1K") })),
  { key: "grid", ...GRID_COPY, grid: true, own: false, edited: false, model: nanoAt("4K") },
];
/** CB7: the most pictures one press takes (Pose control's BK1 cap) — one carousel each */
export const CAROUSEL_MAX = SWAP_BULK_MAX;
export const CAROUSEL_WORDS = {
  name: CAROUSEL_NAME,
  /** the Engine menu's row */
  tag: "Her positions from one picture",
  price: `≈ $${CAROUSEL_USD_PER_SLIDE} a slide`,
  /** the menu's pane */
  paneLine: "Put in a picture of her: a Character swap result or one of her pictures.",
  paneHow: "Gemini 3.8 Flash reads the picture once and writes one position per slide; Nano Banana 2 makes each slide: her, the same place and light, in that position. The Grid: Gemini reads it once more and writes four new views; Nano Banana 2 makes them as one 2×2 picture at 4K, cut into four slides. These are the defaults: the bar picks other models.",
  /** the bar */
  picture: "Her picture",
  pictureNote: "a Character swap result or one of hers",
  pictureEmpty: "Drop her picture",
  pictureTip: "Trending, Saved and your tries on the right: drag one in, or press + on it. Several make one carousel each.",
  /** CB7: several pictures in the place ("Her pictures 4 · Bulk · one carousel each") */
  pictures: "Her pictures",
  picturesNote: "one carousel each",
  more: "Drop more",
  moreCount: (n: number) => `${n} of ${CAROUSEL_MAX}`,
  full: `The ${CAROUSEL_NAME} takes at most ${CAROUSEL_MAX} pictures at once. Remove one first.`,
  face: "Her face",
  faceNote: "sent only when her face shows",
  noFace: "She has no face picture yet: add one on her page.",
  positions: "Positions",
  poseGroup: "Her pose",
  poseTip: "The camera and her place stay; she moves",
  /** CB4: the Grid's own row */
  gridGroup: "The grid",
  gridTip: "One 4K picture of four new views of the same place, cut into four slides",
  gridCount: (n: number) => `× ${n}`,
  gridSlides: (n: number) => `${n} × 4 slides`,
  /** the Grid's row when she has no bust picture */
  noBust: "Needs her Bust-up picture (06)",
  /** CB5b: the Positions header's door to the templates, and an edited built-in's mark (CM1: "Edit", the manager) */
  templates: "Edit",
  templatesTip: "The positions' templates: what the prompt model is asked and the picture prompts. Edit one, show or hide it, or make a new position.",
  edited: (name: string) => `${name}: your edited copy of the template`,
  own: (name: string) => `${name}: your own position`,
  reset: "Default · 4 × 2 + Grid",
  fewer: "One fewer",
  oneMore: "One more",
  count: (n: number) => (n === 1 ? "1 slide" : `${n} slides`),
  /** CB7: the foot's count for several pictures ("4 carousels · 48 slides"); one = the slides as before */
  bulkCount: (pictures: number, n: number) => (pictures > 1 ? `${pictures} carousels · ${n * pictures} slides` : n === 1 ? "1 slide" : `${n} slides`),
  /** CB7: the price's words for several ("4 carousels, each: …") */
  bulkTip: (pictures: number, tip: string) => (pictures > 1 ? `${pictures} carousels, one run each; each: ${tip}` : tip),
  /** CB7: the Positions header with several pictures ("12 slides each") */
  countEach: (n: number, pictures: number) => `${n === 1 ? "1 slide" : `${n} slides`}${pictures > 1 ? " each" : ""}`,
  /** blocked (Generate's title, the foot's line) */
  noCharacter: "Pick her first",
  noPicture: "Put her picture in first",
  noFaceBlock: "She has no face picture: add one on her page",
  noStyle: "Pick at least one position",
  noBustBlock: "The Grid needs her Bust-up picture (06): add it on her page, or turn the Grid off",
  /** CM1: a picked model is named after the rate ("× $0.042 (Nano Banana 2 Dev · 2K)"); the defaults' words as before */
  breakdown: (n: number, rate: string, m?: { read?: string; reader?: string; slides?: string | null }) =>
    `${n} ${n === 1 ? "slide" : "slides"} × ${rate}${m?.slides ? ` (${m.slides})` : ""} on your Atlas key, plus the read ≈ ${m?.read ?? `$${CAROUSEL_READ_USD}`} (${m?.reader ?? CAROUSEL_READ_MODEL})`,
  /** CB4: the grids' part of the price's words */
  gridBreakdown: (n: number, rate: string, m?: { read?: string; quality?: string; grid?: string | null }) =>
    `${n} ${n === 1 ? "grid" : "grids"} × ${rate}${m?.grid ? ` (${m.grid})` : ""} at ${m?.quality ?? "4K"} (four slides each), plus its read ≈ ${m?.read ?? `$${GRID_READ_USD}`}`,
  /** CM1: the models' rows (Describe & generate's pickers) and why a pick cannot go */
  readerRow: "Prompts",
  slidesRow: "Slides",
  gridRow: "Grid",
  qualityRow: "Quality",
  sizeRow: "Size",
  /** the Settings row's words: each call's quality ("Slides 1K · Grid 4K"); a model that picks its own size: "auto" */
  settingsLine: (slides: string, grid: string | null) => `Slides ${slides}${grid ? ` · Grid ${grid}` : ""} · 3:4`,
  ownSize: (name: string) => `${name} picks its own size`,
  readingModel: "Reading the model…",
  readingSizes: "Reading the sizes…",
  noRefs: (name: string, row: string) => `${name} takes no reference pictures: pick another in ${row}`,
  noSize: (name: string, q: string) => `${name} has no ${q} size in 3:4: pick another quality or model`,
  /** a quality the model does not have: the nearest it has, said in plain view (never a silent block) */
  otherQuality: (name: string, asked: string, got: string, grid: boolean) => `${name} has no ${asked}: the ${grid ? "grid goes" : "slides go"} at ${got}`,
  /** CT1: a row's model changed in this bar (its template keeps its own) */
  changedModel: (name: string, template: string) => `${name} for this carousel · its template's model is ${template}`,
  positionModel: (position: string) => `${position}'s model`,
  /** the empty Output */
  emptyOut: "Pick her, put her picture in the bar, choose the positions, then Generate.",
} as const;

// ── the positions (the plan) ─────────────────────────────────────────────────────────────────────────────────────────
/** which of her pose's four are on, each one's count (kept while it is off); CB4: the Grid on / off and its grids (1–3);
 *  CB5b: the account's own positions, by key (on / off, count; none = off, 2) */
export type PlanState = { on: Record<EngineStyle, boolean>; counts: Record<EngineStyle, number>; grid: boolean; grids: number; own: Record<string, { on: boolean; n: number }> };
/** CB4's default: now · big · moment · pro × 2 + one grid (4 slides) = 12 slides */
export const DEFAULT_PLAN_STATE: PlanState = {
  on: { now: true, big: true, moment: true, pro: true },
  counts: { now: 2, big: 2, moment: 2, pro: 2 },
  grid: true,
  grids: 1,
  own: {},
};
export const capOf = (s: CarouselPosition): number => (s === "grid" ? GRID_MAX : s === "now" ? NOW_MAX : PER_STYLE.max);
const clamp = (s: CarouselPosition, n: number): number => Math.min(capOf(s), Math.max(PER_STYLE.min, Math.round(Number.isFinite(n) ? n : PER_STYLE.min)));
const copyOwn = (o: PlanState["own"] | undefined): PlanState["own"] => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, { ...v }]));
export const copyPlanState = (p: PlanState): PlanState => ({ on: { ...p.on }, counts: { ...p.counts }, grid: p.grid, grids: p.grids, own: copyOwn(p.own) });
/** an own position's state (none yet = off, 2) */
const ownOf = (p: PlanState, k: string) => p.own?.[k] ?? { on: false, n: 2 };
export const togglePlan = (p: PlanState, s: CarouselPosition): PlanState =>
  s === "grid" ? { ...copyPlanState(p), grid: !p.grid }
    : isEngineStyle(s) ? { ...copyPlanState(p), on: { ...p.on, [s]: !p.on[s] } }
      : { ...copyPlanState(p), own: { ...copyOwn(p.own), [s]: { on: !ownOf(p, s).on, n: ownOf(p, s).n } } };
/** − / + (− fades at 1, + at the cap: a press there changes nothing) */
export const stepPlan = (p: PlanState, s: CarouselPosition, by: 1 | -1): PlanState =>
  s === "grid" ? { ...copyPlanState(p), grids: clamp("grid", p.grids + by) }
    : isEngineStyle(s) ? { ...copyPlanState(p), counts: { ...p.counts, [s]: clamp(s, p.counts[s] + by) } }
      : { ...copyPlanState(p), own: { ...copyOwn(p.own), [s]: { on: ownOf(p, s).on, n: clamp(s, ownOf(p, s).n + by) } } };
/** the plan the run takes (types.ts's shape: the styles on in the canonical order, perStyle 2, a count only where a style
 *  differs — withCount's rule); null = every style off (the Grid alone). CB5b: `defs` = the bar's rows (the templates):
 *  a built-in the account deleted is not sent; its own positions on follow, each with its count (2 = none written) */
export function planOf(p: PlanState, defs: readonly PositionDef[] = BUILTIN_POSITIONS): CarouselPlan | null {
  const shown = new Set(defs.map((d) => d.key));
  const own = defs.filter((d) => d.own && ownOf(p, d.key).on).map((d) => d.key);
  const styles: CarouselStyle[] = [...ENGINE_STYLES.filter((s) => p.on[s] && shown.has(s)), ...(own as CarouselStyle[])];
  if (!styles.length) return null;
  let plan: CarouselPlan = { styles, perStyle: 2 };
  for (const s of styles) if (isEngineStyle(s)) plan = withCount(plan, s, p.counts[s]);
  const ownCounts = Object.fromEntries(own.map((k) => [k, clamp(k, ownOf(p, k).n)] as const).filter(([, n]) => n !== plan.perStyle));
  return Object.keys(ownCounts).length ? { ...plan, counts: { ...plan.counts, ...ownCounts } } : plan;
}
/** the own positions' keys in a plan (a style the run does not know as a built-in) */
export const ownStylesOf = (plan: CarouselPlan | null): string[] => (plan ? plan.styles.filter((s) => !isCarouselStyle(s)) : []);
/** the grids the run takes: 0 when the Grid is off (CB5b: or deleted from the templates) */
export const gridsOf = (p: PlanState, defs: readonly PositionDef[] = BUILTIN_POSITIONS): number => (p.grid && defs.some((d) => d.grid) ? clamp("grid", p.grids) : 0);
/** a grid count from a run's inputs or the page (0–3; anything else 0). Pure. */
export const gridCountOf = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(GRID_MAX, Math.floor(v))) : 0);
/** the plan a press with no style sends (the Grid alone): the run's `when` skips the slides' four steps */
export const NO_STYLES = { styles: [] as CarouselStyle[], perStyle: 2 };
/** a run's plan and grids back into the positions — what is off keeps the default count; `none` = a run of the Grid
 *  alone (every style off); the scene styles of an older run are not offered (left out) */
export function planStateOf(plan: CarouselPlan | null, grids = 0, none = false): PlanState {
  const out = copyPlanState(DEFAULT_PLAN_STATE);
  out.grid = grids > 0;
  if (grids > 0) out.grids = clamp("grid", grids);
  if (none) for (const s of ENGINE_STYLES) out.on[s] = false;
  if (!plan) return out;
  for (const s of ENGINE_STYLES) out.on[s] = plan.styles.includes(s);
  for (const s of plan.styles) if (isEngineStyle(s)) out.counts[s] = clamp(s, plan.counts?.[s] ?? plan.perStyle);
  // CB5b: the account's own positions it pressed
  for (const s of ownStylesOf(plan)) out.own[s] = { on: true, n: clamp(s, plan.counts?.[s as CarouselStyle] ?? plan.perStyle) };
  return out;
}
/** the own positions that are on (an off one's count is kept, but it is no change from the default; with `defs`, one
 *  whose template is gone is none either) */
const ownOn = (o: PlanState["own"] | undefined, defs?: readonly PositionDef[]) =>
  Object.fromEntries(Object.entries(o ?? {}).filter(([k, v]) => v.on && (!defs || defs.some((d) => d.own && d.key === k))));
export const isDefaultPlan = (p: PlanState, defs?: readonly PositionDef[]): boolean => JSON.stringify({ ...p, own: ownOn(p.own, defs) }) === JSON.stringify(DEFAULT_PLAN_STATE);
/** the slides a press makes: the styles' + four per grid */
export const slideCountOf = (p: PlanState, defs: readonly PositionDef[] = BUILTIN_POSITIONS): number => {
  const plan = planOf(p, defs);
  return (plan ? planSlides(plan, ownStylesOf(plan)).length : 0) + gridsOf(p, defs) * GRID_SLIDES;
};
export type PositionView = {
  style: CarouselPosition; name: string; meaning: string; phone: string; on: boolean; n: number; canDec: boolean; canInc: boolean;
  /** the Grid's row */
  grid: boolean;
  /** CB5b: the account's own position · the account's edited copy of a built-in */
  own: boolean;
  edited: boolean;
  /** the stepper's value: "2" (a style's slides), "× 1" (grids) */
  count: string;
  /** the Grid without her bust picture: the row's words in place of its line */
  need: string | null;
  /** CT1: its template's model */
  model: PositionModel;
};
/** the rows: her pose's four in CR1's order, then the Grid. `bust` = she has her bust picture (the Grid's third;
 *  the Grid on without it → its `need`). CB5b: the rows are the templates' (`defs`: the built-ins the account keeps, by
 *  their names — an edited one marked —, its own positions after them), the Grid's last. */
export function positionsOf(p: PlanState, bust = true, defs: readonly PositionDef[] = BUILTIN_POSITIONS): PositionView[] {
  const row = (d: PositionDef): PositionView => {
    const base = { style: d.key, name: d.name, meaning: d.meaning, phone: d.phone, own: d.own, edited: d.edited, model: d.model ?? nanoAt(d.grid ? "4K" : "1K") };
    if (d.grid) {
      return { ...base, on: p.grid, n: p.grids, canDec: p.grids > 1, canInc: p.grids < GRID_MAX, grid: true, count: CAROUSEL_WORDS.gridCount(p.grids), need: bust || !p.grid ? null : CAROUSEL_WORDS.noBust };
    }
    const st = isEngineStyle(d.key) ? { on: p.on[d.key], n: p.counts[d.key] } : ownOf(p, d.key);
    return { ...base, on: st.on, n: st.n, canDec: st.n > PER_STYLE.min, canInc: st.n < capOf(d.key), grid: false, count: String(st.n), need: null };
  };
  return [...defs.filter((d) => !d.grid).map(row), ...defs.filter((d) => d.grid).map(row)];
}
/** her bust picture (the Grid's third): NG1 (2026-12-15, no default shows her grey bikini pair) her bust-up, slot 06
 *  (herBustUp), no longer her “Bust, clothes grey” extra; null = none */
export const bustOf = (c: Parameters<typeof herBustUp>[0]): { id: string; url: string } | null => herBustUp(c);
/** a slide's name: "Pro 2" */
export const slideTag = (style: string, n: number): string => `${isCarouselStyle(style) ? STYLE_COPY[style].name : style} ${n}`;
/** a grid's slide: "Grid 1 · 2/4" */
export const gridSlideTag = (grid: number, panel: number): string => `${GRID_COPY.name} ${grid} · ${panel}/${GRID_SLIDES}`;

// ── the engine's state in the page (draft.settings["custom:carousel"] — values only, so the stored page keeps them) ──
export type CarouselState = {
  /** CB7: her pictures (on our storage), in order, at most CAROUSEL_MAX — one carousel each; [] = none yet */
  pictures: readonly StudioPic[];
  plan: PlanState;
  /** her face picked (an ASSET id); null = her ★ default */
  face: string | null;
  /** CM1: the models picked where they differ from the defaults (absent = every default) */
  picks?: CarouselPicks;
};
export const emptyCarousel = (): CarouselState => ({ pictures: [], plan: copyPlanState(DEFAULT_PLAN_STATE), face: null });
const httpUrl = (u: string): boolean => /^https?:\/\//.test(u);
/** CB7: the pictures after the first, as the page keeps them (`morePictures`: a JSON list of { url, label, from }) */
function morePicturesOf(v: StudioValue | undefined): StudioPic[] {
  if (typeof v !== "string" || !v) return [];
  try {
    const a: unknown = JSON.parse(v);
    if (!Array.isArray(a)) return [];
    return a.flatMap((x): StudioPic[] => (isObj(x) && httpUrl(str(x.url)) ? [{ url: str(x.url), kind: "image", label: str(x.label), from: str(x.from) }] : []));
  } catch {
    return [];
  }
}
/** CB7: a picture added to the place — after the others; one already there stays where it is; null = full. Pure. */
export function withPicture(list: readonly StudioPic[], pic: StudioPic): StudioPic[] | null {
  if (list.some((p) => p.url === pic.url)) return [...list];
  if (list.length >= CAROUSEL_MAX) return null;
  return [...list, { url: pic.url, kind: "image", label: pic.label, from: pic.from }];
}
/** the page's stored values → the state (unknown keys ignored, counts clamped). Pure. */
export function carouselStateOf(v: Record<string, StudioValue> | undefined | null): CarouselState {
  const o = v ?? {};
  const url = str(o.picture);
  const first: StudioPic | null = httpUrl(url) ? { url, kind: "image", label: str(o.pictureLabel), from: str(o.pictureFrom) } : null;
  const pictures: StudioPic[] = [];
  for (const p of first ? [first, ...morePicturesOf(o.morePictures)] : []) if (pictures.length < CAROUSEL_MAX && !pictures.some((x) => x.url === p.url)) pictures.push(p);
  const plan = copyPlanState(DEFAULT_PLAN_STATE);
  if (typeof o.styles === "string") {
    const on = new Set(o.styles.split(",").map((x) => x.trim()));
    for (const s of ENGINE_STYLES) plan.on[s] = on.has(s);
  }
  for (const s of ENGINE_STYLES) if (typeof o[s] === "number") plan.counts[s] = clamp(s, o[s] as number);
  // CB4: a page kept before the Grid has none of its keys → the default (on, one grid)
  if (typeof o.grid === "boolean") plan.grid = o.grid;
  if (typeof o.grids === "number") plan.grids = clamp("grid", o.grids);
  // CB5b: the own positions, "pool:1:2,beach:0:3" (key : on : count)
  if (typeof o.own === "string") {
    for (const part of o.own.split(",")) {
      const [k, on, n] = part.split(":");
      if (k && /^[a-z][a-z0-9]{0,23}$/.test(k) && !isCarouselStyle(k) && k !== "grid") plan.own[k] = { on: on === "1", n: clamp(k, Number(n)) };
    }
  }
  // CT1: each position's model (`posModels`, JSON); a page of the old bar: its one slides model for every pose position
  let pos: unknown = null;
  if (typeof o.posModels === "string" && o.posModels) {
    try {
      pos = JSON.parse(o.posModels);
    } catch {
      pos = null;
    }
  } else pos = legacyPositionPicks(o, [...ENGINE_STYLES, ...Object.keys(plan.own)]);
  const picks = picksOf({ reader: o.reader, pos });
  return {
    pictures,
    plan,
    face: str(o.face) || null,
    ...(picks ? { picks } : {}),
  };
}
/** the state → the page's stored values. Pure. */
export function carouselSettingsOf(s: CarouselState): Record<string, StudioValue> {
  const out: Record<string, StudioValue> = { styles: ENGINE_STYLES.filter((x) => s.plan.on[x]).join(",") };
  for (const x of ENGINE_STYLES) out[x] = s.plan.counts[x];
  out.grid = s.plan.grid;
  out.grids = s.plan.grids;
  const own = Object.entries(s.plan.own ?? {}).map(([k, v]) => `${k}:${v.on ? 1 : 0}:${v.n}`);
  if (own.length) out.own = own.join(",");
  const [first, ...more] = s.pictures;
  if (first) Object.assign(out, { picture: first.url, pictureLabel: first.label, pictureFrom: first.from });
  // CB7: the rest (one picture = today's keys only)
  if (first && more.length) out.morePictures = JSON.stringify(more.slice(0, CAROUSEL_MAX - 1).map((p) => ({ url: p.url, label: p.label, from: p.from })));
  if (s.face) out.face = s.face;
  // CM1: only the picks that differ from the defaults (a default page keeps today's keys); CT1: each position's model
  const picks = picksOf(s.picks);
  if (picks?.reader) out.reader = picks.reader;
  if (picks?.pos) out.posModels = JSON.stringify(picks.pos);
  return out;
}

// ── CM1: the models (the reader, the slides', the grid's) ────────────────────────────────────────────────────────────
/** the models picked in the bar, each only where it differs from the default: the reader (Gemini 3.8 Flash); CT1: a
 *  position's model for this bar (`pos`, by its key — "grid" the Grid's), over its template's */
export type CarouselPicks = { reader?: string; pos?: Record<string, PositionModel> };
export const SLIDE_QUALITY: SwapQuality = "1K";
export const GRID_QUALITY: SwapQuality = "4K";
const MODEL_ID_RE = /^[\w.-]+\/[\w.:/-]+$/;
const modelId = (v: unknown, dflt: string): string | undefined => (typeof v === "string" && v.trim() !== dflt && MODEL_ID_RE.test(v.trim()) ? v.trim() : undefined);
const qualityOf = (v: unknown, dflt: SwapQuality): SwapQuality | undefined => ((SWAP_QUALITIES as readonly unknown[]).includes(v) && v !== dflt ? (v as SwapQuality) : undefined);
const POS_KEY_RE = /^[a-z][a-z0-9]{0,23}$/;
/** CT1: the most positions a bar keeps a model for (the four, an account's twelve, the Grid, room) */
const POS_MAX = 24;
/** CT1: one position's model as kept (an id of a model, its name, a quality); null = not one. Pure. */
export function positionModelOf(v: unknown): PositionModel | null {
  if (!isObj(v)) return null;
  const id = str(v.id).trim();
  if (!id || id.length > 160 || !MODEL_ID_RE.test(id)) return null;
  const quality = (SWAP_QUALITIES as readonly unknown[]).includes(v.quality) ? (v.quality as SwapQuality) : SLIDE_QUALITY;
  return { id, name: str(v.name).trim().slice(0, 120) || (id === CAROUSEL_MAKER ? CAROUSEL_SLIDE_MODEL : makerNameOf(id)), quality };
}
/** the picks kept: a reader that is not the default; CT1: each position's model (a key, a model); null = none. Pure. */
export function picksOf(v: { reader?: unknown; pos?: unknown } | null | undefined): CarouselPicks | null {
  const out: CarouselPicks = {};
  const reader = modelId(v?.reader, CAROUSEL_READER);
  if (reader) out.reader = reader;
  if (isObj(v?.pos)) {
    const pos: Record<string, PositionModel> = {};
    for (const [k, x] of Object.entries(v.pos)) {
      if (Object.keys(pos).length >= POS_MAX) break;
      const m = POS_KEY_RE.test(k) ? positionModelOf(x) : null;
      if (m) pos[k] = m;
    }
    if (Object.keys(pos).length) out.pos = pos;
  }
  return Object.keys(out).length ? out : null;
}
/** CT1: the old bar's picks (CM1's page keys / a run's inputs: one model for every slide, one for the grid) as each
 *  position's — `keys` = the pose positions they cover; none set = {}. Pure. */
export function legacyPositionPicks(v: { maker?: unknown; makerName?: unknown; quality?: unknown; gridMaker?: unknown; gridMakerName?: unknown; gridQuality?: unknown }, keys: readonly string[]): Record<string, PositionModel> {
  const out: Record<string, PositionModel> = {};
  const one = (id: unknown, name: unknown, q: unknown, dflt: SwapQuality): PositionModel | null => {
    const maker = modelId(id, CAROUSEL_MAKER);
    const quality = qualityOf(q, dflt);
    if (!maker && !quality) return null;
    return positionModelOf({ id: maker ?? CAROUSEL_MAKER, name: maker ? str(name) : CAROUSEL_SLIDE_MODEL, quality: quality ?? dflt });
  };
  const slide = one(v.maker, v.makerName, v.quality, SLIDE_QUALITY);
  if (slide) for (const k of keys) if (POS_KEY_RE.test(k) && k !== "grid") out[k] = { ...slide };
  const grid = one(v.gridMaker, v.gridMakerName, v.gridQuality, GRID_QUALITY);
  if (grid) out.grid = grid;
  return out;
}
/** the reader picked ("" or the default = back to it), as the state keeps it. Pure. */
export function withPicks(s: CarouselState, change: { reader?: string }): CarouselState {
  const picks = picksOf({ ...s.picks, ...change });
  const { picks: _old, ...rest } = s;
  void _old;
  return picks ? { ...rest, picks } : rest;
}
/** CT1: a position's model for this bar (null, or its template's own = back to its template's). Pure. */
export function withPositionModel(s: CarouselState, key: string, m: PositionModel | null, template: PositionModel): CarouselState {
  const pos = { ...(s.picks?.pos ?? {}) };
  if (!m || (m.id === template.id && m.quality === template.quality)) delete pos[key];
  else pos[key] = m;
  return withPicksPos(s, pos);
}
/** CT1: every position back to its template's model */
export const withTemplateModels = (s: CarouselState): CarouselState => withPicksPos(s, {});
function withPicksPos(s: CarouselState, pos: Record<string, PositionModel>): CarouselState {
  const picks = picksOf({ reader: s.picks?.reader, pos });
  const { picks: _old, ...rest } = s;
  void _old;
  return picks ? { ...rest, picks } : rest;
}
/** CT1: the model a row goes on — picked in this bar, else its template's. Pure. */
export const modelOfRow = (row: { style: string; model: PositionModel }, picks: CarouselPicks | undefined): PositionModel => picks?.pos?.[row.style] ?? row.model;
/** the quality a call goes at: the one asked when the model has it, else the nearest it has (below, else above); null =
 *  it picks its own size (no qualities). Pure. */
export function qualityIn(asked: SwapQuality, offered: readonly SwapQuality[]): SwapQuality | null {
  if (!offered.length) return null;
  if (offered.includes(asked)) return asked;
  const at = SWAP_QUALITIES.indexOf(asked);
  const below = [...offered].filter((q) => SWAP_QUALITIES.indexOf(q) < at).sort((a, b) => SWAP_QUALITIES.indexOf(b) - SWAP_QUALITIES.indexOf(a))[0];
  return below ?? [...offered].sort((a, b) => SWAP_QUALITIES.indexOf(a) - SWAP_QUALITIES.indexOf(b))[0];
}
/** a call's size at a quality, 3:4, as makerFields reads it: "3:4@2k" (ratio models), "W*H" (wh models: of its sizes),
 *  "auto" (it picks its own); undefined = its sizes are being read; null = it has none at that quality in 3:4. Pure. */
export function carouselSizeOf(m: Pick<Maker, "size" | "ratios" | "resolutions">, quality: SwapQuality | null, options: readonly { value: string | number; label: string }[] | null): string | null | undefined {
  if (m.size === "none") return "auto";
  if (!quality) return null;
  if (m.size === "ratio") return ratioSize(m as Maker, { quality, shape: "3:4" }, null);
  if (!options) return undefined;
  return swapSize(options, { quality, shape: "3:4" });
}
/** a size's quality ("3:4@2k" → 2K, "1728*2304" → its class); null = "auto" (the model's own). Pure. */
export function qualityOfSize(size: unknown): SwapQuality | null {
  const v = typeof size === "string" ? size.trim() : "";
  const tier = /@([124]k)$/i.exec(v);
  if (tier) return tier[1].toUpperCase() as SwapQuality;
  const wh = /^(\d+)\s*[*x×]\s*(\d+)$/i.exec(v);
  if (wh) {
    const q = imageClassOf(Number(wh[1]), Number(wh[2]));
    return (SWAP_QUALITIES as readonly string[]).includes(q as string) ? (q as SwapQuality) : null;
  }
  return null;
}
/** one call's model as the press resolved it */
export type CarouselCallPick = { maker: string; spec?: string | null; name: string; size: string };
/** the run's model inputs (lib/workflows/builtins/carousel.ts CM1), each ONLY where it differs from the default: the
 *  reader (+ its name); the slides' maker (+ spec when it is not one of MAKERS, + name, + size), or the size alone when
 *  Nano Banana 2 goes at another quality; the grid's the same. CT1: `positions` = each pose position's model, by key —
 *  one that is not Nano Banana 2 at 1K goes in `slideModels` ({ maker, makerSpec?, makerName, size }). {} = a default
 *  press (today's body). Pure. */
export function carouselModelInputs(m: {
  reader?: { id: string; name: string } | null; slide?: CarouselCallPick | null; grid?: CarouselCallPick | null; positions?: Record<string, CarouselCallPick> | null;
}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (m.reader && m.reader.id && m.reader.id !== CAROUSEL_READER) Object.assign(out, { reader: m.reader.id, readerName: m.reader.name });
  const call = (c: CarouselCallPick | null | undefined, dflt: string, k: { maker: string; spec: string; name: string; size: string }) => {
    if (!c) return;
    if (c.maker && c.maker !== CAROUSEL_MAKER) {
      out[k.maker] = c.maker;
      if (c.spec) out[k.spec] = c.spec;
      out[k.name] = c.name;
      out[k.size] = c.size;
    } else if (c.size && c.size !== dflt) out[k.size] = c.size;
  };
  call(m.slide, CAROUSEL_SLIDE_SIZE, { maker: "maker", spec: "makerSpec", name: "makerName", size: "size" });
  call(m.grid, CAROUSEL_GRID_SIZE, { maker: "gridMaker", spec: "gridMakerSpec", name: "gridMakerName", size: "gridSize" });
  const own: Record<string, { maker: string; makerSpec?: string; makerName: string; size: string }> = {};
  for (const [k, c] of Object.entries(m.positions ?? {})) {
    if (!c || (c.maker === CAROUSEL_MAKER && c.size === CAROUSEL_SLIDE_SIZE)) continue;
    own[k] = { maker: c.maker, ...(c.spec ? { makerSpec: c.spec } : {}), makerName: c.name, size: c.size };
  }
  if (Object.keys(own).length) out.slideModels = own;
  return out;
}
/** the models a run used, in words (its inputs; absent = the defaults): the try's lines, the steps, the lightbox */
export type CarouselModelNames = {
  reader: string; slides: string; grid: string;
  /** "1K" … ; null = the model picked its own size (CT1: or the positions went at several) */
  slideQuality: SwapQuality | null; gridQuality: SwapQuality | null;
  /** CT1: a position on its own model, by key: "Nano Banana 3 · 2K" (the run's `slideModels`); absent = none */
  positions?: Record<string, string>;
};
export const DEFAULT_MODEL_NAMES: CarouselModelNames = { reader: CAROUSEL_READ_MODEL, slides: CAROUSEL_SLIDE_MODEL, grid: CAROUSEL_SLIDE_MODEL, slideQuality: SLIDE_QUALITY, gridQuality: GRID_QUALITY };
/** a run's inputs → its models' names (readerName / makerName / gridMakerName as the Studio sent them, else from the
 *  ids, else the defaults') and qualities. Pure. */
export function carouselModelsOf(inputs: unknown): CarouselModelNames {
  const i = isObj(inputs) ? inputs : {};
  const reader = str(i.reader).trim();
  const maker = str(i.maker).trim();
  const gridMaker = str(i.gridMaker).trim();
  const named = (id: string, name: unknown, dflt: string, isDefault: boolean) => (isDefault ? dflt : str(name).trim().slice(0, 120) || makerNameOf(id));
  const base = {
    reader: !reader || reader === CAROUSEL_READER ? CAROUSEL_READ_MODEL : str(i.readerName).trim().slice(0, 120) || (reader.split("/").pop() ?? reader),
    slides: named(maker, i.makerName, CAROUSEL_SLIDE_MODEL, !maker || maker === CAROUSEL_MAKER),
    grid: named(gridMaker, i.gridMakerName, CAROUSEL_SLIDE_MODEL, !gridMaker || gridMaker === CAROUSEL_MAKER),
    slideQuality: i.size === undefined || i.size === "" ? SLIDE_QUALITY : qualityOfSize(i.size),
    gridQuality: i.gridSize === undefined || i.gridSize === "" ? GRID_QUALITY : qualityOfSize(i.gridSize),
  };
  // CT1: the positions on their own model — the slides' words name every model the run's positions went on
  const own = slideModelsOf(i.slideModels);
  const keys = Object.keys(own);
  if (!keys.length) return base;
  const positions = Object.fromEntries(keys.map((k) => {
    const m = own[k];
    return [k, modelAt(named(m.maker, m.makerName, CAROUSEL_SLIDE_MODEL, m.maker === CAROUSEL_MAKER), m.size ? qualityOfSize(m.size) : SLIDE_QUALITY)];
  }));
  const styles = isObj(i.plan) && Array.isArray(i.plan.styles) ? i.plan.styles.filter((x): x is string => typeof x === "string") : keys;
  // every position the run made, by key (the rest on the run's slides model)
  const every = Object.fromEntries([...styles, ...keys].map((k) => [k, positions[k] ?? modelAt(base.slides, base.slideQuality)]));
  const all = [...new Set(styles.map((k) => every[k]))];
  return { ...base, slides: all.length ? all.join(", ") : base.slides, slideQuality: all.length ? null : base.slideQuality, positions: every };
}
/** "Nano Banana 2 · 1K" (a model with its own size: the name alone) */
export const modelAt = (name: string, q: SwapQuality | null): string => (q ? `${name} · ${q}` : name);

/** CB6: what one Generate sends, for the foot's Inputs popup (lib/studio/sentView's shape): her picture (img1) and her
 *  face (img2) with every slide, her grey bust (img3) with every grid; no prompt of the bar's — the reader writes each
 *  slide's prompt from its position's template during the run; the models and qualities as the settings. Pure. */
export function carouselSentView(o: {
  photo: string | null; face: string | null; bust: string | null; slides: number; grids: number; names: CarouselModelNames; pictures?: number;
  /** CT1: the slides by model ("6 × Nano Banana 2 · 1K"); absent = all on names.slides */
  groups?: readonly { n: number; model: string }[];
}): SentView {
  const m = o.names;
  // CB7: several pictures = a run each; the popup shows the first one's (the others' differ only in her picture)
  const many = (o.pictures ?? 1) > 1;
  const refs: SentView["refs"] = [
    ...(o.photo ? [{ tag: "img1", url: o.photo, kind: "image" as const, label: many ? `Her picture · 1 of ${o.pictures}, one carousel each` : "Her picture" }] : []),
    ...(o.face ? [{ tag: "img2", url: o.face, kind: "image" as const, label: "Her face" }] : []),
    ...(o.grids > 0 && o.bust ? [{ tag: "img3", url: o.bust, kind: "image" as const, label: "Her bust · the Grid only" }] : []),
  ];
  const settings: SentView["settings"] = [
    { label: CAROUSEL_WORDS.readerRow, value: m.reader },
    ...(o.slides > 0 ? [{ label: "Slides", value: `${o.groups?.length ? o.groups.map((g) => `${g.n} × ${g.model}`).join(", ") : `${o.slides} × ${modelAt(m.slides, m.slideQuality)}`} · 3:4` }] : []),
    ...(o.grids > 0 ? [{ label: "Grid", value: `${o.grids} × ${modelAt(m.grid, m.gridQuality)} · 3:4, cut into 4` }] : []),
  ];
  return {
    model: o.grids > 0 && o.slides > 0 && m.grid !== m.slides ? `${m.slides} · ${m.grid}` : o.slides > 0 ? m.slides : m.grid,
    control: null,
    refs,
    prompt: "",
    later: [{ token: "", says: `${m.reader} reads her picture and writes each slide's prompt from its position's template during the run${o.grids > 0 ? "; once more for the Grid's four shots" : ""}` }],
    settings,
    notes: [],
  };
}

// ── her face (CR1's: her face pictures only, ★ first) ─────────────────────────────────────────────────────────────────
export type FaceAsset = { id: string; url: string; is_default: boolean; name?: string | null; label?: string | null; sort?: number; created_at?: string };
export type FaceThumb = { id: string; url: string; star: boolean; on: boolean; title: string };
/** the face that goes: the chosen one when it is still hers, else her ★ default, else her first; null = none */
export function faceIdOf(faces: readonly FaceAsset[], selected: string | null): string | null {
  if (selected && faces.some((a) => a.id === selected)) return selected;
  return (faces.find((a) => a.is_default) ?? faces[0])?.id ?? null;
}
export function faceThumbsOf(faces: readonly FaceAsset[], selected: string | null): FaceThumb[] {
  const sorted = [...faces].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
  const star = sorted.find((a) => a.is_default) ?? null;
  const ordered = star ? [star, ...sorted.filter((a) => a !== star)] : sorted;
  const sel = faceIdOf(faces, selected);
  return ordered.map((a) => ({ id: a.id, url: a.url, star: a.is_default, on: a.id === sel, title: `${a.label?.trim() || a.name?.trim() || "Face"}${a.is_default ? " · ★ her default" : ""}` }));
}

// ── blocked, the price ───────────────────────────────────────────────────────────────────────────────────────────────
/** why Generate cannot go; null = it can. `slides` = every slide the press makes (the grids' too); CB4: a grid needs her
 *  bust picture */
export function carouselBlocked(o: { characterId: string | null; picture: StudioPic | null; face: string | null; slides: number; grids?: number; bust?: string | null }): string | null {
  if (!o.characterId) return CAROUSEL_WORDS.noCharacter;
  if (!o.picture) return CAROUSEL_WORDS.noPicture;
  if (!o.face) return CAROUSEL_WORDS.noFaceBlock;
  if (o.slides <= 0) return CAROUSEL_WORDS.noStyle;
  if ((o.grids ?? 0) > 0 && !o.bust) return CAROUSEL_WORDS.noBustBlock;
  return null;
}
const money = (rate: number) => `$${rate < 0.1 ? rate.toFixed(3).replace(/0$/, "") : rate.toFixed(2)}`;
/** a press's price: the styles' slides × the slide's rate (the dry run's when it answered, else $0.028) + their read
 *  ≈ $0.004 (8 → ≈ $0.23); CB4: + grids × the grid's rate (the dry run's, else $0.056 at 4K) + its read ≈ $0.004
 *  (the default 8 + 1 grid → ≈ $0.29). CM1: `readUsd` = one reading's ≈ (a picked reader's); `names` = the picked
 *  models' words for the tip (absent = the defaults' words). Pure. */
export function carouselPriceOf(o: {
  n: number; rate?: number | null; grids?: number; gridRate?: number | null; readUsd?: number | null;
  names?: { reader?: string; slides?: string | null; grid?: string | null; gridQuality?: string };
}): { usd: number; rate: number; gridRate: number; tip: string } {
  const n = Math.max(0, o.n);
  const g = Math.max(0, o.grids ?? 0);
  const rate = o.rate && o.rate > 0 ? o.rate : CAROUSEL_USD_PER_SLIDE;
  const gridRate = o.gridRate && o.gridRate > 0 ? o.gridRate : CAROUSEL_GRID_USD;
  const picked = !!o.readUsd && o.readUsd > 0;
  const slideRead = picked ? o.readUsd! : CAROUSEL_READ_USD;
  const gridRead = picked ? o.readUsd! : GRID_READ_USD;
  const usd = (n > 0 || g === 0 ? n * rate + slideRead : 0) + (g > 0 ? g * gridRate + gridRead : 0);
  const nm = o.names;
  const tip = [
    n > 0 || g === 0 ? CAROUSEL_WORDS.breakdown(n, money(rate), nm || picked ? { read: picked ? money(slideRead) : undefined, reader: nm?.reader, slides: nm?.slides } : undefined) : "",
    g > 0 ? CAROUSEL_WORDS.gridBreakdown(g, money(gridRate), nm || picked ? { read: picked ? money(gridRead) : undefined, quality: nm?.gridQuality, grid: nm?.grid } : undefined) : "",
  ].filter(Boolean).join("; ");
  return { usd, rate, gridRate, tip };
}
/** PB1: a Carousel press step by step (Generate's hover; the price = their total): per picture, the read that writes the
 *  slides' prompts and the slides, then the Grid's read and its grids (the rates as carouselPriceOf takes them); several
 *  pictures = each line × their count. Pure. */
export function carouselPriceLines(o: {
  n: number; rate?: number | null; grids?: number; gridRate?: number | null; readUsd?: number | null; pictures?: number;
  names: { reader: string; slides: string; slideQuality?: string; grid: string; gridQuality?: string };
  /** CT1: the slides by model, each its count and rate ("Slides × 6 · Nano Banana 2 · 1K"); absent = one line */
  groups?: readonly { n: number; rate: number | null; model: string }[];
}): PriceLine[] {
  const p = carouselPriceOf(o);
  const n = Math.max(0, o.n);
  const g = Math.max(0, o.grids ?? 0);
  const picked = !!o.readUsd && o.readUsd > 0;
  const r4 = (v: number) => Math.round(v * 10000) / 10000;
  const at = (name: string, q?: string) => [name, q].filter(Boolean).join(" · ");
  const lines: PriceLine[] = [
    ...(n > 0 || g === 0
      ? [
        { name: "Slide prompts", model: o.names.reader, usd: picked ? o.readUsd! : CAROUSEL_READ_USD, approx: true, payer: "openrouter" as const },
        ...(n > 0 && o.groups?.length
          ? o.groups.filter((x) => x.n > 0).map((x) => ({ name: x.n === 1 ? "Slide" : "Slides", times: x.n, model: x.model, usd: r4(x.n * (x.rate && x.rate > 0 ? x.rate : CAROUSEL_USD_PER_SLIDE)), payer: "atlas" as const }))
          : n > 0 ? [{ name: n === 1 ? "Slide" : "Slides", times: n, model: at(o.names.slides, o.names.slideQuality), usd: r4(n * p.rate), payer: "atlas" as const }] : []),
      ]
      : []),
    ...(g > 0
      ? [
        { name: "Grid prompts", model: o.names.reader, usd: picked ? o.readUsd! : GRID_READ_USD, approx: true, payer: "openrouter" as const },
        { name: g === 1 ? "Grid" : "Grids", times: g, model: at(o.names.grid, o.names.gridQuality ?? "4K"), usd: r4(g * p.gridRate), payer: "atlas" as const },
      ]
      : []),
  ];
  return lines.map((l) => timesLine(l, o.pictures ?? 1));
}
/** CM1b (2026-12-12, the owner: "the price doesn't automatically update once we change parameters"): the dry run's cache
 *  key — her, the models as the press sends them (carouselModelInputs: a model, a quality, the reader), which calls the
 *  press makes. A count is not in it: a rate is per call, the counts multiply on the page at once. "" = nothing to ask. Pure. */
export function carouselRateKey(o: { characterId: string | null; models: Record<string, unknown>; slides: number; grids: number }): string {
  if (!o.characterId || (o.slides <= 0 && o.grids <= 0)) return "";
  return `${o.characterId}|${o.slides > 0 ? "s" : ""}${o.grids > 0 ? "g" : ""}|${JSON.stringify(o.models)}`;
}
/** CM1b: one call's rate on the bar — the dry run's (the run's own estimate, quoted on her key) when it priced THIS call
 *  (the default, or a picked model that goes: it rides in the dry run's inputs), else the picked model's ≈ from the
 *  table; null = the list's default rate. Pure. */
export function callRateOf(v: { isDefault: boolean; usd: number; call: unknown }, known: number | null | undefined): number | null {
  if ((v.isDefault || !!v.call) && typeof known === "number" && known > 0) return known;
  return v.isDefault ? null : v.usd;
}
type Estimate = { steps?: readonly { key?: unknown; kind?: unknown; usd?: unknown }[] } | null | undefined;
/** the dry run's estimate → the per-slide rate (the edit step's usd over the slides it counted); null = not known */
export function slideRateFromEstimate(est: Estimate, n: number): number | null {
  const s = (est?.steps ?? []).find((x) => x.key === "edit") ?? (est?.steps ?? []).find((x) => x.kind === "model");
  const usd = typeof s?.usd === "number" ? s.usd : 0;
  return n > 0 && usd > 0 ? Math.round((usd / n) * 1e6) / 1e6 : null;
}
/** CT1: the dry run's estimate → each position-on-its-own-model's per-slide rate (its edit_<key> step's usd over its
 *  slides), by key; a key the estimate has no step for is left out. Pure. */
export function positionRatesFromEstimate(est: Estimate, counts: Readonly<Record<string, number>>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(counts)) {
    const s = (est?.steps ?? []).find((x) => x.key === POSITION_STEP(k));
    const usd = typeof s?.usd === "number" ? s.usd : 0;
    if (n > 0 && usd > 0) out[k] = Math.round((usd / n) * 1e6) / 1e6;
  }
  return out;
}
/** CB4: the dry run's estimate → a grid's rate (the grid step's usd over the grids it counted); null = not known */
export function gridRateFromEstimate(est: Estimate, grids: number): number | null {
  const s = (est?.steps ?? []).find((x) => x.key === "grid");
  const usd = typeof s?.usd === "number" ? s.usd : 0;
  return grids > 0 && usd > 0 ? Math.round((usd / grids) * 1e6) / 1e6 : null;
}

// ── the press ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type CarouselPress = {
  picture: StudioPic; characterId: string; faceAssetId: string; plan: CarouselPlan | null; grids?: number; bust?: string | null;
  /** CB5b: the chosen templates' texts that differ from the code's (lib/studio/carouselTemplates.ts templatesInputOf); null = none */
  templates?: CarouselTemplatesInput | null;
  /** CM1: the model inputs that differ from the defaults (carouselModelInputs); absent / {} = none (today's body) */
  models?: Record<string, unknown> | null;
};
/** ONE run of builtin:carousel (POST /api/workflows/builtin:carousel/run): the four inputs CR1 sent, byte for byte (the
 *  picture on our storage, her, her face's ASSET id, the plan), and the Studio's stamp so it is a try of the Image Studio
 *  (params.source "studio", params.studio: model "custom:carousel", the picture, settings { plan }). CB4: with grids,
 *  + { grid: n, bust: her bust extra's ASSET id } (and settings.grid); the Grid alone sends a plan with no style. Pure. */
export function carouselRunBody(p: CarouselPress, id: string): {
  ref: typeof CAROUSEL_WORKFLOW;
  body: { inputs: Record<string, unknown>; characterId: string; id: string; note: string; studio: Record<string, unknown> };
} {
  const grids = gridCountOf(p.grids);
  return {
    ref: CAROUSEL_WORKFLOW,
    body: {
      inputs: {
        photo: p.picture.url, characterId: p.characterId, faceAssetId: p.faceAssetId, plan: p.plan ?? NO_STYLES, ...(grids ? { grid: grids, bust: p.bust ?? null } : {}),
        ...(p.templates ? { templates: p.templates } : {}),
        ...(p.models ?? {}),
      },
      characterId: p.characterId,
      id,
      note: `Studio · ${CAROUSEL_NAME}`,
      studio: {
        v: 1,
        model: CAROUSEL_ENGINE,
        prompt: "",
        pictures: [{ url: p.picture.url, kind: "image", label: p.picture.label, from: p.picture.from, ...(p.picture.origin ? { origin: p.picture.origin } : {}) }], // AM1
        settings: { plan: p.plan ?? NO_STYLES, ...(grids ? { grid: grids } : {}) },
        characterId: p.characterId,
        template: null,
        edited: false,
      },
    },
  };
}
/** CB7: one press with several pictures — one run per picture, in order, each exactly the run that picture alone makes
 *  (carouselRunBody); `id` gives each its run id. Pure. */
export function carouselPressBodies(pictures: readonly StudioPic[], base: Omit<CarouselPress, "picture">, id: () => string): ReturnType<typeof carouselRunBody>[] {
  return pictures.slice(0, CAROUSEL_MAX).map((picture) => carouselRunBody({ ...base, picture }, id()));
}
/** a run's params.studio is a Carousel try (the Nano Banana carousel): its model is the Carousel's and it carries NO
 *  swap part (CB1's one-swap-per-slide runs carry one: they are Character swap tries). Pure. */
export function isCarouselRun(studio: unknown): boolean {
  // CB5a: a slide or grid made again (its stamp's `carousel.of`) is part of its run's try, never a try of its own
  return isObj(studio) && studio.model === CAROUSEL_ENGINE && !isObj(studio.swap) && !isObj(studio.carousel);
}
/** a carousel run (its view: inputs + stamp) back in the bar — her picture, the plan, her face, her. Pure. */
export function carouselOfRun(view: { inputs?: unknown; studio?: unknown }): { state: CarouselState; characterId: string | null } | null {
  const inputs = isObj(view.inputs) ? view.inputs : {};
  const st = isObj(view.studio) ? view.studio : {};
  const url = str(inputs.photo);
  if (!/^https?:\/\//.test(url)) return null;
  const pic0 = Array.isArray(st.pictures) && isObj(st.pictures[0]) && str(st.pictures[0].url) === url ? (st.pictures[0] as Obj) : null;
  const own = ownKeysOf(inputs.templates);
  const plan = readPlan(inputs.plan, own) ?? (isObj(st.settings) ? readPlan(st.settings.plan, own) : null);
  // CB4: its grids (none in a run before the Grid); a run of the Grid alone sent a plan with no style
  const none = isObj(inputs.plan) && Array.isArray(inputs.plan.styles) && inputs.plan.styles.length === 0;
  // CM1: the models it ran with (its model inputs; none = the defaults); CT1: each position's (its slideModels, else the
  // run's one slides model for every position it made)
  const pos = legacyPositionPicks({
    maker: inputs.maker, makerName: inputs.makerName, gridMaker: inputs.gridMaker, gridMakerName: inputs.gridMakerName,
    quality: inputs.size ? qualityOfSize(inputs.size) : undefined, gridQuality: inputs.gridSize ? qualityOfSize(inputs.gridSize) : undefined,
  }, plan?.styles ?? []);
  for (const [k, m] of Object.entries(slideModelsOf(inputs.slideModels))) {
    const got = positionModelOf({ id: m.maker, name: m.makerName, quality: (m.size ? qualityOfSize(m.size) : null) ?? SLIDE_QUALITY });
    if (got) pos[k] = got;
  }
  const picks = picksOf({ reader: inputs.reader, pos });
  return {
    state: {
      pictures: [{ url, kind: "image", label: str(pic0?.label) || "From the run", from: str(pic0?.from) || CAROUSEL_NAME }],
      plan: planStateOf(plan, gridCountOf(inputs.grid), none),
      face: str(inputs.faceAssetId) || null,
      ...(picks ? { picks } : {}),
    },
    characterId: str(inputs.characterId) || str(st.characterId) || null,
  };
}

// ── the run read back: its slides in plan order ──────────────────────────────────────────────────────────────────────
export type SlideState = "waiting" | "making" | "made" | "declined" | "failed";
export type CarouselSlide = {
  i: number;
  style: string;
  n: number;
  /** "Pro 2" */
  tag: string;
  /** the read's position sentence; null before the read */
  sentence: string | null;
  state: SlideState;
  /** the slide's original file (made) */
  url: string | null;
  error: string | null;
  /** CB4: a grid's slide — its grid (1–3), its panel (1–4: TL TR BL BR), the grid's reading not done yet; null = a style's */
  grid: { n: number; panel: number; reading: boolean } | null;
};
export type CarouselRunView = {
  status: "running" | "done" | "failed";
  /** the read: waiting (not started) · reading · done · failed */
  read: "waiting" | "reading" | "done" | "failed";
  photo: string | null;
  characterId: string | null;
  plan: CarouselPlan | null;
  /** CB4: the grids asked (0–3); their slides follow the styles' in `slides` */
  grids: number;
  slides: CarouselSlide[];
  made: number;
  error: string | null;
  /** CM1: the models it ran with, in words */
  models: CarouselModelNames;
};
const TERMINAL = new Set(["done", "failed", "cancelled"]);
const NOT_MADE = new Set(["failed", "cancelled", "skipped"]);
/** the grid's branch before its calls, in order (the first that says why is why the grid's slides were not made) */
const GRID_BEFORE = ["gridRefs", "gridReading", "gridRead", "gridPlan"];
/** a run view (GET /api/workflows/runs/<id>) → the slides in plan order (the plan step's slides, then the `edit` map's
 *  items by mapIndex); before the plan step, the plan's slots waiting. CB4: then each grid's four slides ("Grid 1 · 1/4"
 *  … in panel order: the `split` step's urls; before it, the `grid` map's item; the grid's reading's shots as their
 *  sentences). `fallback` = what the press sent (a run not read yet). Pure. */
export function carouselRunOf(view: Obj | null | undefined, fallback?: { photo: string | null; plan: CarouselPlan | null; grids?: number }): CarouselRunView {
  const inputs = view && isObj(view.inputs) ? view.inputs : {};
  const none = isObj(inputs.plan) && Array.isArray(inputs.plan.styles) && inputs.plan.styles.length === 0;
  // CB5b: the account's own positions ride in the plan; their slides are named by the run's templates ("Pool 1")
  const plan = readPlan(inputs.plan, ownKeysOf(inputs.templates)) ?? (none ? null : fallback?.plan ?? null);
  const tagOf = (style: string, n: number) => {
    const own = ownNameOf(inputs.templates, style);
    return own ? `${own} ${n}` : slideTag(style, n);
  };
  const grids = view && isObj(view.inputs) ? gridCountOf(inputs.grid) : gridCountOf(fallback?.grids);
  const steps = view && Array.isArray(view.steps) ? (view.steps as Obj[]) : [];
  const top = (k: string) => steps.find((s) => s.key === k && (s.mapIndex === null || s.mapIndex === undefined)) ?? null;
  const itemsOf = (k: string) => {
    const m = new Map<number, Obj>();
    for (const s of steps) if (s.key === k && typeof s.mapIndex === "number") m.set(s.mapIndex, s);
    return m;
  };
  const items = itemsOf("edit");
  // the Grid alone: its reading is the run's
  const alone = !plan && grids > 0;
  const readStep = top(alone ? "gridRead" : "read");
  const planStep = top(alone ? "gridPlan" : "plan");
  const rs = str(readStep?.status);
  const status0 = str(view?.status);
  const status: CarouselRunView["status"] = !view ? "running" : status0 === "done" ? "done" : TERMINAL.has(status0) ? "failed" : "running";
  const read: CarouselRunView["read"] = rs === "done" || str(planStep?.status) === "done" ? "done" : rs === "failed" ? "failed" : rs === "running" ? "reading" : status === "failed" ? "failed" : "waiting";
  const planned = planStep && isObj(planStep.outputs) && Array.isArray(planStep.outputs.slides) ? (planStep.outputs.slides as Obj[]) : null;
  const base: { style: string; n: number; sentence: string | null }[] = planned
    ? planned.map((p) => ({ style: str(p.style), n: typeof p.n === "number" ? p.n : 1, sentence: typeof p.sentence === "string" && p.sentence.trim() ? p.sentence : null }))
    : (plan ? planSlides(plan, ownStylesOf(plan)) : []).map((p) => ({ style: p.style, n: p.n, sentence: null }));
  const slides: CarouselSlide[] = base.map((b, i) => {
    const it = items.get(i) ?? null;
    const st = str(it?.status);
    const out = it && isObj(it.outputs) ? it.outputs : {};
    const url = str(out.image) || str(out.url) || (Array.isArray(out.urls) ? str(out.urls[0]) : "") || null;
    const error = it && typeof it.error === "string" && it.error ? it.error : null;
    let state: SlideState;
    if (st === "done" && url) state = "made";
    else if (st === "running") state = "making";
    else if (st === "failed" || st === "cancelled" || st === "skipped" || (st === "done" && !url)) state = isDeclinedReason(error) ? "declined" : "failed";
    else state = status === "running" ? "waiting" : "failed";
    const why = state === "failed" && !error && status === "failed" ? str(view?.error) || null : error;
    return { i, style: b.style, n: b.n, tag: tagOf(b.style, b.n), sentence: b.sentence, state, url: state === "made" ? url : null, error: state === "made" ? null : why, grid: null };
  });
  // CB4: the grids' slides
  if (grids > 0) {
    const gridItems = itemsOf("grid");
    const split = top("split");
    const sst = str(split?.status);
    const cut = split && isObj(split.outputs) && Array.isArray(split.outputs.urls) ? (split.outputs.urls as unknown[]) : null;
    const gridPlan = top("gridPlan");
    const reading = gridPlan && isObj(gridPlan.outputs) && isObj(gridPlan.outputs.reading) ? gridPlan.outputs.reading : null;
    const shots = reading && Array.isArray(reading.shots) ? reading.shots : [];
    const before = GRID_BEFORE.map(top).find((s) => s && NOT_MADE.has(str(s.status)) && typeof s.error === "string" && s.error) ?? null;
    const readingNow = str(gridPlan?.status) !== "done";
    for (let g = 0; g < grids; g++) {
      const it = gridItems.get(g) ?? null;
      const ist = str(it?.status);
      const itErr = it && typeof it.error === "string" && it.error ? it.error : null;
      for (let k = 0; k < GRID_SLIDES; k++) {
        const url = cut ? str(cut[g * GRID_SLIDES + k]) : "";
        let state: SlideState;
        let error: string | null = null;
        if (sst === "done" && url) state = "made";
        else if (NOT_MADE.has(ist) || (ist === "done" && !(isObj(it?.outputs) && str((it.outputs as Obj).image)))) {
          state = isDeclinedReason(itErr) ? "declined" : "failed";
          error = itErr;
        } else if (NOT_MADE.has(sst) || sst === "done") {
          state = "failed";
          error = split && typeof split.error === "string" && split.error ? split.error : null;
        } else if (before) {
          state = "failed";
          error = String(before.error);
        } else if (status === "running" && (ist === "running" || ist === "done" || sst === "running")) state = "making";
        else if (status === "running") state = "waiting";
        else {
          state = "failed";
          error = str(view?.error) || null;
        }
        const sentence = typeof shots[k] === "string" && (shots[k] as string).trim() ? (shots[k] as string) : null;
        slides.push({
          i: slides.length, style: "grid", n: g * GRID_SLIDES + k + 1, tag: gridSlideTag(g + 1, k + 1), sentence, state, url: state === "made" ? url : null,
          error: state === "made" ? null : error, grid: { n: g + 1, panel: k + 1, reading: readingNow },
        });
      }
    }
  }
  return {
    status,
    read,
    photo: str(inputs.photo) || fallback?.photo || null,
    characterId: str(inputs.characterId) || null,
    plan,
    grids,
    slides,
    made: slides.filter((s) => s.state === "made").length,
    error: view && typeof view.error === "string" && view.error ? view.error : null,
    models: carouselModelsOf(inputs),
  };
}
/** a slide's words on the stage when it is not made (a grid's slide: its grid's words). CM1: `m` = the run's models
 *  (carouselRunOf's `models`; absent = the defaults). */
export function slideWords(s: Pick<CarouselSlide, "state" | "error"> & { grid?: CarouselSlide["grid"] }, read: CarouselRunView["read"], m: CarouselModelNames = DEFAULT_MODEL_NAMES): string {
  const maker = s.grid ? m.grid : m.slides;
  if (s.state === "declined") return `Declined by ${maker}`;
  if (s.state === "failed") return s.error ? `Not made: ${s.error.replace(/[.\s]+$/, "")}.` : `Not made by ${maker}`;
  if (s.grid) return s.state === "making" ? `${m.grid} is making its ${m.gridQuality ?? ""}${m.gridQuality ? " " : ""}grid` : s.grid.reading ? `${m.reader} is reading the picture for the grid` : "Waiting its turn";
  if (s.state === "making") return `${m.slides} is making it`;
  return read === "reading" || read === "waiting" ? `${m.reader} is reading the picture` : "Waiting its turn";
}

/** the zip's files (CR1's setZipFiles): her picture first, untouched (00-original.<ext>), then the made slides in plan
 *  order, slide-01.<ext>… numbered as they will be posted (the original files, never re-encoded; CB4: the grids' slides
 *  after the styles', each a lossless PNG cut from its grid). Pure. */
export function carouselZipFiles(photo: string | null, slides: readonly Pick<CarouselSlide, "state" | "url">[]): { url: string; name: string }[] {
  const ext = (u: string) => (/\.([a-z0-9]{2,5})$/i.exec(decodeURIComponent(u.split(/[?#]/)[0].split("/").pop() ?? ""))?.[1] ?? "jpg").toLowerCase();
  const out: { url: string; name: string }[] = [];
  if (photo) out.push({ url: photo, name: `00-original.${ext(photo)}` });
  let k = 0;
  for (const s of slides) if (s.state === "made" && s.url) out.push({ url: s.url, name: `slide-${String(++k).padStart(2, "0")}.${ext(s.url)}` });
  return out;
}

// ── the hand-offs ────────────────────────────────────────────────────────────────────────────────────────────────────
const ITEM_ID_RE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9._:-]{1,200}$/;
/** a Trending carousel's id handed over (`?carousel=`): its id, without a picture's "#n"; null = not one */
export function handedCarousel(raw: string | null | undefined): string | null {
  const id = (raw ?? "").trim().split("#")[0];
  return id && ITEM_ID_RE.test(id) ? id : null;
}
/** CB2: a Trending carousel's "make it with her" → Character swap with the post's slides in its place, in order (swap
 *  first, then a Carousel from a swap result): /studio/images?engine=character-swap&carousel=<id>&for=<character> */
export function swapCarouselHref(trendingId: string | null, forId?: string | null): string {
  const q = new URLSearchParams({ engine: "character-swap" });
  const id = handedCarousel(trendingId);
  if (id) q.set("carousel", id);
  if (forId?.trim()) q.set("for", forId.trim());
  return studioHref("image", q);
}
/** the Carousel engine, maybe with her picture (our own file) and her: /studio/images?engine=carousel[&photo=][&for=] */
export function carouselEngineHref(photo?: string | null, forId?: string | null): string {
  const q = new URLSearchParams({ engine: "carousel" });
  if (photo) q.set("photo", photo);
  if (forId?.trim()) q.set("for", forId.trim());
  return studioHref("image", q);
}
/** /studio/carousel (old links) → a Trending post (`photo=trending:<id>[#n]`) is Character swap's hand-off (swap first);
 *  an upload of our own file (`photo=upload:<url>`) lands in the Carousel's place; anything else → the Carousel engine.
 *  `isOwn` = lib/media isOwnStorageUrl (passed in: this file stays free of the brand settings). Pure. */
export function carouselRedirectOf(q: Record<string, string | string[] | undefined>, isOwn: (u: string) => boolean): string {
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const photo = one("photo").trim();
  const forId = one("for").trim();
  if (/^trending:/i.test(photo)) return swapCarouselHref(photo.slice("trending:".length), forId);
  let url = /^upload:/i.test(photo) ? photo.slice("upload:".length) : "";
  try {
    url = decodeURIComponent(url);
  } catch {
    url = "";
  }
  return carouselEngineHref(url && isOwn(url) ? url : null, forId);
}
/** the slides a copy of the whole post brought over (POST /api/trending/copy { id, media: "all" } → files in the post's
 *  order): its pictures, in order, at most `max`, each labelled by its place ("Slide 2/7"). Pure. */
export function slidesOfCopy(files: readonly { url?: unknown; kind?: unknown }[], max: number, from = "Trending"): { pics: StudioPic[]; left: number } {
  const imgs = files.filter((f) => typeof f.url === "string" && f.url && f.kind !== "video").map((f) => f.url as string);
  const kept = imgs.slice(0, Math.max(0, max));
  return { pics: kept.map((url, i) => ({ url, kind: "image", label: `Slide ${i + 1}/${kept.length}`, from })), left: imgs.length - kept.length };
}

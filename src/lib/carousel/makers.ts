// The Carousel's models (CM1, 2026-12-12 — the owner: "we should have freedom to … change the models: the prompt model
// and the actual model that does the carousels"; opus5-changes/2026-12-12-carousel-models/CONTRACT.md). The prompt
// mechanism stays exactly as it is (lib/carousel/prompts.ts, grid.ts, the built-in's scripts); what a run may now pick:
//   - the reader (`reader`): ONE OpenRouter model for both readings (the slides' "read", the grid's "gridRead") — any
//     listed model that sees pictures AND answers a JSON schema (the readings are strict json_schema); else Gemini 3.8 Flash;
//   - the slides' maker + size (`maker`, `makerSpec`, `size`) and the grid's (`gridMaker`, `gridMakerSpec`, `gridSize`),
//     Describe & generate's scheme (lib/describeGenerate/generators.ts makerForRun / makerFields). Absent or invalid =
//     Nano Banana 2 edit-developer (NOT generators' default Seedream): the slides at "3:4@1k", the grid at "3:4@4k".
// One call's fields (carouselCallFields): Nano Banana 2 → today's exact field set and key order (only aspect_ratio /
// resolution read from the size — the default size = today's bytes); any other maker → its makerFields + analysisUsd
// (the reading's cost rides on the first slide's row, as today). Pictures beyond the maker's max are cut by makerFields;
// the Studio refuses that press first (makerRefusedFor: a slide sends 2 pictures, a grid 3).
// Pure and client-safe: imports only generators.ts and the model-id constants — the worker's recipe
// (src/lib/recipes/carousel.ts) and the Studio's bar read it. The reader check takes the catalog's lookup as an argument
// (getLlmModel, lib/workflows/llmCatalog) so this file carries no catalog JSON.
//
// CT1 (2026-12-18, the owner: "we have the prompt, the method, right? And we assign that prompt a model … with carousels,
// I feel like this is even more important"; 05:32Z: "change the … carousel engine"): each position (its template) has
// its own model. The run's optional `slideModels` input = { <position key>: { maker, makerSpec?, makerName?, size? } } for
// the positions whose slides go on another model than the run's `maker` (absent / {} = every slide on `maker`, as
// before); the recipe's `edit` map picks each slide's by its style (slideCallOf). The estimate prices each such
// position as its own map (edit_<key>, its slide count) beside `edit` (the rest).
//
// Exports (stable — the UI imports them): CAROUSEL_MAKER, CAROUSEL_READER, CAROUSEL_SLIDE_SIZE, CAROUSEL_GRID_SIZE,
// SLIDE_PICTURES, GRID_PICTURES, CarouselCall, carouselMakerOf, carouselCallFields, makerRefusedFor, carouselReaderFits,
// carouselReaderOf, carouselPricedDefinition (CM1b: the estimate prices the picked models at their sizes), SlideModel,
// slideModelsOf, slideCallOf, POSITION_STEP (CT1).

import { MAKER_DEFAULT, MAKERS, makerFields, makerForRun, makerNameOf, type Maker } from "@/lib/describeGenerate/generators";
import { MODELS } from "@/lib/llm-models";
import { countFor, readPlan } from "./types";
import { ownKeysOf } from "./templates";

/** the default maker of both calls (= lib/carousel/types NANO_EDIT_MODEL = grid.ts GRID_MODEL; the golden holds them equal) */
export const CAROUSEL_MAKER = "google/nano-banana-2/edit-developer";
/** the default reader of both readings */
export const CAROUSEL_READER: string = MODELS.carouselRead;
/** the sizes as makerFields reads them ("ratio@resolution"): today's 1k slides, today's 4k grid */
export const CAROUSEL_SLIDE_SIZE = "3:4@1k";
export const CAROUSEL_GRID_SIZE = "3:4@4k";
/** the pictures each call sends: a slide [her picture, her face]; a grid [her picture, her face, her bust] */
export const SLIDE_PICTURES = 2;
export const GRID_PICTURES = 3;

export type CarouselCall = "slide" | "grid";

const NANO: Maker = MAKERS.find((m) => m.id === CAROUSEL_MAKER)!;
/** Nano Banana 2's fixed settings as the carousel sends them today (recipes/carousel.ts SETTINGS, the outline's steps) */
const NANO_FIXED = { seed: -1, top_p: 0.95, temperature: 1, thinking_level: "default", enable_web_search: false } as const;

/** the maker a call runs: one of MAKERS, else the picked model with its spec (makerForRun); absent / invalid → Nano
 *  Banana 2 (makerForRun's own fallback is Seedream — never the carousel's). Pure. */
export function carouselMakerOf(id: unknown, spec?: unknown): Maker {
  if (typeof id !== "string" || !id.trim()) return NANO;
  const m = makerForRun(id, spec);
  return m === MAKER_DEFAULT && id !== MAKER_DEFAULT.id ? NANO : m;
}

/** Nano Banana 2's [aspect_ratio, resolution] from a "3:4@2k" size: a ratio / resolution it does not offer (or no size)
 *  → the call's default's part. Pure. */
function nanoSize(size: unknown, fallback: string): [string, string] {
  const [dr, dq] = fallback.split("@");
  const [r, q] = typeof size === "string" ? size.trim().split("@") : [];
  return [r && NANO.ratios?.includes(r) ? r : dr, q && NANO.resolutions?.includes(q.toLowerCase()) ? q.toLowerCase() : dq];
}

const pictures = (v: unknown): string[] => (Array.isArray(v) ? v.filter((u): u is string => typeof u === "string" && !!u) : []);

/** One slide's or one grid's model-step fields. Nano Banana 2 → today's fields, key for key (model, prompt, images,
 *  resolution, aspect_ratio, seed, top_p, temperature, thinking_level, enable_web_search, characterId, analysisUsd);
 *  any other maker → makerFields(maker, { refs: images, prompt, size, characterId }) + analysisUsd. `size` absent → the
 *  call's default (slides 3:4@1k, grid 3:4@4k). Pure. */
export function carouselCallFields(
  call: CarouselCall,
  f: { maker?: unknown; makerSpec?: unknown; size?: unknown; prompt: unknown; images: unknown; characterId: unknown; analysisUsd: unknown },
): Record<string, unknown> {
  const m = carouselMakerOf(f.maker, f.makerSpec);
  const fallback = call === "grid" ? CAROUSEL_GRID_SIZE : CAROUSEL_SLIDE_SIZE;
  if (m.id === NANO.id) {
    const [aspect, res] = nanoSize(f.size, fallback);
    return {
      model: NANO.id,
      prompt: f.prompt,
      images: f.images,
      resolution: res,
      aspect_ratio: aspect,
      ...NANO_FIXED,
      characterId: f.characterId,
      analysisUsd: f.analysisUsd,
    };
  }
  const size = typeof f.size === "string" && f.size.trim() ? f.size.trim() : fallback;
  return { ...makerFields(m, { refs: pictures(f.images), prompt: f.prompt, size, characterId: f.characterId }), analysisUsd: f.analysisUsd };
}

/** why this maker cannot make the call (it takes fewer pictures than the call sends: a slide 2, a grid 3); null = it
 *  can. `name` = the catalog's name (else the table's / the id's). Pure. */
export function makerRefusedFor(m: Maker, needed: number, name?: string): string | null {
  if (needed <= m.max) return null;
  return `${makerNameOf(m.id, name)} takes at most ${m.max} picture${m.max > 1 ? "s" : ""}; this sends ${needed} (her picture, her face${needed > 2 ? ", her bust" : ""}) — pick another model`;
}

/** what the reader check reads off a catalog row (lib/workflows/llmCatalog LlmModel) */
export type ReaderFacts = { vision?: boolean; structuredOutputs?: boolean } | null | undefined;
/** a reader the carousel can call: it sees pictures and answers a JSON schema (both readings are strict json_schema). Pure. */
export const carouselReaderFits = (m: ReaderFacts): boolean => !!m && m.vision === true && m.structuredOutputs === true;
/** the reader a run calls: `id` when the catalog (`lookup` = getLlmModel) lists it and it fits, else Gemini 3.8 Flash. Pure. */
export function carouselReaderOf(id: unknown, lookup: (id: string) => ReaderFacts): string {
  return typeof id === "string" && id.trim() && carouselReaderFits(lookup(id.trim())) ? id.trim() : CAROUSEL_READER;
}

// ── CT1: each position's own model ───────────────────────────────────────────────────────────────────────────────────
/** one position's model as the run takes it (carouselCallFields' maker fields) */
export type SlideModel = { maker: string; makerSpec?: string; makerName?: string; size?: string };
const MODEL_ID = /^[\w.-]+\/[\w.:/-]+$/;
const POSITION_KEY = /^[a-z][a-z0-9]{0,23}$/;
/** the most positions a run's `slideModels` names (the pose built-ins and an account's own) */
export const SLIDE_MODELS_MAX = 24;
const bounded = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : undefined);
/** the run's `slideModels` read leniently: each entry a position key with a model id (its spec, name and size when they
 *  are strings of a sane length); anything else left out. {} = none (every slide on the run's `maker`). Pure. */
export function slideModelsOf(v: unknown): Record<string, SlideModel> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, SlideModel> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (Object.keys(out).length >= SLIDE_MODELS_MAX) break;
    if (!POSITION_KEY.test(k) || k === "grid" || !x || typeof x !== "object" || Array.isArray(x)) continue;
    const o = x as Record<string, unknown>;
    const maker = bounded(o.maker, 160);
    if (!maker || !MODEL_ID.test(maker)) continue;
    const m: SlideModel = { maker };
    const spec = bounded(o.makerSpec, 80);
    const name = bounded(o.makerName, 120);
    const size = bounded(o.size, 40);
    if (spec) m.makerSpec = spec;
    if (name) m.makerName = name;
    if (size) m.size = size;
    out[k] = m;
  }
  return out;
}
/** a slide's maker fields: its position's own model when `slideModels` names it, else the run's (`base`). Pure. */
export function slideCallOf<B extends { maker?: unknown; makerSpec?: unknown; size?: unknown }>(style: unknown, models: Record<string, SlideModel>, base: B): B {
  const m = typeof style === "string" ? models[style] : undefined;
  return m ? { ...base, maker: m.maker, makerSpec: m.makerSpec, size: m.size } : base;
}
/** the estimate's step for one position on its own model (CT1) */
export const POSITION_STEP = (key: string): string => `edit_${key}`;

/** the run inputs that pick a model or a size (any one set = the press is priced as the recipe calls them) */
const PICK_KEYS = ["reader", "maker", "makerSpec", "size", "gridMaker", "gridMakerSpec", "gridSize"] as const;
type PricedStep = { key: string; with?: Record<string, unknown>; expect?: unknown };
/** CM1b (2026-12-12, the owner: "the price doesn't automatically update once we change parameters in carousels mode"):
 *  the definition the estimate and its quote price — the dry run the bar asks and the run's stamped estimate (History's
 *  ≈, a member's daily cap). The built-in's steps name Nano Banana 2 at 1k / 4k and Gemini; a press with picks is
 *  priced as the recipe calls it: the `edit` and `grid` steps' fields = carouselCallFields of the picked maker at its
 *  size (her pictures stay the step's reference, in the field the maker takes them in: resolved only when it runs, so
 *  the price list and the quote read the body a call sends), the readings (`read`, `gridRead`) the reader the run
 *  calls (carouselReaderOf). No pick = the definition itself, the same object (a default press priced as before). Pure. */
export function carouselPricedDefinition<D extends { steps: readonly PricedStep[] }>(def: D, values: Record<string, unknown>, lookup: (id: string) => ReaderFacts): D {
  const own = slideModelsOf(values.slideModels);
  if (!PICK_KEYS.some((k) => typeof values[k] === "string" && (values[k] as string).trim()) && !Object.keys(own).length) return def;
  const reader = carouselReaderOf(values.reader, lookup);
  const call = (c: CarouselCall, w: Record<string, unknown>, pick: { maker?: unknown; makerSpec?: unknown; size?: unknown }): Record<string, unknown> => {
    const m = carouselMakerOf(pick.maker, pick.makerSpec);
    const fields = carouselCallFields(c, {
      maker: pick.maker, makerSpec: pick.makerSpec, size: pick.size,
      prompt: w.prompt, images: w.images, characterId: w.characterId, analysisUsd: w.analysisUsd,
    });
    if (m.id !== NANO.id) for (const f of [m.images, m.lead]) if (f) fields[f] = w.images;
    return fields;
  };
  const slidePick = { maker: values.maker, makerSpec: values.makerSpec, size: values.size };
  const gridPick = { maker: values.gridMaker, makerSpec: values.gridMakerSpec, size: values.gridSize };
  // CT1: a position on its own model = its own map, counted by its slides; `edit` keeps the rest
  const plan = Object.keys(own).length ? readPlan(values.plan, ownKeysOf(values.templates)) : null;
  const mine = plan ? plan.styles.filter((k) => !!own[k]) : [];
  const steps = def.steps.flatMap((s): PricedStep[] => {
    if (!s.with) return [s];
    if (s.key === "edit" && plan && mine.length) {
      const rest = plan.styles.filter((k) => !own[k]).reduce((n, k) => n + countFor(plan, k), 0);
      return [
        { ...s, expect: rest, with: call("slide", s.with, slidePick) },
        ...mine.map((k) => ({ ...s, key: POSITION_STEP(k), expect: countFor(plan, k), with: call("slide", s.with!, slideCallOf(k, own, slidePick)) })),
      ];
    }
    if (s.key === "edit") return [{ ...s, with: call("slide", s.with, slidePick) }];
    if (s.key === "grid") return [{ ...s, with: call("grid", s.with, gridPick) }];
    if ((s.key === "read" || s.key === "gridRead") && reader !== CAROUSEL_READER) return [{ ...s, with: { ...s.with, model: reader } }];
    return [s];
  });
  return { ...def, steps };
}

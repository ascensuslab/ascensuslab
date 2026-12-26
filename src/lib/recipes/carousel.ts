// Recipe · Carousel · Nano Banana — a photo, a character's face and a plan of styles → one Nano Banana 2 edit per slide.
// The steps: read the character · build the reading request (a script) · Gemini reads the photo once · one prompt per
// slide (a script) · the slides, all at once (a slide the filter declines is sent again once; one that still fails
// is left out). The run's inputs are the built-in "carousel" definition's (src/lib/workflows/builtins/carousel.ts).
// CB4 (2026-12-02, version 4 — the owner's 2×2 grid, docs/carousel/C-grid-2x2.md): with grids counted, the grid's
// branch after the slides — her bust picture (a character step) · the grid's pictures and reading request (a script) ·
// Gemini reads the photo once more for the grid · the grid prompt, one item per grid (a script) · one Nano Banana 2 call
// at 4k per grid · the grids cut into their four panels (the media node's split, on the worker). A failure there skips the
// grid (the slides made stay). A plan with no style (Grid alone) skips the slides' four steps. A run of version 3 (no
// grid steps in its outline) carries on as before.
// CB5b (2026-12-02, the Carousel templates): the `templates` input to the reading script (checked there, handed to the
// plan script) and to the grid's pictures script (its grid prompt handed to the grid prompt's script). Absent = the
// code's texts, every request as before.
// CM1 (2026-12-12, the models — opus5-changes/2026-12-12-carousel-models/CONTRACT.md): the optional `reader` reads for
// both readings (an unlisted / blind / schema-less one → Gemini 3.8 Flash); `maker` + `size` make the slides, `gridMaker`
// + `gridSize` the grid — one call's fields from lib/carousel/makers.ts carouselCallFields (Nano Banana 2 → today's
// fields; the default sizes → today's bytes). A run with none of them sends every request as before. The cut slides are
// the run's outputs now (the split writes a $0 row per panel): finals "edit" + "split" — the 4K grid is a step on the way.
// CT1 (2026-12-18, each position its own model): the optional `slideModels` ({ <position key>: { maker, makerSpec?,
// makerName?, size? } }) — a slide of a position it names goes on that model (slideCallOf), the rest on `maker` as before.
import { GRID_ASPECT, GRID_MODEL, GRID_RESOLUTION } from "@/lib/carousel/grid";
import { READ_TEMPERATURE } from "@/lib/carousel/read";
import { MODELS } from "@/lib/llm-models";
import { carouselCallFields, carouselReaderOf, slideCallOf, slideModelsOf } from "@/lib/carousel/makers";
import { getLlmModel } from "@/lib/workflows/llmCatalog";
import gridPrompt from "@/lib/workflows/builtins/scripts/carousel/grid-prompt.js";
import gridReading from "@/lib/workflows/builtins/scripts/carousel/grid-reading.js";
import planSlides from "@/lib/workflows/builtins/scripts/carousel/plan.js";
import buildReading from "@/lib/workflows/builtins/scripts/carousel/reading.js";
import { get, type Obj } from "./fields";
import type { Recipe } from "./runtime";

/** what you change most (how many slides at once and the retry are the outline's: all of them (CP1), retry once).
 *  CM1: the models and sizes here are the DEFAULTS — a run's picks go through lib/carousel/makers.ts (the golden holds
 *  these equal to its CAROUSEL_* defaults and to carouselCallFields' Nano Banana 2 fields) */
export const SETTINGS = {
  /** the model that reads the photo */
  readModel: MODELS.carouselRead,
  readTemperature: READ_TEMPERATURE,
  /** the slide model and its settings */
  slideModel: "google/nano-banana-2/edit-developer",
  resolution: "1k",
  aspectRatio: "3:4",
  topP: 0.95,
  temperature: 1,
  /** CB4: the 2×2 grid's call — the same model at 4k (src/lib/carousel/grid.ts) */
  gridModel: GRID_MODEL,
  gridResolution: GRID_RESOLUTION,
  gridAspectRatio: GRID_ASPECT,
} as const;

/** a `when`'s value decides as resolve.ts whenValue: null / false / "" / "false" / 0 / an empty list → no (the grid's
 *  `$inputs.grid`, the slides' `$inputs.plan.styles`, each grid step's step before it). Pure. */
const on = (v: unknown): boolean =>
  v === undefined || v === null ? false
    : typeof v === "boolean" ? v
      : typeof v === "string" ? v.trim() !== "" && v.trim().toLowerCase() !== "false"
        : typeof v === "number" ? v !== 0 && !Number.isNaN(v)
          : Array.isArray(v) ? v.length > 0
            : true;

export const carousel: Recipe = {
  slug: "carousel",
  name: "Carousel · Nano Banana",
  settings: SETTINGS,
  outline: { slug: "carousel", version: 4 },
  finals: ["edit", "split"],
  async run({ input, node, code, map, skip, outline }) {
    // version 3's outline has no grid branch (and its slides always run)
    const hasGrid = outline.steps.some((s) => s.key === "grid");
    const grids = hasGrid && on(input("grid"));
    const styled = !hasGrid || on(get(input("plan"), "styles"));

    // CM1: the reader of both readings (one pick), the slides' and the grid's makers
    const reader = carouselReaderOf(input("reader"), getLlmModel);
    const slideMaker = { maker: input("maker"), makerSpec: input("makerSpec"), size: input("size"), characterId: input("characterId") };
    // CT1: the positions on their own model
    const positionModels = slideModelsOf(input("slideModels"));
    const gridMaker = { maker: input("gridMaker"), makerSpec: input("gridMakerSpec"), size: input("gridSize"), characterId: input("characterId") };

    const who = await node("who", { characters: [{ characterId: input("characterId"), refAssets: { face: input("faceAssetId") } }] });

    let slides: unknown = null;
    if (styled) {
      const reading = await code("reading", buildReading, { plan: input("plan"), photo: input("photo"), templates: input("templates") ?? null });

      const read = await node("read", {
        model: reader, parts: reading.parts, temperature: SETTINGS.readTemperature, response_format: reading.response_format, usdOnRow: true,
      });

      const plan = await code("plan", planSlides, {
        answer: read.json, styles: reading.styles, slides: reading.slides, photo: input("photo"),
        face: get(who.job, "characters", 0, "face", "url"), usd: read.usd, templates: reading.templates ?? null,
      });

      const edit = await map<Obj>("edit", plan.slides, (slide) =>
        carouselCallFields("slide", { ...slideCallOf(get(slide, "style"), positionModels, slideMaker), prompt: get(slide, "prompt"), images: get(slide, "images"), analysisUsd: get(slide, "analysisUsd") }));
      slides = edit.image ?? null;
    } else for (const k of ["reading", "read", "plan", "edit"]) await skip(k);

    if (!hasGrid) return { slides, original: input("photo") ?? null };

    let gridImages: unknown = null;
    let gridSlides: unknown = null;
    if (grids) {
      const refs = await node("gridRefs", {
        characters: [{ characterId: input("characterId"), refAssets: { face: input("faceAssetId") }, extras: [input("bust")] }],
      });
      const ask = await code("gridReading", gridReading, {
        photo: input("photo"), face: get(refs.job, "characters", 0, "face", "url"), extras: refs.extras, templates: input("templates") ?? null,
      });
      // each step after the pictures runs on the one before it (its `when`): her bust missing → nothing paid is sent
      const read = on(ask.parts)
        ? await node("gridRead", {
          model: reader, parts: ask.parts, temperature: SETTINGS.readTemperature, response_format: ask.response_format, usdOnRow: true,
        })
        : (await skip("gridRead"), {} as Obj);
      const plan = on(read.json)
        ? await code("gridPlan", gridPrompt, { answer: read.json, grid: input("grid"), images: ask.images, usd: read.usd, template: ask.template ?? null })
        : (await skip("gridPlan"), {} as Obj);
      const grid = !on(plan.grids) ? (await skip("grid"), {} as Obj) : await map<Obj>("grid", plan.grids, (g) =>
        carouselCallFields("grid", { ...gridMaker, prompt: get(g, "prompt"), images: get(g, "images"), analysisUsd: get(g, "analysisUsd") }));
      gridImages = grid.image ?? null;
      const split = on(grid.image) ? await node("split", { op: "split", grids: grid.image }) : (await skip("split"), {} as Obj);
      gridSlides = split.urls ?? null;
    } else for (const k of ["gridRefs", "gridReading", "gridRead", "gridPlan", "grid", "split"]) await skip(k);

    return { slides, original: input("photo") ?? null, grids: gridImages, gridSlides };
  },
};

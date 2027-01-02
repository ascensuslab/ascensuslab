// The system workflow "Carousel · Nano Banana", version 3 — RAW (2026-10-07, Daniel: "one call is one node"). The photo
// is read by ONE `llm` step whose fields are its request (the reading text and the photo, built by the `reading`
// script from the plan; Gemini 3.8 Flash at 0.4; the strict reading schema); the `plan` script turns the answer into one
// prompt per slide (the fixed bases + the photo's facts + the slide's own pose) and the pictures each edit takes; then
// one Nano Banana 2 edit per slide, all at once (CP1), a slide the filter declines sent again once. The scripts' code is
// in the open (./scripts/carousel/*.js); the inputs are version 2's, key for key.
//   who (character) → reading → read "Read the photo" (llm) → plan → edit (model Nano Banana 2, map)
// Version 4 (CB4, 2026-12-02 — the owner's 2×2 grid, docs/carousel/C-grid-2x2.md): two more inputs, `grid` (grids of
// four, 0–3; 0 = none, the default) and `bust` (her "Bust, clothes grey" extra), and the grid's branch, skipped (`when`)
// without a grid: gridRefs (character: her face and that extra) → gridReading (script: the pictures and the reading
// request) → gridRead "Grid meta prompt" (llm, Gemini 3.8 Flash at 0.4, strict "grid_reading") → gridPlan (script: the
// grid prompt, one item per grid) → grid (model Nano Banana 2 at 4k, 3:4, map) → split (media: the grids, each cut into
// its four panels — a plain crop, lossless PNGs; four per grid in order). The slides' branch is skipped (`when`) for a plan with no style (Grid
// alone). Every grid step skips on a failure (onError: skip), so the slides made stay. The slides keep 1k (one place:
// this outline, the recipe's SETTINGS, lib/atlas nanoEditRequestBody); only the grid is 4k (src/lib/carousel/grid.ts).
// CB5b (2026-12-02, the Carousel templates — src/lib/carousel/templates.ts; still version 4: a run without it is a run
// as before): one more input, `templates` (json, optional, ≤ TEMPLATE_LIMITS.input characters) — the account's texts
// for the positions it presses: Now's "What Gemini is asked" (the reading's start), a style's ask, a picture prompt with
// its slots, the Grid's reader prompt and grid prompt, and its own positions (each a key in the plan, read like a pose
// style). The `reading` script checks it and hands it to `plan` (its output `templates`); `gridReading` reads the
// Grid's part and hands its prompt to `gridPlan` (its output `template`). Absent = the code's texts, byte for byte.
// CM1 (2026-12-12, the owner: "we should have freedom to … change the models"; still version 4, every input optional):
// `reader` (+ `readerName`) for both readings, `maker` / `makerSpec` / `makerName` / `size` for the slides, `gridMaker` /
// `gridMakerSpec` / `gridMakerName` / `gridSize` for the grid — Describe & generate's scheme (lib/carousel/makers.ts).
// The steps below keep today's models in their `with` (the outline History shows for a run of none of them); the recipe
// sends the picked ones. The cut slides are outputs now: the split writes one $0 row per panel (nodes/media.ts).
// CT1 (2026-12-18, each position its own model; still version 4): `slideModels` (json, optional) — the positions whose
// slides go on another model than `maker`, each { maker, makerSpec?, makerName?, size? } (lib/carousel/makers.ts).
import { MODELS } from "@/lib/llm-models";
import { GRID_ASPECT, GRID_MAX, GRID_MODEL, GRID_RESOLUTION } from "@/lib/carousel/grid";
import { READ_TEMPERATURE } from "@/lib/carousel/read";
import { MAX_CAROUSEL_SLIDES } from "@/lib/carousel/types";
import { TEMPLATE_LIMITS } from "@/lib/carousel/templates";
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { SCRIPTS } from "./scripts.generated";

/** the slides' branch runs for a plan with a style; the grid's for a grid counted (CB4) */
const STYLED = "$inputs.plan.styles";
const GRIDS = "$inputs.grid";

export const definition: WorkflowDefinition = {
  name: "Carousel · Nano Banana",
  slug: "carousel",
  version: 4,
  description: "Today's Carousel bar, raw: a photo, a character's face, a plan of styles and counts — the reading request built by a script, the photo read once by Gemini 3.8 Flash (its cost on the first slide's row), one prompt per slide planned by a script, then one edit per slide on the Nano Banana 2 model, all at once (a slide its filter declines is sent again once). With grids: the photo read once more for the owner's 2×2 grid, one Nano Banana 2 call at 4K per grid with her picture, her face and her bust picture, each grid cut into its four panels (four slides).",
  inputs: [
    { key: "photo", type: "image", widget: "photo", label: "Photo", required: true },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: true, roles: ["face"] },
    { key: "faceAssetId", type: "asset", widget: "face", label: "Face", note: "★ default when empty" },
    {
      key: "plan", type: "json", widget: "plan", label: "Plan", default: { styles: ["now", "big", "moment", "pro"], perStyle: 2 },
      note: "styles now ≤ 2 · big · moment · pro · angle · spot · prop, each × 1–6 (perStyle, or counts per style)",
    },
    { key: "grid", type: "number", widget: "number", label: "Grids", default: 0, min: 0, max: GRID_MAX, note: "2×2 grids at 4K, 0–3: each one call cut into four slides" },
    { key: "bust", type: "asset", widget: "extra", label: "Bust", note: "her bust-up (06, an extra id; NG1 — before it her “Bust, clothes grey” extra) — the grid's third picture" },
    {
      key: "templates", type: "json", label: "Templates", maxLength: TEMPLATE_LIMITS.input,
      note: "the account's texts for the positions (Studio › Templates › Carousels); empty = the built-in texts",
    },
    // CM1: the models, each optional (lib/carousel/makers.ts) — empty = today's
    { key: "reader", type: "text", widget: "text", label: "Reader", required: false, maxLength: 120, note: "CM1: a listed LLM that sees pictures and answers a JSON schema, for both readings; empty = Gemini 3.8 Flash" },
    { key: "readerName", type: "text", widget: "text", label: "Its name", required: false, maxLength: 120, note: "CM1: the reader's own name, for the try's lines" },
    { key: "maker", type: "text", widget: "text", label: "Slides model", required: false, maxLength: 160, note: "CM1: a picture model that takes her pictures; empty = Nano Banana 2" },
    { key: "makerSpec", type: "text", widget: "text", label: "Its fields", required: false, maxLength: 80, note: "CM1: images field|max|wh or ratio, read from its schema" },
    { key: "makerName", type: "text", widget: "text", label: "Its name", required: false, maxLength: 120, note: "CM1: the model's own name, for the try's lines" },
    { key: "size", type: "text", widget: "text", label: "Slides size", required: false, note: "CM1: W*H of its sizes, or ratio@resolution; empty = 3:4@1k" },
    { key: "slideModels", type: "json", label: "Each position's model", required: false, maxLength: 12000, note: "CT1: { <position>: { maker, makerSpec?, makerName?, size? } } — that position's slides on its own model" },
    { key: "gridMaker", type: "text", widget: "text", label: "Grid model", required: false, maxLength: 160, note: "CM1: a picture model that takes her pictures; empty = Nano Banana 2" },
    { key: "gridMakerSpec", type: "text", widget: "text", label: "Its fields", required: false, maxLength: 80, note: "CM1: images field|max|wh or ratio, read from its schema" },
    { key: "gridMakerName", type: "text", widget: "text", label: "Its name", required: false, maxLength: 120, note: "CM1: the model's own name, for the try's lines" },
    { key: "gridSize", type: "text", widget: "text", label: "Grid size", required: false, note: "CM1: W*H of its sizes, or ratio@resolution; empty = 3:4@4k" },
  ],
  steps: [
    {
      key: "who", kind: "character", title: "Character",
      with: { characters: [{ characterId: "$inputs.characterId", refAssets: { face: "$inputs.faceAssetId" } }] },
    },
    {
      key: "reading", kind: "script", title: "Build the reading",
      when: STYLED,
      with: {
        code: SCRIPTS["carousel/reading"],
        ports: {
          inputs: [{ key: "plan", type: "json" }, { key: "photo", type: "image" }, { key: "templates", type: "json", optional: true }],
          outputs: [
            { key: "text", type: "text" }, { key: "parts", type: "json" }, { key: "response_format", type: "json" },
            { key: "styles", type: "json" }, { key: "slides", type: "json" }, { key: "templates", type: "json" },
          ],
        },
        plan: "$inputs.plan",
        photo: "$inputs.photo",
        templates: "$inputs.templates",
      },
    },
    {
      key: "read", kind: "llm", title: "Read the photo",
      when: STYLED,
      with: {
        model: MODELS.carouselRead,
        parts: "$steps.reading.outputs.parts",
        temperature: READ_TEMPERATURE,
        response_format: "$steps.reading.outputs.response_format",
        usdOnRow: true,
      },
      retry: { on: "transient", times: 1 }, // E1: once more on a timeout / an unreachable LLM / "Ran out of time" (never a refusal or a decline)
    },
    {
      key: "plan", kind: "script", title: "Plan the slides",
      when: STYLED,
      with: {
        code: SCRIPTS["carousel/plan"],
        ports: {
          inputs: [
            { key: "answer", type: "json" },
            { key: "styles", type: "json" },
            { key: "slides", type: "json" },
            { key: "photo", type: "image" },
            { key: "face", type: "image", optional: true },
            { key: "usd", type: "number", optional: true },
            { key: "templates", type: "json", optional: true },
          ],
          outputs: [{ key: "slides", type: "json" }, { key: "analysis", type: "json" }, { key: "poses", type: "json" }, { key: "useRef", type: "boolean" }],
        },
        answer: "$steps.read.outputs.json",
        styles: "$steps.reading.outputs.styles",
        slides: "$steps.reading.outputs.slides",
        photo: "$inputs.photo",
        face: "$steps.who.outputs.job.characters[0].face.url",
        usd: "$steps.read.outputs.usd",
        templates: "$steps.reading.outputs.templates",
      },
    },
    {
      key: "edit", kind: "model", title: "Nano Banana 2",
      when: STYLED,
      map: "$steps.plan.outputs.slides",
      expect: "$inputs.plan",
      with: {
        model: "google/nano-banana-2/edit-developer",
        prompt: "$item.prompt",
        images: "$item.images",
        resolution: "1k",
        aspect_ratio: "3:4",
        seed: -1,
        top_p: 0.95,
        temperature: 1,
        thinking_level: "default",
        enable_web_search: false,
        characterId: "$inputs.characterId",
        analysisUsd: "$item.analysisUsd",
      },
      // a declined slide sent again once (RB2) — and (E1) a "Ran out of time" one; once in all
      retry: { on: ["declined", "transient"], times: 1 },
      timeoutS: 5400,
      onError: "skip",
      // CP1 (2026-11-29, Bartolic: "it needs to run all of them at once"): every slide in flight together
      concurrency: MAX_CAROUSEL_SLIDES,
    },
    // ── CB4: the 2×2 grid ──
    {
      key: "gridRefs", kind: "character", title: "Her bust picture", when: GRIDS,
      with: { characters: [{ characterId: "$inputs.characterId", refAssets: { face: "$inputs.faceAssetId" }, extras: ["$inputs.bust"] }] },
      onError: "skip",
    },
    {
      key: "gridReading", kind: "script", title: "The grid's pictures and reading", when: GRIDS,
      with: {
        code: SCRIPTS["carousel/grid-reading"],
        ports: {
          inputs: [
            { key: "photo", type: "image" }, { key: "face", type: "image", optional: true }, { key: "extras", type: "json", optional: true },
            { key: "templates", type: "json", optional: true },
          ],
          outputs: [
            { key: "text", type: "text" }, { key: "parts", type: "json" }, { key: "response_format", type: "json" }, { key: "images", type: "json" },
            { key: "template", type: "text" },
          ],
        },
        photo: "$inputs.photo",
        face: "$steps.gridRefs.outputs.job.characters[0].face.url",
        extras: "$steps.gridRefs.outputs.extras",
        templates: "$inputs.templates",
      },
      onError: "skip",
    },
    {
      // each grid step after the pictures runs on the step before it: her bust missing → the pictures step says why,
      // and the paid reading, the grid and the cut are never sent
      key: "gridRead", kind: "llm", title: "Grid meta prompt", when: "$steps.gridReading.outputs.parts",
      with: {
        model: MODELS.carouselRead,
        parts: "$steps.gridReading.outputs.parts",
        temperature: READ_TEMPERATURE,
        response_format: "$steps.gridReading.outputs.response_format",
        usdOnRow: true,
      },
      retry: { on: "transient", times: 1 },
      onError: "skip",
    },
    {
      key: "gridPlan", kind: "script", title: "Write the grid's prompt", when: "$steps.gridRead.outputs.json",
      with: {
        code: SCRIPTS["carousel/grid-prompt"],
        ports: {
          inputs: [
            { key: "answer", type: "json" }, { key: "grid", type: "number" }, { key: "images", type: "json" }, { key: "usd", type: "number", optional: true },
            { key: "template", type: "text", optional: true },
          ],
          outputs: [{ key: "grids", type: "json" }, { key: "prompt", type: "text" }, { key: "reading", type: "json" }],
        },
        answer: "$steps.gridRead.outputs.json",
        grid: "$inputs.grid",
        images: "$steps.gridReading.outputs.images",
        usd: "$steps.gridRead.outputs.usd",
        template: "$steps.gridReading.outputs.template",
      },
      onError: "skip",
    },
    {
      key: "grid", kind: "model", title: "Grid", when: "$steps.gridPlan.outputs.grids",
      map: "$steps.gridPlan.outputs.grids",
      expect: "$inputs.grid",
      with: {
        model: GRID_MODEL,
        prompt: "$item.prompt",
        images: "$item.images",
        resolution: GRID_RESOLUTION,
        aspect_ratio: GRID_ASPECT,
        seed: -1,
        top_p: 0.95,
        temperature: 1,
        thinking_level: "default",
        enable_web_search: false,
        characterId: "$inputs.characterId",
        analysisUsd: "$item.analysisUsd",
      },
      // as a slide: a declined or out-of-time grid sent again once; one that still fails is left out
      retry: { on: ["declined", "transient"], times: 1 },
      timeoutS: 5400,
      onError: "skip",
      concurrency: GRID_MAX,
    },
    {
      key: "split", kind: "media", title: "Cut into 4", when: "$steps.grid.outputs.image",
      with: { op: "split", grids: "$steps.grid.outputs.image" },
      onError: "skip",
    },
  ],
  outputs: [
    { key: "slides", from: "$steps.edit.outputs.image" },
    { key: "original", from: "$inputs.photo" },
    { key: "grids", from: "$steps.grid.outputs.image" },
    { key: "gridSlides", from: "$steps.split.outputs.urls" },
  ],
};

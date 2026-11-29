// Recipe · Carousel · Nano Banana — a photo, a character's face and a plan of styles → one Nano Banana 2 edit per slide.
// The steps: read the character · build the reading request (a script) · Gemini reads the photo once · one prompt per
// slide (a script) · the slides, all at once (a slide the filter declines is sent again once; one that still fails
// is left out). The run's inputs are the built-in "carousel" definition's (src/lib/workflows/builtins/carousel.ts).
import { READ_TEMPERATURE } from "@/lib/carousel/read";
import { MODELS } from "@/lib/llm-models";
import planSlides from "@/lib/workflows/builtins/scripts/carousel/plan.js";
import buildReading from "@/lib/workflows/builtins/scripts/carousel/reading.js";
import { get, type Obj } from "./fields";
import type { Recipe } from "./runtime";

/** what you change most (how many slides at once and the retry are the outline's: all of them (CP1), retry once) */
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
} as const;

export const carousel: Recipe = {
  slug: "carousel",
  name: "Carousel · Nano Banana",
  settings: SETTINGS,
  outline: { slug: "carousel", version: 3 },
  async run({ input, node, code, map }) {
    const who = await node("who", { characters: [{ characterId: input("characterId"), refAssets: { face: input("faceAssetId") } }] });

    const reading = await code("reading", buildReading, { plan: input("plan"), photo: input("photo") });

    const read = await node("read", {
      model: SETTINGS.readModel, parts: reading.parts, temperature: SETTINGS.readTemperature, response_format: reading.response_format, usdOnRow: true,
    });

    const plan = await code("plan", planSlides, {
      answer: read.json, styles: reading.styles, slides: reading.slides, photo: input("photo"),
      face: get(who.job, "characters", 0, "face", "url"), usd: read.usd,
    });

    const edit = await map<Obj>("edit", plan.slides, (slide) => ({
      model: SETTINGS.slideModel,
      prompt: get(slide, "prompt"),
      images: get(slide, "images"),
      resolution: SETTINGS.resolution,
      aspect_ratio: SETTINGS.aspectRatio,
      seed: -1,
      top_p: SETTINGS.topP,
      temperature: SETTINGS.temperature,
      thinking_level: "default",
      enable_web_search: false,
      characterId: input("characterId"),
      analysisUsd: get(slide, "analysisUsd"),
    }));

    return { slides: edit.image ?? null, original: input("photo") ?? null };
  },
};

// The system workflow "Carousel · Nano Banana", version 3 — RAW (2026-10-07, Daniel: "one call is one node"). The photo
// is read by ONE `llm` step whose fields are its request (the reading text and the photo, built by the `reading`
// script from the plan; Gemini 3.8 Flash at 0.4; the strict reading schema); the `plan` script turns the answer into one
// prompt per slide (the fixed bases + the photo's facts + the slide's own pose) and the pictures each edit takes; then
// one Nano Banana 2 edit per slide, all at once (CP1), a slide the filter declines sent again once. The scripts' code is
// in the open (./scripts/carousel/*.js); the inputs are version 2's, key for key.
//   who (character) → reading → read "Read the photo" (llm) → plan → edit (model Nano Banana 2, map)
import { MODELS } from "@/lib/llm-models";
import { READ_TEMPERATURE } from "@/lib/carousel/read";
import { MAX_CAROUSEL_SLIDES } from "@/lib/carousel/types";
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { SCRIPTS } from "./scripts.generated";

export const definition: WorkflowDefinition = {
  name: "Carousel · Nano Banana",
  slug: "carousel",
  version: 3,
  description: "Today's Carousel bar, raw: a photo, a character's face, a plan of styles and counts — the reading request built by a script, the photo read once by Gemini 3.8 Flash (its cost on the first slide's row), one prompt per slide planned by a script, then one edit per slide on the Nano Banana 2 model, all at once (a slide its filter declines is sent again once).",
  inputs: [
    { key: "photo", type: "image", widget: "photo", label: "Photo", required: true },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: true, roles: ["face"] },
    { key: "faceAssetId", type: "asset", widget: "face", label: "Face", note: "★ default when empty" },
    {
      key: "plan", type: "json", widget: "plan", label: "Plan", default: { styles: ["now", "big", "moment", "pro"], perStyle: 2 },
      note: "styles now ≤ 2 · big · moment · pro · angle · spot · prop, each × 1–6 (perStyle, or counts per style)",
    },
  ],
  steps: [
    {
      key: "who", kind: "character", title: "Character",
      with: { characters: [{ characterId: "$inputs.characterId", refAssets: { face: "$inputs.faceAssetId" } }] },
    },
    {
      key: "reading", kind: "script", title: "Build the reading",
      with: {
        code: SCRIPTS["carousel/reading"],
        ports: {
          inputs: [{ key: "plan", type: "json" }, { key: "photo", type: "image" }],
          outputs: [
            { key: "text", type: "text" }, { key: "parts", type: "json" }, { key: "response_format", type: "json" },
            { key: "styles", type: "json" }, { key: "slides", type: "json" },
          ],
        },
        plan: "$inputs.plan",
        photo: "$inputs.photo",
      },
    },
    {
      key: "read", kind: "llm", title: "Read the photo",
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
          ],
          outputs: [{ key: "slides", type: "json" }, { key: "analysis", type: "json" }, { key: "poses", type: "json" }, { key: "useRef", type: "boolean" }],
        },
        answer: "$steps.read.outputs.json",
        styles: "$steps.reading.outputs.styles",
        slides: "$steps.reading.outputs.slides",
        photo: "$inputs.photo",
        face: "$steps.who.outputs.job.characters[0].face.url",
        usd: "$steps.read.outputs.usd",
      },
    },
    {
      key: "edit", kind: "model", title: "Nano Banana 2",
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
  ],
  outputs: [
    { key: "slides", from: "$steps.edit.outputs.image" },
    { key: "original", from: "$inputs.photo" },
  ],
};

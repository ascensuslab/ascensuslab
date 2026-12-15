// The system workflow "Qwen 2.1" (Q21, 2026-12-14): the Image Studio's Qwen 2.1 engine. One photo + her pictures (the
// face, the body and the expressions the bar shows — the Qwen 2.1 consumer's picks, by asset id) → Gemini 3.8 Flash
// writes the swap prompt with the bfs_fullbody sheet (the Image built-in's own writer: the same message script, system,
// temperature, tokens and seed) → the Qwen 2.1 BFS head-swap worker on the account's RunPod endpoint, one job per try.
// The step keys mirror Krea 2 / Character swap (describe · paragraph · swapPrompt · swaps · swapCheck) so the Studio's
// tries, Stop before generating and the live RunPod progress read it as they read those; `who` and `message` come first.
// The worker and its graph are unchanged (docs/SWAP_QWEN21.md); the recipe is src/lib/recipes/qwen21.ts.
// Q21o (v2, 2026-12-15): an outfit picture (the old Image Studio's Clothing) — the writer sees it after her pictures (the
// sheet's ADDITIONAL line: a garment to dress her in) and the worker gets it as its clothing picture; none = the photo's
// clothes stay.

import { MODELS } from "@/lib/llm-models";
import { QWEN21_DEFAULT_STEPS, QWEN21_MAX_TAKES, QWEN21_SLUG, QWEN21_STEP_CHOICES, QWEN21_VERSION } from "@/lib/qwen21/constants";
import { BFS_FULLBODY_TEMPLATE } from "@/lib/swap/bfsFullbodyTemplate";
import { SWAP_PROMPT_MAX_TOKENS, SWAP_PROMPT_SEED, SWAP_PROMPT_TEMPERATURE, composeSystem } from "@/lib/swapPrompt";
import { SCRIPTS } from "@/lib/workflows/builtins/scripts.generated";
import type { StepSpec, WorkflowDefinition } from "@/lib/workflows/types";


const RETRY = { on: "transient", times: 1 } as const;
const P = "$steps.who.outputs.job.characters[0]";
const code = "// runs in src/lib/recipes/qwen21.ts";
const script = (key: string, title: string, inputs: string[], outputs: string[]): StepSpec => ({
  key,
  kind: "script",
  title,
  with: {
    code,
    ports: {
      inputs: inputs.map((k) => ({ key: k, type: "any", optional: true })),
      outputs: outputs.map((k) => ({ key: k, type: "any" })),
    },
  },
});

export const definition: WorkflowDefinition = {
  name: "Qwen 2.1",
  slug: QWEN21_SLUG,
  version: QWEN21_VERSION,
  description:
    "Her into the photo on our own GPU: Gemini 3.8 Flash writes the swap prompt from the photo and her face, body and expressions (the bfs_fullbody sheet) and the outfit when one is given, then the Qwen 2.1 BFS head-swap worker runs on your RunPod endpoint, one job per try.",
  inputs: [
    { key: "place", type: "image", widget: "upload", label: "Photo", required: true, note: "the person in it is replaced by her" },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: true, roles: ["head", "body", "expressions"] },
    { key: "refAssets", type: "json", widget: "refs", label: "Her pictures", required: false, note: "the picture per slot { face, body, expressions } (her pick for Qwen 2.1 when empty)" },
    { key: "outfit", type: "image", widget: "upload", label: "Her outfit", required: false, note: "Q21o: the clothing she wears instead of the photo's, after her pictures (none = the photo's clothes stay)" },
    { key: "steps", type: "number", widget: "cells", label: "Steps", default: QWEN21_DEFAULT_STEPS, options: [...QWEN21_STEP_CHOICES], min: 4, max: 200 },
    { key: "takes", type: "number", widget: "number", label: "Tries", min: 1, max: QWEN21_MAX_TAKES, default: 1 },
    { key: "paragraph", type: "text", widget: "textarea", label: "Written prompt to reuse", required: false, maxLength: 12000 },
    { key: "prompt", type: "text", widget: "textarea", label: "Finished prompt", required: false, maxLength: 20000, note: "a finished prompt skips the writer" },
  ],
  steps: [
    {
      key: "who", kind: "character", title: "Her pictures",
      with: {
        characters: [{ characterId: "$inputs.characterId", refAssets: "$inputs.refAssets" }],
        need: ["face"],
      },
    },
    {
      key: "message", kind: "script", title: "Build the writer message",
      with: {
        code: SCRIPTS["image/message"],
        ports: {
          inputs: [
            { key: "photo", type: "image" },
            { key: "face", type: "image", optional: true },
            { key: "body", type: "image", optional: true },
            { key: "expressions", type: "image", optional: true },
            { key: "outfit", type: "image", optional: true },
            { key: "herExtras", type: "json", optional: true },
            { key: "extras", type: "images", optional: true },
            { key: "kinds", type: "json", optional: true },
            { key: "task", type: "text", optional: true },
            { key: "override", type: "text", optional: true },
            { key: "sheet", type: "text", optional: true },
          ],
          outputs: [{ key: "parts", type: "json" }, { key: "needWriter", type: "boolean" }, { key: "prefix", type: "text" }, { key: "system", type: "text" }, { key: "extras", type: "images" }],
        },
        photo: "$inputs.place",
        face: `${P}.face.url`,
        body: `${P}.body.url`,
        expressions: `${P}.expressions.url`,
        outfit: "$inputs.outfit",
        herExtras: "$steps.who.outputs.extras",
        kinds: "$steps.who.outputs.kinds",
        override: "$inputs.prompt",
        sheet: composeSystem(BFS_FULLBODY_TEMPLATE).system,
      },
    },
    {
      key: "describe", kind: "llm", title: "Gemini 3.8 Flash writes the swap prompt",
      with: {
        model: MODELS.swapPrompt,
        system: "$steps.message.outputs.system",
        parts: "$steps.message.outputs.parts",
        temperature: SWAP_PROMPT_TEMPERATURE,
        max_tokens: SWAP_PROMPT_MAX_TOKENS,
        seed: SWAP_PROMPT_SEED,
        usdOnRow: true,
      },
      retry: RETRY,
      timeoutS: 300,
    },
    script("paragraph", "The written prompt", ["text", "given", "prompt"], ["paragraph", "from"]),
    script("swapPrompt", "The full prompt", ["paragraph", "prefix", "prompt", "takes", "usd", "model"], ["prompt", "promptMeta", "takes"]),
    {
      key: "swaps", kind: "gpu", title: "Qwen 2.1 (RunPod)",
      map: "$steps.swapPrompt.outputs.takes",
      concurrency: QWEN21_MAX_TAKES,
      with: {
        worker: "qwen21-bfs",
        canvas: "$inputs.place",
        head: `${P}.face.url`,
        body: `${P}.body.url`,
        expressions: `${P}.expressions.url`,
        clothing: "$inputs.outfit",
        extras: "$steps.message.outputs.extras",
        prompt: "$steps.swapPrompt.outputs.prompt",
        steps: "$inputs.steps",
        batch: 1,
        characterId: "$steps.who.outputs.characterId",
        refAssets: "$steps.who.outputs.refAssets",
        promptMeta: "$steps.swapPrompt.outputs.promptMeta",
      },
      retry: RETRY,
      timeoutS: 5400,
      onError: "skip",
    },
    script("swapCheck", "The tries that came back", ["urls", "errors"], ["urls", "count"]),
  ],
  outputs: [{ key: "swaps", from: "$steps.swapCheck.outputs.urls" }],
};

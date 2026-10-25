// The system workflow "Image · Qwen 2.1", version 3 — RAW (2026-10-07, Daniel: "everything needs to be raw. We have to
// see every call exactly how it is — exactly which text gets into Gemini"). The prompt writer is ONE `llm` step whose
// fields are its request (the bfs_fullbody system prompt, verbatim; the pictures after their <imageN> tags; the notes;
// Gemini 3.8 Flash at 0.4, 8192 tokens, seed 0); the message and the final prompt are `script` steps whose code is in
// the open (./scripts/image/*.js). A hand-written prompt skips the writer (the step's `when`). The system text is
// IMPORTED from src/lib/swapPrompt.ts (composeSystem of the template — the Image bar's own); the inputs are version 2's,
// key for key; only the notes that named the old switch changed.
//   who (character) → message → write "Write the prompt" (llm) → final → swap (gpu Qwen 2.1)
// AR1 (2026-10-24, version 4 — Daniel: "they are engraved in there … multiple choices"): the references are a choice —
// the face is required (Qwen 2.1's head swap), the body / expressions / solo / full sheets go when picked (refAssets:
// null = not sent; solo / full only when named); `need` = the face only. The pictures that go are numbered 1..N with no
// gaps (the message script, the gpu step's graph — src/lib/swapGraph.ts swapRefsOf), and the writer's system is the
// message script's `system`: the bfs_fullbody sheet (`sheet`, composeSystem's text, imported as before) with its slot
// list following the pictures (src/lib/swap/sheet.ts — the standard set gives the same text, byte for byte).
// EX1 (2026-10-25, version 5 — opus5-changes/2026-10-25-extras/BRIEFS.md; Daniel: "in the character, there should be
// face, body, expressions, and like extra"): the three slots are POSITIONS — refAssets { face, body, expressions } may
// name any picture of hers (her full-sheet extra as the face); her extras (`extraAssets`: ids of her extra pictures) go
// after the clothing with their labels, before the run's own `extras` (≤ 5 together); the message script reads the
// slots' kinds (`kinds` — "kind ≠ slot") and gives the gpu step the extras in order. AR1's solo / full are gone.
import { MODELS } from "@/lib/llm-models";
import { BFS_FULLBODY_TEMPLATE } from "@/lib/swap/bfsFullbodyTemplate";
import { SWAP_PROMPT_MAX_TOKENS, SWAP_PROMPT_SEED, SWAP_PROMPT_TEMPERATURE, composeSystem } from "@/lib/swapPrompt";
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { SCRIPTS } from "./scripts.generated";

const P = "$steps.who.outputs.job.characters[0]";

export const definition: WorkflowDefinition = {
  name: "Image · Qwen 2.1",
  slug: "image",
  version: 5,
  description: "Today's Image bar, raw: a photo, a character (the picture per slot — her face by default, any picture of hers in the Face, Body and Expressions slots — and the extras of hers you pick), clothing on or off, extras, notes — the writer's message and its sheet built by a script, the prompt written by Gemini 3.8 Flash from the notes and the pictures (a hand-written prompt skips it), the final prompt assembled by a script, then one job of the Qwen 2.1 swap worker on our own GPU.",
  inputs: [
    { key: "photo", type: "image", widget: "photo", label: "Photo", required: true, note: "the canvas — the person in it is replaced" },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: true, roles: ["head", "body", "expressions"] },
    { key: "refAssets", type: "json", widget: "refs", label: "Versions", note: "the picture per slot { face, body, expressions } — any of hers (★ default when empty; null = none in that slot)" },
    { key: "extraAssets", type: "json", widget: "refs", label: "Her extras", required: false, maxItems: 5, note: "her extra pictures to send (their ids), each with its label, after the clothing" },
    { key: "outfitId", type: "outfit", widget: "outfit", label: "Clothing", required: false, note: "an outfit picture; the clothing switch = send it or not" },
    { key: "extras", type: "list", item: "image", widget: "refs-grid", label: "Extras", maxItems: 5 },
    { key: "task", type: "text", widget: "notes", label: "Notes", maxLength: 2000, note: "what to change; the prompt is written from it + the pictures" },
    { key: "prompt", type: "text", widget: "prompt", label: "Prompt", required: false, maxLength: 20000, note: "a hand-written prompt skips the writer" },
    { key: "steps", type: "number", widget: "cells", label: "Steps", default: 80, options: [20, 40, 60, 80], min: 4, max: 200 },
    { key: "batch", type: "number", widget: "cells", label: "Batch", default: 1, min: 1, max: 3 },
    { key: "seed", type: "number", widget: "seed", label: "Seed", required: false },
    { key: "lutStrength", type: "number", widget: "slider", label: "LUT", step: 0.05, default: 0.3, advanced: true, min: 0, max: 1 },
    { key: "megapixels", type: "number", widget: "slider", label: "Size", step: 0.05, advanced: true, min: 0.25, max: 2.5, note: "empty = the template's 1.4 MP" },
  ],
  steps: [
    {
      key: "who", kind: "character", title: "Character",
      with: {
        characters: [{ characterId: "$inputs.characterId", outfitId: "$inputs.outfitId", refAssets: "$inputs.refAssets", extras: "$inputs.extraAssets" }],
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
        photo: "$inputs.photo",
        face: `${P}.face.url`,
        body: `${P}.body.url`,
        expressions: `${P}.expressions.url`,
        outfit: `${P}.outfit.url`,
        herExtras: "$steps.who.outputs.extras",
        extras: "$inputs.extras",
        kinds: "$steps.who.outputs.kinds",
        task: "$inputs.task",
        override: "$inputs.prompt",
        sheet: composeSystem(BFS_FULLBODY_TEMPLATE).system,
      },
    },
    {
      key: "write", kind: "llm", title: "Write the prompt",
      with: {
        model: MODELS.swapPrompt,
        system: "$steps.message.outputs.system",
        parts: "$steps.message.outputs.parts",
        temperature: SWAP_PROMPT_TEMPERATURE,
        max_tokens: SWAP_PROMPT_MAX_TOKENS,
        seed: SWAP_PROMPT_SEED,
        usdOnRow: true,
      },
      when: "$steps.message.outputs.needWriter",
      retry: { on: "transient", times: 1 }, // E1: once more on a timeout / an unreachable LLM / "Ran out of time" (never a refusal or a decline)
    },
    {
      key: "final", kind: "script", title: "Final prompt",
      with: {
        code: SCRIPTS["image/final"],
        ports: {
          inputs: [
            { key: "reply", type: "text", optional: true },
            { key: "prefix", type: "text", optional: true },
            { key: "override", type: "text", optional: true },
            { key: "usd", type: "number", optional: true },
            { key: "model", type: "text", optional: true },
          ],
          outputs: [{ key: "prompt", type: "text" }, { key: "promptMeta", type: "json" }, { key: "writerUsd", type: "number" }],
        },
        reply: "$steps.write.outputs.text",
        prefix: "$steps.message.outputs.prefix",
        override: "$inputs.prompt",
        usd: "$steps.write.outputs.usd",
        model: "$steps.write.outputs.model",
      },
    },
    {
      key: "swap", kind: "gpu", title: "Qwen 2.1",
      with: {
        worker: "qwen21-bfs",
        canvas: "$inputs.photo",
        head: `${P}.face.url`,
        body: `${P}.body.url`,
        expressions: `${P}.expressions.url`,
        clothing: `${P}.outfit.url`,
        extras: "$steps.message.outputs.extras",
        prompt: "$steps.final.outputs.prompt",
        seed: "$inputs.seed",
        batch: "$inputs.batch",
        steps: "$inputs.steps",
        lutStrength: "$inputs.lutStrength",
        megapixels: "$inputs.megapixels",
        characterId: "$steps.who.outputs.characterId",
        refAssets: "$steps.who.outputs.refAssets",
        outfitId: "$inputs.outfitId",
        task: "$inputs.task",
        promptMeta: "$steps.final.outputs.promptMeta",
      },
      retry: { on: "transient", times: 1 }, // E1: once more on a timeout / an unreachable LLM / "Ran out of time" (never a refusal or a decline)
      timeoutS: 5400,
    },
  ],
  outputs: [
    { key: "graded", from: "$steps.swap.outputs.graded" },
    { key: "raw", from: "$steps.swap.outputs.raw" },
    { key: "prompt", from: "$steps.final.outputs.prompt" },
  ],
};

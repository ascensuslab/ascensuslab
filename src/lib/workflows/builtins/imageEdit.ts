// The system workflow "Image · Edit" (`builtin:image-edit`), version 1 — slice AR2, 2026-10-24 (opus5-changes/
// 2026-10-24-adam-review/BRIEFS.md "AR2"; Daniel: "we should have Nano Banana, we should have Grok image, we should have
// ChatGPT image. All of them should be available."). The Studio's Image mode beside Qwen 2.1 (builtin:image): a photo,
// a character's pictures (every role a choice, the face too), clothing, extras, notes → the pictures in order and the
// writer's request built by a script → the prompt written by Gemini 3.8 Flash with the chosen model's instruction sheet
// (src/lib/imageEdit/sheet.ts — a hand-written prompt skips it) → the final prompt (a script) → ONE run of the chosen
// edit model on the user's own key (src/lib/imageEdit/models.ts: Nano Banana 2 · Grok Imagine Image 2.0 · GPT Image 2),
// the pictures as its picture list (the photo first), its own settings from `settings`.
//   who (character) → message → write "Write the prompt" (llm) → final → edit (model, the chosen one)
// RAW: the sheet's texts and the models' facts ride as literal fields of the message / final steps (builtins.ts pins
// them to src/lib/imageEdit/*.ts); the logic is in the open (./scripts/image-edit/*.js). The model step's model is the
// `model` input (its exact ports are known when the run reaches it); the dry run prices it on the user's key (QP1 — the
// model and its settings resolve from the inputs).
// EX1 (2026-10-25, version 2 — opus5-changes/2026-10-25-extras/BRIEFS.md): the three slots are POSITIONS (refAssets may
// name any picture of hers in any slot); her extras (`extraAssets`) go after the clothing with their labels, before the
// run's own `extras`; the message script reads the slots' kinds (`kinds`) and the crossing suffixes (`cross`). AR1's solo
// / full are gone.
import { MODELS } from "@/lib/llm-models";
import { EDIT_MODELS, EDIT_MODEL_FACTS, EDIT_PROMPT_MAX } from "@/lib/imageEdit/models";
import { EDIT_CROSS, EDIT_FIRST, EDIT_LINES, EDIT_NAMING, EDIT_SHEET } from "@/lib/imageEdit/sheet";
import { MODEL_RUN_TIMEOUT_MS } from "@/lib/wanSettle";
import type { WorkflowDefinition } from "@/lib/workflows/types";
import { SCRIPTS } from "./scripts.generated";

const P = "$steps.who.outputs.job.characters[0]";
/** the writer's sampling (the swap writer's: 0.4, seed 0; a paragraph needs far fewer tokens than its 8192) */
export const EDIT_WRITER = { temperature: 0.4, max_tokens: 2048, seed: 0 } as const;

export const definition: WorkflowDefinition = {
  name: "Image · Edit",
  slug: "image-edit",
  version: 2,
  description: "A photo, a character (the picture per slot — any of hers in the Face, Body and Expressions slots, each one optional — and the extras of hers you pick), clothing on or off, extras, notes — the pictures in order and the writer's request built by a script, the prompt written by Gemini 3.8 Flash for the chosen model (a hand-written prompt skips it), then one edit by Nano Banana 2, Grok Imagine Image 2.0 or GPT Image 2 on your key, the photo first in its picture list.",
  inputs: [
    { key: "photo", type: "image", widget: "photo", label: "Photo", required: true, note: "the picture the model edits — the person in it becomes her" },
    { key: "characterId", type: "character", widget: "character", label: "Character", required: true, roles: ["face", "body", "expressions"] },
    { key: "refAssets", type: "json", widget: "refs", label: "Versions", note: "the picture per slot — any of hers (★ default when empty); null = that slot is not sent, the face too" },
    { key: "extraAssets", type: "json", widget: "refs", label: "Her extras", required: false, maxItems: 5, note: "her extra pictures to send (their ids), each with its label, after the clothing" },
    { key: "outfitId", type: "outfit", widget: "outfit", label: "Clothing", required: false, note: "an outfit picture; the clothing switch = send it or not" },
    { key: "extras", type: "list", item: "image", widget: "refs-grid", label: "Extras", maxItems: 5 },
    { key: "task", type: "text", widget: "notes", label: "Notes", maxLength: 2000, note: "what to change; the prompt is written from it + the pictures" },
    { key: "prompt", type: "text", widget: "prompt", label: "Prompt", required: false, maxLength: EDIT_PROMPT_MAX, note: "a hand-written prompt skips the writer" },
    {
      key: "model", type: "select", widget: "select", label: "Model", required: true, default: EDIT_MODELS[0].id, options: EDIT_MODELS.map((m) => m.id),
      note: EDIT_MODELS.map((m) => m.label).join(" · "),
    },
    { key: "settings", type: "json", widget: "json", label: "Settings", required: false, note: "the model's own settings by their names (aspect_ratio, resolution, quality, size — its schema); empty = its defaults" },
  ],
  steps: [
    {
      key: "who", kind: "character", title: "Character",
      with: { characters: [{ characterId: "$inputs.characterId", outfitId: "$inputs.outfitId", refAssets: "$inputs.refAssets", extras: "$inputs.extraAssets" }] },
    },
    {
      key: "message", kind: "script", title: "Build the writer message",
      with: {
        code: SCRIPTS["image-edit/message"],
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
            { key: "refAssets", type: "json", optional: true },
            { key: "task", type: "text", optional: true },
            { key: "override", type: "text", optional: true },
            { key: "model", type: "text" },
            { key: "models", type: "json" },
            { key: "sheet", type: "text" },
            { key: "first", type: "json" },
            { key: "lines", type: "json" },
            { key: "naming", type: "json" },
            { key: "cross", type: "json", optional: true },
          ],
          outputs: [
            { key: "parts", type: "json" }, { key: "needWriter", type: "boolean" }, { key: "system", type: "text" },
            { key: "images", type: "images" }, { key: "image_urls", type: "images" }, { key: "roles", type: "json" }, { key: "count", type: "number" },
          ],
        },
        photo: "$inputs.photo",
        face: `${P}.face.url`,
        body: `${P}.body.url`,
        expressions: `${P}.expressions.url`,
        outfit: `${P}.outfit.url`,
        herExtras: "$steps.who.outputs.extras",
        extras: "$inputs.extras",
        kinds: "$steps.who.outputs.kinds",
        refAssets: "$inputs.refAssets",
        task: "$inputs.task",
        override: "$inputs.prompt",
        model: "$inputs.model",
        models: EDIT_MODEL_FACTS,
        sheet: EDIT_SHEET,
        first: EDIT_FIRST,
        lines: EDIT_LINES,
        naming: EDIT_NAMING,
        cross: EDIT_CROSS,
      },
    },
    {
      key: "write", kind: "llm", title: "Write the prompt",
      with: {
        model: MODELS.swapPrompt,
        system: "$steps.message.outputs.system",
        parts: "$steps.message.outputs.parts",
        temperature: EDIT_WRITER.temperature,
        max_tokens: EDIT_WRITER.max_tokens,
        seed: EDIT_WRITER.seed,
        usdOnRow: true,
      },
      when: "$steps.message.outputs.needWriter",
      retry: { on: "transient", times: 1 }, // E1: once more on a timeout / an unreachable LLM / "Ran out of time" (never a refusal or a decline)
    },
    {
      key: "final", kind: "script", title: "Final prompt",
      with: {
        code: SCRIPTS["image-edit/final"],
        ports: {
          inputs: [
            { key: "reply", type: "text", optional: true },
            { key: "override", type: "text", optional: true },
            { key: "model", type: "text" },
            { key: "models", type: "json" },
          ],
          outputs: [{ key: "prompt", type: "text" }],
        },
        reply: "$steps.write.outputs.text",
        override: "$inputs.prompt",
        model: "$inputs.model",
        models: EDIT_MODEL_FACTS,
      },
    },
    {
      key: "edit", kind: "model", title: "Image edit",
      with: {
        model: "$inputs.model",
        inputs: "$inputs.settings",
        prompt: "$steps.final.outputs.prompt",
        images: "$steps.message.outputs.images",
        image_urls: "$steps.message.outputs.image_urls",
        characterId: "$inputs.characterId",
        analysisUsd: "$steps.write.outputs.usd",
      },
      retry: { on: "transient", times: 1 }, // E1: once more on a timeout / "Ran out of time" before anything was sent
      timeoutS: MODEL_RUN_TIMEOUT_MS / 1000,
    },
  ],
  outputs: [
    { key: "image", from: "$steps.edit.outputs.image" },
    { key: "images", from: "$steps.edit.outputs.images" },
    { key: "prompt", from: "$steps.final.outputs.prompt" },
  ],
};

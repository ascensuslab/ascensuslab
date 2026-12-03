// Recipe · Image · Edit — a photo and a character → one edit by Nano Banana 2, Grok Imagine Image 2.0 or GPT Image 2 on
// the user's key, the person in the photo becoming her. The steps: read the character · the pictures in order and the
// writer's message (a script) · when no prompt was written by hand, the writer (Gemini) writes it for the chosen model
// · the final prompt · the edit. The run's inputs are the built-in "image-edit" definition's
// (src/lib/workflows/builtins/imageEdit.ts).
import { EDIT_MODEL_FACTS } from "@/lib/imageEdit/models";
import { EDIT_CROSS, EDIT_FIRST, EDIT_LINES, EDIT_NAMING, EDIT_SHEET } from "@/lib/imageEdit/sheet";
import { MODELS } from "@/lib/llm-models";
import { EDIT_WRITER } from "@/lib/workflows/builtins/imageEdit";
import finalPrompt from "@/lib/workflows/builtins/scripts/image-edit/final.js";
import writerMessage from "@/lib/workflows/builtins/scripts/image-edit/message.js";
import { get, on } from "./fields";
import type { Recipe } from "./runtime";

/** what you change most (the edit model itself is the run's `model` input: Studio's picker) */
export const SETTINGS = {
  /** the model that writes the edit prompt */
  writerModel: MODELS.swapPrompt,
  writerTemperature: EDIT_WRITER.temperature,
  writerMaxTokens: EDIT_WRITER.max_tokens,
  writerSeed: EDIT_WRITER.seed,
} as const;

export const imageEdit: Recipe = {
  slug: "image-edit",
  name: "Image · Edit",
  settings: SETTINGS,
  outline: { slug: "image-edit", version: 2 },
  finals: ["edit"],
  async run({ input, node, code, skip }) {
    const who = await node("who", {
      characters: [{ characterId: input("characterId"), outfitId: input("outfitId"), refAssets: input("refAssets"), extras: input("extraAssets") }],
    });
    const her = get(who.job, "characters", 0);

    const message = await code("message", writerMessage, {
      photo: input("photo"),
      face: get(her, "face", "url"), body: get(her, "body", "url"), expressions: get(her, "expressions", "url"), outfit: get(her, "outfit", "url"),
      herExtras: who.extras, extras: input("extras"), kinds: who.kinds, refAssets: input("refAssets"), task: input("task"), override: input("prompt"),
      model: input("model"), models: EDIT_MODEL_FACTS, sheet: EDIT_SHEET, first: EDIT_FIRST, lines: EDIT_LINES, naming: EDIT_NAMING, cross: EDIT_CROSS,
    });

    let write: Record<string, unknown> = {};
    if (on(message.needWriter)) {
      write = await node("write", {
        model: SETTINGS.writerModel, system: message.system, parts: message.parts,
        temperature: SETTINGS.writerTemperature, max_tokens: SETTINGS.writerMaxTokens, seed: SETTINGS.writerSeed, usdOnRow: true,
      });
    } else await skip("write");

    const final = await code("final", finalPrompt, { reply: write.text, override: input("prompt"), model: input("model"), models: EDIT_MODEL_FACTS });

    const edit = await node("edit", {
      model: input("model"),
      inputs: input("settings"),
      prompt: final.prompt,
      images: message.images,
      image_urls: message.image_urls,
      characterId: input("characterId"),
      analysisUsd: write.usd,
    });

    return { image: edit.image ?? null, images: edit.images ?? null, prompt: final.prompt ?? null };
  },
};

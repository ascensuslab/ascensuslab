// Recipe · Image · Qwen 2.1 — a photo and a character → the person in the photo replaced by her, on our Qwen 2.1 swap
// worker (docs/SWAP_QWEN21.md). The steps: read the character · build the prompt writer's message (a script) · when no
// prompt was written by hand, the writer (Gemini) writes it · the final prompt · the swap on the GPU. The run's inputs
// are the built-in "image" definition's (src/lib/workflows/builtins/image.ts).
import { MODELS } from "@/lib/llm-models";
import { BFS_FULLBODY_TEMPLATE } from "@/lib/swap/bfsFullbodyTemplate";
import { SWAP_PROMPT_MAX_TOKENS, SWAP_PROMPT_SEED, SWAP_PROMPT_TEMPERATURE, composeSystem } from "@/lib/swapPrompt";
import finalPrompt from "@/lib/workflows/builtins/scripts/image/final.js";
import writerMessage from "@/lib/workflows/builtins/scripts/image/message.js";
import { get, on } from "./fields";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = {
  /** the model that writes the swap prompt */
  writerModel: MODELS.swapPrompt,
  writerTemperature: SWAP_PROMPT_TEMPERATURE,
  writerMaxTokens: SWAP_PROMPT_MAX_TOKENS,
  writerSeed: SWAP_PROMPT_SEED,
  /** the swap worker on our GPU (src/lib/workflows/runpod.json) */
  worker: "qwen21-bfs",
} as const;

export const image: Recipe = {
  slug: "image",
  name: "Image · Qwen 2.1",
  settings: SETTINGS,
  outline: { slug: "image", version: 5 },
  finals: ["swap"],
  async run({ input, node, code, skip }) {
    const who = await node("who", {
      characters: [{ characterId: input("characterId"), outfitId: input("outfitId"), refAssets: input("refAssets"), extras: input("extraAssets") }],
      need: ["face"],
    });
    const her = get(who.job, "characters", 0);

    const message = await code("message", writerMessage, {
      photo: input("photo"),
      face: get(her, "face", "url"), body: get(her, "body", "url"), expressions: get(her, "expressions", "url"), outfit: get(her, "outfit", "url"),
      herExtras: who.extras, extras: input("extras"), kinds: who.kinds, task: input("task"), override: input("prompt"),
      sheet: composeSystem(BFS_FULLBODY_TEMPLATE).system,
    });

    let write: Record<string, unknown> = {};
    if (on(message.needWriter)) {
      write = await node("write", {
        model: SETTINGS.writerModel, system: message.system, parts: message.parts,
        temperature: SETTINGS.writerTemperature, max_tokens: SETTINGS.writerMaxTokens, seed: SETTINGS.writerSeed, usdOnRow: true,
      });
    } else await skip("write");

    const final = await code("final", finalPrompt, {
      reply: write.text, prefix: message.prefix, override: input("prompt"), usd: write.usd, model: write.model,
    });

    const swap = await node("swap", {
      worker: SETTINGS.worker,
      canvas: input("photo"),
      head: get(her, "face", "url"), body: get(her, "body", "url"), expressions: get(her, "expressions", "url"), clothing: get(her, "outfit", "url"),
      extras: message.extras,
      prompt: final.prompt,
      seed: input("seed"), batch: input("batch"), steps: input("steps"), lutStrength: input("lutStrength"), megapixels: input("megapixels"),
      characterId: who.characterId, refAssets: who.refAssets, outfitId: input("outfitId"), task: input("task"),
      promptMeta: final.promptMeta,
    });

    return { graded: swap.graded ?? null, raw: swap.raw ?? null, prompt: final.prompt ?? null };
  },
};

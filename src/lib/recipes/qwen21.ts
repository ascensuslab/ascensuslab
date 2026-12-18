// Recipe · Qwen 2.1 (Q21, 2026-12-14) — the Image Studio's Qwen 2.1 engine (src/lib/qwen21/definition.ts):
//   1. who        — her face, body and expressions (the bar's picks by id, else her picks for Qwen 2.1); the face is required.
//   2. message    — the Image built-in's writer message script (the pictures after their <imageN> tags, the sheet for them;
//                   Q21o: the outfit after her pictures when one is given — the old Image Studio's Clothing).
//   3. describe   — Gemini 3.8 Flash writes the swap prompt (the Image built-in's writer, unchanged). Skipped when a
//                   written prompt is reused or a finished prompt is given.
//   4. paragraph  — the written prompt as it came back (or the reused one).
//   5. swapPrompt — the Image built-in's final prompt (the realism and camera appends, the head-swap opening, the written
//                   prompt) and one take per try.
//   6. swaps      — one Qwen 2.1 job per try on the account's RunPod endpoint (batch 1, a new seed each; the outfit as the
//                   worker's clothing picture).
//   7. swapCheck  — the graded pictures that came back.

import { MODELS } from "@/lib/llm-models";
import { QWEN21_DEFAULT_STEPS, QWEN21_MAX_TAKES, QWEN21_SLUG, QWEN21_VERSION } from "@/lib/qwen21/constants";
import { BFS_FULLBODY_TEMPLATE } from "@/lib/swap/bfsFullbodyTemplate";
import { SWAP_PROMPT_MAX_TOKENS, SWAP_PROMPT_SEED, SWAP_PROMPT_TEMPERATURE, composeSystem } from "@/lib/swapPrompt";
import finalPrompt from "@/lib/workflows/builtins/scripts/image/final.js";
import writerMessage from "@/lib/workflows/builtins/scripts/image/message.js";
import { swapCheck } from "./characterSwap";
import { get } from "./fields";
import type { Recipe } from "./runtime";

export const SETTINGS = {
  writerModel: MODELS.swapPrompt,
  writerTemperature: SWAP_PROMPT_TEMPERATURE,
  writerMaxTokens: SWAP_PROMPT_MAX_TOKENS,
  writerSeed: SWAP_PROMPT_SEED,
  worker: "qwen21-bfs",
  maxTakes: QWEN21_MAX_TAKES,
} as const;

type Obj = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const takesOf = (v: unknown) => Math.max(1, Math.min(QWEN21_MAX_TAKES, Math.round(num(v) ?? 1)));

/** the written prompt: the reused one, none when a finished prompt is given, else the writer's answer. Pure. */
export function qwen21ParagraphOf(i: { text?: unknown; given?: unknown; prompt?: unknown }): Obj {
  const given = str(i.given).trim();
  if (given) return { paragraph: given, from: "given" };
  if (str(i.prompt).trim()) return { paragraph: "", from: "prompt" };
  const text = str(i.text).trim();
  if (!text) throw new Error("Gemini sent back no prompt.");
  return { paragraph: text, from: "writer" };
}

/** what Qwen 2.1 reads (the Image built-in's final prompt: a finished prompt as it is, else the appends + the opening +
 *  the written prompt), what its row keeps of the writer, and one take per try. Pure. */
export function qwen21PromptOf(i: { paragraph?: unknown; prefix?: unknown; prompt?: unknown; takes?: unknown; usd?: unknown; model?: unknown }): Obj {
  const finished = str(i.prompt).trim();
  const out = finalPrompt({ reply: str(i.paragraph), prefix: str(i.prefix), override: finished, usd: i.usd, model: i.model }) as Obj;
  return {
    prompt: out.prompt,
    promptMeta: out.promptMeta ?? null,
    takes: Array.from({ length: takesOf(i.takes) }, (_, k) => k + 1),
  };
}

export const qwen21: Recipe = {
  slug: QWEN21_SLUG,
  name: "Qwen 2.1",
  settings: SETTINGS,
  outline: { slug: QWEN21_SLUG, version: QWEN21_VERSION },
  finals: ["swaps"],
  async run({ input, node, code, map, skip }) {
    const place = input("place");
    const givenParagraph = str(input("paragraph")).trim();
    const givenPrompt = str(input("prompt")).trim();
    const steps = Math.round(num(input("steps")) ?? QWEN21_DEFAULT_STEPS);
    // Q21o: the outfit she wears (none = the photo's clothes stay)
    const outfit = str(input("outfit")).trim() || null;

    const who = await node("who", {
      characters: [{ characterId: input("characterId"), refAssets: input("refAssets") }],
      need: ["face"],
    });
    const her = get(who.job, "characters", 0);
    const face = get(her, "face", "url");
    const body = get(her, "body", "url");
    const expressions = get(her, "expressions", "url");

    const message = await code("message", writerMessage, {
      photo: place, face, body, expressions, outfit,
      herExtras: who.extras, kinds: who.kinds, override: givenPrompt,
      sheet: composeSystem(BFS_FULLBODY_TEMPLATE).system,
    });

    let write: Obj = {};
    if (givenParagraph || givenPrompt) await skip("describe");
    else {
      write = await node("describe", {
        model: SETTINGS.writerModel, system: message.system, parts: message.parts,
        temperature: SETTINGS.writerTemperature, max_tokens: SETTINGS.writerMaxTokens, seed: SETTINGS.writerSeed, usdOnRow: true,
      });
    }

    const para = await code("paragraph", qwen21ParagraphOf, { text: write.text, given: givenParagraph, prompt: givenPrompt });
    const sp = await code("swapPrompt", qwen21PromptOf, {
      paragraph: para.paragraph, prefix: message.prefix, prompt: givenPrompt, takes: input("takes"), usd: write.usd, model: write.model,
    });

    const made = await map<number>("swaps", sp.takes, () => ({
      worker: SETTINGS.worker,
      canvas: place, head: face, body, expressions,
      clothing: outfit,
      extras: message.extras,
      prompt: sp.prompt,
      steps,
      batch: 1,
      characterId: who.characterId,
      refAssets: who.refAssets,
      promptMeta: sp.promptMeta,
    }));

    const got = await code("swapCheck", swapCheck, { urls: made.image, errors: made.skippedErrors });
    return { swaps: got.urls ?? [], paragraph: para.paragraph ?? null, prompt: sp.prompt ?? null };
  },
};

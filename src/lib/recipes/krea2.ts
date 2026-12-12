// Recipe · Krea 2 i2i (K2, 2026-12-06):
//   1. describe   — OpenRouter Qwen3.8 Flash (off-GPU, reasoning: "high", temperature: 0.7, seed: 42, 1536px)
//                   reads Image 1 (original photo) + Image 2 (character full-body ref) with Bartolic's metaprompt.
//                   Skipped when a manual `prompt` or reused `paragraph` is provided.
//   2. paragraph  — normalizes the described text.
//   3. swapPrompt — applies the character's trigger word (e.g. "aria,") and prepares 1..4 takes.
//   4. swaps      — maps takes across the RunPod `krea2` GPU worker (RTX 5090, dynamic HF LoRA chain, live progress).
//   5. swapCheck  — collects graded `final_0.png` URLs.

import { KREA2_MAX_TAKES, KREA2_SLUG, KREA2_VERSION } from "@/lib/krea2/definition";
import { KREA2_DEFAULTS } from "@/lib/krea2/graph";
import { checkKrea2Loras, type Krea2Lora } from "@/lib/krea2/loras";
import {
  KREA2_LABEL_1,
  KREA2_LABEL_2,
  KREA2_LLM_EDGE,
  KREA2_LLM_MAX_TOKENS,
  KREA2_LLM_SEED,
  KREA2_LLM_TEMPERATURE,
  KREA2_METAPROMPT,
  KREA2_READER_DEFAULT,
  applyKrea2Trigger,
} from "@/lib/krea2/template";
import { getLlmModel } from "@/lib/workflows/llmCatalog";
import { paragraphOf, swapCheck } from "./characterSwap";
import type { Recipe } from "./runtime";

export const SETTINGS = {
  reader: KREA2_READER_DEFAULT,
  worker: "krea2",
  maxTakes: KREA2_MAX_TAKES,
} as const;

type Obj = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const takesOf = (v: unknown) => Math.max(1, Math.min(KREA2_MAX_TAKES, Math.round(num(v) ?? 1)));

export const krea2ReaderFor = (reader: unknown): string =>
  typeof reader === "string" && getLlmModel(reader)?.vision ? reader : SETTINGS.reader;

/** Build the OpenRouter LLM node fields matching ComfyUI-QwenCaption's exact request shape. */
export function krea2DescribeFields(place: unknown, charRef: unknown, system: unknown, reader?: unknown): Obj {
  const promptText = str(system).trim() || KREA2_METAPROMPT;
  const refUrl = str(charRef).trim();
  const parts: Obj[] = [
    { text: promptText },
    { text: KREA2_LABEL_1 },
    { file: place, kind: "image", image: { edge: KREA2_LLM_EDGE } },
  ];
  if (refUrl) {
    parts.push({ text: KREA2_LABEL_2 }, { file: refUrl, kind: "image", image: { edge: KREA2_LLM_EDGE } });
  }
  const model = krea2ReaderFor(reader);
  return {
    model,
    parts,
    max_tokens: KREA2_LLM_MAX_TOKENS,
    temperature: KREA2_LLM_TEMPERATURE,
    seed: KREA2_LLM_SEED,
    reasoning: "high",
  };
}

/** Build final Krea 2 prompt (manual prompt wins; otherwise trigger + described paragraph) and take indices. */
export function krea2PromptOf(i: { paragraph?: unknown; prompt?: unknown; trigger?: unknown; takes?: unknown }): Obj {
  const manual = str(i.prompt).trim();
  const raw = manual || str(i.paragraph).trim();
  const prompt = manual ? manual : applyKrea2Trigger(raw, str(i.trigger));
  return {
    prompt,
    takes: Array.from({ length: takesOf(i.takes) }, (_, k) => k + 1),
  };
}

function readLorasInput(raw: unknown): Krea2Lora[] {
  if (!Array.isArray(raw)) return [];
  const checked = checkKrea2Loras(raw);
  return checked.ok ? checked.loras : [];
}

export const krea2: Recipe = {
  slug: KREA2_SLUG,
  name: "Krea 2",
  settings: SETTINGS,
  outline: { slug: KREA2_SLUG, version: KREA2_VERSION },
  finals: ["swaps"],
  async run({ input, node, code, map, skip }) {
    const place = input("place");
    const charRef = str(input("charRef")).trim();
    const trigger = str(input("trigger")).trim();
    const givenParagraph = str(input("paragraph")).trim();
    const givenPrompt = str(input("prompt")).trim();
    const loras = readLorasInput(input("loras"));
    const denoise = num(input("denoise")) ?? KREA2_DEFAULTS.denoise;
    const steps = Math.round(num(input("steps")) ?? KREA2_DEFAULTS.steps);
    const cfg = num(input("cfg")) ?? KREA2_DEFAULTS.cfg;
    const megapixels = num(input("megapixels")) ?? KREA2_DEFAULTS.megapixels;
    const characterId = str(input("characterId")).trim() || null;

    let llmText = "";
    if (givenParagraph || givenPrompt) {
      await skip("describe");
    } else {
      llmText = str((await node("describe", krea2DescribeFields(place, charRef, input("system"), input("reader")))).text);
    }

    const para = await code("paragraph", paragraphOf, { text: llmText, given: givenParagraph, prompt: givenPrompt });
    const sp = await code("swapPrompt", krea2PromptOf, {
      paragraph: para.paragraph,
      prompt: givenPrompt,
      trigger,
      takes: input("takes"),
    });

    const made = await map<number>("swaps", sp.takes, () => ({
      worker: SETTINGS.worker,
      photo: place,
      prompt: sp.prompt,
      loras,
      denoise,
      steps,
      cfg,
      megapixels,
      ...(characterId ? { characterId } : {}),
    }));

    const got = await code("swapCheck", swapCheck, { urls: made.image, errors: made.skippedErrors });
    return { swaps: got.urls ?? [], paragraph: para.paragraph ?? null, prompt: sp.prompt ?? null };
  },
};

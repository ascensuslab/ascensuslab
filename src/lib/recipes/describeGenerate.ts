// Recipe · Describe & generate (DG1, 2026-12-03) — the Image Studio's custom engine: one original picture → Gemini 4
// Neon describes it with the template's instructions (`system`) and the short ask (`ask`, which names her references in
// order) → its answer is the prompt → Seedream 5.5 Edit once per try with her picked references (`refs`, in order) and
// that prompt. The original is never sent to Seedream. The outline is src/lib/describeGenerate/definition.ts.
// "Generate again": a new run given the prompt (`prompt`) or Neon's words (`paragraph`) skips the describe step, and the
// references as changed (`refs`) go as they are — nothing already paid runs twice.
import { DESCRIBE_MAX_REFS, DESCRIBE_MAX_TAKES, DESCRIBE_MODEL, DESCRIBE_NEON, DESCRIBE_SLUG, DESCRIBE_VERSION } from "@/lib/describeGenerate/definition";
import { NEON_EDGE, NEON_MAX_TOKENS, NEON_TEMPERATURE } from "@/lib/characterSwap/templates";
import { getLlmModel } from "@/lib/workflows/llmCatalog";
import { makerFields, makerForRun } from "@/lib/describeGenerate/generators";
import { paragraphOf, swapCheck } from "./characterSwap";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = {
  neon: DESCRIBE_NEON,
  model: DESCRIBE_MODEL,
  maxTakes: DESCRIBE_MAX_TAKES,
  format: "png",
} as const;

type Obj = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);
const takesOf = (v: unknown) => Math.max(1, Math.min(DESCRIBE_MAX_TAKES, Math.round(num(v) ?? 1)));

/** Neon's call as the llm node takes it: the template's instructions, the original at its own size, (DG3) her references
 *  after it when Neon sees them, the ask. Pure. */
export function describeFields(place: unknown, system: unknown, ask: unknown, refs: readonly string[] = [], reader?: unknown): Obj {
  const told = str(system).trim();
  const pic = (file: unknown) => ({ file, kind: "image", image: { edge: NEON_EDGE } });
  return {
    model: readerFor(reader),
    ...(told ? { system: told } : {}),
    parts: [pic(place), ...refs.map(pic), { text: str(ask).trim() }],
    max_tokens: NEON_MAX_TOKENS,
    temperature: NEON_TEMPERATURE,
  };
}

/** DG7c: the reader a run calls: any listed model that sees pictures, else the default. Pure. */
export const readerFor = (reader: unknown): string => (typeof reader === "string" && getLlmModel(reader)?.vision ? reader : SETTINGS.neon);

/** the prompt: the one written by hand, else Neon's answer as it is; one take per try. Pure. */
export function describePromptOf(i: { paragraph?: unknown; prompt?: unknown; takes?: unknown }): Obj {
  return {
    prompt: str(i.prompt).trim() || str(i.paragraph).trim(),
    takes: Array.from({ length: takesOf(i.takes) }, (_, k) => k + 1),
  };
}

export const describeGenerate: Recipe = {
  slug: DESCRIBE_SLUG,
  name: "Describe & generate",
  settings: SETTINGS,
  outline: { slug: DESCRIBE_SLUG, version: DESCRIBE_VERSION },
  finals: ["swaps"],
  async run({ input, node, code, map, skip }) {
    const place = input("place");
    // DG4: the clothing (optional) is already the last of `refs` for Seedream; Neon sees it after everything else
    const refs = strs(input("refs")).slice(0, DESCRIBE_MAX_REFS + 1);
    const clothing = str(input("clothing")).trim();
    const herRefs = clothing ? refs.filter((u) => u !== clothing) : refs;
    const givenParagraph = str(input("paragraph")).trim();
    const givenPrompt = str(input("prompt")).trim();

    let neonText = "";
    if (givenParagraph || givenPrompt) await skip("describe");
    else neonText = str((await node("describe", describeFields(place, input("system"), input("ask"), [...(input("neonRefs") === true ? herRefs : []), ...(clothing && input("neonClothing") !== false ? [clothing] : [])], input("reader") ?? SETTINGS.neon))).text);
    const para = await code("paragraph", paragraphOf, { text: neonText, given: givenParagraph, prompt: givenPrompt });
    const sp = await code("swapPrompt", describePromptOf, { paragraph: para.paragraph, prompt: givenPrompt, takes: input("takes") });

    // DG7: the picked picture maker (Seedream 5.5 Edit by default: its fields exactly as before), its own field names
    const made = await map<number>("swaps", sp.takes, () => makerFields(makerForRun(input("maker") ?? SETTINGS.model, input("makerSpec")), { refs, prompt: sp.prompt, size: input("size"), characterId: input("characterId") }));
    const got = await code("swapCheck", swapCheck, { urls: made.url, errors: made.skippedErrors });
    return { swaps: got.urls ?? [], paragraph: para.paragraph ?? null, prompt: sp.prompt ?? null };
  },
};

// Recipe · Character swap (CSW1, 2026-12-01) — the Image Studio's custom engine: one picture and her three pictures →
// her in that picture. The carousel recipe of 2026-11-30, as one press: Depth Anything V2 makes the picture's depth map,
// Neon (Gemini 4 Neon) describes the picture with her look, then Seedream 5.5 Edit runs once per try with [the depth map,
// her face, her bust, her body] and the swap prompt with Neon's paragraph in it. The words are the reel's
// (src/lib/reels/prompts.ts neonDescribe, swapPrompt); the outline is src/lib/characterSwap/definition.ts.
// The runtime runs one step at a time (its waits are never side by side), so the depth map and Neon run one after the
// other — the same price, a little longer than side by side. "Swap again": a new run given the depth map, the paragraph
// or the whole prompt reuses them — the steps they stand for are skipped and nothing already paid runs twice.
import { neonDescribe, readLook, swapPrompt } from "@/lib/reels/prompts";
import { SWAP_DEPTH, SWAP_MAX_TAKES, SWAP_MODEL, SWAP_NEON, SWAP_SLUG } from "@/lib/characterSwap/definition";
import { descCheck } from "./reel";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = {
  neon: SWAP_NEON,
  depthModel: SWAP_DEPTH,
  swapModel: SWAP_MODEL,
  maxTakes: SWAP_MAX_TAKES,
} as const;

type Obj = Record<string, unknown>;
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : []);
const takesOf = (v: unknown) => Math.max(1, Math.min(SWAP_MAX_TAKES, Math.round(num(v) ?? 1)));

/** Neon's paragraph in use: the one given (Swap again with a changed or kept paragraph), else Neon's, checked as the
 *  reel checks it; a whole prompt given needs none. Pure. */
export function paragraphOf(i: { text?: unknown; given?: unknown; prompt?: unknown }): Obj {
  const given = str(i.given).trim();
  if (given) return { paragraph: given, from: "given" };
  if (str(i.prompt).trim()) return { paragraph: "", from: "prompt" };
  return { paragraph: descCheck({ text: i.text }).description, from: "neon" };
}

/** the swap prompt: the one written by hand, else the approved prompt with her look and the paragraph; one take per try.
 *  Pure. */
export function promptOf(i: { look?: unknown; paragraph?: unknown; prompt?: unknown; takes?: unknown }): Obj {
  const own = str(i.prompt).trim();
  return {
    prompt: own || swapPrompt(readLook(i.look), str(i.paragraph)),
    takes: Array.from({ length: takesOf(i.takes) }, (_, k) => k + 1),
  };
}

/** the takes that came back, in order (a refused one is null); none = the run fails with the words. Pure. */
export function swapCheck(i: { urls?: unknown }): Obj {
  const urls = Array.isArray(i.urls) ? i.urls.map((u) => (typeof u === "string" && u ? u : null)) : [];
  const count = urls.filter(Boolean).length;
  if (!count) throw new Error(urls.length > 1 ? "Every try of the swap failed." : "The swap failed.");
  return { urls, count };
}

export const characterSwap: Recipe = {
  slug: SWAP_SLUG,
  name: "Character swap",
  settings: SETTINGS,
  outline: { slug: SWAP_SLUG, version: 1 },
  async run({ input, node, code, map, skip }) {
    const look = readLook(input("look"));
    const place = input("place");
    const characterId = input("characterId") ?? null;
    const givenDepth = str(input("depth"));
    const givenParagraph = str(input("paragraph")).trim();
    const givenPrompt = str(input("prompt")).trim();

    let depthUrl = givenDepth;
    if (givenDepth) await skip("depth");
    else depthUrl = str((await node("depth", { model: SETTINGS.depthModel, image: place })).url);

    let neonText = "";
    if (givenParagraph || givenPrompt) await skip("describe");
    else {
      const described = await node("describe", {
        model: SETTINGS.neon, parts: [{ text: neonDescribe(look) }, { file: place, kind: "image" }], reasoning: true,
      });
      neonText = str(described.text);
    }
    const para = await code("paragraph", paragraphOf, { text: neonText, given: givenParagraph, prompt: givenPrompt });
    const sp = await code("swapPrompt", promptOf, { look, paragraph: para.paragraph, prompt: givenPrompt, takes: input("takes") });

    const swaps = await map<number>("swaps", sp.takes, () => ({
      model: SETTINGS.swapModel,
      reference_images: [depthUrl, input("face"), ...strs(input("bodyRefs"))],
      prompt: sp.prompt,
      size: input("size"),
      characterId,
    }));
    const got = await code("swapCheck", swapCheck, { urls: swaps.url });
    return { swaps: got.urls ?? [], depth: depthUrl || null, paragraph: para.paragraph ?? null, prompt: sp.prompt ?? null };
  },
};

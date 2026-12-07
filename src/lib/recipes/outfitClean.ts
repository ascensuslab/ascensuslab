// Recipe · Clean outfit (OC1, 2026-12-07, Adam) — one Clean-batch child: one raw photo → one clean product picture. The
// outline is src/lib/outfitClean/definition.ts; the rules are src/lib/outfitClean/decide.ts (pure).
//   read     Qwen3.8 Flash (CHOOSE): front → « Outfit · Front », back → « Outfit · Front + back »; the bottom → micro.
//            No answer → Front + back, micro false.
//   first    Seedream 5.5 Edit with that template's prompt (the photo as its one reference).
//   check1   Qwen (CHECK v2); length1 GPT-6.1 Sol (LENGTH) only for a micro bottom, else skipped.
//   plan     micro + longer → GPT Image 2.6; else clear issues → Seedream again; else no retry.
//   retry · check2 · length2   run or skipped.
//   verdict  the passing picture → outputs { image, clean }; both tries failed → it throws: the run fails with the reason
//            (swapCheck's precedent) and the raw stays in Raw. A check that could not answer accepts with checked: false.
// Keyed steps: a re-entered task answers from the rows (nothing paid runs twice). The outputs carry ONE picture url (the
// save keeps every url it finds in them — wardrobeCleanBatch.ts outputUrlsOf).
import { MODELS } from "@/lib/llm-models";
import { makerFields, makerOf } from "@/lib/describeGenerate/generators";
import { OUTFIT_CLEAN_SLUG, OUTFIT_CLEAN_VERSION, OUTFIT_ENGINES, type OutfitEngine, type OutfitPrompts, type OutfitTemplate } from "@/lib/outfitClean/definition";
import { promptsOf, readCheck, readLength, readPick, retryEngineOf, verdictOf, type OutfitAttempt, type OutfitPick, type OutfitPlan } from "@/lib/outfitClean/decide";
import { CHECK_FORMAT, CHECK_PHOTO_LABEL, CHECK_RESULT_LABEL, CHECK_SYSTEM, CHOOSE_FORMAT, CHOOSE_PHOTO_LABEL, CHOOSE_SYSTEM, LENGTH_FORMAT, LENGTH_SYSTEM } from "@/lib/outfitClean/words";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = {
  reader: MODELS.outfitReader,
  lengthReader: MODELS.outfitLengthReader,
  first: OUTFIT_ENGINES.seedream.id,
  longerRetry: OUTFIT_ENGINES.gpt.id,
} as const;

type Obj = Record<string, unknown>;
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const urlOf = (o: Obj): string | null => (typeof o.url === "string" && o.url ? o.url : null);
const pic = (file: string) => ({ file, kind: "image" });

/** CHOOSE's call (as tested 07/12). Pure. */
export const readFields = (photo: string): Obj => ({
  model: SETTINGS.reader, system: CHOOSE_SYSTEM, parts: [{ text: CHOOSE_PHOTO_LABEL }, pic(photo)], response_format: CHOOSE_FORMAT,
});
const judged = (photo: string, result: string) => [{ text: CHECK_PHOTO_LABEL }, pic(photo), { text: CHECK_RESULT_LABEL }, pic(result)];
/** CHECK v2's call on one extraction. Pure. */
export const checkFields = (photo: string, result: string): Obj => ({
  model: SETTINGS.reader, system: CHECK_SYSTEM, parts: judged(photo, result), response_format: CHECK_FORMAT,
});
/** LENGTH's call on one extraction. Pure. */
export const lengthFields = (photo: string, result: string): Obj => ({
  model: SETTINGS.lengthReader, system: LENGTH_SYSTEM, parts: judged(photo, result), response_format: LENGTH_FORMAT,
});
/** one extraction's fields: the engine's own (Describe & generate's makerFields), the photo its one picture. Pure. */
export const makeFields = (engine: OutfitEngine, prompts: OutfitPrompts, template: OutfitTemplate, photo: string, characterId: unknown): Obj =>
  makerFields(makerOf(OUTFIT_ENGINES[engine].id), { refs: [photo], prompt: prompts[template][engine], size: OUTFIT_ENGINES[engine].size, characterId });

/** the `plan` step's code (JSON in, JSON out). Pure. */
export const planOf = (i: { micro?: unknown; made?: unknown; check?: unknown; length?: unknown }): OutfitPlan =>
  retryEngineOf({ micro: i.micro === true, made: i.made === true, check: readCheck(i.check), length: i.micro === true ? readLength(i.length) : null });

type AttemptIn = { url?: unknown; engine?: unknown; check?: unknown; length?: unknown } | null;
const attemptOf = (a: AttemptIn, micro: boolean): OutfitAttempt | null =>
  a ? { url: str(a.url) || null, engine: a.engine === "gpt" ? "gpt" : "seedream", check: a.url ? readCheck(a.check) : null, length: a.url && micro ? readLength(a.length) : null } : null;
/** the `verdict` step's code: the passing picture and its trace, or it throws why both tries failed. */
export function verdictStep(i: { pick?: unknown; first?: unknown; plan?: unknown; second?: unknown }): Obj {
  const pick = i.pick as OutfitPick;
  const plan = i.plan as OutfitPlan;
  const v = verdictOf({ pick, first: attemptOf(i.first as AttemptIn, pick.micro)!, plan, second: attemptOf((i.second ?? null) as AttemptIn, pick.micro) });
  if (!v.ok) throw new Error(v.reason);
  return { image: v.image, clean: v.clean };
}

export const outfitClean: Recipe = {
  slug: OUTFIT_CLEAN_SLUG,
  name: "Clean outfit",
  settings: SETTINGS,
  outline: { slug: OUTFIT_CLEAN_SLUG, version: OUTFIT_CLEAN_VERSION },
  finals: ["first", "retry"],
  async run({ input, node, code, skip }) {
    const photo = str(input("photo"));
    const characterId = input("characterId") ?? null;
    const prompts = promptsOf(input("prompts"));

    // 1 · the template and the bottom (a failed read answers {} → Front + back, micro false)
    const pick = readPick((await node("read", readFields(photo))).json);

    // 2 · the first try, its check, its length (micro only)
    const tryOnce = async (keys: { make: string; check: string; length: string }, engine: OutfitEngine) => {
      const url = urlOf(await node(keys.make, makeFields(engine, prompts, pick.template, photo, characterId)));
      const check = url ? (await node(keys.check, checkFields(photo, url))).json ?? null : (await skip(keys.check), null);
      const length = url && pick.micro ? (await node(keys.length, lengthFields(photo, url))).json ?? null : (await skip(keys.length), null);
      return { url, engine, check, length };
    };
    const first = await tryOnce({ make: "first", check: "check1", length: "length1" }, "seedream");

    // 3 · retry or not
    const plan = await code("plan", planOf, { micro: pick.micro, made: !!first.url, check: first.check, length: first.length });

    // 4 · the retry (or its three steps skipped)
    let second: Awaited<ReturnType<typeof tryOnce>> | null = null;
    if (plan.retry && (plan.engine === "seedream" || plan.engine === "gpt")) second = await tryOnce({ make: "retry", check: "check2", length: "length2" }, plan.engine);
    else for (const k of ["retry", "check2", "length2"]) await skip(k);

    // 5 · the verdict: ONE picture out, or the run fails with the reason
    const v = await code("verdict", verdictStep, { pick, first, plan, second });
    return { image: v.image ?? null, clean: v.clean ?? null };
  },
};

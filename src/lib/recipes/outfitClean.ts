// Recipe · Clean outfit (OC1, 2026-12-07, Adam; OC2 the same day: v2) — one Clean-batch child: one raw photo → one
// clean product picture. The outline is src/lib/outfitClean/definition.ts; the rules are src/lib/outfitClean/decide.ts
// (pure).
//   read     Qwen3.8 Flash (CHOOSE): front → « Outfit · Front », back → « Outfit · Front + back »; the bottom → micro.
//            No answer → Front + back, micro false.
//   first    the engine by the bottom: micro → GPT Image 2.6 Sunburst Edit (medium, 1024x1536, moderation low, png),
//            else Seedream 5.5 Edit (1776*2368, png); that template's prompt, the photo its one reference.
//   check1   Qwen (CHECK v2).
//   plan     OC4: a MAJOR issue (a body or mannequin shows, a garment changed), or no picture → one retry on the SAME
//            engine; minor issues only (shoes, an invented item, an accessory), ok: false with none named → none.
//   retry · check2   run or skipped.
//   verdict  OC4: a try with no major issue wins, then fewer issues, a tie → the first → outputs { image, clean } (minor
//            flaws said in clean.reason); the kept try still has a major issue → clean.review true + why (saved like a
//            passing one);
//            no picture at all → it throws: the run fails with the reason (swapCheck's precedent) and the raw stays in
//            Raw. A check that could not answer accepts with checked: false.
// Keyed steps: a re-entered task answers from the rows (nothing paid runs twice). The outputs carry ONE picture url (the
// save keeps every url it finds in them — wardrobeCleanBatch.ts outputUrlsOf). A v1 run (its snapshot has the length
// steps, which this recipe never calls: they end skipped) resumes with its first try on Seedream, as v1 made it.
import { MODELS } from "@/lib/llm-models";
import { makerFields, makerOf } from "@/lib/describeGenerate/generators";
import { OUTFIT_CLEAN_SLUG, OUTFIT_CLEAN_VERSION, OUTFIT_ENGINES, type OutfitEngine, type OutfitPrompts, type OutfitTemplate } from "@/lib/outfitClean/definition";
import { firstEngineOf, promptsOf, readCheck, readPick, retryEngineOf, verdictOf, type OutfitAttempt, type OutfitPick, type OutfitPlan } from "@/lib/outfitClean/decide";
import { CHECK_FORMAT, CHECK_PHOTO_LABEL, CHECK_RESULT_LABEL, CHECK_SYSTEM, CHOOSE_FORMAT, CHOOSE_PHOTO_LABEL, CHOOSE_SYSTEM } from "@/lib/outfitClean/words";
import type { Recipe } from "./runtime";

/** what you change most */
export const SETTINGS = {
  reader: MODELS.outfitReader,
  engine: OUTFIT_ENGINES.seedream.id,
  microEngine: OUTFIT_ENGINES.gpt.id,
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
/** one extraction's fields: the engine's own (Describe & generate's makerFields), the photo its one picture. Pure. */
export const makeFields = (engine: OutfitEngine, prompts: OutfitPrompts, template: OutfitTemplate, photo: string, characterId: unknown): Obj =>
  makerFields(makerOf(OUTFIT_ENGINES[engine].id), { refs: [photo], prompt: prompts[template][engine], size: OUTFIT_ENGINES[engine].size, characterId });

/** the `plan` step's code (JSON in, JSON out): the retry on the first try's engine (a v1 snapshot's ports give no
 *  engine → Seedream, v1's). Pure. */
export const planOf = (i: { made?: unknown; check?: unknown; engine?: unknown }): OutfitPlan =>
  retryEngineOf({ engine: i.engine === "gpt" ? "gpt" : "seedream", made: i.made === true, check: readCheck(i.check) });

type AttemptIn = { url?: unknown; engine?: unknown; check?: unknown } | null;
const attemptOf = (a: AttemptIn): OutfitAttempt | null =>
  a ? { url: str(a.url) || null, engine: a.engine === "gpt" ? "gpt" : "seedream", check: a.url ? readCheck(a.check) : null } : null;
/** the `verdict` step's code: the kept picture and its trace, or it throws why no picture came out. */
export function verdictStep(i: { pick?: unknown; first?: unknown; plan?: unknown; second?: unknown }): Obj {
  const pick = i.pick as OutfitPick;
  const plan = i.plan as OutfitPlan;
  const v = verdictOf({ pick, first: attemptOf(i.first as AttemptIn)!, plan, second: attemptOf((i.second ?? null) as AttemptIn) });
  if (!v.ok) throw new Error(v.reason);
  return { image: v.image, clean: v.clean };
}

export const outfitClean: Recipe = {
  slug: OUTFIT_CLEAN_SLUG,
  name: "Clean outfit",
  settings: SETTINGS,
  outline: { slug: OUTFIT_CLEAN_SLUG, version: OUTFIT_CLEAN_VERSION },
  finals: ["first", "retry"],
  async run({ input, node, code, skip, outline }) {
    const photo = str(input("photo"));
    const characterId = input("characterId") ?? null;
    const prompts = promptsOf(input("prompts"));

    // 1 · the template and the bottom (a failed read answers {} → Front + back, micro false)
    const pick = readPick((await node("read", readFields(photo))).json);
    // the first engine by the bottom; a v1 run (its snapshot is v1) made its first try on Seedream
    const engine: OutfitEngine = (outline.version ?? OUTFIT_CLEAN_VERSION) < 2 ? "seedream" : firstEngineOf(pick);

    // 2 · the first try and its check
    const tryOnce = async (keys: { make: string; check: string }, on: OutfitEngine) => {
      const url = urlOf(await node(keys.make, makeFields(on, prompts, pick.template, photo, characterId)));
      const check = url ? (await node(keys.check, checkFields(photo, url))).json ?? null : (await skip(keys.check), null);
      return { url, engine: on, check };
    };
    const first = await tryOnce({ make: "first", check: "check1" }, engine);

    // 3 · retry or not (on the same engine)
    const plan = await code("plan", planOf, { made: !!first.url, check: first.check, engine });

    // 4 · the retry (or its two steps skipped)
    let second: Awaited<ReturnType<typeof tryOnce>> | null = null;
    if (plan.retry && (plan.engine === "seedream" || plan.engine === "gpt")) second = await tryOnce({ make: "retry", check: "check2" }, plan.engine);
    else for (const k of ["retry", "check2"]) await skip(k);

    // 5 · the verdict: ONE picture out (a passing one, or the better one for review), or the run fails with the reason
    const v = await code("verdict", verdictStep, { pick, first, plan, second });
    return { image: v.image ?? null, clean: v.clean ?? null };
  },
};

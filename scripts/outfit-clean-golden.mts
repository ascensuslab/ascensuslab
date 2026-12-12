// Golden · Clean outfit (OC1, 2026-12-07, Adam; OC2 the same day: v2 — GPT Image first for a micro bottom, the retry on
// the same engine, no length check, two failed tries → the better one kept for review): the system workflow
// "outfit-clean" and its recipe — the readers' answers
// read, the retry decided, the verdict, the template pair, a run read back, the outline, and the recipe on a fake runtime
// (keyed rows, `onError: skip`, script ports, a step failure → run.error, as src/lib/recipes/runtime.ts does) through every
// branch. OC3 (2026-12-08): the Kept / Not kept tag (lib/outfitClean/keptTag.ts) from the recipe's own outputs. OC4
// (2026-12-08): only a MAJOR issue (body / mannequin, garment changed) gets the retry; minor ones keep the first try as
// passing with the flaws in its reason; the verdict picks no-major first, then fewer issues. No network, nothing paid.
//   npm run outfit-clean:golden
import { createHash } from "node:crypto";
import { definition, OUTFIT_CLEAN_SLUG, OUTFIT_ENGINES, OUTFIT_TEMPLATES, READER_TIMEOUT_S, type OutfitPrompts } from "@/lib/outfitClean/definition";
import {
  attemptFailure, cleanTraceOf, firstEngineOf, flawWords, isMicro, majorIssuesOf, outfitNameKey, pickOutfitPair, promptsOf, readCheck, readPick, retryEngineOf, verdictOf,
  type OutfitAttempt, type OutfitStepRow,
} from "@/lib/outfitClean/decide";
import * as WORDS from "@/lib/outfitClean/words";
import { CHECK_FORMAT, CHECK_SYSTEM, CHOOSE_FORMAT, CHOOSE_SYSTEM } from "@/lib/outfitClean/words";
import { checkFields, makeFields, outfitClean, readFields } from "@/lib/recipes/outfitClean";
import { RECIPES, recipeForNewRun, recipeOfRun } from "@/lib/recipes";
import { plainFields, type RecipeCtx } from "@/lib/recipes/runtime";
import { MODELS } from "@/lib/llm-models";
import { getLlmModel } from "@/lib/workflows/llmCatalog";
import { runErrorOf } from "@/lib/workflows/rows";
import { systemWorkflow } from "@/lib/workflows/system";
import { MAKERS } from "@/lib/describeGenerate/generators";
import { outputUrlsOf } from "@/lib/wardrobeCleanBatch";
import { ROW_KINDS } from "@/lib/workflows/finalSteps";
import { CLEAN_RUN_SLUG, CLEAN_TRY_STEPS, KEPT_TAG_COPY, cleanTryStepOf, isCleanRunSlug, keptStepOf, keptTagsOf, type CleanRunFacts } from "@/lib/outfitClean/keptTag";
import type { StepSpec, WorkflowDefinition } from "@/lib/workflows/types";

let pass = 0;
const fails: string[] = [];
const ok = (cond: unknown, what: string) => (cond ? pass++ : fails.push(what));
const J = (v: unknown) => JSON.stringify(v);
type Obj = Record<string, unknown>;

// ── P · the pure rules ────────────────────────────────────────────────────────────────────────────────────────────
{
  const f = readPick({ view: "front", bottom: "pants", why: "Seen from the front." });
  ok(f.read && f.view === "front" && f.template === "front" && f.bottom === "pants" && !f.micro && f.why === "Seen from the front.", "P CHOOSE front → « Outfit · Front », pants not micro");
  const b = readPick({ view: "back", bottom: "micro_shorts", why: "" });
  ok(b.view === "back" && b.template === "frontBack" && b.micro, "P CHOOSE back → « Outfit · Front + back », micro shorts = micro");
  ok(isMicro("micro_skirt") && isMicro("mini_dress") && isMicro("micro_shorts") && !isMicro("shorts") && !isMicro("skirt") && !isMicro("dress") && !isMicro(null), "P micro = micro_shorts, micro_skirt, mini_dress only");
  for (const bad of [null, undefined, "front", {}, { view: "side", bottom: "pants" }, [{ view: "front" }]]) {
    const p = readPick(bad);
    ok(!p.read && p.template === "frontBack" && p.view === "back" && !p.micro && p.bottom === null, `P a reader failure / a bad answer (${J(bad)}) → Front + back, micro false`);
  }
  ok(readPick({ view: "front", bottom: "jeans" }).bottom === null && !readPick({ view: "front", bottom: "jeans" }).micro, "P an unknown bottom: not micro");
  ok(readPick({ view: "front", bottom: "pants", why: "see https://x.com/a.png now" }).why === "see now", "P the reader's words never carry a link");

  ok(J(readCheck({ issues: [], ok: true, reason: "Fine." })) === J({ state: "ok", issues: [], reason: "Fine." }), "P CHECK ok");
  ok(readCheck({ issues: ["garment_changed", "garment_changed", "nonsense"], ok: false, reason: "Straps added." }).state === "issues" && J(readCheck({ issues: ["garment_changed", "garment_changed", "nonsense"], ok: false, reason: "" }).issues) === '["garment_changed"]', "P CHECK issues: known ones, once each");
  ok(readCheck({ issues: [], ok: false, reason: "" }).state === "issues", "P CHECK ok:false with no issue listed = not ok");
  ok(readCheck({ issues: ["nonsense"], ok: true }).state === "ok", "P CHECK an unknown issue alone is no issue");
  for (const bad of [null, {}, { ok: true }, { issues: [] }, { issues: "x", ok: true }, "ok"]) ok(readCheck(bad).state === "error", `P CHECK no valid answer (${J(bad)}) = error`);
  ok(!("LENGTH_SYSTEM" in WORDS) && !("LENGTH_FORMAT" in WORDS) && !("LENGTH_VERDICTS" in WORDS) && !("outfitLengthReader" in MODELS), "P OC2: no length prompt, schema or reader left");

  // the first engine by the bottom (OC2)
  ok(firstEngineOf(readPick({ view: "front", bottom: "micro_shorts" })) === "gpt" && firstEngineOf(readPick({ view: "back", bottom: "micro_skirt" })) === "gpt" && firstEngineOf(readPick({ view: "front", bottom: "mini_dress" })) === "gpt", "P micro bottom → GPT Image first");
  ok(["shorts", "skirt", "dress", "pants", "swim_bottom", "none"].every((b) => firstEngineOf(readPick({ view: "front", bottom: b })) === "seedream") && firstEngineOf(readPick(null)) === "seedream", "P anything else (swimwear too), or a failed read → Seedream first");

  // OC4: the plan — a MAJOR issue (body / mannequin, garment changed) or no picture → a retry; minor ones → none
  type Iss = (typeof WORDS.ISSUES)[number];
  const C = (s: "ok" | "issues" | "error", issues: readonly Iss[] = ["garment_changed"], reason = "") => ({ state: s, issues: s === "issues" ? [...issues] : [], reason });
  ok(J([...WORDS.MAJOR_ISSUES, ...WORDS.MINOR_ISSUES].sort()) === J([...WORDS.ISSUES].sort()) && J(WORDS.MAJOR_ISSUES) === J(["body_or_mannequin", "garment_changed"]) && J(WORDS.MINOR_ISSUES) === J(["shoes_changed", "invented_item", "accessory_kept"]), "P OC4 the issues split: major = body/mannequin + garment changed, minor = the rest, nothing left out");
  ok(J(retryEngineOf({ engine: "gpt", made: true, check: C("issues", ["shoes_changed", "garment_changed"]) })) === J({ retry: true, engine: "gpt", why: "Shoes changed, garment changed." }), "P plan: a major issue after GPT Image → GPT Image again, every issue said");
  ok(retryEngineOf({ engine: "seedream", made: true, check: C("issues", ["body_or_mannequin"]) }).engine === "seedream" && retryEngineOf({ engine: "seedream", made: true, check: C("issues", ["body_or_mannequin"]) }).retry, "P plan: body or mannequin after Seedream → Seedream again");
  ok(J(retryEngineOf({ engine: "gpt", made: false, check: C("error") })) === J({ retry: true, engine: "gpt", why: "The first try made no picture." }) && retryEngineOf({ engine: "seedream", made: false, check: C("error") }).engine === "seedream", "P plan: no picture → the same engine again");
  ok(!retryEngineOf({ engine: "seedream", made: true, check: C("ok") }).retry && !retryEngineOf({ engine: "gpt", made: true, check: C("error") }).retry && retryEngineOf({ engine: "gpt", made: true, check: C("ok") }).why === "", "P plan: ok, or a check that failed → no retry");
  for (const minor of [["shoes_changed"], ["invented_item"], ["accessory_kept"], ["shoes_changed", "invented_item", "accessory_kept"]] as Iss[][])
    ok(J(retryEngineOf({ engine: "seedream", made: true, check: C("issues", minor) })) === J({ retry: false, engine: null, why: `No retry: small flaws: ${minor.map((x) => x.replace("_", " ")).join(", ")}.` }), `P OC4 plan: minor only (${minor.join(", ")}) → no retry, the flaws said`);
  ok(J(retryEngineOf({ engine: "gpt", made: true, check: readCheck({ issues: [], ok: false, reason: "Unsure." }) })) === J({ retry: false, engine: null, why: "No retry: the check named no clear issue." }), "P OC4 plan: ok:false with no issue listed → no retry");
  ok(majorIssuesOf(C("issues", ["shoes_changed", "body_or_mannequin"])).join() === "body_or_mannequin" && majorIssuesOf(C("error")).length === 0 && majorIssuesOf(null).length === 0 && flawWords(C("issues", ["invented_item"])) === "small flaws: invented item" && flawWords(C("ok")) === "", "P OC4 majorIssuesOf / flawWords");

  const pick = readPick({ view: "front", bottom: "micro_skirt", why: "" });
  const A = (o: Partial<OutfitAttempt>): OutfitAttempt => ({ url: "https://s/a.png", engine: "gpt", check: C("ok"), ...o });
  const NO = { retry: false, engine: null, why: "" } as const;
  const RE = (engine: "gpt" | "seedream") => ({ retry: true, engine, why: "" });
  const v1 = verdictOf({ pick, first: A({}), plan: NO, second: null });
  ok(v1.ok && v1.image === "https://s/a.png" && v1.clean.attempts === 1 && v1.clean.kept === 1 && v1.clean.engine === "gpt" && v1.clean.model === OUTFIT_ENGINES.gpt.id && v1.clean.checked && v1.clean.micro && v1.clean.template === "front" && !v1.clean.review && v1.clean.review_reason === "", "P verdict: the first try passes");
  // OC4: minor flaws only, no retry → kept as passing, the flaws in its reason
  const m1 = verdictOf({ pick, first: A({ check: C("issues", ["shoes_changed"], "Sneakers became sandals.") }), plan: NO, second: null });
  ok(m1.ok && m1.image === "https://s/a.png" && m1.clean.kept === 1 && m1.clean.attempts === 1 && !m1.clean.review && m1.clean.review_reason === "" && m1.clean.checked && m1.clean.reason === "Kept; small flaws: shoes changed. Sneakers became sandals.", `P OC4 verdict: minor only → kept, passing, the flaws in the reason (${m1.ok && m1.clean.reason})`);
  const m2 = verdictOf({ pick, first: A({ check: C("issues", ["invented_item", "accessory_kept"]) }), plan: NO, second: null });
  ok(m2.ok && !m2.clean.review && m2.clean.reason === "Kept; small flaws: invented item, accessory kept.", `P OC4 verdict: two minor flaws, no checker words (${m2.ok && m2.clean.reason})`);
  const m3 = verdictOf({ pick, first: A({ check: readCheck({ issues: [], ok: false, reason: "Hard to say." }) }), plan: NO, second: null });
  ok(m3.ok && !m3.clean.review && m3.clean.reason === "Kept; the check named no clear issue. Hard to say.", `P OC4 verdict: ok:false with none named → kept, passing (${m3.ok && m3.clean.reason})`);
  const v2 = verdictOf({ pick, first: A({ check: C("issues") }), plan: RE("gpt"), second: A({ url: "https://s/b.png" }) });
  ok(v2.ok && v2.image === "https://s/b.png" && v2.clean.attempts === 2 && v2.clean.kept === 2 && v2.clean.engine === "gpt" && !v2.clean.review && v2.clean.reason === "", "P verdict: the retry passes → the retry");
  const v2b = verdictOf({ pick, first: A({}), plan: RE("gpt"), second: A({ url: "https://s/b.png", check: C("issues") }) });
  ok(v2b.ok && v2b.image === "https://s/a.png" && v2b.clean.kept === 1 && v2b.clean.attempts === 2 && !v2b.clean.review, "P verdict: the retry fails but the first passed → the first");
  // OC4: the retry selection — no major issue first, then fewer issues in all, a tie → the first
  const s1 = verdictOf({ pick, first: A({ check: C("issues", ["garment_changed"]) }), plan: RE("gpt"), second: A({ url: "https://s/b.png", check: C("issues", ["shoes_changed", "invented_item"]) }) });
  ok(s1.ok && s1.image === "https://s/b.png" && s1.clean.kept === 2 && !s1.clean.review && s1.clean.reason === "Kept; small flaws: shoes changed, invented item.", `P OC4 verdict: a retry with more issues but none major beats a first with a major one (${s1.ok && s1.clean.reason})`);
  const s2 = verdictOf({ pick, first: A({ check: C("issues", ["shoes_changed"]) }), plan: RE("gpt"), second: A({ url: "https://s/b.png", check: C("issues", ["accessory_kept", "invented_item"]) }) });
  ok(s2.ok && s2.image === "https://s/a.png" && s2.clean.kept === 1 && !s2.clean.review && /^Kept; small flaws: shoes changed\./.test(s2.clean.reason), "P OC4 verdict: both minor only → fewer issues (the first)");
  const s3 = verdictOf({ pick, first: A({ check: C("issues", ["shoes_changed"]) }), plan: RE("gpt"), second: A({ url: "https://s/b.png", check: C("issues", ["invented_item"]) }) });
  ok(s3.ok && s3.clean.kept === 1 && !s3.clean.review, "P OC4 verdict: both minor, a tie → the first");
  const v3 = verdictOf({ pick, first: A({ check: C("issues", ["garment_changed", "shoes_changed"]) }), plan: RE("gpt"), second: A({ url: "https://s/b.png", check: C("issues", ["body_or_mannequin"]) }) });
  ok(v3.ok && v3.image === "https://s/b.png" && v3.clean.kept === 2 && v3.clean.review && v3.clean.checked && /^Both tries failed the check; the retry is kept \(fewer issues\): Body or mannequin visible\./.test(v3.clean.review_reason) && v3.clean.reason === "", `P verdict: both have a major issue → the fewer issues kept, review (${v3.ok && v3.clean.review_reason})`);
  const v3b = verdictOf({ pick, first: A({ check: C("issues", ["garment_changed"]) }), plan: RE("gpt"), second: A({ url: "https://s/b.png", check: C("issues", ["body_or_mannequin", "shoes_changed", "invented_item"]) }) });
  ok(v3b.ok && v3b.image === "https://s/a.png" && v3b.clean.kept === 1 && v3b.clean.review && /the first try is kept \(fewer issues\)/.test(v3b.clean.review_reason), "P verdict: both major, the first has fewer → the first, review");
  const v3c = verdictOf({ pick, first: A({ check: C("issues", ["garment_changed", "shoes_changed"]) }), plan: RE("gpt"), second: A({ url: "https://s/b.png", check: C("issues", ["body_or_mannequin", "invented_item"]) }) });
  ok(v3c.ok && v3c.image === "https://s/a.png" && v3c.clean.kept === 1 && v3c.clean.review && /as many issues/.test(v3c.clean.review_reason), "P verdict: both major, a tie → the first, review");
  const v3d = verdictOf({ pick, first: A({ check: C("issues") }), plan: RE("gpt"), second: A({ url: null, check: null }) });
  ok(v3d.ok && v3d.image === "https://s/a.png" && v3d.clean.review && /retry made no picture/.test(v3d.clean.review_reason), "P verdict: the retry made no picture → the first, review");
  const v3e = verdictOf({ pick, first: A({ url: null, check: null }), plan: RE("gpt"), second: A({ url: "https://s/b.png", check: C("issues") }) });
  ok(v3e.ok && v3e.image === "https://s/b.png" && v3e.clean.kept === 2 && v3e.clean.review && /first try made no picture/.test(v3e.clean.review_reason), "P verdict: no first picture, the retry has a major issue → the retry, review");
  const v3f = verdictOf({ pick, first: A({ url: null, check: null }), plan: RE("gpt"), second: A({ url: "https://s/b.png", check: C("issues", ["shoes_changed"]) }) });
  ok(v3f.ok && v3f.image === "https://s/b.png" && v3f.clean.kept === 2 && !v3f.clean.review && v3f.clean.reason === "Kept; small flaws: shoes changed.", "P OC4 verdict: no first picture, the retry has a minor flaw → the retry, passing");
  const v4 = verdictOf({ pick, first: A({ check: C("error") }), plan: NO, second: null });
  ok(v4.ok && !v4.clean.checked && !v4.clean.review, "P verdict: a check that failed → accepted, checked: false");
  const v5 = verdictOf({ pick, first: A({ check: C("issues") }), plan: RE("gpt"), second: A({ url: "https://s/b.png", check: C("error") }) });
  ok(v5.ok && v5.image === "https://s/b.png" && !v5.clean.checked && !v5.clean.review, "P verdict: the retry's check failed → the retry accepted, checked: false");
  const v7 = verdictOf({ pick, first: A({ url: null, check: null }), plan: RE("gpt"), second: A({ url: null, check: null }) });
  ok(!v7.ok && v7.reason === "No picture: both tries with GPT Image failed to generate.", `P verdict: no picture at all → fails (${!v7.ok && v7.reason})`);
  ok(attemptFailure(A({ url: null })) === "the generation failed" && attemptFailure(A({})) === null && attemptFailure(A({ check: C("error") })) === null && attemptFailure(A({ check: C("issues", ["shoes_changed", "accessory_kept"]) })) === null && attemptFailure(A({ check: C("issues", ["shoes_changed", "body_or_mannequin"]) })) === "Shoes changed, body or mannequin visible.", "P a try's failure words (OC4: only a major issue fails it)");

  const full: OutfitPrompts = { front: { seedream: "F-S", gpt: "F-G" }, frontBack: { seedream: "B-S", gpt: "B-G" } };
  ok(J(promptsOf(full)) === J(full), "P the prompts as given");
  ok(J(promptsOf({ front: { seedream: "F-S" }, frontBack: { gpt: " B-G " } })) === J({ front: { seedream: "F-S", gpt: "F-S" }, frontBack: { seedream: "B-G", gpt: "B-G" } }), "P a missing prompt: the template's other engine");
  ok(J(promptsOf({ front: { seedream: "F-S", gpt: "F-G" } })) === J({ front: { seedream: "F-S", gpt: "F-G" }, frontBack: { seedream: "F-S", gpt: "F-G" } }), "P a missing template: the other template's");
  ok(promptsOf(null).front.seedream === "", "P no prompts: empty (the model step refuses it)");

  ok(outfitNameKey("Outfit · Front + back") === "outfit front+back" && outfitNameKey("outfit - FRONT & Back") === "outfit front+back" && outfitNameKey(" Outfit  ·  Front ") === "outfit front", "P the names compared normalised");
  const T = (id: string, name: string) => ({ id, name });
  const pair = pickOutfitPair([T("1", "Outfit extraction"), T("2", "outfit · front+back"), T("3", "Outfit · Front"), T("4", "Outfit · Front")]);
  ok(pair.front?.id === "3" && pair.frontBack?.id === "2", "P the pair found by name (the first of each)");
  const half = pickOutfitPair([T("1", "Outfit · Front")]);
  ok(half.front?.id === "1" && half.frontBack === null && pickOutfitPair([]).front === null, "P a missing one → null");
  ok(OUTFIT_TEMPLATES.front === "Outfit · Front" && OUTFIT_TEMPLATES.frontBack === "Outfit · Front + back", "P the template names");
}

// ── T · a run read back (/active's badge) ─────────────────────────────────────────────────────────────────────────
{
  const R = (key: string, status: string, outputs: unknown = null, model?: string): OutfitStepRow => ({ key, status, outputs, map_index: null, ...(model ? { model } : {}) });
  ok(J(cleanTraceOf([R("read", "running"), R("first", "pending")])) === "{}", "T nothing read yet");
  ok(J(cleanTraceOf([R("read", "done", { json: { view: "front", bottom: "pants" } }), R("first", "running")])) === J({ view: "front", engine: "seedream", attempt: 1 }), "T reading done, the first try under way");
  ok(cleanTraceOf([R("read", "skipped"), R("first", "pending")]).view === "back", "T a failed read → back (Front + back)");
  ok(J(cleanTraceOf([R("read", "done", { json: { view: "front", bottom: "micro_shorts" } }), R("first", "running", null, OUTFIT_ENGINES.gpt.id)])) === J({ view: "front", engine: "gpt", attempt: 1 }), "T OC2: a micro bottom's first try → GPT Image (the model its row sent)");
  ok(cleanTraceOf([R("read", "done", { json: { view: "front", bottom: "micro_shorts" } }), R("first", "running")]).engine === "gpt", "T OC2: no model on the row → the bottom's engine");
  ok(cleanTraceOf([R("read", "done", { json: { view: "front", bottom: "micro_shorts" } }), R("first", "running", null, OUTFIT_ENGINES.seedream.id)]).engine === "seedream", "T a v1 run (Seedream first on a micro bottom): the row's model wins");
  ok(J(cleanTraceOf([R("read", "done", { json: { view: "back" } }), R("first", "done"), R("plan", "done", { retry: true, engine: "gpt" }), R("retry", "done"), R("verdict", "done", { image: "https://s/a.png", clean: { engine: "gpt", attempts: 2, checked: true, review: true, review_reason: "Both tries failed the check; see https://x.y/z now." } })])) === J({ view: "back", engine: "gpt", attempt: 2, checked: true, review: true, review_reason: "Both tries failed the check; see now." }), "T OC2: a verdict kept for review → review + why (no link)");
  ok(J(cleanTraceOf([R("read", "done", { json: { view: "back" } }), R("first", "done"), R("plan", "done", { retry: true, engine: "gpt", why: "" }), R("retry", "running")])) === J({ view: "back", engine: "gpt", attempt: 2 }), "T the retry with GPT Image");
  ok(J(cleanTraceOf([R("read", "done", { json: { view: "back" } }), R("first", "done"), R("plan", "done", { retry: false, engine: null }), R("retry", "skipped"), R("verdict", "done", { image: "https://s/a.png", clean: { engine: "seedream", attempts: 1, checked: false } })])) === J({ view: "back", engine: "seedream", attempt: 1, checked: false }), "T the verdict: its engine, tries, checked");
  ok(J(cleanTraceOf([R("read", "done", { json: { view: "front" } }), R("first", "done"), R("plan", "done", { retry: true, engine: "seedream" }), R("retry", "done"), R("verdict", "failed")])) === J({ view: "front", engine: "seedream", attempt: 2 }), "T a failed verdict: the last try");
}

// ── O · the outline ───────────────────────────────────────────────────────────────────────────────────────────────
const wf = systemWorkflow(definition);
const KEYS = ["read", "first", "check1", "plan", "retry", "check2", "verdict"];
{
  ok(wf.slug === OUTFIT_CLEAN_SLUG && wf.version === 2 && RECIPES["outfit-clean"] === outfitClean && recipeForNewRun({ id: null, slug: wf.slug, version: wf.version }) === outfitClean && recipeOfRun({ params: { recipe: "outfit-clean" } }) === outfitClean, "O the outline validates; its slug maps to the recipe");
  ok(recipeForNewRun({ id: null, slug: wf.slug, version: 1 }) === null && recipeForNewRun({ id: null, slug: wf.slug, version: 3 }) === null, "O another version is refused (a new run is v2)");
  ok(J(wf.definition.steps.map((s) => s.key)) === J(KEYS), "O the steps, in order");
  const step = (k: string) => wf.definition.steps.find((s) => s.key === k) as StepSpec;
  const readers = ["read", "check1", "check2"];
  ok(readers.every((k) => step(k).kind === "llm" && step(k).onError === "skip" && step(k).timeoutS === READER_TIMEOUT_S && READER_TIMEOUT_S === 180 && J(step(k).retry) === J({ on: "transient", times: 1 })), "O the readers: llm, 180 s, one transient retry, a failure never fails the run");
  ok(["first", "retry"].every((k) => step(k).kind === "model" && step(k).onError === "skip"), "O the two makers: model steps; a failed generation is a failed try");
  ok(J(outfitClean.finals) === J(["first", "retry"]) && outfitClean.finals!.every((k) => ROW_KINDS.includes(step(k).kind)), "O the Feed's finals: the two tries");
  ok(readers.every((k) => (step(k).with as Obj).model === MODELS.outfitReader), "O the reader named in the outline");
  ok(MODELS.outfitReader === "qwen/qwen3.8-flash", "O the reader setting");
  ok(getLlmModel(MODELS.outfitReader)?.vision === true && getLlmModel(MODELS.outfitReader)?.structuredOutputs === true, "O the reader sees pictures and answers to a JSON schema (the catalog)");
  ok(J((step("plan").with as { ports: { inputs: { key: string }[] } }).ports.inputs.map((x) => x.key)) === J(["made", "check", "engine"]), "O the plan's ports: made, check, the first engine");
  ok(J(wf.definition.outputs.map((o) => o.key)) === J(["image", "clean"]) && J(wf.definition.inputs.map((i) => i.key)) === J(["photo", "characterId", "prompts"]), "O the inputs and outputs");
  // the prompts, as tested 07/12 (judge-prompts.md) — a changed word changes this pin
  const sha = (t: string) => createHash("sha256").update(t).digest("hex").slice(0, 16);
  ok(sha(CHOOSE_SYSTEM) === "18892bff0a9a6b2e" && sha(CHECK_SYSTEM) === "e355eaa2989b458e", "O CHOOSE and CHECK v2 byte-identical to the tested ones (OC3: the bag rule)");
  const schemaOf = (f: unknown) => (f as { json_schema: { name: string; strict: boolean; schema: { properties: Obj; required: string[]; additionalProperties: boolean } } }).json_schema;
  const ch = schemaOf(CHOOSE_FORMAT), ck = schemaOf(CHECK_FORMAT);
  ok(ch.name === "choice" && ck.name === "check" && [ch, ck].every((s) => s.strict && s.schema.additionalProperties === false && J(s.schema.required) === J(Object.keys(s.schema.properties))), "O the two schemas: strict, every field required, nothing else");
  ok(J(ck.schema.required) === J(["photo_outfit", "extraction_outfit", "photo_bottom_end", "extraction_bottom_end", "issues", "ok", "reason"]) && J(ch.schema.required) === J(["view", "bottom", "why"]), "O the schemas' fields, in the prompt's order");
  // the engines: Describe & generate's makers, the design's fields
  ok(MAKERS.some((m) => m.id === OUTFIT_ENGINES.seedream.id) && MAKERS.some((m) => m.id === OUTFIT_ENGINES.gpt.id), "O both engines are Describe & generate's makers");
  const P: OutfitPrompts = { front: { seedream: "F-S", gpt: "F-G" }, frontBack: { seedream: "B-S", gpt: "B-G" } };
  ok(J(makeFields("seedream", P, "front", "https://s/p.jpg", "c")) === J({ model: "bytedance/seedream-v5.5/edit", reference_images: ["https://s/p.jpg"], prompt: "F-S", size: "1776*2368", output_format: "png", characterId: "c" }), "O Seedream 5.5 Edit: the photo in reference_images, 1776*2368, png");
  ok(J(makeFields("gpt", P, "frontBack", "https://s/p.jpg", null)) === J({ model: "openai/gpt-image-2.6-sunburst/edit", images: ["https://s/p.jpg"], prompt: "B-G", size: "1024x1536", quality: "medium", moderation: "low", output_format: "png", characterId: null }), "O GPT Image 2.6 Sunburst Edit: images, 1024x1536, medium, moderation low, png");
  ok(J((readFields("https://s/p.jpg").parts as unknown[])) === J([{ text: "The photo:" }, { file: "https://s/p.jpg", kind: "image" }]) && readFields("x").response_format === CHOOSE_FORMAT, "O CHOOSE's call: the label, the photo, its schema");
  ok(J(checkFields("P", "R").parts) === J([{ text: "Image 1, the photo:" }, { file: "P", kind: "image" }, { text: "Image 2, the extraction:" }, { file: "R", kind: "image" }]) && checkFields("P", "R").model === MODELS.outfitReader && checkFields("P", "R").system === CHECK_SYSTEM, "O CHECK: the photo first, then the extraction");
}

// ── R · the recipe on a fake runtime ──────────────────────────────────────────────────────────────────────────────
const S = (p: string) => `https://storage.ascensuslab.com/gen/${p}`;
const PHOTO = "https://storage.ascensuslab.com/library/raw/photo.jpg";
const PROMPTS: OutfitPrompts = { front: { seedream: "F-S", gpt: "F-G" }, frontBack: { seedream: "B-S", gpt: "B-G" } };
const INPUTS = { photo: PHOTO, characterId: "char-1", prompts: PROMPTS };
type Row = { status: "done" | "skipped"; outputs: Obj };
type Answer = Obj | "fail" | "crash";
type Call = { kind: "node" | "code" | "skip"; key: string; fields?: Obj };
class Failed extends Error {
  constructor(readonly key: string, readonly words: string) { super(words); }
}
class Crash extends Error {}
const specOf = (k: string) => wf.definition.steps.find((s) => s.key === k);
const llm = (json: unknown): Obj => ({ text: J(json), json, usd: 0, model: "m", request: { parts: [{ file: PHOTO }] } });
const made = (name: string): Obj => ({ urls: [S(name)], url: S(name), usd: 0.05, generationId: "g" });
/** the runtime's semantics: a done row answers at once; a failure of an `onError: skip` step = {} (else the run fails);
 *  a script step gets only its declared inputs (JSON) and gives only its declared outputs; a throw fails the run with
 *  runErrorOf. `answers` per key: an answer, or a list (one per call). */
async function drive(answers: Record<string, Answer | Answer[]>, rows = new Map<string, Row>(), inputs: Obj = INPUTS) {
  const calls: Call[] = [];
  const count: Record<string, number> = {};
  const next = (key: string): Answer => {
    const a = answers[key];
    const n = (count[key] = (count[key] ?? 0) + 1);
    if (Array.isArray(a)) return a[Math.min(n, a.length) - 1];
    if (a === undefined) throw new Error(`golden: no answer for "${key}"`);
    return a;
  };
  const ctx: RecipeCtx = {
    runId: "r", outline: wf.definition,
    input: (k) => inputs[k],
    node: async (key, given) => {
      if (!specOf(key)) throw new Error(`golden: no step "${key}" in the outline`);
      const r = rows.get(key);
      if (r) return r.status === "done" ? r.outputs : {};
      const fields = plainFields(given);
      calls.push({ kind: "node", key, fields });
      const a = next(key);
      if (a === "crash") throw new Crash();
      if (a === "fail") {
        if (specOf(key)?.onError === "skip") { rows.set(key, { status: "skipped", outputs: {} }); return {}; }
        throw new Failed(key, "the provider failed");
      }
      rows.set(key, { status: "done", outputs: a });
      return a;
    },
    code: async (key, fn, given) => {
      const spec = specOf(key);
      if (!spec) throw new Error(`golden: no step "${key}" in the outline`);
      const r = rows.get(key);
      if (r) return (r.status === "done" ? r.outputs : {}) as never;
      const ports = (spec.with as { ports: { inputs: { key: string }[]; outputs: { key: string }[] } }).ports;
      const fields = Object.fromEntries(ports.inputs.map((p) => [p.key, (given as Obj)[p.key] ?? null]));
      calls.push({ kind: "code", key, fields });
      let out: Obj;
      try {
        out = JSON.parse(J(fn(JSON.parse(J(fields)) as never))) as Obj;
      } catch (e) {
        throw new Failed(key, (e as Error).message);
      }
      out = Object.fromEntries(ports.outputs.map((p) => [p.key, out[p.key] ?? null]));
      rows.set(key, { status: "done", outputs: out });
      return out as never;
    },
    map: async () => { throw new Error("golden: the recipe maps nothing"); },
    skip: async (key) => {
      if (!specOf(key)) throw new Error(`golden: no step "${key}" in the outline`);
      calls.push({ kind: "skip", key });
      if (!rows.has(key)) rows.set(key, { status: "skipped", outputs: {} });
    },
  };
  try {
    const outputs = JSON.parse(J(await outfitClean.run(ctx))) as Obj;
    return { status: "done" as const, outputs, error: null, calls, rows, count };
  } catch (e) {
    if (e instanceof Failed) return { status: "failed" as const, outputs: null, error: runErrorOf(e.key, e.words), calls, rows, count };
    if (e instanceof Crash) return { status: "crashed" as const, outputs: null, error: null, calls, rows, count };
    throw e;
  }
}
const seq = (c: Call[]) => c.map((x) => `${x.kind}:${x.key}`).join(" ");
const fieldsOf = (c: Call[], key: string) => c.find((x) => x.kind === "node" && x.key === key)?.fields ?? {};
const OK = llm({ photo_outfit: "a", extraction_outfit: "a", photo_bottom_end: "mid_thigh", extraction_bottom_end: "mid_thigh", issues: [], ok: true, reason: "Matches." });
const BAD = (issue: string) => llm({ photo_outfit: "a", extraction_outfit: "b", photo_bottom_end: "mid_thigh", extraction_bottom_end: "mid_thigh", issues: [issue], ok: false, reason: "Straps were added." });
const READ = (view: string, bottom: string) => llm({ view, bottom, why: "As seen." });
/** every done run: exactly one picture url in its outputs (the save keeps every one it finds), never the photo */
const oneUrl = (out: Obj | null, url: string, what: string) => {
  const urls = outputUrlsOf(out);
  ok(urls.length === 1 && urls[0] === url && !J(out).includes(PHOTO), `${what}: outputUrlsOf gives exactly the one picture (${J(urls)})`);
};

{ // R1 · ok first (front, not micro): Seedream, no retry
  const r = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: OK });
  ok(r.status === "done" && seq(r.calls) === "node:read node:first node:check1 code:plan skip:retry skip:check2 code:verdict", `R1 ok first: ${seq(r.calls)}`);
  ok(J(fieldsOf(r.calls, "read")) === J(plainFields(readFields(PHOTO))) && J(fieldsOf(r.calls, "first")) === J(plainFields(makeFields("seedream", PROMPTS, "front", PHOTO, "char-1"))) && fieldsOf(r.calls, "first").prompt === "F-S" && J(fieldsOf(r.calls, "first").reference_images) === J([PHOTO]), "R1 not micro → Seedream with « Outfit · Front »'s prompt, the photo its one reference");
  ok(J(fieldsOf(r.calls, "check1").parts) === J(checkFields(PHOTO, S("a.png")).parts), "R1 the check sees the photo, then the extraction");
  ok(r.outputs?.image === S("a.png") && J(r.outputs?.clean) === J({ view: "front", template: "front", bottom: "pants", micro: false, engine: "seedream", model: OUTFIT_ENGINES.seedream.id, attempts: 1, kept: 1, checked: true, reason: "Matches.", review: false, review_reason: "" }), `R1 the outputs: ${J(r.outputs)}`);
  ok(J(r.rows.get("plan")?.outputs) === J({ retry: false, engine: null, why: "" }), "R1 the plan: no retry");
  oneUrl(r.outputs, S("a.png"), "R1");
  const sw = await drive({ read: READ("front", "swim_bottom"), first: made("a.png"), check1: OK });
  ok(fieldsOf(sw.calls, "first").model === OUTFIT_ENGINES.seedream.id, "R1 swimwear stays Seedream");
}
{ // R2 · micro → GPT Image first (medium, 1024x1536, moderation low, png), with the template's GPT prompt
  const r = await drive({ read: READ("front", "micro_shorts"), first: made("a.png"), check1: OK });
  ok(r.status === "done" && seq(r.calls) === "node:read node:first node:check1 code:plan skip:retry skip:check2 code:verdict", `R2 micro ok first: ${seq(r.calls)}`);
  ok(J(fieldsOf(r.calls, "first")) === J(plainFields(makeFields("gpt", PROMPTS, "front", PHOTO, "char-1"))) && fieldsOf(r.calls, "first").prompt === "F-G" && fieldsOf(r.calls, "first").quality === "medium" && fieldsOf(r.calls, "first").size === "1024x1536" && fieldsOf(r.calls, "first").moderation === "low" && fieldsOf(r.calls, "first").output_format === "png", "R2 GPT Image 2.6 Sunburst Edit: medium, 1024x1536, moderation low, png");
  ok(r.outputs?.image === S("a.png") && (r.outputs?.clean as Obj).engine === "gpt" && (r.outputs?.clean as Obj).model === OUTFIT_ENGINES.gpt.id && (r.outputs?.clean as Obj).micro === true && (r.outputs?.clean as Obj).attempts === 1, "R2 the GPT picture, one try");
  oneUrl(r.outputs, S("a.png"), "R2");
  for (const b of ["micro_skirt", "mini_dress"]) {
    const x = await drive({ read: READ("back", b), first: made("a.png"), check1: OK });
    ok(fieldsOf(x.calls, "first").model === OUTFIT_ENGINES.gpt.id && fieldsOf(x.calls, "first").prompt === "B-G", `R2 ${b} → GPT Image with « Front + back »'s GPT prompt`);
  }
}
{ // R3 · the retry keeps the engine
  const r = await drive({ read: READ("back", "skirt"), first: made("a.png"), check1: BAD("garment_changed"), retry: made("b.png"), check2: OK });
  ok(r.status === "done" && seq(r.calls) === "node:read node:first node:check1 code:plan node:retry node:check2 code:verdict", `R3 Seedream retry: ${seq(r.calls)}`);
  ok(fieldsOf(r.calls, "first").prompt === "B-S" && fieldsOf(r.calls, "retry").prompt === "B-S" && fieldsOf(r.calls, "retry").model === OUTFIT_ENGINES.seedream.id, "R3 Seedream first → Seedream retry, « Outfit · Front + back »'s prompt");
  ok(r.rows.get("plan")?.outputs.engine === "seedream" && /Garment changed/.test(String(r.rows.get("plan")?.outputs.why)), "R3 the plan says why");
  ok(r.outputs?.image === S("b.png") && (r.outputs?.clean as Obj).attempts === 2 && (r.outputs?.clean as Obj).kept === 2 && (r.outputs?.clean as Obj).engine === "seedream" && (r.outputs?.clean as Obj).review === false, "R3 the retry's picture");
  ok(J(fieldsOf(r.calls, "check2").parts) === J(checkFields(PHOTO, S("b.png")).parts), "R3 check2 judges the retry");
  oneUrl(r.outputs, S("b.png"), "R3");
  const g = await drive({ read: READ("front", "micro_shorts"), first: made("a.png"), check1: BAD("body_or_mannequin"), retry: made("b.png"), check2: OK });
  ok(J(fieldsOf(g.calls, "retry")) === J(plainFields(makeFields("gpt", PROMPTS, "front", PHOTO, "char-1"))) && g.rows.get("plan")?.outputs.engine === "gpt" && g.outputs?.image === S("b.png") && (g.outputs?.clean as Obj).engine === "gpt", "R3 GPT Image first → GPT Image retry");
  oneUrl(g.outputs, S("b.png"), "R3 GPT");
  const g1 = await drive({ read: READ("front", "micro_skirt"), first: "fail", retry: made("b.png"), check2: OK });
  ok(g1.status === "done" && seq(g1.calls) === "node:read node:first skip:check1 code:plan node:retry node:check2 code:verdict" && fieldsOf(g1.calls, "retry").model === OUTFIT_ENGINES.gpt.id && g1.outputs?.image === S("b.png") && (g1.outputs?.clean as Obj).attempts === 2, "R3 no first picture → the same engine again, which passes");
}
{ // R4 · both tries fail the check → the one with fewer issues, saved with review: true; a tie → the first
  const two = llm({ photo_outfit: "a", extraction_outfit: "b", photo_bottom_end: "crotch", extraction_bottom_end: "mid_thigh", issues: ["garment_changed", "shoes_changed"], ok: false, reason: "Two problems." });
  const r = await drive({ read: READ("front", "micro_shorts"), first: made("a.png"), check1: two, retry: made("b.png"), check2: BAD("body_or_mannequin") });
  ok(r.status === "done" && r.outputs?.image === S("b.png") && (r.outputs?.clean as Obj).review === true && (r.outputs?.clean as Obj).kept === 2 && (r.outputs?.clean as Obj).checked === true && /^Both tries failed the check; the retry is kept \(fewer issues\): Body or mannequin visible\./.test(String((r.outputs?.clean as Obj).review_reason)), `R4 the retry has fewer issues → kept for review: ${J(r.outputs?.clean)}`);
  oneUrl(r.outputs, S("b.png"), "R4 fewer");
  const f = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: BAD("garment_changed"), retry: made("b.png"), check2: two });
  ok(f.status === "done" && f.outputs?.image === S("a.png") && (f.outputs?.clean as Obj).kept === 1 && (f.outputs?.clean as Obj).review === true && (f.outputs?.clean as Obj).attempts === 2, "R4 the first has fewer issues → the first, review");
  oneUrl(f.outputs, S("a.png"), "R4 first");
  const t = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: BAD("garment_changed"), retry: made("b.png"), check2: BAD("body_or_mannequin") });
  ok(t.status === "done" && t.outputs?.image === S("a.png") && (t.outputs?.clean as Obj).kept === 1 && (t.outputs?.clean as Obj).review === true && /the first try is kept \(as many issues\): Garment changed\./.test(String((t.outputs?.clean as Obj).review_reason)), `R4 a tie → the first: ${J(t.outputs?.clean)}`);
  oneUrl(t.outputs, S("a.png"), "R4 tie");
  const n = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: BAD("garment_changed"), retry: "fail" });
  ok(n.status === "done" && n.outputs?.image === S("a.png") && (n.outputs?.clean as Obj).review === true && seq(n.calls) === "node:read node:first node:check1 code:plan node:retry skip:check2 code:verdict", "R4 the retry made no picture → the first, review");
}
{ // R5 · no picture at all → the run fails with the reason (the raw stays in Raw)
  const g = await drive({ read: READ("front", "pants"), first: "fail", retry: "fail" });
  ok(g.status === "failed" && g.outputs === null && seq(g.calls) === "node:read node:first skip:check1 code:plan node:retry skip:check2 code:verdict" && g.error === 'Step "verdict": No picture: both tries with Seedream failed to generate.', `R5 two failed generations: ${g.error}`);
  const m = await drive({ read: READ("front", "micro_shorts"), first: "fail", retry: "fail" });
  ok(m.status === "failed" && /No picture: both tries with GPT Image failed to generate\./.test(m.error ?? ""), `R5 micro, two failed GPT generations: ${m.error}`);
}
{ // R6 · reader failure → Front + back, micro false, Seedream
  const r = await drive({ read: "fail", first: made("a.png"), check1: OK });
  ok(r.status === "done" && fieldsOf(r.calls, "first").prompt === "B-S" && fieldsOf(r.calls, "first").model === OUTFIT_ENGINES.seedream.id, "R6 the read failed → « Outfit · Front + back » on Seedream");
  ok(J(r.outputs?.clean) === J({ view: "back", template: "frontBack", bottom: null, micro: false, engine: "seedream", model: OUTFIT_ENGINES.seedream.id, attempts: 1, kept: 1, checked: true, reason: "Matches.", review: false, review_reason: "" }), "R6 the trace says so");
  const r2 = await drive({ read: llm({ view: "side", bottom: "micro_shorts" }), first: made("a.png"), check1: OK });
  ok(r2.status === "done" && fieldsOf(r2.calls, "first").prompt === "B-S" && fieldsOf(r2.calls, "first").model === OUTFIT_ENGINES.seedream.id, "R6 a bad answer reads as a failed read");
  oneUrl(r.outputs, S("a.png"), "R6");
}
{ // R7 · a check call that errors → accepted, checked: false
  const r = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: "fail" });
  ok(r.status === "done" && r.count.retry === undefined && r.outputs?.image === S("a.png") && (r.outputs?.clean as Obj).checked === false && (r.outputs?.clean as Obj).review === false, "R7 check1 failed → the first try accepted, checked: false, no retry");
  const c2 = await drive({ read: READ("front", "micro_skirt"), first: made("a.png"), check1: BAD("garment_changed"), retry: made("b.png"), check2: "fail" });
  ok(c2.status === "done" && c2.outputs?.image === S("b.png") && (c2.outputs?.clean as Obj).checked === false && (c2.outputs?.clean as Obj).attempts === 2 && (c2.outputs?.clean as Obj).review === false, "R7 check2 failed → the retry accepted, checked: false");
  const bad = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: llm({ ok: "maybe" }) });
  ok(bad.status === "done" && (bad.outputs?.clean as Obj).checked === false, "R7 an answer off its schema = a failed check");
  oneUrl(c2.outputs, S("b.png"), "R7");
}
{ // R8 · a resumed run does not call `first` again
  // the second entry's answers say "crash" for every step already done: calling one again would stop the run
  const rows = new Map<string, Row>();
  const a = await drive({ read: READ("front", "micro_shorts"), first: made("a.png"), check1: "crash" }, rows);
  ok(a.status === "crashed" && a.count.first === 1 && rows.get("first")?.status === "done", "R8 the task stops after the first try");
  const b = await drive({ read: "crash", first: "crash", check1: OK }, rows);
  ok(b.status === "done" && b.count.first === undefined && b.count.read === undefined && b.count.check1 === 1 && b.outputs?.image === S("a.png") && (b.outputs?.clean as Obj).engine === "gpt", `R8 re-entered: read and first answer from their rows (${seq(b.calls)})`);
  const c = await drive({ read: "crash", first: "crash", check1: "crash" }, rows);
  ok(c.status === "done" && c.calls.filter((x) => x.kind === "node").length === 0 && J(c.outputs) === J(b.outputs), "R8 a third entry pays nothing and gives the same outputs");
  // after a retry was planned: the retry is not paid twice either
  const rows2 = new Map<string, Row>();
  await drive({ read: READ("back", "pants"), first: made("a.png"), check1: BAD("garment_changed"), retry: made("b.png"), check2: "crash" }, rows2);
  const d = await drive({ read: "crash", first: "crash", check1: "crash", retry: "crash", check2: OK }, rows2);
  ok(d.status === "done" && d.count.first === undefined && d.count.retry === undefined && d.outputs?.image === S("b.png"), "R8 re-entered after the retry: neither try paid again");
}
{ // R9 · a v1 run (its snapshot: the length steps, v1's plan ports) resumes as v1 made it: Seedream first, Seedream retry
  const v1: WorkflowDefinition = {
    ...wf.definition,
    version: 1,
    steps: wf.definition.steps.flatMap((st): StepSpec[] => {
      if (st.key === "plan") {
        const w = st.with as { code: string; ports: { inputs: unknown[]; outputs: unknown[] } };
        return [{ ...st, with: { ...w, ports: { ...w.ports, inputs: ["micro", "made", "check", "length"].map((key) => ({ key, type: "any", optional: true })) } } }];
      }
      if (st.key === "check1" || st.key === "check2") return [st, { ...st, key: st.key === "check1" ? "length1" : "length2" }];
      return [st];
    }),
  };
  const saved = wf.definition;
  (wf as { definition: WorkflowDefinition }).definition = v1;
  const r = await drive({ read: READ("front", "micro_shorts"), first: made("a.png"), check1: BAD("garment_changed"), retry: made("b.png"), check2: OK });
  (wf as { definition: WorkflowDefinition }).definition = saved;
  ok(r.status === "done" && fieldsOf(r.calls, "first").model === OUTFIT_ENGINES.seedream.id && fieldsOf(r.calls, "retry").model === OUTFIT_ENGINES.seedream.id && r.outputs?.image === S("b.png") && (r.outputs?.clean as Obj).engine === "seedream" && !r.calls.some((x) => x.key.startsWith("length")), `R9 a v1 snapshot: Seedream both tries, the length steps never called (${seq(r.calls)})`);
}
{ // R10 · every step the recipe calls is in the outline, and the outline's every step is reached by some run
  const all = new Set<string>();
  for (const c of (await drive({ read: READ("front", "micro_shorts"), first: made("a.png"), check1: BAD("body_or_mannequin"), retry: made("b.png"), check2: OK })).calls) all.add(c.key);
  ok(J([...all].sort()) === J([...KEYS].sort()), `R10 one run touches each step of the outline once (${[...all].join(" ")})`);
}

{ // R11 · OC4: minor issues only, or ok:false with none named → no retry, the first kept as passing (flaws in its reason)
  for (const minor of ["shoes_changed", "invented_item", "accessory_kept"]) {
    const r = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: BAD(minor) });
    const c = r.outputs?.clean as Obj | undefined;
    ok(r.status === "done" && seq(r.calls) === "node:read node:first node:check1 code:plan skip:retry skip:check2 code:verdict" && r.count.retry === undefined && r.outputs?.image === S("a.png") && c?.kept === 1 && c?.attempts === 1 && c?.review === false && c?.review_reason === "" && c?.checked === true && c?.reason === `Kept; small flaws: ${minor.replace("_", " ")}. Straps were added.`, `R11 ${minor} alone → no retry, kept: ${J(c)}`);
    ok(J(r.rows.get("plan")?.outputs) === J({ retry: false, engine: null, why: `No retry: small flaws: ${minor.replace("_", " ")}.` }), `R11 ${minor}: the plan says why there is no retry`);
    oneUrl(r.outputs, S("a.png"), `R11 ${minor}`);
  }
  const u = await drive({ read: READ("front", "micro_shorts"), first: made("a.png"), check1: llm({ photo_outfit: "a", extraction_outfit: "a", photo_bottom_end: "crotch", extraction_bottom_end: "crotch", issues: [], ok: false, reason: "Not sure." }) });
  ok(u.status === "done" && u.count.retry === undefined && (u.outputs?.clean as Obj).review === false && (u.outputs?.clean as Obj).reason === "Kept; the check named no clear issue. Not sure.", `R11 ok:false with no issue → no retry, kept: ${J(u.outputs?.clean)}`);
  // a major issue → the retry; its minor-only answer is kept as passing
  const m = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: BAD("garment_changed"), retry: made("b.png"), check2: BAD("shoes_changed") });
  const mc = m.outputs?.clean as Obj | undefined;
  ok(m.status === "done" && seq(m.calls) === "node:read node:first node:check1 code:plan node:retry node:check2 code:verdict" && m.outputs?.image === S("b.png") && mc?.kept === 2 && mc?.review === false && mc?.reason === "Kept; small flaws: shoes changed. Straps were added.", `R11 major → retry; the retry's minor flaw beats the first's major issue: ${J(mc)}`);
  const kept = (k: unknown, img: unknown) => J([...keptTagsOf([
    { id: "a", runId: "z", step: "first", status: "done", urls: [S("a.png")] },
    { id: "b", runId: "z", step: "retry", status: "done", urls: [S("b.png")] },
  ], new Map([["z", { status: "done", kept: k, image: img }]]))].sort());
  ok(kept(mc?.kept, m.outputs?.image) === J([["a", "not_kept"], ["b", "kept"]]), "R11 the Kept / Not kept tag follows (retry Kept)");
}

// ── OC3 (2026-12-08) · the Kept / Not kept tag: a finished run's outputs + its try rows → { row id → tag } ──
{
  ok(CLEAN_RUN_SLUG === OUTFIT_CLEAN_SLUG && J([...CLEAN_TRY_STEPS]) === J(outfitClean.finals), "K0 the tag's slug and try steps are the recipe's");
  ok(isCleanRunSlug("outfit-clean") && isCleanRunSlug("builtin:outfit-clean") && !isCleanRunSlug("image") && !isCleanRunSlug(null), "K0 the run's slug");
  ok(cleanTryStepOf({ workflow: { key: "first" } }) === "first" && cleanTryStepOf({ workflow: { key: "retry" } }) === "retry" && cleanTryStepOf({ workflow: { key: "read" } }) === null && cleanTryStepOf(null) === null, "K0 the row's step from its stamp");
  ok(KEPT_TAG_COPY.kept.label === "Kept" && KEPT_TAG_COPY.not_kept.label === "Not kept" && KEPT_TAG_COPY.kept.tip === "Kept: the system saved this try to the Library" && KEPT_TAG_COPY.not_kept.tip === "Not kept: the system's check refused this try; the other one was saved", "K0 the words");
  const rowsOf = (run: string) => [
    { id: `${run}-a`, runId: run.toUpperCase(), step: "first" as const, status: "done", urls: [S(`${run}-a.png`)] },
    { id: `${run}-b`, runId: run, step: "retry" as const, status: "completed", urls: [S(`${run}-b.png`)] },
  ];
  const tags = (rows: ReturnType<typeof rowsOf>, run: CleanRunFacts) => J([...keptTagsOf(rows, new Map([[rows[0].runId.toLowerCase(), run]]))].sort());
  // the recipe's own outputs: the retry passed → it is kept
  const pass2 = await drive({ read: READ("front", "skirt"), first: made("r1-a.png"), check1: BAD("garment_changed"), retry: made("r1-b.png"), check2: OK });
  const c2 = pass2.outputs?.clean as Obj | undefined;
  ok(pass2.status === "done" && c2?.kept === 2 && tags(rowsOf("r1"), { status: "done", kept: c2?.kept, image: pass2.outputs?.image }) === J([["r1-a", "not_kept"], ["r1-b", "kept"]]), "K1 the retry passed → retry Kept, first Not kept");
  // both failed (a major issue each, OC4), a tie → the first is kept (for review)
  const tie = await drive({ read: READ("front", "skirt"), first: made("r2-a.png"), check1: BAD("garment_changed"), retry: made("r2-b.png"), check2: BAD("body_or_mannequin") });
  const ct = tie.outputs?.clean as Obj | undefined;
  ok(tie.status === "done" && ct?.kept === 1 && ct?.review === true && tags(rowsOf("r2"), { status: "done", kept: ct?.kept, image: tie.outputs?.image }) === J([["r2-a", "kept"], ["r2-b", "not_kept"]]), "K2 both failed, a tie → first Kept, retry Not kept");
  // the first passed: one try, Kept
  ok(tags(rowsOf("r3").slice(0, 1), { status: "done", kept: 1 }) === J([["r3-a", "kept"]]), "K3 one try passed → Kept");
  // kept as text (a JSON read may give it so)
  ok(tags(rowsOf("r4"), { status: "done", kept: "2" }) === J([["r4-a", "not_kept"], ["r4-b", "kept"]]), "K4 kept read as text");
  // not ended / failed / cancelled → nothing
  for (const status of ["queued", "running", "failed", "cancelled"]) ok(tags(rowsOf("r5"), { status, kept: 1, image: S("r5-a.png") }) === J([]), `K5 a ${status} run → no tag`);
  // done before OC2 (no kept): the row holding outputs.image
  ok(tags(rowsOf("r6"), { status: "done", kept: null, image: S("r6-b.png") }) === J([["r6-a", "not_kept"], ["r6-b", "kept"]]), "K6 a pre-OC2 run → by its output picture");
  ok(tags(rowsOf("r7"), { status: "done" }) === J([]), "K6 done with neither kept nor image → no tag");
  // a try that made no picture, or not finished → no tag; an unknown run → no tag
  const odd = [
    { id: "x-a", runId: "x", step: "first" as const, status: "error", urls: [] },
    { id: "x-b", runId: "x", step: "retry" as const, status: "generating", urls: null },
    { id: "y-a", runId: "y", step: "first" as const, status: "done", urls: [S("y.png")] },
  ];
  ok(J([...keptTagsOf(odd, new Map([["x", { status: "done", kept: 2 }]]))]) === J([]), "K7 a failed / running try, an unread run → no tag");
  ok(keptStepOf({ status: "done", kept: 3 }) === null && keptStepOf({ status: "running", kept: 1 }) === null && keptStepOf(null) === null, "K8 keptStepOf: only 1 / 2 on a done run");
}

if (fails.length) {
  for (const f of fails) console.error(`  ✗ ${f}`);
  console.error(`outfit-clean golden: ${fails.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`outfit-clean golden: ${pass}/${pass} passed`);

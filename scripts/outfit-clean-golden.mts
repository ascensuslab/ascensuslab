// Golden · Clean outfit (OC1, 2026-12-07, Adam): the system workflow "outfit-clean" and its recipe — the readers' answers
// read, the retry decided, the verdict, the template pair, a run read back, the outline, and the recipe on a fake runtime
// (keyed rows, `onError: skip`, script ports, a step failure → run.error, as src/lib/recipes/runtime.ts does) through every
// branch. No network, nothing paid.
//   npm run outfit-clean:golden
import { createHash } from "node:crypto";
import { definition, OUTFIT_CLEAN_SLUG, OUTFIT_ENGINES, OUTFIT_TEMPLATES, READER_TIMEOUT_S, type OutfitPrompts } from "@/lib/outfitClean/definition";
import {
  attemptFailure, cleanTraceOf, isMicro, outfitNameKey, pickOutfitPair, promptsOf, readCheck, readLength, readPick, retryEngineOf, verdictOf,
  type OutfitAttempt, type OutfitStepRow,
} from "@/lib/outfitClean/decide";
import { CHECK_FORMAT, CHECK_SYSTEM, CHOOSE_FORMAT, CHOOSE_SYSTEM, LENGTH_FORMAT, LENGTH_SYSTEM } from "@/lib/outfitClean/words";
import { checkFields, lengthFields, makeFields, outfitClean, readFields } from "@/lib/recipes/outfitClean";
import { RECIPES, recipeForNewRun, recipeOfRun } from "@/lib/recipes";
import { plainFields, type RecipeCtx } from "@/lib/recipes/runtime";
import { MODELS } from "@/lib/llm-models";
import { getLlmModel } from "@/lib/workflows/llmCatalog";
import { runErrorOf } from "@/lib/workflows/rows";
import { systemWorkflow } from "@/lib/workflows/system";
import { MAKERS } from "@/lib/describeGenerate/generators";
import { outputUrlsOf } from "@/lib/wardrobeCleanBatch";
import { ROW_KINDS } from "@/lib/workflows/finalSteps";
import type { StepSpec } from "@/lib/workflows/types";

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
  ok(readLength({ photo_ratio: 0.3, extraction_ratio: 0.6, verdict: "longer", reason: "Longer." }).state === "longer" && readLength({ verdict: "same" }).state === "same" && readLength({ verdict: "shorter" }).state === "shorter", "P LENGTH verdicts");
  ok(readLength(null).state === "error" && readLength({ verdict: "much" }).state === "error", "P LENGTH no valid answer = error");

  const C = (s: "ok" | "issues" | "error") => ({ state: s, issues: s === "issues" ? (["shoes_changed"] as const).slice() : [], reason: "" });
  const L = (s: "longer" | "same" | "shorter" | "error") => ({ state: s, reason: "" });
  ok(J(retryEngineOf({ micro: true, made: true, check: C("ok"), length: L("longer") })) === J({ retry: true, engine: "gpt", why: "The micro bottom came out longer than in the photo." }), "P plan: micro + longer → GPT Image");
  ok(retryEngineOf({ micro: true, made: true, check: C("issues"), length: L("longer") }).engine === "gpt", "P plan: micro + longer wins over issues → GPT Image");
  ok(retryEngineOf({ micro: false, made: true, check: C("issues"), length: null }).engine === "seedream" && /Shoes changed/.test(retryEngineOf({ micro: false, made: true, check: C("issues"), length: null }).why), "P plan: issues → Seedream again, the issues said");
  ok(retryEngineOf({ micro: true, made: true, check: C("issues"), length: L("same") }).engine === "seedream", "P plan: micro, same length, issues → Seedream");
  ok(!retryEngineOf({ micro: false, made: true, check: C("ok"), length: null }).retry && !retryEngineOf({ micro: false, made: true, check: C("error"), length: null }).retry && !retryEngineOf({ micro: true, made: true, check: C("ok"), length: L("error") }).retry, "P plan: ok, or a check that failed → no retry");
  ok(!retryEngineOf({ micro: false, made: true, check: C("ok"), length: L("longer") }).retry, "P plan: not micro → the length is not read");
  ok(retryEngineOf({ micro: false, made: false, check: C("error"), length: null }).engine === "seedream", "P plan: the first try made no picture → Seedream again");

  const pick = readPick({ view: "front", bottom: "micro_skirt", why: "" });
  const A = (o: Partial<OutfitAttempt>): OutfitAttempt => ({ url: "https://s/a.png", engine: "seedream", check: C("ok"), length: L("same"), ...o });
  const v1 = verdictOf({ pick, first: A({}), plan: { retry: false, engine: null, why: "" }, second: null });
  ok(v1.ok && v1.image === "https://s/a.png" && v1.clean.attempts === 1 && v1.clean.engine === "seedream" && v1.clean.model === OUTFIT_ENGINES.seedream.id && v1.clean.checked && v1.clean.micro && v1.clean.template === "front", "P verdict: the first try passes");
  const v2 = verdictOf({ pick, first: A({ length: L("longer") }), plan: { retry: true, engine: "gpt", why: "" }, second: A({ url: "https://s/b.png", engine: "gpt" }) });
  ok(v2.ok && v2.image === "https://s/b.png" && v2.clean.attempts === 2 && v2.clean.engine === "gpt" && v2.clean.model === OUTFIT_ENGINES.gpt.id, "P verdict: the retry passes");
  const v3 = verdictOf({ pick, first: A({ length: L("longer") }), plan: { retry: true, engine: "gpt", why: "" }, second: A({ url: "https://s/b.png", engine: "gpt", length: L("longer") }) });
  ok(!v3.ok && /^Not clean after a retry with GPT Image: the bottom came out longer/.test(v3.reason) && /first try: the bottom came out longer/.test(v3.reason), `P verdict: both tries fail → the reason (${!v3.ok && v3.reason})`);
  const v4 = verdictOf({ pick, first: A({ check: C("error") }), plan: { retry: false, engine: null, why: "" }, second: null });
  ok(v4.ok && !v4.clean.checked, "P verdict: a check that failed → accepted, checked: false");
  const v5 = verdictOf({ pick, first: A({ length: L("error") }), plan: { retry: false, engine: null, why: "" }, second: null });
  ok(v5.ok && !v5.clean.checked, "P verdict: a micro length check that failed → accepted, checked: false");
  const v6 = verdictOf({ pick: readPick({ view: "front", bottom: "pants" }), first: A({ length: null }), plan: { retry: false, engine: null, why: "" }, second: null });
  ok(v6.ok && v6.clean.checked && !v6.clean.micro, "P verdict: not micro → no length needed for checked");
  const v7 = verdictOf({ pick, first: A({ check: C("issues") }), plan: { retry: true, engine: "seedream", why: "" }, second: A({ url: null, check: null, length: null }) });
  ok(!v7.ok && /the generation failed/.test(v7.reason), "P verdict: the retry made no picture → fails");
  ok(attemptFailure(A({ url: null }), false) === "the generation failed" && attemptFailure(A({}), true) === null, "P a try's failure words");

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
  const R = (key: string, status: string, outputs: unknown = null): OutfitStepRow => ({ key, status, outputs, map_index: null });
  ok(J(cleanTraceOf([R("read", "running"), R("first", "pending")])) === "{}", "T nothing read yet");
  ok(J(cleanTraceOf([R("read", "done", { json: { view: "front", bottom: "pants" } }), R("first", "running")])) === J({ view: "front", engine: "seedream", attempt: 1 }), "T reading done, the first try under way");
  ok(cleanTraceOf([R("read", "skipped"), R("first", "pending")]).view === "back", "T a failed read → back (Front + back)");
  ok(J(cleanTraceOf([R("read", "done", { json: { view: "back" } }), R("first", "done"), R("plan", "done", { retry: true, engine: "gpt", why: "" }), R("retry", "running")])) === J({ view: "back", engine: "gpt", attempt: 2 }), "T the retry with GPT Image");
  ok(J(cleanTraceOf([R("read", "done", { json: { view: "back" } }), R("first", "done"), R("plan", "done", { retry: false, engine: null }), R("retry", "skipped"), R("verdict", "done", { image: "https://s/a.png", clean: { engine: "seedream", attempts: 1, checked: false } })])) === J({ view: "back", engine: "seedream", attempt: 1, checked: false }), "T the verdict: its engine, tries, checked");
  ok(J(cleanTraceOf([R("read", "done", { json: { view: "front" } }), R("first", "done"), R("plan", "done", { retry: true, engine: "seedream" }), R("retry", "done"), R("verdict", "failed")])) === J({ view: "front", engine: "seedream", attempt: 2 }), "T a failed verdict: the last try");
}

// ── O · the outline ───────────────────────────────────────────────────────────────────────────────────────────────
const wf = systemWorkflow(definition);
const KEYS = ["read", "first", "check1", "length1", "plan", "retry", "check2", "length2", "verdict"];
{
  ok(wf.slug === OUTFIT_CLEAN_SLUG && wf.version === 1 && RECIPES["outfit-clean"] === outfitClean && recipeForNewRun({ id: null, slug: wf.slug, version: wf.version }) === outfitClean && recipeOfRun({ params: { recipe: "outfit-clean" } }) === outfitClean, "O the outline validates; its slug maps to the recipe");
  ok(recipeForNewRun({ id: null, slug: wf.slug, version: 2 }) === null, "O another version is refused");
  ok(J(wf.definition.steps.map((s) => s.key)) === J(KEYS), "O the steps, in order");
  const step = (k: string) => wf.definition.steps.find((s) => s.key === k) as StepSpec;
  const readers = ["read", "check1", "length1", "check2", "length2"];
  ok(readers.every((k) => step(k).kind === "llm" && step(k).onError === "skip" && step(k).timeoutS === READER_TIMEOUT_S && READER_TIMEOUT_S === 180 && J(step(k).retry) === J({ on: "transient", times: 1 })), "O the readers: llm, 180 s, one transient retry, a failure never fails the run");
  ok(["first", "retry"].every((k) => step(k).kind === "model" && step(k).onError === "skip"), "O the two makers: model steps; a failed generation is a failed try");
  ok(J(outfitClean.finals) === J(["first", "retry"]) && outfitClean.finals!.every((k) => ROW_KINDS.includes(step(k).kind)), "O the Feed's finals: the two tries");
  ok((step("read").with as Obj).model === MODELS.outfitReader && (step("length1").with as Obj).model === MODELS.outfitLengthReader && (step("check2").with as Obj).model === MODELS.outfitReader, "O the readers named in the outline");
  ok(MODELS.outfitReader === "qwen/qwen3.8-flash" && MODELS.outfitLengthReader === "openai/gpt-6.1-sol", "O the two reader settings");
  ok([MODELS.outfitReader, MODELS.outfitLengthReader].every((id) => getLlmModel(id)?.vision === true && getLlmModel(id)?.structuredOutputs === true), "O both readers see pictures and answer to a JSON schema (the catalog)");
  ok(J(wf.definition.outputs.map((o) => o.key)) === J(["image", "clean"]) && J(wf.definition.inputs.map((i) => i.key)) === J(["photo", "characterId", "prompts"]), "O the inputs and outputs");
  // the prompts, as tested 07/12 (judge-prompts.md) — a changed word changes this pin
  const sha = (t: string) => createHash("sha256").update(t).digest("hex").slice(0, 16);
  ok(sha(CHOOSE_SYSTEM) === "18892bff0a9a6b2e" && sha(CHECK_SYSTEM) === "16345818c99a083a" && sha(LENGTH_SYSTEM) === "5d196957bd34388c", "O CHOOSE, CHECK v2 and LENGTH byte-identical to the tested ones");
  const schemaOf = (f: unknown) => (f as { json_schema: { name: string; strict: boolean; schema: { properties: Obj; required: string[]; additionalProperties: boolean } } }).json_schema;
  const ch = schemaOf(CHOOSE_FORMAT), ck = schemaOf(CHECK_FORMAT), ln = schemaOf(LENGTH_FORMAT);
  ok(ch.name === "choice" && ck.name === "check" && ln.name === "length" && [ch, ck, ln].every((s) => s.strict && s.schema.additionalProperties === false && J(s.schema.required) === J(Object.keys(s.schema.properties))), "O the three schemas: strict, every field required, nothing else");
  ok(J(ck.schema.required) === J(["photo_outfit", "extraction_outfit", "photo_bottom_end", "extraction_bottom_end", "issues", "ok", "reason"]) && J(ch.schema.required) === J(["view", "bottom", "why"]) && J(ln.schema.required) === J(["photo_ratio", "extraction_ratio", "verdict", "reason"]), "O the schemas' fields, in the prompt's order");
  // the engines: Describe & generate's makers, the design's fields
  ok(MAKERS.some((m) => m.id === OUTFIT_ENGINES.seedream.id) && MAKERS.some((m) => m.id === OUTFIT_ENGINES.gpt.id), "O both engines are Describe & generate's makers");
  const P: OutfitPrompts = { front: { seedream: "F-S", gpt: "F-G" }, frontBack: { seedream: "B-S", gpt: "B-G" } };
  ok(J(makeFields("seedream", P, "front", "https://s/p.jpg", "c")) === J({ model: "bytedance/seedream-v5.5/edit", reference_images: ["https://s/p.jpg"], prompt: "F-S", size: "1776*2368", output_format: "png", characterId: "c" }), "O Seedream 5.5 Edit: the photo in reference_images, 1776*2368, png");
  ok(J(makeFields("gpt", P, "frontBack", "https://s/p.jpg", null)) === J({ model: "openai/gpt-image-2.6-sunburst/edit", images: ["https://s/p.jpg"], prompt: "B-G", size: "1024x1536", quality: "medium", moderation: "low", output_format: "png", characterId: null }), "O GPT Image 2.6 Sunburst Edit: images, 1024x1536, medium, moderation low, png");
  ok(J((readFields("https://s/p.jpg").parts as unknown[])) === J([{ text: "The photo:" }, { file: "https://s/p.jpg", kind: "image" }]) && readFields("x").response_format === CHOOSE_FORMAT, "O CHOOSE's call: the label, the photo, its schema");
  ok(J(checkFields("P", "R").parts) === J([{ text: "Image 1, the photo:" }, { file: "P", kind: "image" }, { text: "Image 2, the extraction:" }, { file: "R", kind: "image" }]) && J(lengthFields("P", "R").parts) === J(checkFields("P", "R").parts) && lengthFields("P", "R").model === MODELS.outfitLengthReader && checkFields("P", "R").system === CHECK_SYSTEM && lengthFields("P", "R").system === LENGTH_SYSTEM, "O CHECK and LENGTH: the photo first, then the extraction");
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
const LEN = (verdict: string) => llm({ photo_ratio: 0.3, extraction_ratio: verdict === "longer" ? 0.7 : 0.3, verdict, reason: `It is ${verdict}.` });
const READ = (view: string, bottom: string) => llm({ view, bottom, why: "As seen." });
/** every done run: exactly one picture url in its outputs (the save keeps every one it finds), never the photo */
const oneUrl = (out: Obj | null, url: string, what: string) => {
  const urls = outputUrlsOf(out);
  ok(urls.length === 1 && urls[0] === url && !J(out).includes(PHOTO), `${what}: outputUrlsOf gives exactly the one picture (${J(urls)})`);
};

{ // R1 · ok first (front, not micro): no length, no retry
  const r = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: OK });
  ok(r.status === "done" && seq(r.calls) === "node:read node:first node:check1 skip:length1 code:plan skip:retry skip:check2 skip:length2 code:verdict", `R1 ok first: ${seq(r.calls)}`);
  ok(J(fieldsOf(r.calls, "read")) === J(plainFields(readFields(PHOTO))) && fieldsOf(r.calls, "first").prompt === "F-S" && fieldsOf(r.calls, "first").model === OUTFIT_ENGINES.seedream.id && J(fieldsOf(r.calls, "first").reference_images) === J([PHOTO]) && fieldsOf(r.calls, "first").characterId === "char-1", "R1 Seedream with « Outfit · Front »'s prompt, the photo its one reference");
  ok(J(fieldsOf(r.calls, "check1").parts) === J(checkFields(PHOTO, S("a.png")).parts), "R1 the check sees the photo, then the extraction");
  ok(r.outputs?.image === S("a.png") && J(r.outputs?.clean) === J({ view: "front", template: "front", bottom: "pants", micro: false, engine: "seedream", model: OUTFIT_ENGINES.seedream.id, attempts: 1, checked: true, reason: "Matches." }), `R1 the outputs: ${J(r.outputs)}`);
  oneUrl(r.outputs, S("a.png"), "R1");
  ok(r.rows.get("length1")?.status === "skipped" && r.count.length1 === undefined, "R1 the length is skipped when the bottom is not micro");
}
{ // R2 · Seedream retry on check issues (back view → Front + back)
  const r = await drive({ read: READ("back", "skirt"), first: made("a.png"), check1: BAD("garment_changed"), retry: made("b.png"), check2: OK });
  ok(r.status === "done" && seq(r.calls) === "node:read node:first node:check1 skip:length1 code:plan node:retry node:check2 skip:length2 code:verdict", `R2 Seedream retry: ${seq(r.calls)}`);
  ok(fieldsOf(r.calls, "first").prompt === "B-S" && fieldsOf(r.calls, "retry").prompt === "B-S" && fieldsOf(r.calls, "retry").model === OUTFIT_ENGINES.seedream.id, "R2 both tries Seedream with « Outfit · Front + back »'s prompt");
  ok(r.rows.get("plan")?.outputs.engine === "seedream" && /Garment changed/.test(String(r.rows.get("plan")?.outputs.why)), "R2 the plan says why");
  ok(r.outputs?.image === S("b.png") && (r.outputs?.clean as Obj).attempts === 2 && (r.outputs?.clean as Obj).engine === "seedream" && (r.outputs?.clean as Obj).checked === true, "R2 the retry's picture");
  ok(J(fieldsOf(r.calls, "check2").parts) === J(checkFields(PHOTO, S("b.png")).parts), "R2 check2 judges the retry");
  oneUrl(r.outputs, S("b.png"), "R2");
}
{ // R3 · micro + length "longer" → GPT Image
  const r = await drive({ read: READ("front", "micro_shorts"), first: made("a.png"), check1: OK, length1: LEN("longer"), retry: made("b.png"), check2: OK, length2: LEN("same") });
  ok(r.status === "done" && seq(r.calls) === "node:read node:first node:check1 node:length1 code:plan node:retry node:check2 node:length2 code:verdict", `R3 micro + longer: ${seq(r.calls)}`);
  ok(fieldsOf(r.calls, "length1").model === MODELS.outfitLengthReader && J(fieldsOf(r.calls, "length1").parts) === J(lengthFields(PHOTO, S("a.png")).parts), "R3 GPT-6.1 Sol reads the length");
  ok(J(fieldsOf(r.calls, "retry")) === J(plainFields(makeFields("gpt", PROMPTS, "front", PHOTO, "char-1"))) && fieldsOf(r.calls, "retry").prompt === "F-G", "R3 the retry is GPT Image 2.6 with the template's GPT prompt");
  ok(r.outputs?.image === S("b.png") && (r.outputs?.clean as Obj).engine === "gpt" && (r.outputs?.clean as Obj).model === OUTFIT_ENGINES.gpt.id && (r.outputs?.clean as Obj).micro === true && (r.outputs?.clean as Obj).checked === true, "R3 the GPT picture, checked");
  oneUrl(r.outputs, S("b.png"), "R3");
  const r2 = await drive({ read: READ("back", "mini_dress"), first: made("a.png"), check1: BAD("shoes_changed"), length1: LEN("longer"), retry: made("b.png"), check2: OK, length2: LEN("same") });
  ok(fieldsOf(r2.calls, "retry").model === OUTFIT_ENGINES.gpt.id && fieldsOf(r2.calls, "retry").prompt === "B-G", "R3 micro + longer + issues → still GPT Image");
  const r3 = await drive({ read: READ("front", "micro_skirt"), first: made("a.png"), check1: OK, length1: LEN("same") });
  ok(r3.status === "done" && r3.count.retry === undefined && (r3.outputs?.clean as Obj).attempts === 1, "R3 micro, same length → no retry");
}
{ // R4 · fail after retry → the run fails with the reason, nothing out
  const r = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: BAD("garment_changed"), retry: made("b.png"), check2: BAD("body_or_mannequin") });
  ok(r.status === "failed" && r.outputs === null && /^Step "verdict": Not clean after a retry with Seedream: Body or mannequin visible\. Straps were added\. \(first try: Garment changed\./.test(r.error ?? ""), `R4 both tries fail: ${r.error}`);
  const m = await drive({ read: READ("front", "micro_shorts"), first: made("a.png"), check1: OK, length1: LEN("longer"), retry: made("b.png"), check2: OK, length2: LEN("longer") });
  ok(m.status === "failed" && /^Step "verdict": Not clean after a retry with GPT Image: the bottom came out longer than in the photo/.test(m.error ?? ""), `R4 micro still longer after GPT: ${m.error}`);
  const g = await drive({ read: READ("front", "pants"), first: "fail", retry: "fail" });
  ok(g.status === "failed" && seq(g.calls) === "node:read node:first skip:check1 skip:length1 code:plan node:retry skip:check2 skip:length2 code:verdict" && /the generation failed \(first try: the generation failed\)/.test(g.error ?? ""), `R4 two failed generations: ${g.error}`);
  const g1 = await drive({ read: READ("front", "pants"), first: "fail", retry: made("b.png"), check2: OK });
  ok(g1.status === "done" && g1.outputs?.image === S("b.png") && (g1.outputs?.clean as Obj).attempts === 2, "R4 a failed first generation → Seedream again, which passes");
}
{ // R5 · reader failure → Front + back, micro false
  const r = await drive({ read: "fail", first: made("a.png"), check1: OK });
  ok(r.status === "done" && fieldsOf(r.calls, "first").prompt === "B-S" && r.count.length1 === undefined, "R5 the read failed → « Outfit · Front + back », no length check");
  ok(J(r.outputs?.clean) === J({ view: "back", template: "frontBack", bottom: null, micro: false, engine: "seedream", model: OUTFIT_ENGINES.seedream.id, attempts: 1, checked: true, reason: "Matches." }), "R5 the trace says so");
  const r2 = await drive({ read: llm({ view: "side", bottom: "micro_shorts" }), first: made("a.png"), check1: OK });
  ok(r2.status === "done" && fieldsOf(r2.calls, "first").prompt === "B-S" && r2.count.length1 === undefined, "R5 a bad answer reads as a failed read");
  oneUrl(r.outputs, S("a.png"), "R5");
}
{ // R6 · a check call that errors → accepted, checked: false
  const r = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: "fail" });
  ok(r.status === "done" && r.count.retry === undefined && r.outputs?.image === S("a.png") && (r.outputs?.clean as Obj).checked === false, "R6 check1 failed → the first try accepted, checked: false, no retry");
  const l = await drive({ read: READ("front", "micro_skirt"), first: made("a.png"), check1: OK, length1: "fail" });
  ok(l.status === "done" && l.count.retry === undefined && (l.outputs?.clean as Obj).checked === false, "R6 the length call failed → accepted, checked: false");
  const c2 = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: BAD("invented_item"), retry: made("b.png"), check2: "fail" });
  ok(c2.status === "done" && c2.outputs?.image === S("b.png") && (c2.outputs?.clean as Obj).checked === false && (c2.outputs?.clean as Obj).attempts === 2, "R6 check2 failed → the retry accepted, checked: false");
  const bad = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: llm({ ok: "maybe" }) });
  ok(bad.status === "done" && (bad.outputs?.clean as Obj).checked === false, "R6 an answer off its schema = a failed check");
  oneUrl(c2.outputs, S("b.png"), "R6");
}
{ // R7 · a resumed run does not call `first` again
  // the second entry's answers say "crash" for every step already done: calling one again would stop the run
  const rows = new Map<string, Row>();
  const a = await drive({ read: READ("front", "pants"), first: made("a.png"), check1: "crash" }, rows);
  ok(a.status === "crashed" && a.count.first === 1 && rows.get("first")?.status === "done", "R7 the task stops after the first try");
  const b = await drive({ read: "crash", first: "crash", check1: OK }, rows);
  ok(b.status === "done" && b.count.first === undefined && b.count.read === undefined && b.count.check1 === 1 && b.outputs?.image === S("a.png"), `R7 re-entered: read and first answer from their rows (${seq(b.calls)})`);
  const c = await drive({ read: "crash", first: "crash", check1: "crash" }, rows);
  ok(c.status === "done" && c.calls.filter((x) => x.kind === "node").length === 0 && J(c.outputs) === J(b.outputs), "R7 a third entry pays nothing and gives the same outputs");
  // after a retry was planned: the retry is not paid twice either
  const rows2 = new Map<string, Row>();
  await drive({ read: READ("back", "pants"), first: made("a.png"), check1: BAD("shoes_changed"), retry: made("b.png"), check2: "crash" }, rows2);
  const d = await drive({ read: "crash", first: "crash", check1: "crash", retry: "crash", check2: OK }, rows2);
  ok(d.status === "done" && d.count.first === undefined && d.count.retry === undefined && d.outputs?.image === S("b.png"), "R7 re-entered after the retry: neither try paid again");
}
{ // R8 · every step the recipe calls is in the outline, and the outline's every step is reached by some run
  const all = new Set<string>();
  for (const a of [
    { read: READ("front", "micro_shorts"), first: made("a.png"), check1: OK, length1: LEN("longer"), retry: made("b.png"), check2: OK, length2: LEN("same") },
  ]) for (const c of (await drive(a)).calls) all.add(c.key);
  ok(J([...all].sort()) === J([...KEYS].sort()), `R8 one run touches each step of the outline once (${[...all].join(" ")})`);
}

if (fails.length) {
  for (const f of fails) console.error(`  ✗ ${f}`);
  console.error(`outfit-clean golden: ${fails.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`outfit-clean golden: ${pass}/${pass} passed`);

// Golden · Describe & generate (DG1, 2026-12-03): the system workflow and its recipe on a fake runtime, the Studio's
// press body and stamp, her default references, a try read back. No network, nothing paid.
//   npm run describe:golden
import { definition, DESCRIBE_MAX_REFS, DESCRIBE_MODEL, DESCRIBE_NEON } from "@/lib/describeGenerate/definition";
import { DESCRIBE_INSTRUCTIONS, DESCRIBE_REFS_INSTRUCTIONS, clothingLine, describeAsk } from "@/lib/describeGenerate/template";
import { describeFields, describeGenerate, describePromptOf } from "@/lib/recipes/describeGenerate";
import { RECIPES, recipeForNewRun } from "@/lib/recipes";
import { systemWorkflow } from "@/lib/workflows/system";
import { BUILTINS, BUILTIN_IDS } from "@/lib/studio/helper";
import {
  CLOTHING_LABEL, DESCRIBE_DEFAULTS, DESCRIBE_ENGINE, DESCRIBE_REFS_TEMPLATE, DESCRIBE_TEMPLATE_DEFAULT, addRefs, clothingOf, pickTemplate, describeBlocked, describeBody, describePressUsd, describeSettingsValue, isReferencePic, readDescribeSettings,
} from "@/lib/studio/describeEngine";
import { readSwapStamp, swapChange, swapRetry, swapTryOf } from "@/lib/studio/characterSwap";
import { tryOfRun } from "@/components/studio/play/useStudioRuns";
import { openedDraft, newDraft } from "@/lib/studio/play";
import type { StepView } from "@/lib/workflows/types";

let pass = 0;
const fails: string[] = [];
const ok = (cond: unknown, what: string) => (cond ? pass++ : fails.push(what));

// ── the outline ──
const wf = systemWorkflow(definition);
ok(wf.slug === "describe-generate" && recipeForNewRun({ id: null, slug: wf.slug, version: wf.version }) === describeGenerate && RECIPES["describe-generate"] === describeGenerate, "O the outline validates; its slug maps to the recipe");
ok(JSON.stringify(wf.definition.steps.map((s) => s.key)) === JSON.stringify(["describe", "paragraph", "swapPrompt", "swaps", "swapCheck"]), "O Character swap's step keys, no depth / mask / room");
ok(BUILTINS.some((t) => t.id === BUILTIN_IDS.describe && t.text === DESCRIBE_INSTRUCTIONS), "O the starter instructions are a built-in helper template");

// ── the recipe on a fake runtime ──
const S = (p: string) => `https://storage.ascensuslab.com/${p}`;
const PARA = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
type Call = { kind: string; key: string; fields?: Record<string, unknown>; items?: unknown };
async function press(inputs: Record<string, unknown>) {
  const calls: Call[] = [];
  const out = await describeGenerate.run({
    runId: "r",
    outline: wf.definition,
    input: (k) => inputs[k],
    node: async (key, fields) => (calls.push({ kind: "node", key, fields }), { text: PARA }),
    code: async (key, fn, fields) => (calls.push({ kind: "code", key, fields }), fn(fields)),
    map: async (key, items, fieldsOf) => {
      const list = items as number[];
      calls.push({ kind: "map", key, items: list, fields: (fieldsOf as (x: number, i: number) => Record<string, unknown>)(list[0], 0) });
      return { url: list.map((n) => S(`g${n}.png`)) };
    },
    skip: async (key) => void calls.push({ kind: "skip", key }),
  });
  return { calls, out };
}
const seq = (c: Call[]) => c.map((x) => `${x.kind}:${x.key}`).join(" ");
const base = { place: S("orig.jpg"), refs: [S("face.png"), S("bodies.png"), S("faces.png")], system: "SYS", ask: "ASK", size: "1776*2368", takes: 2, characterId: "c" };
{
  const { calls, out } = await press(base);
  ok(seq(calls) === "node:describe code:paragraph code:swapPrompt map:swaps code:swapCheck", `R one press: ${seq(calls)}`);
  ok(JSON.stringify(calls[0].fields) === JSON.stringify(describeFields(base.place, "SYS", "ASK")) && calls[0].fields?.model === DESCRIBE_NEON && calls[0].fields?.system === "SYS", "R Neon: the instructions, the original, the ask");
  const m = calls.find((c) => c.key === "swaps")!;
  ok(JSON.stringify(m.items) === "[1,2]" && JSON.stringify(m.fields?.reference_images) === JSON.stringify(base.refs) && m.fields?.prompt === PARA && m.fields?.model === DESCRIBE_MODEL, "R Seedream: her references alone (never the original), Neon's words as the prompt, one per try");
  ok(!JSON.stringify(m.fields).includes("orig.jpg"), "R the original never goes to Seedream");
  ok((out.swaps as unknown[]).length === 2 && out.prompt === PARA, "R the outputs");
}
{
  const { calls } = await press({ ...base, takes: 1, prompt: "My prompt." });
  ok(seq(calls) === "skip:describe code:paragraph code:swapPrompt map:swaps code:swapCheck" && calls.find((c) => c.key === "swaps")!.fields?.prompt === "My prompt.", "R Generate again with a prompt: Neon is skipped");
}
ok((describePromptOf({ paragraph: "p", takes: 9 }).takes as unknown[]).length === 4, "R at most 4 tries");

// ── the references field (DG2: a plain drop field, empty until he fills it) ──
ok(DESCRIBE_DEFAULTS.refs.length === 0 && readDescribeSettings(undefined).refs.length === 0, "H the references field starts empty");
const R = (u: string) => ({ url: u, label: u });
ok(JSON.stringify(addRefs([R("a")], [R("b"), R("a")]).map((r) => r.url)) === '["a","b"]', "H added at the end; one already in stays where it is");
ok(addRefs(Array.from({ length: DESCRIBE_MAX_REFS }, (_, i) => R(`u${i}`)), [R("z")]).length === DESCRIBE_MAX_REFS, "H never more than the cap");
ok(isReferencePic({ kind: "image", from: "Library" }) && isReferencePic({ kind: "image", from: "Aria", her: { id: "c", ref: "face" } } as never) && !isReferencePic({ kind: "image", from: "Trending" }) && !isReferencePic({ kind: "image", from: "Saved" }), "H the Library and hers go to the references; Trending and Saved to describe");
ok(describeBlocked(null, "c", ["x"]) !== null && describeBlocked({ url: "u", kind: "image", label: "", from: "" }, "c", []) === "Add at least one reference" && describeBlocked({ url: "u", kind: "image", label: "", from: "" }, "c", ["x"]) === null, "H why Generate is off");
const st = readDescribeSettings(describeSettingsValue({ quality: "4K", shape: "3:4", stop: true, template: { id: "t1", name: "Mine" }, neonRefs: true, refs: [{ url: "https://a/1", label: "Face\tfront" }, { url: "https://a/2", label: "Bodies sheet" }], clothing: { "https://o/1": { url: "https://c/1", label: "Skirt" } } }));
ok(st.quality === "4K" && st.shape === "3:4" && st.stop && st.template.name === "Mine" && st.refs.length === 2 && st.refs[0].label === "Face front" && st.refs[1].url === "https://a/2" && st.neonRefs && st.clothing["https://o/1"]?.url === "https://c/1", "H the settings round-trip (the references with their names)");
ok(readDescribeSettings({ refs: "https://a/1\nhttps://a/2" }).refs[1].url === "https://a/2", "H an older draft's references (no names) still read");

// ── DG3: Neon also sees her references ──
ok(BUILTINS.some((t) => t.id === BUILTIN_IDS.describeRefs && t.text === DESCRIBE_REFS_INSTRUCTIONS), "N the with-references starter is a built-in");
ok(pickTemplate(DESCRIBE_DEFAULTS, DESCRIBE_REFS_TEMPLATE).neonRefs && !pickTemplate({ ...DESCRIBE_DEFAULTS, neonRefs: true }, null).neonRefs && pickTemplate({ ...DESCRIBE_DEFAULTS, neonRefs: true }, { id: "mine", name: "Mine" }).neonRefs, "N the starters set it; his own templates keep the bar's choice");
{
  const f = describeFields("O", "SYS", "ASK", ["R1", "R2"]);
  ok(JSON.stringify((f.parts as { file?: string }[]).map((p) => p.file ?? "text")) === '["O","R1","R2","text"]', "N Neon sees the original first, then her references in order");
  const nb = describeBody({ id: "33333333-3333-4333-8333-333333333333", place: { url: "u", kind: "image", label: "", from: "" }, characterId: "c", refs: [{ url: S("face.png"), label: "Face front" }, { url: S("bodies.png"), label: "Bodies sheet" }], system: "SYS", template: DESCRIBE_REFS_TEMPLATE, size: "1", tries: 1, settings: { quality: "2K", shape: "picture", stop: false, neonRefs: true } });
  ok(nb.inputs.neonRefs === true && String(nb.inputs.ask) === `${describeAsk(["Face front", "Bodies sheet"])}\n\nThe first picture is the photo to describe. The pictures after it are her references, Image 1, Image 2 … in the order listed.`, "N the ask says which picture is which");
  const { calls } = await press({ ...base, neonRefs: true });
  ok(JSON.stringify((calls[0].fields?.parts as { file?: string }[]).map((p) => p.file ?? "text")) === JSON.stringify([base.place, ...base.refs, "text"]), "N the run sends her references to Neon when asked");
  const { calls: c2 } = await press(base);
  ok((c2[0].fields?.parts as unknown[]).length === 2, "N off: Neon sees the original alone (one call either way)");
}

// ── DG4: clothing per picture ──
{
  const cl = { url: S("skirt.png"), label: "Skirt" };
  const refs2 = [{ url: S("face.png"), label: "Face front" }, { url: S("bodies.png"), label: "Bodies sheet" }];
  const cb = describeBody({ id: "44444444-4444-4444-8444-444444444444", place: { url: "u", kind: "image", label: "", from: "" }, characterId: "c", refs: refs2, system: "SYS", template: DESCRIBE_TEMPLATE_DEFAULT, size: "1", tries: 1, settings: { quality: "2K", shape: "picture", stop: false, neonRefs: false }, clothing: cl });
  ok(JSON.stringify(cb.inputs.refs) === JSON.stringify([S("face.png"), S("bodies.png"), S("skirt.png")]) && (cb.inputs.refLabels as string[])[2] === CLOTHING_LABEL && cb.inputs.clothing === S("skirt.png"), "C the clothing is Seedream's last reference, named");
  ok(String(cb.inputs.ask).endsWith(clothingLine(3)) && /Image 3/.test(clothingLine(3)) && /never describe the clothes from the photo/.test(clothingLine(3)), "C the ask tells Neon the last picture is her outfit, as Seedream's Image 3");
  const again2 = describeBody({ id: "55555555-5555-4555-8555-555555555555", place: { url: "u", kind: "image", label: "", from: "" }, characterId: "c", refs: refs2, system: "SYS", template: DESCRIBE_TEMPLATE_DEFAULT, size: "1", tries: 1, settings: { quality: "2K", shape: "picture", stop: false, neonRefs: false }, clothing: cl, reuse: { refs: [S("face.png"), S("skirt.png")] } });
  ok(JSON.stringify(again2.inputs.refs) === JSON.stringify([S("face.png"), S("skirt.png")]), "C a Generate again keeps the clothing once, last");
  const none = describeBody({ id: "66666666-6666-4666-8666-666666666666", place: { url: "u", kind: "image", label: "", from: "" }, characterId: "c", refs: refs2, system: "SYS", template: DESCRIBE_TEMPLATE_DEFAULT, size: "1", tries: 1, settings: { quality: "2K", shape: "picture", stop: false, neonRefs: false } });
  ok(!("clothing" in none.inputs) && (none.inputs.refs as string[]).length === 2 && !/outfit she must wear/.test(String(none.inputs.ask)), "C no clothing: exactly as before");
  const { calls } = await press({ ...base, refs: [...base.refs, S("skirt.png")], clothing: S("skirt.png") });
  ok(JSON.stringify((calls[0].fields?.parts as { file?: string }[]).map((p) => p.file ?? "text")) === JSON.stringify([base.place, S("skirt.png"), "text"]), "C Neon sees the original, then the clothing");
  ok(JSON.stringify(calls.find((c) => c.key === "swaps")!.fields?.reference_images) === JSON.stringify([...base.refs, S("skirt.png")]), "C Seedream gets her references, then the clothing");
  const { calls: c3 } = await press({ ...base, refs: [...base.refs, S("skirt.png")], clothing: S("skirt.png"), neonRefs: true });
  ok(JSON.stringify((c3[0].fields?.parts as { file?: string }[]).map((p) => p.file ?? "text")) === JSON.stringify([base.place, ...base.refs, S("skirt.png"), "text"]), "C with Neon seeing the references: the clothing still last");
  ok(JSON.stringify(Object.keys(clothingOf({ clothing: { a: cl, b: cl } }, [{ url: "b" }]))) === '["b"]', "C clothing only for the pictures still in the bar");
}

// ── the press body and the stamp ──
const place = { url: S("trending/instagram/abc/0.jpg"), kind: "image" as const, label: "Slide 1/3", from: "Trending" };
const body = describeBody({ id: "11111111-1111-4111-8111-111111111111", place, characterId: "c", refs: [{ url: S("face.png"), label: "Face front" }, { url: S("bodies.png"), label: "Bodies sheet" }], system: "SYS", template: { id: "t", name: "Starter" }, size: "1776*2368", tries: 2, settings: { quality: "2K", shape: "picture", stop: true, neonRefs: false } });
ok(body.inputs.ask === describeAsk(["Face front", "Bodies sheet"]) && /Image 2: Bodies sheet/.test(String(body.inputs.ask)), "B the ask names her references in order");
ok(body.stopAfter === "swapPrompt" && body.studio.model === DESCRIBE_ENGINE && readSwapStamp(body.studio)?.tries === 2, "B stop before Seedream; the stamp reads as a swap try of 2");
const tr = tryOfRun("r1", new Date().toISOString(), { studio: body.studio as never });
ok(tr.model === DESCRIBE_ENGINE && tr.takes === 2, "B a run reads back as a Describe & generate try with its takes");
const opened = openedDraft({ studio: body.studio }, newDraft());
ok(opened?.model === DESCRIBE_ENGINE && readDescribeSettings(opened.settings[DESCRIBE_ENGINE]).refs.length === 2, "B a tap puts the engine, the original and her references back");
const again = describeBody({ id: "22222222-2222-4222-8222-222222222222", place, characterId: "c", refs: [{ url: S("face.png"), label: "Face front" }], system: "SYS", template: { id: "t", name: "Starter" }, size: "1", tries: 1, settings: { quality: "2K", shape: "picture", stop: false, neonRefs: false }, reuse: { prompt: "P" }, from: { runId: "r", take: 1, no: 3 } });
ok(again.inputs.prompt === "P" && /again from try 3/.test(again.note) && JSON.stringify(readSwapStamp(again.studio)?.reused) === '["prompt"]', "B Generate again reuses the prompt");
ok(Math.abs(describePressUsd(2) - (0.003 + 2 * 0.054)) < 1e-9, "B the price: Neon once, Seedream per try");

// ── a try read back ──
const sv = (o: Partial<StepView> & Pick<StepView, "key" | "status">): StepView => ({ kind: "model", title: "", attempt: 1, mapIndex: null, generationId: null, generationIds: null, usd: 0, error: null, startedAt: null, finishedAt: null, outputs: null, ...o });
const steps = [
  sv({ key: "describe", kind: "llm", status: "done", outputs: { text: PARA }, inputs: describeFields(place.url, "SYS", body.inputs.ask) }),
  sv({ key: "paragraph", kind: "script", status: "done", outputs: { paragraph: PARA } }),
  sv({ key: "swapPrompt", kind: "script", status: "done", outputs: { prompt: PARA } }),
  sv({ key: "swaps", status: "done" }),
  sv({ key: "swaps", status: "done", mapIndex: 0, outputs: { url: S("g1.png") }, inputs: { reference_images: body.inputs.refs, prompt: PARA } }),
];
const t = swapTryOf({ status: "done", steps, inputs: body.inputs, error: null }, 1, place, { describe: true });
ok(t.kind === "describe" && JSON.stringify(t.steps.map((x) => x.name)) === JSON.stringify(["Original", "Meta prompt", "Generate"]), `T three steps, no depth map: ${t.steps.map((x) => x.name)}`);
ok(t.result === S("g1.png") && t.prompt === PARA && t.system === "SYS" && JSON.stringify(t.sent) === JSON.stringify(body.inputs.refs) && /Starter/.test(t.steps[1].line), "T the result, the prompt, the instructions, her references as sent");
ok(swapChange({ prompt: "new" }, t)?.button === "Generate again" && /Only Seedream/.test(swapChange({ prompt: "new" }, t)!.line), "T a change: Generate again");
ok(Math.abs(swapRetry({ ...t, steps: t.steps.map((x) => (x.key === "paragraph" ? { ...x, state: "failed" as const } : x)) }).usd - 0.057) < 1e-9, "T Try again: no depth map priced");

if (fails.length) {
  for (const f of fails) console.error(`  ✗ ${f}`);
  console.error(`describe-generate golden: ${fails.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`describe-generate golden: ${pass}/${pass} passed`);

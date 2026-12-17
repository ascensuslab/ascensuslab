// Golden · Describe & generate (DG1, 2026-12-03): the system workflow and its recipe on a fake runtime, the Studio's
// press body and stamp, her default references, a try read back. No network, nothing paid.
//   npm run describe:golden
import { definition, DESCRIBE_MAX_REFS, DESCRIBE_MODEL, DESCRIBE_NEON } from "@/lib/describeGenerate/definition";
import { DESCRIBE_INSTRUCTIONS, DESCRIBE_REFS_INSTRUCTIONS, clothingLine, describeAsk } from "@/lib/describeGenerate/template";
import { describeFields, describeGenerate, describePromptOf } from "@/lib/recipes/describeGenerate";
import { RECIPES, recipeForNewRun } from "@/lib/recipes";
import { systemWorkflow } from "@/lib/workflows/system";
import { getLlmModel } from "@/lib/workflows/llmCatalog";
import { MODELS, PICTURE_READERS, readerNameOf } from "@/lib/llm-models";
import { MAKERS, MAKER_DEFAULT, makerFields, makerForRun, makerFromModel, makerNameOf, makerOf, makerRefused, makerSpecOf, makerUsd, ratioSize } from "@/lib/describeGenerate/generators";
import { readFileSync } from "node:fs";
import {
  CLOTHING_LABEL, DESCRIBE_DEFAULTS, DESCRIBE_ENGINE, DESCRIBE_PRICES, addRefs, describeSystemOf, readerUsdOf, clothingOf, describeInstructions, describeBlocked, describeBody, describePressUsd, describeSettingsValue, isReferencePic, readDescribeSettings,
} from "@/lib/studio/describeEngine";
import { readSwapStamp, swapChange, swapModelDraftOf, swapRetry, swapTryOf } from "@/lib/studio/characterSwap";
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
ok(describeInstructions(false) === DESCRIBE_INSTRUCTIONS && describeInstructions(true) === DESCRIBE_REFS_INSTRUCTIONS, "O TM1: the instructions are the engine's own (A, or C when the reader sees her references)");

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
const st = readDescribeSettings(describeSettingsValue({ quality: "4K", shape: "3:4", stop: true, neonRefs: true, refs: [{ url: "https://a/1", label: "Face\tfront" }, { url: "https://a/2", label: "Bodies sheet" }], clothing: { "https://o/1": { url: "https://c/1", label: "Skirt" } }, reader: "", meta: "", maker: "", neonClothing: false, metaText: "my words" }));
ok(st.quality === "4K" && st.shape === "3:4" && st.stop && st.refs.length === 2 && st.refs[0].label === "Face front" && st.refs[1].url === "https://a/2" && st.neonRefs && st.clothing["https://o/1"]?.url === "https://c/1" && !st.neonClothing && st.metaText === "my words", "H the settings round-trip (the references with their names)");
ok(readDescribeSettings({ refs: "https://a/1\nhttps://a/2" }).refs[1].url === "https://a/2", "H an older draft's references (no names) still read");

// ── DG3: Neon also sees her references ──
{
  const f = describeFields("O", "SYS", "ASK", ["R1", "R2"]);
  ok(JSON.stringify((f.parts as { file?: string }[]).map((p) => p.file ?? "text")) === '["O","R1","R2","text"]', "N Neon sees the original first, then her references in order");
  const nb = describeBody({ id: "33333333-3333-4333-8333-333333333333", place: { url: "u", kind: "image", label: "", from: "" }, characterId: "c", refs: [{ url: S("face.png"), label: "Face front" }, { url: S("bodies.png"), label: "Bodies sheet" }], system: "SYS", size: "1", tries: 1, settings: { quality: "2K", shape: "picture", stop: false, neonRefs: true } });
  ok(nb.inputs.neonRefs === true && String(nb.inputs.ask) === `${describeAsk(["Face front", "Bodies sheet"])}\n\nThe first picture is the photo to describe. The pictures after it are her references, in the order the image model gets them (Image 1, Image 2 …).`, "N the ask says which picture is which");
  const { calls } = await press({ ...base, neonRefs: true });
  ok(JSON.stringify((calls[0].fields?.parts as { file?: string }[]).map((p) => p.file ?? "text")) === JSON.stringify([base.place, ...base.refs, "text"]), "N the run sends her references to Neon when asked");
  const { calls: c2 } = await press(base);
  ok((c2[0].fields?.parts as unknown[]).length === 2, "N off: Neon sees the original alone (one call either way)");
}

// ── DG4: clothing per picture ──
{
  const cl = { url: S("skirt.png"), label: "Skirt" };
  const refs2 = [{ url: S("face.png"), label: "Face front" }, { url: S("bodies.png"), label: "Bodies sheet" }];
  const cb = describeBody({ id: "44444444-4444-4444-8444-444444444444", place: { url: "u", kind: "image", label: "", from: "" }, characterId: "c", refs: refs2, system: "SYS", size: "1", tries: 1, settings: { quality: "2K", shape: "picture", stop: false, neonRefs: false }, clothing: cl });
  ok(JSON.stringify(cb.inputs.refs) === JSON.stringify([S("face.png"), S("bodies.png"), S("skirt.png")]) && (cb.inputs.refLabels as string[])[2] === CLOTHING_LABEL && cb.inputs.clothing === S("skirt.png"), "C the clothing is Seedream's last reference, named");
  ok(String(cb.inputs.ask).endsWith(clothingLine(3)) && /Image 3/.test(clothingLine(3)) && /never describe the clothes from the photo/.test(clothingLine(3)), "C the ask tells Neon the last picture is her outfit, as Seedream's Image 3");
  const again2 = describeBody({ id: "55555555-5555-4555-8555-555555555555", place: { url: "u", kind: "image", label: "", from: "" }, characterId: "c", refs: refs2, system: "SYS", size: "1", tries: 1, settings: { quality: "2K", shape: "picture", stop: false, neonRefs: false }, clothing: cl, reuse: { refs: [S("face.png"), S("skirt.png")] } });
  ok(JSON.stringify(again2.inputs.refs) === JSON.stringify([S("face.png"), S("skirt.png")]), "C a Generate again keeps the clothing once, last");
  const none = describeBody({ id: "66666666-6666-4666-8666-666666666666", place: { url: "u", kind: "image", label: "", from: "" }, characterId: "c", refs: refs2, system: "SYS", size: "1", tries: 1, settings: { quality: "2K", shape: "picture", stop: false, neonRefs: false } });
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
const body = describeBody({ id: "11111111-1111-4111-8111-111111111111", place, characterId: "c", refs: [{ url: S("face.png"), label: "Face front" }, { url: S("bodies.png"), label: "Bodies sheet" }], system: "SYS", size: "1776*2368", tries: 2, settings: { quality: "2K", shape: "picture", stop: true, neonRefs: false } });
ok(body.inputs.ask === describeAsk(["Face front", "Bodies sheet"]) && body.inputs.ask === "Write the prompt for this photo." && !/Bodies sheet|Face front/.test(String(body.inputs.ask)), "B DG8: the ask no longer lists or names her references");
ok(!/Seedream|Image 3 shows more|Image 2 is her body/.test(DESCRIBE_INSTRUCTIONS + DESCRIBE_REFS_INSTRUCTIONS) && /micro-expressions/.test(DESCRIBE_INSTRUCTIONS) && /Never assume how many references/.test(DESCRIBE_REFS_INSTRUCTIONS) && /Lighting:/.test(DESCRIBE_INSTRUCTIONS), "B DG8: A and C assume no reference list, name no model, keep the pose, expression and light parts");
ok(body.stopAfter === "swapPrompt" && body.studio.model === DESCRIBE_ENGINE && readSwapStamp(body.studio)?.tries === 2, "B stop before Seedream; the stamp reads as a swap try of 2");
const tr = tryOfRun("r1", new Date().toISOString(), { studio: body.studio as never });
ok(tr.model === DESCRIBE_ENGINE && tr.takes === 2, "B a run reads back as a Describe & generate try with its takes");
const opened = openedDraft({ studio: body.studio }, newDraft());
ok(opened?.model === DESCRIBE_ENGINE && readDescribeSettings(opened.settings[DESCRIBE_ENGINE]).refs.length === 2, "B a tap puts the engine, the original and her references back");
const again = describeBody({ id: "22222222-2222-4222-8222-222222222222", place, characterId: "c", refs: [{ url: S("face.png"), label: "Face front" }], system: "SYS", size: "1", tries: 1, settings: { quality: "2K", shape: "picture", stop: false, neonRefs: false }, reuse: { prompt: "P" }, from: { runId: "r", take: 1, no: 3 } });
ok(again.inputs.prompt === "P" && /again from try 3/.test(again.note) && JSON.stringify(readSwapStamp(again.studio)?.reused) === '["prompt"]', "B Generate again reuses the prompt");
ok(Math.abs(describePressUsd(2) - (0.009 + 2 * 0.054)) < 1e-9, "B the price: the reader once (DG12: Gemini 3.8 Flash), Seedream per try");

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
ok(t.result === S("g1.png") && t.prompt === PARA && t.system === "SYS" && JSON.stringify(t.sent) === JSON.stringify(body.inputs.refs) && !/Starter|Instructions/.test(t.steps[1].line), "T the result, the prompt, the instructions, her references as sent");
ok(swapChange({ prompt: "new" }, t)?.button === "Generate again" && /Only Seedream/.test(swapChange({ prompt: "new" }, t)!.line), "T a change: Generate again");
ok(Math.abs(swapRetry({ ...t, steps: t.steps.map((x) => (x.key === "paragraph" ? { ...x, state: "failed" as const } : x)) }).usd - 0.057) < 1e-9, "T Try again: no depth map priced");

// ── DS1 (12-13, the owner: "yes same view"): a Describe & generate try is Character swap's live view-only steps ──
{
  ok(t.makerId === DESCRIBE_MODEL && JSON.stringify(t.sentNames) === JSON.stringify((body.inputs.refLabels as string[]) ?? []) && t.metaName === (typeof body.inputs.templateName === "string" ? body.inputs.templateName : "Meta prompt"), `DS1 the try knows its model, its pictures' names and its meta prompt: ${t.makerId} / ${JSON.stringify(t.sentNames)} / ${t.metaName}`);
  const nano = "google/nano-banana-pro/edit";
  const nb = swapTryOf({ status: "done", steps: steps.map((x) => (x.key === "swaps" && x.mapIndex === 0 ? { ...x, inputs: { model: nano, images: body.inputs.refs, prompt: "Image 1 is her face.", aspect_ratio: "9:16", resolution: "2k", image: S("one.png"), characterId: "c", note: "Studio · Describe & generate" } } : x)), inputs: { ...body.inputs, maker: nano, templateName: "Mine" }, error: null }, 1, place, { describe: true });
  ok(nb.makerId === nano && JSON.stringify(nb.makerSettings) === JSON.stringify({ aspect_ratio: "9:16", resolution: "2k" }) && nb.metaName === "Mine", `DS1 another generation model: its id, its settings (no file, prompt, model, character or the run's note): ${JSON.stringify(nb.makerSettings)}`);
  const d = swapModelDraftOf(nb, newDraft());
  ok(!!d && d.model === nano && d.prompt === "@img1 is her face." && d.pictures.length === (body.inputs.refs as string[]).length && d.pictures.every((x) => x.from === "Describe & generate") && JSON.stringify(d.settings[nano]) === JSON.stringify(nb.makerSettings),
    "DS1 Open in <its model>: that plain model, the prompt with the composer's tags, her references in order, its settings; nothing runs");
  const tryS = readFileSync("src/components/studio/play/swap/SwapTry.tsx", "utf8");
  const runS = tryS.slice(tryS.indexOf("function SwapRunTry"), tryS.indexOf("export default function SwapTry"));
  // Q21 REPIN (2026-12-14): Qwen 2.1's try shares the list (its own tag, its RunPod progress); Describe's rows unchanged
  ok(/if \(!krea2On\) return <SwapRunTry p=\{p\} t=\{t\} gpuLine=\{qwen21On \? gpuLiveLabel : null\} \/>;/.test(tryS) && /desc \? \[\] : \[\{ key: "prompt", name: "Full prompt"/.test(runS) && /key: "meta", name: "Meta prompt", line: DESCRIBE_METAS\.find\(\(m\) => m\.value === t\.metaName\)\?\.label \?\? t\.metaName/.test(runS) && /desc \? DESCRIBE_NAME : controlNameOf/.test(runS),
    "DS1 a Describe & generate try is the live list: Meta prompt · Description · its model (no Full prompt row: the description is the prompt); Krea 2 keeps the old view");
  const barS = readFileSync("src/components/studio/play/describe/DescribeBar.tsx", "utf8");
  const pressS = readFileSync("src/components/studio/play/describe/useDescribePress.ts", "utf8");
  ok(!/Stop before generating" \/>/.test(barS) && /const settings = \{ \.\.\.readDescribeSettings\(draft\?\.settings\[DESCRIBE_ENGINE\]\), stop: false \};/.test(pressS), "DS1 no Stop before generating: the bar has no tick, a kept draft runs through");
}

// ── DG7: the Describe model and the Meta prompt in Settings ──
{
  const S0 = readDescribeSettings(undefined);
  ok(S0.reader === "" && S0.meta === "A" && !("reader" in describeSettingsValue(S0)) && !("meta" in describeSettingsValue(S0)), "M the defaults: the default reader, A (nothing kept)");
  const kept = readDescribeSettings(describeSettingsValue({ ...S0, reader: "x-ai/grok-4.7", meta: "own:abc-1" }));
  ok(kept.reader === "x-ai/grok-4.7" && kept.meta === "own:abc-1", "M the reader and the meta prompt round-trip");
  ok(readDescribeSettings({ reader: "not a model", meta: "Z" }).reader === "" && readDescribeSettings({ reader: DESCRIBE_NEON }).reader === "" && readDescribeSettings({ reader: MODELS.pictureReader }).reader === MODELS.pictureReader && readDescribeSettings({ reader: "qwen/qwen3-vl-8b" }).reader === "qwen/qwen3-vl-8b" && readDescribeSettings({ meta: "Z" }).meta === "A", "M DG7c: any model id is kept (the recipe checks it); a bad meta prompt = A");
  const own = [{ id: "abc-1", name: "Mine", text: "MY SYS" }];
  ok(describeSystemOf({ meta: "", neonRefs: false }, own).system === DESCRIBE_INSTRUCTIONS && describeSystemOf({ meta: "", neonRefs: true }, own).system === DESCRIBE_REFS_INSTRUCTIONS && describeSystemOf({ meta: "", neonRefs: true }, own).name === "C", "M an older draft without a meta prompt: A, or C when it saw the references");
  ok(describeSystemOf({ meta: "C", neonRefs: false }, own).system === DESCRIBE_REFS_INSTRUCTIONS && describeSystemOf({ meta: "A", neonRefs: true }, own).system === DESCRIBE_INSTRUCTIONS, "M A or C picked = that one, whatever the tick");
  ok(describeSystemOf({ meta: "own:abc-1", neonRefs: false }, own).system === "MY SYS" && describeSystemOf({ meta: "own:abc-1", neonRefs: false }, own).name === "Mine" && describeSystemOf({ meta: "own:gone", neonRefs: false }, own).system === DESCRIBE_INSTRUCTIONS, "M his template = its instructions; a gone one = Auto");
  const base = { id: "44444444-4444-4444-8444-444444444444", place: { url: "u", kind: "image" as const, label: "", from: "" }, characterId: "c", refs: [{ url: S("face.png"), label: "Face front" }], system: "SYS", size: "1", tries: 1 };
  const dflt = describeBody({ ...base, settings: { quality: "2K", shape: "picture", stop: false, neonRefs: false } });
  ok(!("reader" in dflt.inputs) && !("templateName" in dflt.inputs), "M the default press sends what it sent before (no reader, no name)");
  const picked = describeBody({ ...base, metaName: "Mine", settings: { quality: "2K", shape: "picture", stop: false, neonRefs: false, reader: "google/gemini-4-neon" } });
  ok(picked.inputs.reader === "google/gemini-4-neon" && picked.inputs.templateName === "Mine", "M a picked reader and meta prompt go with the run");
  ok(describeFields("O", "SYS", "ASK", [], "x-ai/grok-4.7").model === "x-ai/grok-4.7" && describeFields("O", "SYS", "ASK", [], "evil/model").model === DESCRIBE_NEON && describeFields("O", "SYS", "ASK", [], "qwen/qwen3-vl-235b-a22b-instruct").model === "qwen/qwen3-vl-235b-a22b-instruct" && describeFields("O", "SYS", "ASK", [], "deepseek/deepseek-chat").model === DESCRIBE_NEON && describeFields("O", "SYS", "ASK").model === DESCRIBE_NEON && DESCRIBE_NEON === "google/gemini-3.8-flash", "M DG12: Gemini 3.8 Flash describes by default");
  ok(describeFields("O", "SYS", "ASK", [], MODELS.pictureReader).model === MODELS.pictureReader, "M DG7c: the recipe calls any catalog model that sees pictures, else the default");
  ok(PICTURE_READERS.every((r) => getLlmModel(r.id)?.vision === true), "M every reader of the list reads pictures (the catalog)");
  ok(Math.abs(describePressUsd(1, readerUsdOf("google/gemini-4-neon")) - (0.035 + DESCRIBE_PRICES.make)) < 1e-9 && describePressUsd(1) === describePressUsd(1, readerUsdOf("")) && Math.abs(readerUsdOf("some/vision", { prompt: 1, completion: 2 }) - (4200 + 3000) / 1e6) < 1e-12, "M the price follows the reader (any reader: its own prices)");
  ok(readerNameOf("x-ai/grok-4.7") === "Grok 4.7" && readerNameOf(null) === PICTURE_READERS[0].name && readerNameOf("google/gemini-4-neon") === "Gemini 4 Neon" && readerNameOf("qwen/qwen3-vl-8b") === "qwen3-vl-8b", "M the try names the reader it called");
  const wfReader = wf.definition.inputs.find((i) => i.key === "reader");
  ok(wfReader?.type === "text", "M DG7c: the outline's reader is any model id (the recipe keeps only one that sees pictures)");
}

// ── DG7: the generation model ──
{
  const S0 = readDescribeSettings(undefined);
  ok(S0.maker === "" && !("maker" in describeSettingsValue(S0)) && readDescribeSettings({ maker: "not a model" }).maker === "" && readDescribeSettings(describeSettingsValue({ ...S0, maker: "google/nano-banana-2/edit-developer" })).maker === "google/nano-banana-2/edit-developer", "G the maker: default kept as nothing, a picked one round-trips, a non-id = the default");
  const was = { model: "bytedance/seedream-v5.5/edit", reference_images: ["a", "b"], prompt: "P", size: "1776*2368", output_format: "png", characterId: "c" };
  ok(JSON.stringify(makerFields(MAKER_DEFAULT, { refs: ["a", "b"], prompt: "P", size: "1776*2368", characterId: "c" })) === JSON.stringify(was), "G Seedream 5.5 Edit's fields are exactly the ones of before");
  const nb = makerFields(makerOf("google/nano-banana-pro/edit-developer"), { refs: ["a", "b"], prompt: "P", size: "3:4@2k", characterId: "c" });
  ok(JSON.stringify(nb.images) === '["a","b"]' && nb.aspect_ratio === "3:4" && nb.resolution === "2k" && !("size" in nb) && !("reference_images" in nb), "G Nano Banana: images, aspect_ratio, resolution");
  const gk = makerFields(makerOf("xai/grok-imagine-image-2.0-developer/edit"), { refs: ["a", "b", "c", "d"], prompt: "P", size: "9:16@1k", characterId: null });
  ok((gk.image_urls as string[]).length === 3 && makerRefused(makerOf("xai/grok-imagine-image-2.0-developer/edit"), 4) !== null && makerRefused(MAKER_DEFAULT, 9) === null, "G a model's picture cap: refused before the press, cut in the recipe");
  const gp = makerFields(makerOf("openai/gpt-image-2.6-sunburst/edit"), { refs: ["a"], prompt: "P", size: "1024x1536", characterId: null });
  ok(gp.size === "1024x1536" && JSON.stringify(gp.images) === '["a"]', "G GPT Image: images and its own W x H");
  // ST6 (2026-12-17, Bartolic: GPT at high by default — Adam's pictures came out at medium)
  const gf = makerFields(makerOf("openai/gpt-image-2.6-flare/edit"), { refs: ["a"], prompt: "P", size: "1024x1536", characterId: null });
  ok([gp, gf].every((f) => f.quality === "high" && f.moderation === "low" && f.output_format === "png"), "G ST6 GPT Image 2.6 Sunburst / Flare: quality high, moderation low, png");
  const nano = makerOf("google/nano-banana-2/edit-developer");
  ok(ratioSize(nano, { quality: "2K", shape: "picture" }, { w: 1080, h: 1350 }) === "4:5@2k" && ratioSize(nano, { quality: "4K", shape: "9:16" }, null) === "9:16@4k" && ratioSize(makerOf("xai/grok-imagine-image-2.0-developer/edit"), { quality: "4K", shape: "1:1" }, null) === null, "G a ratio model's size: the picture's nearest ratio at the quality; none when it lacks the quality");
  // every maker's field names against its schema fixture (the image field, its cap, the size fields)
  for (const m of MAKERS) {
    const f = `scripts/fixtures/models/schemas/${m.id.replace(/\//g, "-")}.json`;
    const text = readFileSync(f, "utf8");
    ok(text.includes(`"${m.images}"`) && (m.size === "wh" ? text.includes('"size"') : text.includes('"aspect_ratio"') && text.includes('"resolution"')), `G ${m.name}: its schema has ${m.images} and its size fields`);
  }
  const pb = describeBody({ id: "55555555-5555-4555-8555-555555555555", place: { url: "u", kind: "image", label: "", from: "" }, characterId: "c", refs: [{ url: S("face.png"), label: "Face front" }], system: "SYS", size: "3:4@2k", tries: 1, settings: { quality: "2K", shape: "picture", stop: false, neonRefs: false, maker: "google/nano-banana-2/edit-developer" } });
  ok(pb.inputs.maker === "google/nano-banana-2/edit-developer" && Math.abs(describePressUsd(1, readerUsdOf(""), makerUsd(makerOf("google/nano-banana-2/edit-developer"), "2K")) - (DESCRIBE_PRICES.neon + 0.042)) < 1e-9, "G a picked maker goes with the run and prices the press");
  const wfMaker = wf.definition.inputs.find((i) => i.key === "maker");
  ok(wfMaker?.type === "text" && wf.definition.inputs.some((i) => i.key === "makerSpec"), "G DG7c: the outline's maker is any model, its fields in makerSpec");
  // DG7c: any model that takes her pictures, read from its schema
  const nb21 = makerFromModel({ id: "google/nano-banana-2.1-developer/edit", name: "Nano Banana 2.1 Dev", fields: [{ name: "prompt", kind: "textarea" }, { name: "reference_images", kind: "uploads", accept: "image", maxItems: 14 }, { name: "aspect_ratio", kind: "select", options: [{ value: "auto" }, { value: "3:4" }, { value: "9:16" }] }, { name: "resolution", kind: "select", options: [{ value: "1k" }, { value: "2k" }] }], price: { rows: [{ usd: 0.03 }] } });
  ok(nb21?.size === "ratio" && nb21.images === "reference_images" && nb21.max === 14 && JSON.stringify(nb21.ratios) === '["3:4","9:16"]' && nb21.usd["2K"] === 0.03, "G a model outside the table: its pictures field, cap, ratios and price from its schema");
  ok(makerFromModel({ id: "x/t2i", name: "T2I", fields: [{ name: "prompt", kind: "textarea" }, { name: "size", kind: "select", options: [{ value: "1024*1024" }] }] }) === null, "G a model that takes no pictures is refused");
  const run = makerForRun("google/nano-banana-2.1-developer/edit", makerSpecOf(nb21!));
  const rf = makerFields(run, { refs: ["a", "b"], prompt: "P", size: "3:4@2k", characterId: null });
  ok(JSON.stringify(rf.reference_images) === '["a","b"]' && rf.aspect_ratio === "3:4" && rf.resolution === "2k" && makerForRun("bad id", "x|1|wh").id === MAKER_DEFAULT.id, "G the recipe builds its fields from the spec; a bad id = the default");
  // DG9 (the owner, 12-11): what the reader sees is its own switch (references on by default), no longer the meta prompt
  ok(readDescribeSettings(undefined).meta === "A" && readDescribeSettings(undefined).neonRefs && readDescribeSettings(undefined).neonClothing && readDescribeSettings({ neonRefs: true }).meta === "C" && readDescribeSettings({ meta: "A", neonRefs: true }).neonRefs && !readDescribeSettings({ meta: "C", neonRefs: false }).neonRefs, "G the reader sees her references by its own switch (on by default); an old ticked draft still reads as C");
  ok(describeSystemOf({ meta: "A", neonRefs: true, metaText: "Mine" }, []).system === "Mine" && describeSystemOf({ meta: "A", neonRefs: true, metaText: "Mine" }, []).name === "A · edited" && describeSystemOf({ meta: "C", neonRefs: true, metaText: "  " }, []).name === "C", "G DG9: his edit of the meta prompt is what the reader is told");
  ok(makerNameOf("qwen-image-3.0-pro/edit") === "Qwen image 3.0 pro edit" && makerNameOf("qwen-image-3.0-pro/edit", "Qwen Image 3.0 Pro Edit") === "Qwen Image 3.0 Pro Edit" && makerNameOf("google/nano-banana-3/edit") === "Nano banana 3 edit" && makerNameOf(null) === MAKER_DEFAULT.name, "G DG13 the try names the model it called (no more bare \"edit\")");
  // DG8: every picture model: one-picture fields, no size, Vega's lead + size tier, no resolution
  const one = makerFromModel({ id: "x/one", name: "One", fields: [{ name: "image", kind: "upload", accept: "image", required: true }] });
  ok(one?.size === "none" && one.one && one.max === 1 && JSON.stringify(makerFields(makerForRun("x/one", makerSpecOf(one)), { refs: ["a", "b"], prompt: "P", size: "auto", characterId: null })) === '{"model":"x/one","image":"a","prompt":"P","characterId":null}', "G DG8 a one-picture model with no size: the first reference, no size sent");
  const vega = makerFromModel({ id: "x/vega", name: "Vega", fields: [{ name: "image", kind: "upload", accept: "image", required: true }, { name: "images", kind: "uploads", accept: "image", maxItems: 5 }, { name: "size", kind: "select", options: [{ value: "1K" }, { value: "2K" }] }, { name: "aspect_ratio", kind: "select", options: [{ value: "3:4" }] }] });
  const vf = makerFields(makerForRun("x/vega", makerSpecOf(vega!)), { refs: ["a", "b", "c"], prompt: "P", size: "3:4@2k", characterId: null });
  ok(vega?.max === 6 && vf.image === "a" && JSON.stringify(vf.images) === '["b","c"]' && vf.size === "2K" && vf.aspect_ratio === "3:4" && vf.resolution === undefined, "G DG8 Vega: image = the first, images = the rest, the tier in size");
}

if (fails.length) {
  for (const f of fails) console.error(`  ✗ ${f}`);
  console.error(`describe-generate golden: ${fails.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`describe-generate golden: ${pass}/${pass} passed`);

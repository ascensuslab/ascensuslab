// The Run sheet's UI golden (2026-10-07, slice U2 — design/handoff-workflows-2026-10-07/CHANGES.md "Run sheet (new)";
// opus5-changes/2026-10-07-workflows/u2/). Offline: no network, no browser — the pure parts the sheet is drawn from
// (src/components/run/runSheetView.ts) on the four system workflows' real definitions (the TS modules, version 3 RAW —
// BUILTINS from src/lib/workflows/builtins.ts), and one React render to a string: the frame's header (C, FR):
//   A  the input → component mapping (each system workflow's inputs, by type then widget) + the generic types
//   B  the Advanced fold, the form's rows (Resolution · Length · Ratio · Sound share one), the phone's fold line
//   C  the header's step chips in product words (the model's name, never its id; consecutive LLM steps on one model
//      folded "Gemini 3.8 Flash × 2"; the free steps — scripts too — NOT shown: no "+ 8 free steps", FR 2026-10-07),
//      the LLM switch (isGatedLlmStep, switchCard: the card
//      titled by its input's own label "Analyze the clip with Gemini · Gemini 3.8 Flash"), the sources hold no
//      "Prompt" + " enhance" (S4b, RAW 2026-10-07 — the old switch's name is gone everywhere)
//   D  the blocked reasons in the design's order (Add the clip · Pick a character · Fill in … · the upload · No key)
//   E  the cost line's words from the route's dry-run estimate (one clip, 12 clips, Upscale, Carousel, Image, none)
//   F  Save as preset: what is kept, "values saved: 10 of 14 · … stay empty", the foot line
//   G  the list staging: the scope lines, the selection line, "12 clips · 2:26 total", Run 12 clips, the toast
//   H  the form ↔ the run's values (FieldRow's texts → numbers / JSON, empties left out, a bad seed named)
//        npm run run-sheet:ui-golden   (exit 0 = N/N OK)
import { readFileSync, readdirSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import RunFrameMod from "@/components/run/RunFrame";
import { join } from "node:path";
import type { InputSpec, WorkflowDefinition } from "@/lib/workflows/types";
import { presetValuesFor } from "@/lib/workflows/presets";
import { BUILTINS } from "@/lib/workflows/builtins";
import { DEFAULT_LLM, getLlmModel } from "@/lib/workflows/llmCatalog";
import {
  RS_WORDS,
  addCount,
  blockedReasons,
  cleanLabel,
  componentOf,
  costView,
  engineValues,
  fieldSpecOf,
  fmtClock,
  formRows,
  gateOf,
  isGatedLlmStep,
  llmIdName,
  formValuesOf,
  isAdvanced,
  joinAnd,
  lengthWord,
  listSummary,
  MIXED,
  needsKey,
  noteCorner,
  parseRateText,
  phoneCostLine,
  phoneFold,
  presetButton,
  presetDraft,
  presetSavable,
  presetSaveWords,
  runLabel,
  scopeLine,
  scopedValue,
  selectionLine,
  startedToast,
  stepChips,
  stepModelName,
  switchCard,
  tooLongWord,
  type EstimateLike,
  type LlmNameOf,
} from "@/components/run/runSheetView";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}

const ROOT = join(import.meta.dirname, "..");
// the system workflows as the app loads them (S3: TS modules, the scripts bundled in)
const builtin = (slug: "video" | "image" | "upscale" | "carousel"): WorkflowDefinition => BUILTINS[slug];
const VIDEO = builtin("video");
const IMAGE = builtin("image");
const UPSCALE = builtin("upscale");
const CAROUSEL = builtin("carousel");
/** the LLM catalog's names, as the sheet reads them once loaded (null = the node's default model) */
const LLM: LlmNameOf = (id) => getLlmModel(id ?? DEFAULT_LLM)?.name ?? null;
const map = (d: WorkflowDefinition) => Object.fromEntries(d.inputs.map((i) => [i.key, componentOf(i)]));
const byKey = (d: WorkflowDefinition, k: string) => d.inputs.find((i) => i.key === k)!;

// ── A · the input → component mapping ──
check("A video", map(VIDEO), {
  clip: "clip",
  characters: "people",
  backgroundId: "background",
  props: "misc",
  notes: "notes",
  extra: "text",
  describe: "check",
  analyze: "enhance",
  resolution: "seg",
  duration: "length",
  ratio: "dropdown",
  audio: "toggle",
  seed: "field",
  promptOverride: "text",
});
check("A image", map(IMAGE), {
  photo: "photo",
  characterId: "character",
  refAssets: "versions",
  outfitId: "outfit",
  extras: "field",
  task: "notes",
  prompt: "text",
  steps: "seg",
  batch: "seg",
  seed: "field",
  lutStrength: "field",
  megapixels: "field",
});
check("A upscale", map(UPSCALE), { source: "clip", characterId: "character", resolution: "seg" });
check("A carousel", map(CAROUSEL), { photo: "photo", characterId: "character", faceAssetId: "versions", plan: "plan" });
const t = (x: Partial<InputSpec>) => componentOf({ type: "text", ...x } as InputSpec);
check("A generic", [
  t({ type: "audio" }),
  t({ type: "file" }),
  t({ type: "json" }),
  t({ type: "trending" }),
  t({ type: "asset" }),
  t({ type: "list", item: "image" }),
  t({ type: "list", item: "video" }),
  t({ type: "list", item: "text" }),
  t({ type: "select", options: ["a", "b", "c", "d", "e"] }),
  t({ type: "select", options: ["a", "b", "c", "d", "e", "f"] }),
  t({ type: "number", options: [1, 2] }),
  t({ type: "number", widget: "cells", min: 1, max: 9 }),
  t({ type: "number", widget: "slider", min: 0, max: 1 }),
  t({ type: "boolean" }),
  t({ type: "text" }),
], ["field", "field", "field", "field", "field", "field", "clips", "field", "seg", "dropdown", "seg", "field", "field", "toggle", "text"]);
// the FieldRow ones read as the Models form's FieldSpecs
check("A fieldSpec seed", fieldSpecOf(byKey(VIDEO, "seed")), { name: "seed", label: "Seed", description: "", required: false, kind: "integer" });
check("A fieldSpec prompt words", fieldSpecOf(byKey(VIDEO, "promptOverride")).description, "the hand-edited prompt; empty = the composed one");
check("A fieldSpec ratio", fieldSpecOf(byKey(VIDEO, "ratio")).options?.map((o) => o.label), ["adaptive", "9:16", "16:9", "1:1", "4:3", "3:4"]);
check("A fieldSpec batch", fieldSpecOf(byKey(IMAGE, "batch")), { name: "batch", label: "Batch", description: "", required: false, default: 1, kind: "select", options: [1, 2, 3].map((n) => ({ value: n, label: String(n) })) });
check("A fieldSpec lut", fieldSpecOf(byKey(IMAGE, "lutStrength")).kind, "slider");
check("A fieldSpec extras", [fieldSpecOf(byKey(IMAGE, "extras")).kind, fieldSpecOf(byKey(IMAGE, "extras")).accept, fieldSpecOf(byKey(IMAGE, "extras")).maxItems], ["uploads", "image", 5]);
check("A fieldSpec prompt", [fieldSpecOf(byKey(VIDEO, "promptOverride")).kind, fieldSpecOf(byKey(VIDEO, "promptOverride")).maxLength], ["textarea", 20000]);
check("A labels", [cleanLabel(byKey(VIDEO, "notes")), cleanLabel({ key: "backgroundId" }), cleanLabel({ key: "max_tokens" })], ["Notes", "Background id", "Max tokens"]);
check("A the video's notes label says who reads them", byKey(VIDEO, "notes").label, "Notes · read by Gemini");
check("A an older copy's \"· read by …\" tail is cut too", cleanLabel({ key: "notes", label: "Notes · read by the writer" }), "Notes");
check("A notes corner", [noteCorner(byKey(VIDEO, "notes"), false), noteCorner(byKey(IMAGE, "task"), false), noteCorner(byKey(IMAGE, "task"), true)], [
  "read by Gemini",
  null,
  "read by Gemini",
]);

// ── B · the fold, the rows, the phone ──
check("B advanced video", VIDEO.inputs.filter(isAdvanced).map((i) => cleanLabel(i)), ["Extra instruction", "Seed", "Prompt"]);
check("B advanced image", IMAGE.inputs.filter(isAdvanced).map((i) => i.key), ["prompt", "seed", "lutStrength", "megapixels"]);
check("B rows video", formRows(VIDEO.inputs).map((r) => r.map((i) => i.key)), [
  ["clip"],
  ["characters"],
  ["backgroundId", "props"],
  ["notes"],
  ["describe"],
  ["analyze"],
  ["resolution", "duration", "ratio", "audio"],
]);
check("B rows image", formRows(IMAGE.inputs).map((r) => r.map((i) => i.key)), [["photo"], ["characterId"], ["outfitId"], ["extras"], ["task"], ["steps", "batch"]]);
const pf = phoneFold(VIDEO.inputs);
check("B phone video", [pf.main.map((i) => i.key), pf.label], [["clip", "characters", "notes", "analyze", "resolution"], "Length · Ratio · Sound · Advanced 6"]);
check("B phone upscale (nothing folds)", phoneFold(UPSCALE.inputs).label, "");
check("B phone image", phoneFold(IMAGE.inputs).label, "Batch · Advanced 6");

// ── C · the step chips, the LLM switch ──
check("C video (the free steps not shown — FR)", stepChips(VIDEO.steps, LLM).line, "Gemini 3.8 Flash × 2 → Wan 3.0");
check("C video parts (`free` counts the left-out steps; nothing prints it)", (({ chips, free, appName }) => ({ chips, free, appName }))(stepChips(VIDEO.steps, LLM)), {
  chips: ["Gemini 3.8 Flash × 2", "Wan 3.0"],
  free: 8,
  appName: "Gemini 3.8 Flash",
});
check("C video, the catalog not read yet: the same words (the name read off the id)", stepChips(VIDEO.steps).line, stepChips(VIDEO.steps, LLM).line);
check("C image", stepChips(IMAGE.steps, LLM).line, "Gemini 3.8 Flash → Qwen 2.1");
check("C upscale", stepChips(UPSCALE.steps, LLM).line, "BytePlus Video Upscaler");
check("C carousel", stepChips(CAROUSEL.steps, LLM).line, "Gemini 3.8 Flash → Nano Banana 2 × n");
// FR (2026-10-07 — Daniel: "if it's free just don't display"): the frame's header — desktop chips and the phone's line —
// names only the steps that cost; a workflow of free steps only: no chips at all
{
  const RunFrame = ((RunFrameMod as unknown as { default?: typeof RunFrameMod }).default ?? RunFrameMod) as typeof RunFrameMod;
  const frame = (phone: boolean, chips: string[]) =>
    renderToStaticMarkup(h(RunFrame, { phone, name: "Video · Wan 3.0", chips, form: null, column: null, phoneBar: null, onClose: () => {} }));
  const txt = (s: string) => s.replace(/<[^>]+>/g, "");
  const desk = frame(false, stepChips(VIDEO.steps, LLM).chips);
  const phone = frame(true, stepChips(VIDEO.steps, LLM).chips);
  check("C FR: the desktop header — the chips with an arrow, no free count", [desk.split('class="rsh-chip"').length - 1, /free/.test(txt(desk))], [2, false]);
  check("C FR: the phone's chip line — no free count", [txt(phone).includes("Gemini 3.8 Flash × 2 → Wan 3.0"), /free/.test(txt(phone))], [true, false]);
  const freeOnly = stepChips(VIDEO.steps.filter((s) => ["measure", "character", "template", "script"].includes(s.kind)), LLM);
  check("C FR: a workflow of free steps only — no chips, no line; the header draws none", [freeOnly.chips, freeOnly.line, frame(false, freeOnly.chips).includes("rsh-chip\""), frame(true, freeOnly.chips).includes('class="ch"')], [[], "", false, false]);
}
check("C an LLM step's own title never stands for its model", [VIDEO.steps.filter((s) => s.kind === "llm").map((s) => s.title), VIDEO.steps.filter((s) => s.kind === "llm").map((s) => stepModelName(s, LLM))], [
  ["Who is who", "Body sizes"],
  ["Gemini 3.8 Flash", "Gemini 3.8 Flash"],
]);
check("C untitled steps never show an id", stepChips([{ key: "a", kind: "model", with: { model: "alibaba/wan-3.0-prime/x" } }, { key: "b", kind: "llm" }]).line, "Model → LLM");
check("C an LLM with no model, the catalog read: the default's name", stepChips([{ key: "b", kind: "llm" }], LLM).chips, ["Gemini 3.8 Flash"]);
check("C an LLM whose model is a reference: the kind's word", stepChips([{ key: "b", kind: "llm", with: { model: "$inputs.m" } }], LLM).chips, ["LLM"]);
check("C an old snapshot's \"LLM · <name>\" title: the name", stepChips([{ key: "a", kind: "llm", title: "LLM · Claude Sonnet 5.5" }]).chips, ["Claude Sonnet 5.5"]);
const twoModels = stepChips(
  [
    { key: "a", kind: "llm", with: { model: "google/gemini-3.8-flash" } },
    { key: "s", kind: "script" },
    { key: "b", kind: "llm", with: { model: "anthropic/claude-sonnet-5.5" } },
    { key: "c", kind: "llm", with: { model: "anthropic/claude-sonnet-5.5" } },
    { key: "v", kind: "model", title: "Wan 3.0" },
    { key: "d", kind: "llm", with: { model: "anthropic/claude-sonnet-5.5" } },
  ],
  LLM,
);
check("C only consecutive LLM steps on ONE model fold; a model step parts them; several models → the app line says LLM", [twoModels.chips, twoModels.appName], [
  ["Gemini 3.8 Flash", "Claude Sonnet 5.5 × 2", "Wan 3.0", "Claude Sonnet 5.5"],
  "LLM",
]);
check("C llmIdName", ["google/gemini-3.8-flash", "openai/gpt-5.1-mini", "x"].map(llmIdName), ["Gemini 3.8 Flash", "GPT 5.1 Mini", "X"]);
// the switch: an LLM step whose `when` reads an `enhance`-widget boolean
check("C the video's switched LLM step: the analysis (bodies runs on its own answer)", VIDEO.steps.filter((s) => isGatedLlmStep(s, VIDEO.inputs)).map((s) => s.key), ["analysis"]);
check("C no switched step in Image / Upscale / Carousel", [IMAGE, UPSCALE, CAROUSEL].map((d) => d.steps.some((s) => isGatedLlmStep(s, d.inputs))), [false, false, false]);
check("C a switch input of another widget, a step reference, a non-LLM step: not switched", [
  isGatedLlmStep({ key: "a", kind: "llm", when: "$inputs.go" }, [{ key: "go", widget: "checkbox" }]),
  isGatedLlmStep({ key: "a", kind: "llm", when: "$steps.m.outputs.any" }, [{ key: "go", widget: "enhance" }]),
  isGatedLlmStep({ key: "a", kind: "model", when: "$inputs.go" }, [{ key: "go", widget: "enhance" }]),
  isGatedLlmStep({ key: "a", kind: "llm", when: "$inputs.go" }, [{ key: "go", widget: "enhance", type: "text" }]),
  gateOf({ key: "a", kind: "llm", when: "$inputs.go" }, [{ key: "go", widget: "enhance" }])?.key,
], [false, false, false, false, "go"]);
const analyze = byKey(VIDEO, "analyze");
check("C the video's switch input: its own words", [analyze.label, analyze.note, analyze.widget], ["Analyze the clip with Gemini", "two Gemini calls · ≈ $0.01 · app", "enhance"]);
check("C the switch card: the label · the model, the note's money, the note's words", switchCard(analyze, VIDEO.steps, LLM), {
  title: "Analyze the clip with Gemini",
  model: "Gemini 3.8 Flash",
  cost: "≈ $0.01 · app",
  explainer: "Two Gemini calls",
});
check("C a switch with a description and no note: the description, no cost", switchCard({ key: "go", widget: "enhance", label: "Write the caption with Claude", description: "One call reads the clip." }, [{ key: "w", kind: "llm", when: "$inputs.go", with: { model: "anthropic/claude-sonnet-5.5" } }], LLM), {
  title: "Write the caption with Claude",
  model: "Claude Sonnet 5.5",
  cost: null,
  explainer: "One call reads the clip.",
});
check("C a bare switch: the key in words, no model, the explainer", switchCard({ key: "analyze", widget: "enhance" }, []), {
  title: "Analyze",
  model: null,
  cost: null,
  explainer: RS_WORDS.switchExplainer,
});
check("C the words", [RS_WORDS.readByGemini, RS_WORDS.switchExplainer, RS_WORDS.llm, "enhance" in RS_WORDS], [
  "read by Gemini",
  "Two Gemini calls when you run: who is replaced, who stays, the facts to respect, your changes, body sizes.",
  "LLM",
  false,
]);
{
  // the grep gate (S4b): the old switch's name is nowhere in the Run sheet's sources
  const dir = join(ROOT, "src/components/run");
  const OLD = new RegExp(["prompt", "enhance"].join("[ -]"), "i");
  const hits = readdirSync(dir).filter((f) => OLD.test(readFileSync(join(dir, f), "utf8")));
  check("C no old switch name in src/components/run", hits, []);
}
check("C needsKey", [needsKey(VIDEO.steps), needsKey(IMAGE.steps), needsKey(UPSCALE.steps), needsKey(CAROUSEL.steps)], [true, false, true, true]);

// ── D · the blocked reasons, in order ──
const vEmpty = engineValues(VIDEO.inputs, formValuesOf(VIDEO.inputs, {})).values;
check("D video empty", blockedReasons({ inputs: VIDEO.inputs, values: vEmpty, needsKey: true, keySaved: true }), ["Add the clip", "Pick a character"]);
check("D video empty, no key", blockedReasons({ inputs: VIDEO.inputs, values: vEmpty, needsKey: true, keySaved: false }), [
  "Add the clip",
  "Pick a character",
  "No key saved · add one in Costs › Keys",
]);
check("D key unknown = not blocked", blockedReasons({ inputs: VIDEO.inputs, values: { clip: "u", characters: [{ characterId: "c" }] }, needsKey: true, keySaved: null }), []);
check("D image needs no key", blockedReasons({ inputs: IMAGE.inputs, values: {}, needsKey: needsKey(IMAGE.steps), keySaved: false }), ["Add the photo", "Pick a character"]);
const custom: InputSpec[] = [
  { key: "angle", type: "text", label: "Angle", required: true },
  { key: "clip", type: "video", label: "Clip", required: true },
  { key: "who", type: "character", required: true },
  { key: "mood", type: "select", label: "Mood", options: ["a", "b"], required: true },
  { key: "extra", type: "text", label: "Extra" },
];
check("D order + Fill in", blockedReasons({ inputs: custom, values: {}, needsKey: true, keySaved: false, uploading: true, route: ["inputs.angle: too long"] }), [
  "Add the clip",
  "Pick a character",
  "Fill in Angle, Mood",
  "Uploading · Run once it’s up",
  "No key saved · add one in Costs › Keys",
  "inputs.angle: too long",
]);
check("D a list fills the clip", blockedReasons({ inputs: VIDEO.inputs, values: { characters: [{ characterId: "c" }] }, listKey: "clip", items: 12, needsKey: true, keySaved: true }), []);
check("D a trim", blockedReasons({ inputs: VIDEO.inputs, values: { clip: "u", characters: [{ characterId: "c" }] }, tooLong: tooLongWord(byKey(VIDEO, "clip")), needsKey: true, keySaved: true }), [
  "Trim the clip to 14 s",
]);
check("D a clip the trim cannot cut", tooLongWord(byKey(UPSCALE, "source")), "Use a clip of up to 60 s");
check("D words", [RS_WORDS.pickCharacter, RS_WORDS.noKey], ["Pick a character", "No key saved · add one in Costs › Keys"]);

// ── E · the cost line (the route's dry-run estimates, as estimateRun words them) ──
const step = (key: string, kind: string, usd: number, paidBy: string, text: string) => ({ key, kind, usd, paidBy, text });
const vEst: EstimateLike = {
  usd: 0.8668, llmUsd: 0.01, paidUsd: 0.8568, estimated: true, items: 1,
  steps: [step("measure", "measure", 0, "none", "free"), step("analysis", "llm", 0.01, "app", "≈ $0.01 · app"), step("video", "model", 0.8568, "key", "480P · $0.0612 /s × 14 s ≈ $0.86 · your key")],
};
check("E one clip", costView(vEst, { appName: stepChips(VIDEO.steps, LLM).appName }), { big: "≈ $0.86", note: "480p · 14 s × $0.0612 / s · your key", app: "+ Gemini 3.8 Flash ≈ $0.01 · app" });
check("E no app name given: LLM", costView(vEst).app, "+ LLM ≈ $0.01 · app");
const listEst: EstimateLike = { ...vEst, usd: 8.93, llmUsd: 0.12, paidUsd: 8.81, items: 12, steps: [step("analysis", "llm", 0.12, "app", "≈ $0.01 · app × 12"), step("video", "model", 8.81, "key", "480P · $0.0612 /s × 14 s ≈ $0.86 · your key × 12")] };
check("E 12 clips", costView(listEst, { items: 12, noun: "clips", length: lengthWord("auto"), appName: "Gemini 3.8 Flash" }), {
  big: "≈ $8.81",
  note: "12 clips · 480p · auto length · your key",
  app: "+ Gemini 3.8 Flash ≈ $0.12 · app",
});
const upEst: EstimateLike = { usd: 0.2066, llmUsd: 0, paidUsd: 0.2066, estimated: true, items: 1, steps: [step("upscale", "model", 0.2066, "key", "per second of output video:BytePlus base $0.2066/min ÷ 60 · $0.003443 /minute × 60 s ≈ $0.21 · your key")] };
check("E upscale (a formula tier is left out)", costView(upEst), { big: "≈ $0.21", note: "60 s × $0.003443 / min · your key", app: null });
const crEst: EstimateLike = { usd: 0.228, llmUsd: 0.004, paidUsd: 0.224, estimated: true, items: 1, steps: [step("read", "llm", 0.004, "app", "≈ $0.004 · app"), step("edit", "model", 0.224, "key", "1K + Web Search disabled · $0.028 /pic × 1 image ≈ $0.028 · your key × 8")] };
check("E carousel (a fan-out)", costView(crEst, { appName: "Gemini 3.8 Flash" }), { big: "≈ $0.22", note: "1K + Web Search disabled · 8 images × $0.028 / image · your key", app: "+ Gemini 3.8 Flash ≈ $0.004 · app" });
const imEst: EstimateLike = { usd: 0.074, llmUsd: 0.074, paidUsd: 0, estimated: true, items: 1, steps: [step("write", "llm", 0.01, "app", "≈ $0.01 · app"), step("swap", "gpu", 0.064, "app", "Qwen 2.1 swap ≈ $0.064 · app GPU")] };
check("E image (the app pays)", costView(imEst), { big: "≈ $0.074", note: "Qwen 2.1 swap ≈ $0.064 · app GPU", app: null });
check("E none yet", costView(null), { big: "—", note: "", app: null });
check("E free", costView({ usd: 0, llmUsd: 0, paidUsd: 0, estimated: false, items: 1, steps: [] }), { big: "$0", note: "nothing is charged", app: null });
check("E rate text", parseRateText("720P · $0.126 /s × 14 s ≈ $1.76 · your key"), { tier: "720p", rate: "$0.126", unit: "/s", qty: "14 s", times: 1 });
check("E phone line", [phoneCostLine(costView(vEst, { appName: "Gemini 3.8 Flash" }), true), phoneCostLine(costView(imEst), false)], ["your key · + ≈ $0.01 · app", "Qwen 2.1 swap ≈ $0.064 · app GPU"]);
check("E length words", [lengthWord("auto"), lengthWord(5), lengthWord(null)], ["auto length", "5 s", null]);

// ── F · Save as preset ──
const filled = {
  clip: "https://storage.realstagram.ai/uploads/u/clip.mp4",
  characters: [{ characterId: "11111111-1111-4111-8111-111111111111" }],
  backgroundId: "22222222-2222-4222-8222-222222222222",
  notes: "keep every outfit fully opaque, natural proportions, nothing see-through",
  props: [{ url: "https://storage.realstagram.ai/wardrobe/u/misc/bag.png", label: "the red bag" }],
};
const draft = presetDraft(VIDEO.inputs, filled);
check("F the clip is not kept", Object.keys(draft), ["characters", "backgroundId", "props", "notes"]);
const pv = presetValuesFor(VIDEO, draft);
const words = presetSaveWords(VIDEO.inputs, pv.ok ? pv.missing : []);
check("F video words", [words.line, words.foot], [
  "values saved: 10 of 14 · the clip, the extra instruction, the seed and the hand-edited prompt stay empty",
  "Shows under Presets in Workflows and in Run…, as “10 of 14 saved”.",
]);
check("F parts", [words.count, words.saved, words.total], ["10 of 14", 10, 14]);
check("F one left", presetSaveWords(UPSCALE.inputs, ["source"]).line, "values saved: 2 of 3 · the clip stays empty");
check("F none left", presetSaveWords(UPSCALE.inputs, []).line, "values saved: 3 of 3");
// Save as preset is not tied to the reasons (Fable, 2026-10-07: presets are partial) — dimmed only when nothing is filled
const vDefaults = engineValues(VIDEO.inputs, formValuesOf(VIDEO.inputs, {})).values;
check("F save: the defaults alone = dimmed", presetSavable(VIDEO.inputs, vDefaults), false);
check("F save: a blocked run with notes = enabled", [
  blockedReasons({ inputs: VIDEO.inputs, values: { ...vDefaults, notes: "keep it opaque" }, needsKey: true, keySaved: true }),
  presetSavable(VIDEO.inputs, { ...vDefaults, notes: "keep it opaque" }),
], [["Add the clip", "Pick a character"], true]);
check("F save: the clip alone = enabled", presetSavable(VIDEO.inputs, { ...vDefaults, clip: "https://storage.realstagram.ai/uploads/u/c.mp4" }), true);
check("F save: a setting off its default = enabled", [presetSavable(VIDEO.inputs, { ...vDefaults, resolution: "720p" }), presetSavable(VIDEO.inputs, { ...vDefaults, describe: false })], [true, false]);
check("F save: a partial preset's words", presetSaveWords(VIDEO.inputs, (() => {
  const r = presetValuesFor(VIDEO, presetDraft(VIDEO.inputs, { ...vDefaults, characters: [{ characterId: "11111111-1111-4111-8111-111111111111" }] }));
  return r.ok ? r.missing : [];
})()).count, "7 of 14"); // the six defaults + the person
check("F the button", [presetButton(null), presetButton("Elena gym reels")], ["Preset · none", "Preset · Elena gym reels"]);
check("F joinAnd", [joinAnd([]), joinAnd(["a"]), joinAnd(["a", "b"]), joinAnd(["a", "b", "c"])], ["", "a", "a and b", "a, b and c"]);

// ── G · the list staging ──
check("G scope", [scopeLine({ selected: 0, own: 0 }), scopeLine({ selected: 3, own: 0 }), scopeLine({ selected: 1, own: 0 }), scopeLine({ selected: 0, own: 1 }), scopeLine({ selected: 0, own: 2 })], [
  "every clip",
  "for 3 selected clips",
  "for 1 selected clip",
  "every clip · 1 clip has its own",
  "every clip · 2 clips have their own",
]);
check("G mixed words", `${RS_WORDS.mixed} · ${RS_WORDS.pickToSetAll}`, "Mixed · pick to set all");
check("G selection", selectionLine(3), { count: "3 selected", remove: "Remove 3", esc: "esc clears" });
const lens = [13, 13, 11, 14, 14, 7, 12, 14, 14, 13, 12, 9];
check("G summary", listSummary(lens).line, "12 clips · 2:26 total");
check("G summary parts", listSummary(lens), { n: 12, rest: "clips · 2:26 total", line: "12 clips · 2:26 total" });
check("G add tile", addCount(12), "12 / 50");
check("G run label", [runLabel(0), runLabel(1), runLabel(12)], ["Run", "Run", "Run 12 clips"]);
check("G toast", [startedToast("7af6c1e4-0000-4000-8000-000000000000", 12), startedToast("7af6c1e4-0000-4000-8000-000000000000", 1)], ["Run 7af6 started · 12 clips", "Run 7af6 started"]);
check("G scoped value", [scopedValue("x", [], "notes"), scopedValue("x", [{}, {}], "notes"), scopedValue("x", [{ notes: "y" }, { notes: "y" }], "notes"), scopedValue("x", [{ notes: "y" }, {}], "notes") === MIXED], ["x", "x", "y", true]);
check("G clock", [fmtClock(14), fmtClock(146), fmtClock(0)], ["0:14", "2:26", "0:00"]);

// ── H · the form ↔ the run's values ──
const form0 = formValuesOf(VIDEO.inputs, {});
check("H defaults as the form holds them", [form0.resolution, form0.duration, form0.ratio, form0.audio, form0.analyze, form0.describe, form0.seed, form0.notes], ["480p", "auto", "adaptive", true, true, false, "", undefined]);
const ev = engineValues(VIDEO.inputs, { ...form0, seed: "123", notes: "", clip: "u" });
check("H engine values", ev, {
  values: { clip: "u", describe: false, analyze: true, resolution: "480p", duration: "auto", ratio: "adaptive", audio: true, seed: 123 },
  bad: {},
});
check("H a bad seed", engineValues(VIDEO.inputs, { ...form0, seed: "12.5" }).bad, { seed: "a whole number" });
check("H back again", formValuesOf(VIDEO.inputs, { seed: 7, ratio: "9:16", duration: 9 }).seed, "7");
check("H image numbers (an empty size stays empty)", engineValues(IMAGE.inputs, formValuesOf(IMAGE.inputs, { steps: 40 })).values, { steps: 40, batch: 1, lutStrength: 0.3 });
check("H the size field says what empty means", [fieldSpecOf(byKey(IMAGE, "megapixels")).kind, fieldSpecOf(byKey(IMAGE, "megapixels")).description], ["number", "empty = the template's 1.4 MP"]);

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);

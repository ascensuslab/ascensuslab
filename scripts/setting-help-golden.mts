// Setting help golden (HP1, 2026-11-30 — docs/changes/2026-11-30-hp1-setting-help.md): every Playground setting explains
// itself. Offline, no browser. On the saved schemas (scripts/fixtures/models/schemas/) normalised by normalizeSchema:
//   A  coverage — every visible parameter name used by 3+ models resolves to a glossary entry; every Settings row and
//      Seed the Playground's panel shows (panelOf, "playground") has help (glossary or the schema's description)
//   B  aliases — n / num_images / number_of_images / batch_size, the thinking, prompt-rewrite, guidance, steps, sound,
//      size, frame names resolve to one entry each; every alias points at a real entry
//   C  fallback — a name outside the glossary reads the schema's description (two sentences, ≤ 220 characters); no
//      description → no help; helpKey normalises case, dashes, spaces and camelCase
//   D  tone — every entry in English everyday words: ≤ 2 sentences before "Best:", ≤ 190 characters, no jargon left
//   E  rendered — the Playground's Setting / SeedSetting / InputsPanel carry the cue (.pg-help, a focusable button) on
//      every row; the Studio's (no mode) and a field with no help stay a plain label

import { readFileSync, readdirSync } from "node:fs";
import { createElement as h, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { normalizeSchema } from "@/lib/models/schema";
import { ALIASES, GLOSSARY, glossaryKey, helpKey, settingHelp, shortDescription } from "@/lib/models/settingHelp";
import { panelOf } from "@/components/playground/modelPageView";
import * as InputsPanelMod from "@/components/playground/InputsPanel";
import type { CatalogEntry, CatalogModel, FieldSpec } from "@/lib/models/types";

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

// ── the saved schemas ──
type Snap = { models: CatalogEntry[] };
const snap = JSON.parse(readFileSync("src/lib/models/catalog.snapshot.json", "utf8")) as Snap;
const DIR = "scripts/fixtures/models/schemas";
const models: CatalogModel[] = [];
for (const file of readdirSync(DIR).sort()) {
  if (!file.endsWith(".json")) continue;
  const entry = snap.models.find((e) => `${e.id.replaceAll("/", "-")}.json` === file);
  if (!entry) continue;
  const n = normalizeSchema(entry, JSON.parse(readFileSync(`${DIR}/${file}`, "utf8")));
  models.push({ ...entry, ...n, exampleInputs: null } as CatalogModel);
}

// ── A · coverage ──
const uses = new Map<string, number>();
for (const m of models) {
  for (const k of new Set(m.fields.filter((f) => !f.hidden).map((f) => helpKey(f.name)))) uses.set(k, (uses.get(k) ?? 0) + 1);
}
const common = [...uses].filter(([, n]) => n >= 3).map(([k]) => k).sort();
const uncovered = common.filter((k) => !glossaryKey(k));
check(`A every name on 3+ of the ${models.length} saved schemas resolves to a glossary entry (${common.length} names)`, uncovered, []);
check("A the brief's names are among them", ["n", "seed", "resolution", "duration", "aspect_ratio", "generate_audio", "thinking_level", "negative_prompt", "prompt_expansion", "output_format", "watermark", "moderation"].every((k) => common.includes(k)), true);
const allNames = [...uses.keys()];
const inGlossary = allNames.filter((k) => glossaryKey(k)).length;
let rows = 0;
let rowsGlossary = 0;
const noHelp: string[] = [];
for (const m of models) {
  const p = panelOf(m, {}, "playground");
  const shown: FieldSpec[] = [...p.settings.map((r) => r.field), ...(p.seed ? [p.seed] : [])];
  for (const f of shown) {
    rows++;
    const help = settingHelp(f.name, f.description);
    if (!help) noHelp.push(`${m.id}:${f.name}`);
    else if (help.from === "glossary") rowsGlossary++;
  }
}
check(`A every Playground settings row has help (${rows} rows over ${models.length} models)`, noHelp, []);

// ── B · aliases ──
const resolve = (names: string[]) => names.map((x) => glossaryKey(x));
check("B how many: n · num_images · number_of_images · batch_size · Num Images", resolve(["n", "num_images", "number_of_images", "batch_size", "Num Images"]), ["n", "n", "n", "n", "n"]);
check("B prompt rewrite: prompt_expansion · enable_prompt_expansion · prompt_optimizer · enhance_prompt · prompt_extend", resolve(["prompt_expansion", "enable_prompt_expansion", "prompt_optimizer", "enhance_prompt", "prompt_extend"]), Array(5).fill("prompt_expansion"));
check("B guidance: guidance_scale · cfg · cfg_scale; steps: steps · num_inference_steps", resolve(["guidance_scale", "cfg", "cfg_scale", "steps", "num_inference_steps"]), ["guidance_scale", "guidance_scale", "guidance_scale", "num_inference_steps", "num_inference_steps"]);
check("B sound: audio · generate_audio · sound · enable_audio", resolve(["audio", "generate_audio", "sound", "enable_audio"]), Array(4).fill("audio"));
check("B shape: aspect_ratio · ratio; size; resolution · output_resolution", resolve(["aspect_ratio", "ratio", "size", "resolution", "output_resolution"]), ["aspect_ratio", "aspect_ratio", "size", "resolution", "resolution"]);
check("B frames: image · start_image · first_frame; last_image · end_image · end_frame", resolve(["image", "start_image", "first_frame", "last_image", "end_image", "end_frame"]), ["image", "image", "image", "last_image", "last_image", "last_image"]);
check("B safety, search, strength: safety_checker · enable_safety_checker · web_search · enable_web_search · denoise · strength", resolve(["safety_checker", "enable_safety_checker", "web_search", "enable_web_search", "denoise", "strength"]), ["enable_safety_checker", "enable_safety_checker", "enable_web_search", "enable_web_search", "strength", "strength"]);
check("B thinking: thinking_mode, thinking (Seedream's prompt rewrite) and enable_thinking (Wan 3.0's file / link reading) are their own entries", resolve(["thinking_mode", "thinking", "enable_thinking", "thinking_level"]), ["thinking_mode", "thinking", "enable_thinking", "thinking_level"]);
check("B every alias points at a real entry, none shadows one", Object.entries(ALIASES).filter(([a, k]) => !(k in GLOSSARY) || a in GLOSSARY), []);
check("B the brief's examples, word for word", [GLOSSARY.n, GLOSSARY.thinking_mode, GLOSSARY.prompt_expansion, GLOSSARY.guidance_scale], [
  "How many pictures one run makes. Each one is billed.",
  "The model plans the picture before drawing it. Follows long prompts better, a bit slower. Best: On.",
  "The model rewrites your prompt with more detail. Can drift from what you wrote (her look). Best: Off for character pictures.",
  "How strictly the model follows the prompt. Higher = closer to the words, but can look harsh. Best: the default.",
]);

// ── C · fallback ──
check("C helpKey: case, dashes, spaces, camelCase", ["Num-Images", " num images ", "numImages", "CFG_Scale"].map(helpKey), ["num_images", "num_images", "num_images", "cfg_scale"]);
check("C a name outside the glossary reads the schema's description", settingHelp("pitch_rate", "Pitch adjustment. Range [-12, 12], default 0."), { text: "Pitch adjustment. Range [-12, 12], default 0.", from: "schema" });
check("C the description cut to two sentences", shortDescription("One. Two is here. Three is cut."), "One. Two is here.");
check("C decimals and e.g. never end a sentence", shortDescription("Speed, where 100 means 2.0x and -50 means 0.5x. Modes (e.g., spelling out numbers) apply. Cut."), "Speed, where 100 means 2.0x and -50 means 0.5x. Modes (e.g., spelling out numbers) apply.");
check("C a long first sentence cut at 220 characters", shortDescription(`${"word ".repeat(60)}end.`).length <= 220, true);
check("C no description → no help (no cue)", [settingHelp("pitch_rate", ""), settingHelp("pitch_rate"), settingHelp("x_unknown", "   ")], [null, null, null]);
check("C the glossary wins over the description", settingHelp("num_images", "The number of images to generate.")?.from, "glossary");

// ── D · tone ──
const toneBad = Object.entries(GLOSSARY).filter(([, t]) => {
  const body = t.split(" Best:")[0];
  const sentences = body.split(/(?<=[.!?])\s+(?=[A-Z])/).length;
  return sentences > 2 || t.length > 190 || /\b(alpha channel|latent|sampler|inference|tokens?|interpolat|base64)\b/i.test(t);
});
check("D every entry ≤ 2 sentences before Best:, ≤ 190 characters, no jargon", toneBad.map(([k]) => k), []);
check("D a Best: hint is at the end when there is one", Object.entries(GLOSSARY).filter(([, t]) => t.includes("Best:") && !/ Best: [^.]+\.$/.test(t)).map(([k]) => k), []);

// ── E · rendered ──
type AnyComp = ComponentType<Record<string, unknown>>;
const Setting = InputsPanelMod.Setting as unknown as AnyComp;
const SeedSetting = InputsPanelMod.SeedSetting as unknown as AnyComp;
const comp = (m: unknown): AnyComp => {
  const d = (m as { default?: unknown }).default;
  return (typeof d === "function" ? d : (d as { default: unknown }).default) as AnyComp;
};
const InputsPanel = comp(InputsPanelMod);
const noop = () => {};
const wan = models.find((m) => m.id === "alibaba/wan-3.0-prime/reference-to-video")!;
const pgPanel = panelOf(wan, {}, "playground");
const rowOf = (name: string) => pgPanel.settings.find((r) => r.field.name === name)!;
const r = (C: AnyComp, props: Record<string, unknown>) => renderToStaticMarkup(h(C, props));
const audioRow = r(Setting, { row: rowOf("audio"), value: true, phone: false, onValue: noop, kind: "video", mode: "playground" });
check("E the Playground's row: the label is the cue (a focusable button, closed)", /<span class="l pg-help" role="button" tabindex="0" aria-expanded="false">Sound<\/span>/.test(audioRow), true);
const shapeRow = r(Setting, { row: rowOf("ratio"), value: "9:16", phone: false, onValue: noop, kind: "video", mode: "playground" });
check("E a shape row (ShapePicker) carries it too", shapeRow.includes('class="l pg-help"'), true);
check("E the Studio's row (no mode) stays a plain label", r(Setting, { row: rowOf("audio"), value: true, phone: false, onValue: noop, kind: "video" }).includes('<span class="l">Sound</span>'), true);
check("E the Seed: with help in the Playground, plain without", [
  r(SeedSetting, { field: pgPanel.seed, value: -1, phone: false, onValue: noop, help: true }).includes('class="l pg-help"'),
  r(SeedSetting, { field: pgPanel.seed, value: -1, phone: false, onValue: noop }).includes('<span class="l">Seed</span>'),
], [true, true]);
const bare: FieldSpec = { name: "x_unknown", label: "Mystery", description: "", kind: "boolean", required: false };
check("E a field with no help: no cue", r(Setting, { row: { field: bare, label: "Mystery", hint: "", control: "seg", options: [] }, value: false, phone: false, onValue: noop, mode: "playground" }).includes('<span class="l">Mystery</span>'), true);
for (const phone of [false, true]) {
  const html = r(InputsPanel, { model: wan, values: {}, phone, uploading: {}, onValue: noop, onFiles: noop, onUrl: noop, onRemove: noop, onBadUrl: noop });
  const cues = (html.match(/class="l pg-help"/g) ?? []).length;
  check(`E InputsPanel (${phone ? "phone" : "desktop"}): one cue per settings row + the Seed`, cues, pgPanel.settings.length + (pgPanel.seed ? 1 : 0));
}

console.log(
  `setting-help golden: coverage — ${Object.keys(GLOSSARY).length} entries + ${Object.keys(ALIASES).length} aliases; names on 3+ schemas ${common.length - uncovered.length}/${common.length}; ` +
    `all names seen ${inGlossary}/${allNames.length} in the glossary; Playground rows ${rows - noHelp.length}/${rows} with help (${rowsGlossary} glossary, ${rows - noHelp.length - rowsGlossary} schema)`,
);
console.log(`setting-help golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

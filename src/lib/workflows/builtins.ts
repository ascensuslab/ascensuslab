// Workflows — the four SYSTEM workflows (docs/WORKFLOWS_RAW.md, 2026-10-07 — Daniel: "I want raw understanding: this
// specific prompt goes into Gemini with those specific input images/video and we get out a prompt"; "one call is one
// node … two calls, so two nodes"; "there's a script that is also working with the Gemini prompt, so a node would also
// need to accept some sort of script"; "built-ins are templates: workflows I found working; a system library of
// workflows"). The Studio's four flows as read-only definitions — TS modules in src/lib/workflows/builtins/*.ts,
// addressed as `builtin:<slug>` — version 3, RAW: every model call is ONE node whose fields are the request (an `llm`
// step: the system text, the message's parts in order, the model, the temperature, reasoning, the response format; a
// `model` / `gpu` step: the model's own fields) and every piece of logic around a call is a `script` step whose code is
// in the open (src/lib/workflows/builtins/scripts/<slug>/<step>.js, bundled into ./builtins/scripts.generated.ts by
// `npm run workflows:scripts`). Nothing a built-in does lives behind a name: the texts are IMPORTED from the code the
// old bars still run (src/lib/wan/**, src/lib/swapPrompt.ts, src/lib/carousel/** — Daniel's words, never retyped) and
// the logic is PORTED into the scripts (scripts/workflows-builtins-golden.mts runs each script against the original
// function; scripts/workflows-parity-golden.mts proves the raw runs send today's LLM requests byte for byte):
//   video     measure → character → script{who-message} → llm "Who is who" → script{check} → script{merge: the body
//             sizes and the standard lines from the INPUTS} → script{assemble the Wan prompt: JOB / CHARACTER / PROP
//             verbatim} → script{settings} → model{Wan 3.0}; the analysis switch gates the one call and its scripts
//             (V1, 2026-10-14: ONE Gemini call — Daniel's "Wan 3.0 · one call"; the two-call version is gone)
//   image     character → script{the writer message: <imageN> order} → llm "Write the prompt" (skipped for a
//             hand-written prompt) → script{final prompt: the appends + the trigger + the answer} → gpu{Qwen 2.1}
//   carousel  character → script{the reading: ANALYSE + the styles' words, the schema, the slides} → llm "Read the
//             photo" → script{plan the slides: one prompt per slide, its pictures} → model{Nano Banana 2 edit, map, 4 at
//             a time, a declined slide sent again once}; CB4 (version 4): + the 2×2 grid's branch when grids are counted —
//             character{her bust picture} → script{the grid's pictures + reading request} → llm "Read for the grid" →
//             script{the grid prompt, one item per grid} → model{Nano Banana 2 at 4k, map} → media{split: four panels}
//   E1 (2026-10-12): every llm and paid step retries ONCE on a transient failure (`retry: { on: "transient", times: 1 }`;
//             the carousel's edits `on: ["declined", "transient"]`) — the definitions' only change since S3
//   upscale   measure → model{the BytePlus upscaler} (no call to read, no logic around one)
//   image-edit (AR2, 2026-10-24) character → script{the pictures in order + the writer's request for the chosen model:
//             the sheet of src/lib/imageEdit/sheet.ts} → llm "Write the prompt" (skipped for a hand-written prompt) →
//             script{final prompt} → model{the chosen edit model — Nano Banana 2 · Grok Imagine Image 2.0 · GPT Image 2,
//             the `model` input; its settings the `settings` input}
// The inputs are version 2's, key for key (the Run sheet and the presets depend on them; today's bars' defaults — an
// empty Run sheet behaves like an untouched bar); only the words that named the old switch changed (Daniel, 2026-10-07:
// the name is removed everywhere — the switch reads "Analyze the clip with Gemini"). Every definition is validated
// against the REAL node registry when this module loads; a broken one throws with its errors. `builtinLimitProblems()` / `assertBuiltinLimits()` (the builtins golden runs them, and pins
// each definition's sha256 — a change to a built-in is a deliberate edit of the pin) check that what a definition
// writes is the code's own: the numbers (the 14 s clip, 1–3 people, ≤ 6 props, the swap's ranges, the carousel plan,
// the paid steps' timeouts …), each llm step's model and sampling (the old paths' constants), the response formats
// (SCHEMA · analysisJsonSchema() for the default plan; the Video's body inputs = bodyWords.ts's sizes), and every text constant a script carries
// (templates.ts's JOB / CHARACTER / PROP, the body words, the swap appends and trigger, ANALYSE, the styles' words, the
// slide bases) — so a wording change in Daniel's files fails the pin until the scripts carry it too.
// SERVER ONLY (the registry pulls every node and its core). The provider, the LLM provider and the GPU host are never
// named here.

import vm from "node:vm";
import { UPSCALE_MODEL, nanoEditRequestBody, upscaleRequestBody } from "@/lib/atlas";
import { ANALYSIS_SCHEMA_NAME, ANALYSE, BASE_FACE, BASE_HIDDEN, BASE_SCENE, BASE_SCENE_FACE, GEMINI_STYLES, SCENE_RULES, analysisJsonSchema, isPoseStyle, mergedPrompt } from "@/lib/carousel/prompts";
import { READ_EDGE, READ_TEMPERATURE } from "@/lib/carousel/read";
import { GRID_BASE, GRID_MAX, GRID_PANELS, GRID_READER, GRID_SCHEMA, GRID_SCHEMA_NAME, gridRequestBody } from "@/lib/carousel/grid";
import { SWAP_BUST_LABEL } from "@/lib/characterSwap/herBody";
import { CAROUSEL_WORDS } from "@/lib/carousel/start";
import { CAROUSEL_STYLES, DEFAULT_PLAN, FACE_VISIBLE, MAX_CAROUSEL_SLIDES, NANO_EDIT_MODEL, NOW_MAX, PER_STYLE, SCENE_STYLES, readCount, readPlan } from "@/lib/carousel/types";
import { MODELS } from "@/lib/llm-models";
import { getCatalogEntry } from "@/lib/models/catalog";
import { UPSCALE_RESOLUTIONS } from "@/lib/pricing";
import { BFS_FULLBODY_TEMPLATE } from "@/lib/swap/bfsFullbodyTemplate";
import { SHEET_CROSS_LINES, SHEET_CROSS_WHAT, SHEET_EXTRA_LINE, SHEET_NO_BODY_LINE } from "@/lib/swap/sheet";
import { EDIT_MODELS, EDIT_MODEL_FACTS, EDIT_PROMPT_MAX } from "@/lib/imageEdit/models";
import { EDIT_CROSS, EDIT_FIRST, EDIT_LINES, EDIT_NAMING, EDIT_SHEET } from "@/lib/imageEdit/sheet";
import { SWAP_APPENDS, SWAP_DELIMITER } from "@/lib/swap/swapAppends";
import { SWAP_DEFAULTS, SWAP_LIMITS } from "@/lib/swapGraph";
import {
  SWAP_CANVAS_MEGAPIXELS, SWAP_MAX_IMAGES, SWAP_PROMPT_MAX_TOKENS, SWAP_PROMPT_SEED, SWAP_PROMPT_TEMPERATURE, SWAP_REF_MEGAPIXELS,
  SWAP_TASK_MAX, composeSystem,
} from "@/lib/swapPrompt";
import { TIMEOUT_MS as SWAP_SETTLE_TIMEOUT_MS } from "@/lib/swapSettle";
import { MAX_SWAP_EXTRAS, MAX_SWAP_PROMPT_CHARS } from "@/lib/swapStart";
import { UPSCALE_MAX_SECONDS } from "@/lib/upscaleStart";
import { BODY_DEFAULTS, BODY_SIZE_MODES, BODY_SWITCHES } from "@/lib/bodyLook";
import { SCHEMA } from "@/lib/wan/analyze";
import { BODY_WORDS } from "@/lib/wan/bodyWords";
import {
  CLIP_MAX_SECONDS, MAX_CHANGES, MAX_IMAGES, MAX_PEOPLE, MAX_PROMPT_CHARS, MAX_PROPS, MAX_PROP_LABEL, PROP_LABEL_ERROR,
  TOTAL_MAX_SECONDS, wanSizes,
} from "@/lib/wan/compose";
import { WAN_RATIOS, WAN_RESOLUTIONS, wanSettings } from "@/lib/wan/settings";
import { ANALYZE_PROMPT, CHARACTER, JOB, PROP } from "@/lib/wan/templates";
import { WAN_SCALES } from "@/lib/wan/types";
import { MODEL_RUN_TIMEOUT_MS } from "@/lib/wanSettle";
import { registry } from "./nodes";
import {
  BUILTIN_PREFIX, BUILTIN_SLUGS, builtinSlugOf,
  type BuiltinSlug, type InputSpec, type StepSpec, type WorkflowDefinition,
} from "./types";
import { validateDefinition } from "./validate";
import { definition as carouselDef } from "./builtins/carousel";
import { definition as imageDef } from "./builtins/image";
import { EDIT_WRITER, definition as imageEditDef } from "./builtins/imageEdit";
import { SCRIPTS, type ScriptKey } from "./builtins/scripts.generated";
import { definition as upscaleDef } from "./builtins/upscale";
import { definition as videoDef } from "./builtins/video";
import {
  SEEDANCE_CLIP_MAX_SECONDS, SEEDANCE_DURATIONS, SEEDANCE_LLM, SEEDANCE_MAX_IMAGES, SEEDANCE_MODEL, SEEDANCE_RATIOS, SEEDANCE_RESOLUTIONS, SEEDANCE_SAMPLING,
  definition as seedanceDef,
} from "./builtins/seedance";
import {
  DESCRIBE_SYSTEM, LISTEN_SYSTEM, METAPROMPT_BRIEF, METAPROMPT_WRITE, OBSERVE_SYSTEM, SEEDANCE_GUIDE, TRANSCRIBE_SYSTEM,
} from "@/lib/seedance/texts.generated";

/** the definitions as built (the golden pins sha256(JSON.stringify(definition)) of each) */
export const BUILTIN_SOURCES: Readonly<Record<BuiltinSlug, WorkflowDefinition>> = {
  video: videoDef,
  image: imageDef,
  upscale: upscaleDef,
  carousel: carouselDef,
  seedance: seedanceDef,
  "image-edit": imageEditDef,
};

/** each script step of the system workflows: its bundled code's key → [the workflow, the step's key] */
export const SCRIPT_STEPS: Readonly<Record<ScriptKey, readonly [BuiltinSlug, string]>> = {
  "video/who-message": ["video", "whoMessage"],
  "video/check-who": ["video", "checkWho"],
  "video/merge": ["video", "merge"],
  "video/prompt": ["video", "prompt"],
  "video/settings": ["video", "settings"],
  "image/message": ["image", "message"],
  "image/final": ["image", "final"],
  "image-edit/message": ["image-edit", "message"],
  "image-edit/final": ["image-edit", "final"],
  "carousel/reading": ["carousel", "reading"],
  "carousel/plan": ["carousel", "plan"],
  "carousel/grid-reading": ["carousel", "gridReading"],
  "carousel/grid-prompt": ["carousel", "gridPlan"],
  "seedance/plan": ["seedance", "plan"],
  "seedance/transcript-agree": ["seedance", "transcriptAgree"],
  "seedance/transcript-pick": ["seedance", "transcriptPick"],
  "seedance/brief-message": ["seedance", "briefMessage"],
  "seedance/brief-check": ["seedance", "briefCheck"],
  "seedance/write-message": ["seedance", "writeMessage"],
  "seedance/patches": ["seedance", "patches"],
  "seedance/check": ["seedance", "check"],
  "seedance/settings": ["seedance", "settings"],
};

function deepFreeze<T>(v: T): T {
  if (v && typeof v === "object" && !Object.isFrozen(v)) {
    Object.freeze(v);
    for (const x of Object.values(v as Record<string, unknown>)) deepFreeze(x);
  }
  return v;
}

/** Each built-in through validateDefinition on the real registry — a failure throws with every error and its path. */
function load(): Record<BuiltinSlug, WorkflowDefinition> {
  const out = {} as Record<BuiltinSlug, WorkflowDefinition>;
  for (const slug of BUILTIN_SLUGS) {
    const r = validateDefinition(BUILTIN_SOURCES[slug], registry);
    if (!r.ok) {
      throw new Error(`The built-in workflow "${BUILTIN_PREFIX}${slug}" is not valid: ${r.errors.map((e) => `${e.path}: ${e.message}`).join("; ")}`);
    }
    if (r.definition.slug !== slug) throw new Error(`The built-in workflow "${BUILTIN_PREFIX}${slug}" says its slug is "${r.definition.slug ?? ""}".`);
    out[slug] = deepFreeze(r.definition);
  }
  return out;
}

/** The four built-ins, validated (read-only: frozen). */
export const BUILTINS: Readonly<Record<BuiltinSlug, WorkflowDefinition>> = Object.freeze(load());

/** "builtin:<slug>" — how a run, a preset and the MCP name a built-in. */
export const builtinRef = (slug: BuiltinSlug): string => `${BUILTIN_PREFIX}${slug}`;

/** A built-in by its slug ("video") or its ref ("builtin:video"); null for anything else. */
export function getBuiltin(slugOrRef: string): WorkflowDefinition | null {
  const slug = (BUILTIN_SLUGS as readonly string[]).includes(slugOrRef) ? (slugOrRef as BuiltinSlug) : builtinSlugOf(slugOrRef);
  return slug ? BUILTINS[slug] : null;
}

export type BuiltinSummary = { slug: BuiltinSlug; name: string; version: number; description: string; steps: string[] };
/** The library row of each built-in, in BUILTIN_SLUGS order: its step kinds in order. */
export function listBuiltins(): BuiltinSummary[] {
  return BUILTIN_SLUGS.map((slug) => {
    const d = BUILTINS[slug];
    return { slug, name: d.name, version: d.version, description: d.description ?? "", steps: d.steps.map((s) => s.kind) };
  });
}

// ── what the definitions write = the code's own ──────────────────────────────────────────────────────────────────
type Problem = string;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

type Defs = Readonly<Record<BuiltinSlug, WorkflowDefinition>>;
function findInput(defs: Defs, slug: BuiltinSlug, key: string, problems: Problem[]): InputSpec | null {
  const x = defs[slug].inputs.find((i) => i.key === key) ?? null;
  if (!x) problems.push(`${slug}: no input "${key}"`);
  return x;
}
function findStep(defs: Defs, slug: BuiltinSlug, key: string, problems: Problem[]): StepSpec | null {
  const x = defs[slug].steps.find((s) => s.key === key) ?? null;
  if (!x) problems.push(`${slug}: no step "${key}"`);
  return x;
}
function expect(problems: Problem[], where: string, got: unknown, want: unknown): void {
  if (!same(got, want)) problems.push(`${where} is ${JSON.stringify(got)}; the code says ${JSON.stringify(want)}`);
}
/** a paid step's timeout: at least the core's own give-up (so the step never times out before its row settles),
 *  capped by the node's ceiling */
function checkTimeout(defs: Defs, problems: Problem[], slug: BuiltinSlug, key: string, coreLimitS: number): void {
  const s = findStep(defs, slug, key, problems);
  if (!s) return;
  const node = registry[s.kind];
  const want = Math.min(coreLimitS, node?.maxTimeoutS ?? coreLimitS);
  if (typeof s.timeoutS !== "number" || s.timeoutS < want || (node && s.timeoutS > node.maxTimeoutS)) {
    problems.push(`${slug}.steps.${key}.timeoutS is ${String(s.timeoutS)}; it must be ${want}–${node?.maxTimeoutS ?? want} s (the core gives up after ${coreLimitS} s)`);
  }
}

// ── what a script step carries: its code's text constants, read without running it ──────────────────────────────
/** The source of `const NAME = <initializer>;` in a script's code (the first one), or null: the initializer scanned to
 *  its `;` at depth 0 across strings, template literals (no `${` — a constant is plain text), comments and brackets.
 *  Pure. */
export function constantSource(code: string, name: string): string | null {
  const m = new RegExp(`\\bconst ${name} = `).exec(code);
  if (!m) return null;
  const start = m.index + m[0].length;
  let depth = 0;
  for (let i = start; i < code.length; i++) {
    const ch = code[i];
    if (ch === '"' || ch === "'" || ch === "`") {
      for (i++; i < code.length && code[i] !== ch; i++) {
        if (code[i] === "\\") i++;
        else if (ch === "`" && code[i] === "$" && code[i + 1] === "{") return null;
      }
      continue;
    }
    if (ch === "/" && code[i + 1] === "/") {
      const nl = code.indexOf("\n", i);
      if (nl < 0) return null;
      i = nl;
      continue;
    }
    if (ch === "/" && code[i + 1] === "*") {
      const end = code.indexOf("*/", i + 2);
      if (end < 0) return null;
      i = end + 1;
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") depth--;
    else if (ch === ";" && depth === 0) return code.slice(start, i);
  }
  return null;
}
/** The VALUE of a script's `const NAME = …;` (a literal: text, a number, an object of them), evaluated alone in a
 *  fresh context; undefined when the code has none or it is not a plain literal. */
export function scriptConstant(code: string, name: string): unknown {
  const src = constantSource(code, name);
  if (src === null) return undefined;
  try {
    const json = vm.runInNewContext(`JSON.stringify(${src}\n)`, Object.create(null), { timeout: 1000 });
    return typeof json === "string" ? (JSON.parse(json) as unknown) : undefined;
  } catch {
    return undefined;
  }
}
/** A script's code run on `inputs` in a fresh context (JSON in, JSON out) — for the checks below, which run the
 *  Carousel's reading script on the default plan. Throws what the code throws. */
export function runScriptCode(code: string, inputs: Record<string, unknown>): Record<string, unknown> {
  const out = vm.runInNewContext(`JSON.stringify((${code}\n)(JSON.parse(${JSON.stringify(JSON.stringify(inputs))})))`, Object.create(null), { timeout: 5000 });
  return JSON.parse(String(out)) as Record<string, unknown>;
}

/** the text constants each script carries = the imports (Daniel's words and the code's numbers) */
const SCRIPT_CONSTANTS: readonly { key: ScriptKey; name: string; want: unknown }[] = [
  { key: "video/prompt", name: "JOB", want: JOB },
  { key: "video/prompt", name: "CHARACTER", want: CHARACTER },
  { key: "video/prompt", name: "PROP", want: PROP },
  { key: "video/prompt", name: "BODY_WORDS", want: BODY_WORDS },
  { key: "video/prompt", name: "MAX_IMAGES", want: MAX_IMAGES },
  { key: "video/prompt", name: "MAX_CHANGES", want: MAX_CHANGES },
  { key: "video/prompt", name: "MAX_PROMPT_CHARS", want: MAX_PROMPT_CHARS },
  { key: "video/prompt", name: "MAX_PROPS", want: MAX_PROPS },
  { key: "video/prompt", name: "MAX_PROP_LABEL", want: MAX_PROP_LABEL },
  { key: "video/prompt", name: "PROP_LABEL_ERROR", want: PROP_LABEL_ERROR },
  { key: "video/prompt", name: "WAN_SCALES", want: WAN_SCALES },
  { key: "video/check-who", name: "MAX_CHANGES", want: MAX_CHANGES },
  { key: "video/merge", name: "WAN_SCALES", want: WAN_SCALES },
  { key: "video/merge", name: "SIZES", want: Object.fromEntries(WAN_SCALES.map((s) => [s, wanSizes(s)])) },
  { key: "video/settings", name: "TOTAL_MAX_SECONDS", want: TOTAL_MAX_SECONDS },
  { key: "video/settings", name: "RESOLUTIONS", want: WAN_RESOLUTIONS },
  { key: "video/settings", name: "RATIOS", want: WAN_RATIOS },
  { key: "image/message", name: "PREFIX", want: composeSystem(BFS_FULLBODY_TEMPLATE).prefix },
  { key: "image/message", name: "MAX_IMAGES", want: SWAP_MAX_IMAGES },
  { key: "image/message", name: "TASK_MAX", want: SWAP_TASK_MAX },
  { key: "image/message", name: "CANVAS_MEGAPIXELS", want: SWAP_CANVAS_MEGAPIXELS },
  { key: "image/message", name: "REF_MEGAPIXELS", want: SWAP_REF_MEGAPIXELS },
  // AR1 / EX1: the sheet's new lines = src/lib/swap/sheet.ts's
  { key: "image/message", name: "NO_BODY_LINE", want: SHEET_NO_BODY_LINE },
  { key: "image/message", name: "EXTRA_LINE", want: SHEET_EXTRA_LINE },
  { key: "image/message", name: "CROSS_LINES", want: SHEET_CROSS_LINES },
  { key: "image/message", name: "CROSS_WHAT", want: SHEET_CROSS_WHAT },
  { key: "image/message", name: "MAX_EXTRAS", want: MAX_SWAP_EXTRAS },
  { key: "image-edit/message", name: "TASK_MAX", want: SWAP_TASK_MAX },
  { key: "image/final", name: "SWAP_APPENDS", want: SWAP_APPENDS },
  { key: "image/final", name: "SWAP_DELIMITER", want: SWAP_DELIMITER },
  { key: "carousel/reading", name: "ANALYSE", want: ANALYSE },
  { key: "carousel/reading", name: "GEMINI_STYLES", want: GEMINI_STYLES },
  { key: "carousel/reading", name: "SCHEMA_NAME", want: ANALYSIS_SCHEMA_NAME },
  { key: "carousel/reading", name: "READ_EDGE", want: READ_EDGE },
  { key: "carousel/reading", name: "STYLES", want: CAROUSEL_STYLES },
  { key: "carousel/reading", name: "NOW_MAX", want: NOW_MAX },
  { key: "carousel/reading", name: "PER_STYLE", want: PER_STYLE },
  { key: "carousel/reading", name: "PLAN_WORDS", want: CAROUSEL_WORDS.plan },
  { key: "carousel/plan", name: "BASE_FACE", want: BASE_FACE },
  { key: "carousel/plan", name: "BASE_HIDDEN", want: BASE_HIDDEN },
  { key: "carousel/plan", name: "FACE_VISIBLE", want: FACE_VISIBLE },
  // SC1: the scene styles' words = prompts.ts's
  { key: "carousel/reading", name: "SCENE_RULES", want: SCENE_RULES },
  { key: "carousel/reading", name: "SCENE_STYLES", want: SCENE_STYLES },
  { key: "carousel/plan", name: "BASE_SCENE_FACE", want: BASE_SCENE_FACE },
  { key: "carousel/plan", name: "BASE_SCENE", want: BASE_SCENE },
  { key: "carousel/plan", name: "SCENE_STYLES", want: SCENE_STYLES },
  // CB4: the owner's 2×2 grid = src/lib/carousel/grid.ts (docs/carousel/C-grid-2x2.md)
  { key: "carousel/grid-reading", name: "READER", want: GRID_READER },
  { key: "carousel/grid-reading", name: "SCHEMA_NAME", want: GRID_SCHEMA_NAME },
  { key: "carousel/grid-reading", name: "SCHEMA", want: GRID_SCHEMA },
  { key: "carousel/grid-reading", name: "READ_EDGE", want: READ_EDGE },
  { key: "carousel/grid-reading", name: "BUST_LABEL", want: SWAP_BUST_LABEL },
  { key: "carousel/grid-prompt", name: "BASE", want: GRID_BASE },
  { key: "carousel/grid-prompt", name: "PANELS", want: GRID_PANELS },
  { key: "carousel/grid-prompt", name: "GRID_MAX", want: GRID_MAX },
  // EX2: the Seedance plan's picture cap = the model's (builtins/seedance.ts)
  { key: "seedance/plan", name: "MAX_IMAGES", want: SEEDANCE_MAX_IMAGES },
];
/** the provider, the LLM provider and the GPU host — never in a built-in's name, description or step title */
const HOST_RE = /atlas|runpod|run pod|openrouter|open router/i;

/** Video · Seedance 2.5's numbers and texts = the port's (builtins/seedance.ts, src/lib/seedance/texts.generated.ts):
 *  the 30 s clip on the input, the Measure step and every llm step that watches it; one character; the voice an audio
 *  input; the length options 4–30 (+ auto), the resolutions, the ratio default; each llm step's model, sampling and
 *  verbatim system text; the scripts' verbatim contracts; the references in citation order (the plan script on a
 *  sample job: face, expressions, body, outfit, then the one voice audio — the settings script sends them so); the
 *  paid step: the model, no retry, the 30 s budget, the model run's limit. Pure. */
function seedanceLimitProblems(defs: Defs, p: Problem[]): void {
  const inputOf = (key: string) => findInput(defs, "seedance", key, p);
  const stepOf = (key: string) => findStep(defs, "seedance", key, p);
  const clip = inputOf("clip");
  if (clip) expect(p, "seedance.inputs.clip.maxSeconds", clip.maxSeconds, SEEDANCE_CLIP_MAX_SECONDS);
  const measure = stepOf("measure");
  if (measure) expect(p, "seedance.steps.measure.with.maxSeconds", measure.with.maxSeconds, SEEDANCE_CLIP_MAX_SECONDS);
  const people = inputOf("characters");
  if (people) expect(p, "seedance.inputs.characters.minItems/maxItems", [people.minItems, people.maxItems], [1, 1]);
  const voice = inputOf("voice");
  if (voice) expect(p, "seedance.inputs.voice.type/required", [voice.type, voice.required], ["audio", false]);
  const duration = inputOf("duration");
  if (duration) {
    expect(p, "seedance.inputs.duration.options", duration.options, ["auto", ...SEEDANCE_DURATIONS]);
    expect(p, "seedance.inputs.duration.default", duration.default, "auto");
  }
  if (SEEDANCE_DURATIONS[0] !== 4 || SEEDANCE_DURATIONS[SEEDANCE_DURATIONS.length - 1] !== 30) p.push("SEEDANCE_DURATIONS is not 4…30");
  const res = inputOf("resolution");
  if (res) expect(p, "seedance.inputs.resolution.options/default", [res.options, res.default], [[...SEEDANCE_RESOLUTIONS], "720p"]);
  const ratio = inputOf("ratio");
  if (ratio) expect(p, "seedance.inputs.ratio.options/default", [ratio.options, ratio.default], [[...SEEDANCE_RATIOS], "9:16"]);
  const mode = inputOf("voiceMode");
  if (mode) expect(p, "seedance.inputs.voiceMode.options/default", [mode.options, mode.default], [["accent", "timbre"], "accent"]);
  // the llm steps: the model, the sampling, the verbatim texts; every one that watches the clip takes 30 s of it
  const calls: [string, string, Record<string, unknown>][] = [
    ["describe", SEEDANCE_LLM.describe, { system: DESCRIBE_SYSTEM, temperature: 0.3, reasoning: true, maxSeconds: SEEDANCE_CLIP_MAX_SECONDS }],
    ["transcribeA", SEEDANCE_LLM.transcribe, { system: TRANSCRIBE_SYSTEM, temperature: 0, reasoning: true, max_tokens: 8000, maxSeconds: SEEDANCE_CLIP_MAX_SECONDS }],
    ["transcribeB", SEEDANCE_LLM.verify, { system: TRANSCRIBE_SYSTEM, temperature: 0, reasoning: true, max_tokens: 8000, maxSeconds: SEEDANCE_CLIP_MAX_SECONDS }],
    ["transcribeTiebreak", SEEDANCE_LLM.tiebreak, { system: TRANSCRIBE_SYSTEM, temperature: 0, reasoning: true, max_tokens: 8000, maxSeconds: SEEDANCE_CLIP_MAX_SECONDS }],
    ["observe", SEEDANCE_LLM.observe, { system: OBSERVE_SYSTEM, temperature: 0, reasoning: false, maxSeconds: SEEDANCE_CLIP_MAX_SECONDS }],
    ["listen", SEEDANCE_LLM.listen, { system: LISTEN_SYSTEM, temperature: 0, reasoning: true, max_tokens: 1500 }],
    ["brief", SEEDANCE_LLM.brief, { temperature: SEEDANCE_SAMPLING.brief, seed: SEEDANCE_SAMPLING.seed, reasoning: true, maxSeconds: SEEDANCE_CLIP_MAX_SECONDS }],
    ["briefRepair", SEEDANCE_LLM.brief, { temperature: SEEDANCE_SAMPLING.brief, seed: SEEDANCE_SAMPLING.seed + 1, reasoning: true, maxSeconds: SEEDANCE_CLIP_MAX_SECONDS }],
    ["write", SEEDANCE_LLM.write, { temperature: SEEDANCE_SAMPLING.write, seed: SEEDANCE_SAMPLING.seed, reasoning: true, maxSeconds: SEEDANCE_CLIP_MAX_SECONDS }],
  ];
  for (const [key, model, want] of calls) {
    const s = stepOf(key);
    if (!s) continue;
    if (s.kind !== "llm") p.push(`seedance.steps.${key} is a ${s.kind} step; it is one Gemini call (an llm step)`);
    expect(p, `seedance.steps.${key}.with.model`, s.with.model, model);
    for (const [k, v] of Object.entries(want)) expect(p, `seedance.steps.${key}.with.${k}`, s.with[k], v);
  }
  const llmKeys = defs.seedance.steps.filter((s) => s.kind === "llm").map((s) => s.key);
  expect(p, "seedance's llm steps (nine Gemini calls)", llmKeys, ["describe", "transcribeA", "transcribeB", "transcribeTiebreak", "observe", "listen", "brief", "briefRepair", "write"]);
  const texts: [string, string, string][] = [["briefMessage", "contract", METAPROMPT_BRIEF], ["briefMessage", "guide", SEEDANCE_GUIDE], ["writeMessage", "contract", METAPROMPT_WRITE], ["writeMessage", "guide", SEEDANCE_GUIDE]];
  for (const [key, field, want] of texts) {
    const s = stepOf(key);
    if (s && s.with[field] !== want) p.push(`seedance.steps.${key}.with.${field} is not the writer's text verbatim (src/lib/seedance/sdwriter/)`);
  }
  // the paid step
  const v = stepOf("video");
  if (v) {
    expect(p, "seedance.steps.video.with.model", v.with.model, SEEDANCE_MODEL);
    expect(p, "seedance.steps.video.retry", v.retry, undefined);
    expect(p, "seedance.steps.video.with.budget.duration", (v.with.budget as Record<string, unknown> | undefined)?.duration, SEEDANCE_CLIP_MAX_SECONDS);
    expect(p, "seedance.steps.video.with.reference_images", v.with.reference_images, "$steps.settings.outputs.images");
    expect(p, "seedance.steps.video.with.reference_audios", v.with.reference_audios, "$steps.settings.outputs.audios");
    for (const k of Object.keys(v.with)) if (/video/i.test(k)) p.push(`seedance.steps.video.with.${k}: the clip is never sent to Seedance`);
  }
  checkTimeout(defs, p, "seedance", "video", MODEL_RUN_TIMEOUT_MS / 1000);
  // the citation order, run: the plan script on a sample job → the settings script's references
  const plan = stepOf("plan");
  const settings = stepOf("settings");
  if (plan && settings && typeof plan.with.code === "string" && typeof settings.with.code === "string") {
    const u = (n: string) => `https://storage.example/u/${n}.jpg`;
    try {
      const out = runScriptCode(plan.with.code, {
        clip: "https://storage.example/u/reel.mp4", seconds: 11, voice: "https://storage.example/u/voice.mp3", override: null, references: { outfit: { name: "Black leather jacket" } },
        job: { characters: [{ name: "Ana", gender: "female", face: { url: u("face") }, body: { url: u("body") }, expressions: { url: u("expressions") }, outfit: { url: u("outfit") } }] },
      });
      const assets = out.assets as { images: { role: string; url: string }[] };
      expect(p, "seedance.steps.plan (a sample job) → the pictures' order", assets.images.map((x) => x.role), ["face", "expressions", "body", "outfit"]);
      const set = runScriptCode(settings.with.code, { checked: true, assets, prompt: "@Image 1 is Ana. @Audio 1 is Ana.", duration: "auto", clipSeconds: 11 });
      expect(p, "seedance.steps.settings → reference_images", set.images, [u("face"), u("expressions"), u("body"), u("outfit")]);
      expect(p, "seedance.steps.settings → reference_audios", set.audios, ["https://storage.example/u/voice.mp3"]);
      expect(p, "seedance.steps.settings → the citation grammar", set.prompt, "@Image1 is Ana. @Audio1 is Ana.");
      expect(p, "seedance.steps.settings → the parameters", set.settings, { resolution: "720p", duration: 11, ratio: "9:16", generate_audio: true, watermark: false, output_format: "mp4" });
      // EX2: her extras follow the outfit, named by their labels; no body picture = one number fewer before them
      const withExtras = runScriptCode(plan.with.code, {
        clip: "https://storage.example/u/reel.mp4", seconds: 11, voice: null, override: null, references: {},
        extras: [{ url: u("full"), label: "Full sheet", assetId: "x1" }, { url: "https://storage.example/u/t.png", label: "Tattoo", assetId: "x2" }],
        job: { characters: [{ name: "Ana", gender: "female", face: { url: u("face") }, expressions: { url: u("expressions") } }] },
      });
      const ex = withExtras.assets as { images: { role: string; name: string }[] };
      expect(p, "seedance.steps.plan (her extras) → after the outfit, each named by its label", ex.images.map((x) => [x.role, x.name]), [
        ["face", "face-ref.jpg"], ["expressions", "face-angles-ref.jpg"], ["extra", "full-sheet.jpg"], ["extra", "tattoo.png"],
      ]);
    } catch (e) {
      p.push(`seedance's plan / settings scripts do not run on a sample job: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

/** Image · Edit's numbers and texts = the code's (AR2 — builtins/imageEdit.ts): the inputs' caps (the Image built-in's
 *  extras and notes, the prompt), the `model` input = the three models of src/lib/imageEdit/models.ts (each one in the
 *  catalog), the message / final steps' literal fields = models.ts's facts and sheet.ts's texts verbatim, the writer's
 *  request (Gemini 3.8 Flash, its sampling), the model step's wiring (the `model` input, the `settings` input, the
 *  picture list under each model's own field), and the message script run on a sample per model: the pictures in order,
 *  the sheet with nothing left to fill. Pure. */
function imageEditLimitProblems(defs: Defs, p: Problem[]): void {
  const slug = "image-edit" as const;
  const inputOf = (key: string) => findInput(defs, slug, key, p);
  const stepOf = (key: string) => findStep(defs, slug, key, p);
  const extras = inputOf("extras");
  if (extras) expect(p, "image-edit.inputs.extras.maxItems", extras.maxItems, MAX_SWAP_EXTRAS);
  const task = inputOf("task");
  if (task) expect(p, "image-edit.inputs.task.maxLength", task.maxLength, SWAP_TASK_MAX);
  const prompt = inputOf("prompt");
  if (prompt) expect(p, "image-edit.inputs.prompt.maxLength", prompt.maxLength, EDIT_PROMPT_MAX);
  const model = inputOf("model");
  if (model) {
    expect(p, "image-edit.inputs.model.options", model.options, EDIT_MODELS.map((m) => m.id));
    expect(p, "image-edit.inputs.model.default", model.default, EDIT_MODELS[0].id);
  }
  for (const m of EDIT_MODELS) if (!getCatalogEntry(m.id)) p.push(`image-edit: the model ${m.id} is not in the catalog`);
  const msg = stepOf("message");
  if (msg) {
    const want: Record<string, unknown> = { models: EDIT_MODEL_FACTS, sheet: EDIT_SHEET, first: EDIT_FIRST, lines: EDIT_LINES, naming: EDIT_NAMING, cross: EDIT_CROSS, model: "$inputs.model", refAssets: "$inputs.refAssets" };
    for (const [k, v] of Object.entries(want)) expect(p, `image-edit.steps.message.with.${k}`, msg.with[k], v);
  }
  const fin = stepOf("final");
  if (fin) expect(p, "image-edit.steps.final.with.models", fin.with.models, EDIT_MODEL_FACTS);
  const write = stepOf("write");
  if (write) {
    const want: Record<string, unknown> = {
      model: MODELS.swapPrompt, system: "$steps.message.outputs.system", parts: "$steps.message.outputs.parts", temperature: EDIT_WRITER.temperature,
      max_tokens: EDIT_WRITER.max_tokens, seed: EDIT_WRITER.seed, reasoning: undefined, usdOnRow: true,
    };
    if (write.kind !== "llm") p.push("image-edit.steps.write is not an llm step");
    for (const [k, v] of Object.entries(want)) expect(p, `image-edit.steps.write.with.${k}`, write.with[k], v);
    expect(p, "image-edit.steps.write.when", write.when, "$steps.message.outputs.needWriter");
  }
  const edit = stepOf("edit");
  if (edit) {
    const want: Record<string, unknown> = {
      model: "$inputs.model", inputs: "$inputs.settings", prompt: "$steps.final.outputs.prompt", images: "$steps.message.outputs.images", image_urls: "$steps.message.outputs.image_urls",
    };
    if (edit.kind !== "model") p.push("image-edit.steps.edit is not a model step");
    for (const [k, v] of Object.entries(want)) expect(p, `image-edit.steps.edit.with.${k}`, edit.with[k], v);
  }
  checkTimeout(defs, p, slug, "edit", MODEL_RUN_TIMEOUT_MS / 1000);
  // the message script on a sample, per model: the photo first, a face left out (null) stays out, the list under the
  // model's own field, nothing left to fill in the sheet
  if (msg && typeof msg.with.code === "string") {
    const u = (n: string) => `https://storage.example/u/${n}.jpg`;
    for (const m of EDIT_MODELS) {
      try {
        const out = runScriptCode(msg.with.code, {
          photo: u("photo"), face: u("face"), body: u("body"), expressions: null, outfit: u("outfit"), extras: [u("x1")],
          refAssets: { face: null }, task: "keep her smile", model: m.id, models: EDIT_MODEL_FACTS, sheet: EDIT_SHEET, first: EDIT_FIRST, lines: EDIT_LINES, naming: EDIT_NAMING, cross: EDIT_CROSS,
        });
        const list = [u("photo"), u("body"), u("outfit"), u("x1")];
        expect(p, `image-edit.steps.message (${m.label}) → roles`, out.roles, ["photo", "body", "clothing", "extra"]);
        expect(p, `image-edit.steps.message (${m.label}) → ${m.list}`, out[m.list], list);
        expect(p, `image-edit.steps.message (${m.label}) → the other list`, out[m.list === "images" ? "image_urls" : "images"], null);
        if (typeof out.system !== "string" || /\{[a-z]+\}/.test(out.system)) p.push(`image-edit.steps.message (${m.label}): the sheet has a blank left (${String(out.system).slice(0, 80)}…)`);
      } catch (e) {
        p.push(`image-edit.steps.message does not run on a sample (${m.label}): ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  }
}

/** Every number the built-ins write that the code also holds, compared. Empty = all equal. Pure. (`defs`: the
 *  built-ins by default — the golden hands in a doctored copy to see a wrong number caught.) */
export function builtinLimitProblems(defs: Defs = BUILTINS): string[] {
  const p: Problem[] = [];
  const inputOf = (slug: BuiltinSlug, key: string) => findInput(defs, slug, key, p);
  const stepOf = (slug: BuiltinSlug, key: string) => findStep(defs, slug, key, p);
  const timeoutAtLeast = (slug: BuiltinSlug, key: string, coreLimitS: number) => checkTimeout(defs, p, slug, key, coreLimitS);
  // ── video ──
  const clip = inputOf("video", "clip");
  if (clip) expect(p, "video.inputs.clip.maxSeconds", clip.maxSeconds, CLIP_MAX_SECONDS);
  const measure = stepOf("video", "measure");
  if (measure) expect(p, "video.steps.measure.with.maxSeconds", measure.with.maxSeconds, CLIP_MAX_SECONDS);
  const people = inputOf("video", "characters");
  if (people) {
    expect(p, "video.inputs.characters.minItems", people.minItems, 1);
    expect(p, "video.inputs.characters.maxItems", people.maxItems, MAX_PEOPLE);
  }
  const props = inputOf("video", "props");
  if (props) expect(p, "video.inputs.props.maxItems", props.maxItems, MAX_PROPS);
  // EX2: her extras ride as the job's first props (the character step's switch); Seedance's plan reads them as its own
  const vwho = stepOf("video", "who");
  if (vwho) expect(p, "video.steps.who.with.extrasAsProps", vwho.with.extrasAsProps, true);
  const swho = stepOf("seedance", "who");
  if (swho) expect(p, "seedance.steps.who.with.extrasAsProps", swho.with.extrasAsProps, undefined);
  const splan = stepOf("seedance", "plan");
  if (splan) expect(p, "seedance.steps.plan.with.extras", splan.with.extras, "$steps.who.outputs.extras");
  const override = inputOf("video", "promptOverride");
  if (override) expect(p, "video.inputs.promptOverride.maxLength", override.maxLength, MAX_PROMPT_CHARS);
  const res = inputOf("video", "resolution");
  if (res) {
    expect(p, "video.inputs.resolution.options", res.options, WAN_RESOLUTIONS);
    // the bar's default = the port contract's (wanSettings' fallback: 480p) — an empty Run sheet behaves like an untouched bar
    expect(p, "video.inputs.resolution.default", res.default, wanSettings({}, 0).resolution);
  }
  const ratio = inputOf("video", "ratio");
  if (ratio) {
    expect(p, "video.inputs.ratio.options", ratio.options, WAN_RATIOS);
    expect(p, "video.inputs.ratio.default", ratio.default, wanSettings({}, 0).ratio);
  }
  const audio = inputOf("video", "audio");
  if (audio) expect(p, "video.inputs.audio.default", audio.default, wanSettings({}, 0).audio);
  const duration = inputOf("video", "duration");
  if (duration) {
    // "auto", then every whole second wanSettings takes, up to the clip cap (the bar never lets a custom length run
    // past the clip: R7)
    const accepted: number[] = [];
    for (let s = 1; s <= CLIP_MAX_SECONDS; s++) {
      try {
        wanSettings({ duration: s }, 0);
        accepted.push(s);
      } catch {
        // refused: not an option
      }
    }
    expect(p, "video.inputs.duration.options", duration.options, ["auto", ...accepted]);
    expect(p, "video.inputs.duration.default", duration.default, "auto");
  }
  // the paid step is a model run now: its row's own limit is MODEL_RUN_TIMEOUT_MS (wanSettle's model-run branch)
  // V1 (2026-10-14): the body inputs = the port contract's words (bodyWords.ts, smallest first) and bodyLook.ts's
  // defaults — picture only, safe for every character; the merge script reads them by these keys
  const sizes = inputOf("video", "sizes");
  if (sizes) {
    expect(p, "video.inputs.sizes.options", sizes.options, [...BODY_SIZE_MODES]);
    expect(p, "video.inputs.sizes.default", sizes.default, "picture only");
  }
  for (const s of WAN_SCALES) {
    const x = inputOf("video", s);
    if (!x) continue;
    expect(p, `video.inputs.${s}.type`, x.type, "select");
    expect(p, `video.inputs.${s}.options`, x.options, wanSizes(s));
    expect(p, `video.inputs.${s}.default`, x.default, BODY_DEFAULTS[s]);
  }
  for (const k of BODY_SWITCHES) {
    const x = inputOf("video", k);
    if (!x) continue;
    expect(p, `video.inputs.${k}.type`, x.type, "boolean");
    expect(p, `video.inputs.${k}.default`, x.default, BODY_DEFAULTS[k]);
  }
  const merge = stepOf("video", "merge");
  if (merge) {
    for (const k of ["sizes", ...WAN_SCALES, ...BODY_SWITCHES]) expect(p, `video.steps.merge.with.${k}`, merge.with[k], `$inputs.${k}`);
  }
  timeoutAtLeast("video", "video", MODEL_RUN_TIMEOUT_MS / 1000);
  // the estimate's stand-in for the length: "auto" is at most the clip's 14 s (core.wan's old rule)
  const vstep = stepOf("video", "video");
  if (vstep) {
    const budget = vstep.with.budget as Record<string, unknown> | undefined;
    expect(p, "video.steps.video.with.budget.duration", budget?.duration, CLIP_MAX_SECONDS);
    expect(p, "video.steps.video.with.enable_thinking", vstep.with.enable_thinking, wanSettings({}, 0).enable_thinking);
  }
  // ── image ──
  const extras = inputOf("image", "extras");
  if (extras) expect(p, "image.inputs.extras.maxItems", extras.maxItems, MAX_SWAP_EXTRAS);
  const range = (key: "steps" | "batch" | "lutStrength" | "megapixels") => {
    const x = inputOf("image", key);
    if (!x) return;
    expect(p, `image.inputs.${key}.min/max`, [x.min, x.max], [SWAP_LIMITS[key].min, SWAP_LIMITS[key].max]);
    if (key === "megapixels") {
      // no default on purpose: a value would be stamped into params.swap (the bar never sends one); the note names
      // the template's
      expect(p, "image.inputs.megapixels.default", x.default, undefined);
      if (!(x.note ?? "").includes(`${SWAP_DEFAULTS.megapixels} MP`)) p.push(`image.inputs.megapixels.note does not name the template's ${SWAP_DEFAULTS.megapixels} MP`);
    } else expect(p, `image.inputs.${key}.default`, x.default, SWAP_DEFAULTS[key]);
  };
  range("steps");
  range("batch");
  range("lutStrength");
  range("megapixels");
  const stepCells = inputOf("image", "steps")?.options ?? [];
  if (!stepCells.every((n) => typeof n === "number" && Number.isInteger(n) && n >= SWAP_LIMITS.steps.min && n <= SWAP_LIMITS.steps.max)) {
    p.push(`image.inputs.steps.options ${JSON.stringify(stepCells)} are not all within ${SWAP_LIMITS.steps.min}–${SWAP_LIMITS.steps.max}`);
  }
  const task = inputOf("image", "task");
  if (task) expect(p, "image.inputs.task.maxLength", task.maxLength, SWAP_TASK_MAX);
  const prompt = inputOf("image", "prompt");
  if (prompt) expect(p, "image.inputs.prompt.maxLength", prompt.maxLength, MAX_SWAP_PROMPT_CHARS);
  timeoutAtLeast("image", "swap", SWAP_SETTLE_TIMEOUT_MS / 1000);
  // ── image-edit (AR2, 2026-10-24) ──
  imageEditLimitProblems(defs, p);
  // ── upscale ──
  const source = inputOf("upscale", "source");
  if (source) expect(p, "upscale.inputs.source.maxSeconds", source.maxSeconds, UPSCALE_MAX_SECONDS);
  const ures = inputOf("upscale", "resolution");
  if (ures) expect(p, "upscale.inputs.resolution.options", ures.options, UPSCALE_RESOLUTIONS);
  const umeasure = stepOf("upscale", "measure");
  if (umeasure) expect(p, "upscale.steps.measure.with.maxSeconds", umeasure.with.maxSeconds, UPSCALE_MAX_SECONDS);
  const up = stepOf("upscale", "upscale");
  if (up) {
    expect(p, "upscale.steps.upscale.with.model", up.with.model, UPSCALE_MODEL);
    // the recipe's fixed settings (upscaleRequestBody: the engine, the bitrate, the scene, 60 fps) — the resolution is the input's
    const fixed = Object.fromEntries(Object.entries(upscaleRequestBody("", "720p")).filter(([k]) => !["model", "video_url", "resolution"].includes(k)));
    for (const [k, v] of Object.entries(fixed)) expect(p, `upscale.steps.upscale.with.${k}`, up.with[k], v);
    expect(p, "upscale.steps.upscale.with.budget.inputSeconds", (up.with.budget as Record<string, unknown> | undefined)?.inputSeconds, UPSCALE_MAX_SECONDS);
  }
  timeoutAtLeast("upscale", "upscale", MODEL_RUN_TIMEOUT_MS / 1000);
  // ── carousel ──
  const plan = inputOf("carousel", "plan");
  if (plan) {
    // the bar's and the MCP's default plan (all four styles × 2 — Daniel, 2026-10-04): the two never drift
    expect(p, "carousel.inputs.plan.default", plan.default, DEFAULT_PLAN);
    const d = readPlan(plan.default);
    if (!d) p.push("carousel.inputs.plan.default is not a plan the carousel takes (readPlan)");
    else if (!d.styles.every((s) => (CAROUSEL_STYLES as readonly string[]).includes(s))) p.push("carousel.inputs.plan.default has a style the carousel does not know");
    const note = plan.note ?? "";
    if (!note.includes(`now ≤ ${NOW_MAX}`) || !note.includes(`${PER_STYLE.min}–${PER_STYLE.max}`)) {
      p.push(`carousel.inputs.plan.note must say "now ≤ ${NOW_MAX}" and "${PER_STYLE.min}–${PER_STYLE.max}" (it says ${JSON.stringify(note)})`);
    }
  }
  // the edits: today's model, its fixed settings (the carousel's own body — what the run core may not be told twice:
  // model / prompt / images / the two forced false flags), every slide at once (CP1), a declined slide sent again once, a model run's limit
  const edit = stepOf("carousel", "edit");
  if (edit) {
    expect(p, "carousel.steps.edit.with.model", edit.with.model, NANO_EDIT_MODEL);
    const fixed = Object.fromEntries(
      Object.entries(nanoEditRequestBody("", [])).filter(([k]) => !["model", "prompt", "images", "enable_sync_mode", "enable_base64_output"].includes(k)),
    );
    for (const [k, v] of Object.entries(fixed)) expect(p, `carousel.steps.edit.with.${k}`, edit.with[k], v);
    expect(p, "carousel.steps.edit.concurrency", edit.concurrency, MAX_CAROUSEL_SLIDES);
    expect(p, "carousel.steps.edit.retry", edit.retry, { on: ["declined", "transient"], times: 1 });
  }
  timeoutAtLeast("carousel", "edit", MODEL_RUN_TIMEOUT_MS / 1000);
  // CB4: the grid — the template's body (src/lib/carousel/grid.ts gridRequestBody: 4k, 3:4 …), at most GRID_MAX at once,
  // retried and skipped as a slide is; the `grid` input 0–3 (0 = none: the grid's branch skipped)
  const grid = stepOf("carousel", "grid");
  if (grid) {
    const body = gridRequestBody("", []);
    expect(p, "carousel.steps.grid.with.model", grid.with.model, body.model);
    for (const [k, v] of Object.entries(body).filter(([k]) => !["model", "prompt", "images", "enable_sync_mode", "enable_base64_output"].includes(k))) {
      expect(p, `carousel.steps.grid.with.${k}`, grid.with[k], v);
    }
    expect(p, "carousel.steps.grid.concurrency", grid.concurrency, GRID_MAX);
    expect(p, "carousel.steps.grid.retry", grid.retry, { on: ["declined", "transient"], times: 1 });
    expect(p, "carousel.steps.grid.onError", grid.onError, "skip");
  }
  timeoutAtLeast("carousel", "grid", MODEL_RUN_TIMEOUT_MS / 1000);
  const gridIn = inputOf("carousel", "grid");
  if (gridIn) expect(p, "carousel.inputs.grid (type, default, min, max)", [gridIn.type, gridIn.default, gridIn.min, gridIn.max], ["number", 0, 0, GRID_MAX]);
  // E1 (2026-10-12): every llm and paid step retries ONCE on a transient failure (a timeout, an unreachable LLM, the run
  // core's "Ran out of time …" before anything was sent) — never on a refusal or a decline (the carousel's edits: above)
  for (const slug of BUILTIN_SLUGS) {
    for (const s of defs[slug].steps) {
      if ((s.kind !== "llm" && !registry[s.kind]?.paid) || (slug === "carousel" && (s.key === "edit" || s.key === "grid"))) continue;
      // SD1: Seedance's submit is never retried (docs/SEEDANCE25_HANDOFF.md §3 — a lost answer can still be a billed job)
      if (slug === "seedance" && s.key === "video") continue;
      expect(p, `${slug}.steps.${s.key}.retry`, s.retry, { on: "transient", times: 1 });
    }
  }
  // ── seedance (SD1, 2026-10-15 — docs/SEEDANCE25_PORT.md) ──
  seedanceLimitProblems(defs, p);

  // ── RAW (2026-10-07): the llm steps' requests = the old paths' own (the model, the sampling, the response format) ──
  const llmStep = (slug: BuiltinSlug, key: string, want: Record<string, unknown>) => {
    const s = stepOf(slug, key);
    if (!s) return;
    if (s.kind !== "llm") p.push(`${slug}.steps.${key} is a ${s.kind} step; the code makes this call itself (an llm step)`);
    for (const [k, v] of Object.entries(want)) expect(p, `${slug}.steps.${key}.with.${k}`, s.with[k], v);
  };
  const format = (name: string, schema: unknown) => ({ type: "json_schema", json_schema: { name, strict: true, schema } });
  // analyze.ts runWho: Gemini at 0.2 with reasoning on, the strict schema, the system prompt (V1: the only call — the
  // body sizes are inputs, no step may ask Gemini for them)
  llmStep("video", "analysis", {
    model: MODELS.wanAnalyze, system: ANALYZE_PROMPT, temperature: 0.2, reasoning: true, response_format: format("wan_replace_analysis", SCHEMA), usdOnRow: true,
  });
  const videoCalls = defs.video.steps.filter((s) => s.kind === "llm").map((s) => s.key);
  expect(p, "video's llm steps (one Gemini call)", videoCalls, ["analysis"]);
  // swapPrompt.ts writeSwapPrompt: the template's system prompt, 0.4, 8192 tokens, seed 0, no reasoning
  // AR1 (2026-10-24): the system is the message script's — the template's composed text (its `sheet`, verbatim) with
  // the slot list following the pictures that go (src/lib/swap/sheet.ts; the standard set = the same text)
  llmStep("image", "write", {
    model: MODELS.swapPrompt, system: "$steps.message.outputs.system", temperature: SWAP_PROMPT_TEMPERATURE,
    max_tokens: SWAP_PROMPT_MAX_TOKENS, seed: SWAP_PROMPT_SEED, reasoning: undefined, usdOnRow: true,
  });
  const imageMessage = stepOf("image", "message");
  if (imageMessage) expect(p, "image.steps.message.with.sheet", imageMessage.with.sheet, composeSystem(BFS_FULLBODY_TEMPLATE).system);
  // carousel/read.ts readPhoto: no system message, 0.4, no reasoning; the text and the format from the reading script
  llmStep("carousel", "read", { model: MODELS.carouselRead, system: undefined, temperature: READ_TEMPERATURE, reasoning: undefined, usdOnRow: true });
  // CB4: the grid's reading — the same reader, its own prompt and schema (the grid-reading script; checked below)
  llmStep("carousel", "gridRead", { model: MODELS.carouselRead, system: undefined, temperature: READ_TEMPERATURE, reasoning: undefined, usdOnRow: true });
  const gridAsk = stepOf("carousel", "gridReading");
  if (gridAsk && typeof gridAsk.with.code === "string") {
    const extras = [{ url: "https://storage.example/bust.png", label: SWAP_BUST_LABEL, assetId: "b" }];
    try {
      const out = runScriptCode(gridAsk.with.code, { photo: "https://storage.example/photo.jpg", face: "https://storage.example/face.png", extras });
      expect(p, "carousel.steps.gridReading → parts", out.parts, [{ text: GRID_READER }, { file: "https://storage.example/photo.jpg", kind: "image", image: { edge: READ_EDGE } }]);
      expect(p, "carousel.steps.gridReading → response_format", out.response_format, format(GRID_SCHEMA_NAME, GRID_SCHEMA));
      expect(p, "carousel.steps.gridReading → images", out.images, ["https://storage.example/photo.jpg", "https://storage.example/face.png", "https://storage.example/bust.png"]);
    } catch (e) {
      p.push(`carousel.steps.gridReading does not run: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  // the reading script on the default plan = readPhoto's request: mergedPrompt + the photo at 1536 + the strict schema
  const reading = stepOf("carousel", "reading");
  if (reading && typeof reading.with.code === "string") {
    const plan = readPlan(DEFAULT_PLAN)!;
    const styles = plan.styles.filter(isPoseStyle);
    const n = readCount(plan);
    try {
      const out = runScriptCode(reading.with.code, { plan: DEFAULT_PLAN, photo: "https://storage.example/photo.jpg" });
      expect(p, "carousel.steps.reading (the default plan) → text", out.text, mergedPrompt(styles, n));
      expect(p, "carousel.steps.reading (the default plan) → response_format", out.response_format, format(ANALYSIS_SCHEMA_NAME, analysisJsonSchema(styles, n)));
      expect(p, "carousel.steps.reading (the default plan) → parts", out.parts, [{ text: mergedPrompt(styles, n) }, { file: "https://storage.example/photo.jpg", kind: "image", image: { edge: READ_EDGE } }]);
    } catch (e) {
      p.push(`carousel.steps.reading does not run on the default plan: ${e instanceof Error ? e.message : String(e)}`);
    }
    // SC1: every style on (the scene styles too) = readPhoto's request
    const all = { styles: [...CAROUSEL_STYLES], perStyle: 2 };
    try {
      const out = runScriptCode(reading.with.code, { plan: all, photo: "https://storage.example/photo.jpg" });
      const st = all.styles.filter(isPoseStyle);
      expect(p, "carousel.steps.reading (every style) → text", out.text, mergedPrompt(st, 2));
      expect(p, "carousel.steps.reading (every style) → response_format", out.response_format, format(ANALYSIS_SCHEMA_NAME, analysisJsonSchema(st, 2)));
    } catch (e) {
      p.push(`carousel.steps.reading does not run on every style: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  // the scripts: each step's code is a script of the bundle, and every text / number it carries = the code's
  for (const [key, [slug, stepKey]] of Object.entries(SCRIPT_STEPS) as [ScriptKey, readonly [BuiltinSlug, string]][]) {
    const s = stepOf(slug, stepKey);
    if (!s) continue;
    if (s.kind !== "script" || typeof s.with.code !== "string") p.push(`${slug}.steps.${stepKey} is not a script step with its code`);
    if (s.with.code !== SCRIPTS[key]) p.push(`${slug}.steps.${stepKey}.with.code is not scripts.generated.ts' "${key}"`);
  }
  for (const { key, name, want } of SCRIPT_CONSTANTS) {
    const [slug, stepKey] = SCRIPT_STEPS[key];
    const code = defs[slug].steps.find((s) => s.key === stepKey)?.with.code;
    if (typeof code !== "string") continue;
    const got = scriptConstant(code, name);
    if (got === undefined) p.push(`${slug}.steps.${stepKey}'s code has no constant ${name} (scripts/${key}.js)`);
    else if (!same(got, want)) p.push(`${slug}.steps.${stepKey}'s ${name} (scripts/${key}.js) differs from the code's — ${JSON.stringify(got).slice(0, 80)}… vs ${JSON.stringify(want).slice(0, 80)}…`);
  }
  // never a host's name
  for (const slug of BUILTIN_SLUGS) {
    const d = defs[slug];
    for (const [where, text] of [["name", d.name], ["description", d.description ?? ""], ...d.steps.map((s) => [`steps.${s.key}.title`, s.title ?? ""])]) {
      if (HOST_RE.test(text)) p.push(`${slug}.${where} names a host: ${JSON.stringify(text)}`);
    }
  }
  return p;
}

/** Throws with every mismatch when a number in a built-in differs from the code's (the builtins golden runs it). */
export function assertBuiltinLimits(): void {
  const p = builtinLimitProblems();
  if (p.length) throw new Error(`The built-ins' limits differ from the code's — ${p.join("; ")}`);
}

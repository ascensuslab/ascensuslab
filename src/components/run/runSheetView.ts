// The Run sheet — its PURE parts (2026-10-07, slice U2; the designer's handoff design/handoff-workflows-2026-10-07/CHANGES.md
// "Run sheet (new)", the look Feed.dc.html states "Run sheet" · "Run sheet · blocked" · "Run sheet · 12
// clips" · "Save as preset", phone 2b). No React, no network: the Run popover, the run fields and the golden
// (scripts/run-sheet-ui-golden.mts) read these. What lives here:
//   the form — componentOf (an InputSpec → the component that draws it, by type then widget: the spec's list), isAdvanced
//     (the "Advanced N" fold), fieldSpecOf (an input as the Models form's FieldSpec, for FieldRow), cleanLabel / noteCorner
//     ("Notes · read by Gemini" → "Notes" + the corner words), formValuesOf / engineValues (the form's values ↔ the
//     engine's run values), isEmptyValue, settingsRows (consecutive compact inputs share one row), phoneFold;
//   the LLM switch (RAW, 2026-10-07 — Daniel: "I want raw understanding"; the old switch's name is gone; S4b): a
//     boolean input drawn with the `enhance` widget gates LLM steps through their `when` (isGatedLlmStep); its card is titled by the
//     input's OWN label + the model ("Analyze the clip with Gemini · Gemini 3.8 Flash"), the note's money part as its
//     cost, the note's words (else the description, else switchExplainer) under it — switchCard;
//   the header — stepChips ("Gemini 3.8 Flash × 2 → Wan 3.0": every step that calls a model by the MODEL'S name,
//     consecutive LLM steps on one model folded, never an id; a free step is not shown — FR, 2026-10-07, Daniel: "if it's
//     free just don't display");
//   the run column — blockedReasons (in the design's order: Add the clip · Pick a character · Fill in <labels> · the upload ·
//     No key saved · add one in Settings › Keys), costView (the route's dry-run estimate → "≈ $0.86", "480p · 14 s × $0.0612 / s
//     · your key", "+ Gemini 3.8 Flash ≈ $0.01 · app"; a list: "12 clips · 480p · auto length · your key"), runLabel,
//     startedToast;
//   the list staging — scopeLine ("every clip" · "for 3 selected clips" · "every clip · 1 clip has its own"), MIXED words,
//     selectionLine ("3 selected · Remove 3 · esc clears"), listSummary ("12 clips · 2:26 total");
//   Save as preset — presetDraft (what a preset keeps: the run's own media is left out — the designer's "the clip … stays
//     empty") and presetSaveWords ("values saved: 10 of 14 · the clip, … stay empty" + "Shows under Presets … “10 of 14
//     saved”.").
// The provider is never named; a model is named by its own name (a model / GPU step's title, an LLM step's catalog name),
// never by its id.

import type { FieldSpec } from "@/lib/models/types";
import type { InputSpec, StepSpec } from "@/lib/workflows/types";
import type { ProviderKeyStates } from "@/lib/providerKeys";
import { PROVIDERS, providersOfRun, type ProviderId } from "@/lib/providers";
import { inputsOf, unitWord, valuesFrom, type FieldValue } from "@/components/models/modelsView";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

// ── the copy (CHANGES.md "Run sheet (new)", Feed.dc.html) ────────────────────────────────────────────────────────
export const RS_WORDS = {
  pickCharacter: "Pick a character",
  uploading: "Uploading · Run once it’s up",
  noKey: "No key saved · add one in Settings › Keys",
  /** PK1: another provider's key missing — "No OpenRouter key saved · add one in Settings › Keys" (ST1: Settings, was Costs) */
  noProviderKey: (p: ProviderId) => `No ${PROVIDERS[p].name} key saved · add one in Settings › Keys`,
  presetLead: "Preset ·",
  presetNone: "none",
  openInEditor: "Open in editor",
  savePreset: "Save as preset",
  run: "Run",
  keys: "⌘⏎",
  optional: "optional",
  required: "required",
  readByGemini: "read by Gemini",
  keepBackground: "Keep the clip’s background",
  miscHint: "Mention it in your notes to use it",
  mixed: "Mixed",
  pickToSetAll: "pick to set all",
  escClears: "esc clears",
  phoneSeveral: "Several clips at once is on the desktop.",
  dropClip: "Drop a clip",
  orClick: "or click",
  trim: "Trim",
  replace: "Replace",
  moreClips: "+ more clips",
  addClips: "Add clips",
  advanced: "Advanced",
  /** the LLM switch's words when its input has neither a note nor a description */
  switchExplainer: "One Gemini call when you run: who is replaced, who stays, the facts to respect, your changes.",
  /** what the app's cost line calls the LLM part when the steps use several models (else the model's own name) */
  llm: "LLM",
  peopleDesc: "one to three people, each with an outfit",
  backgroundDesc: "empty = keep the clip’s",
  listHint: "Each clip runs on its own. Click, ⌘ or ⇧ to select; the fields below then apply to the selection.",
  presetTitle: "Save as preset",
  presetName: "Name",
  presetFoot: (saved: number, total: number) => `Shows under Presets in Workflows and in Run…, as “${saved} of ${total} saved”.`,
  cancel: "Cancel",
  save: "Save",
  open: "Open",
} as const;

/** the most options a seg holds; more → a dropdown (the Models form's rule) */
export const SEG_MAX = 5;
/** a list of clips holds at most this many (Bulk's 50 — the add tile's "12 / 50") */
export const LIST_MAX = 50;

/** money as the engine words it (estimate.ts fmtUsd): $0.86 · $0.074 · $0.01 · $0 */
export const fmtCost = (n: number): string =>
  !Number.isFinite(n) ? "$—" : n === 0 ? "$0" : n >= 0.1 ? `$${n.toFixed(2)}` : `$${Number(n.toPrecision(2))}`;

/** "0:14" · "2:26" */
export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.round(Number.isFinite(sec) ? sec : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "a, b, c and d" */
export function joinAnd(xs: readonly string[]): string {
  if (xs.length < 2) return xs.join("");
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

// ── the form: which component draws an input ─────────────────────────────────────────────────────────────────────
export type RunComponent =
  /** a video → the 104×184 drop card (the poster, ▶ length, ✕, Trim · Replace · + more clips) */
  | "clip"
  /** a list of videos → Bulk's ClipGrid inside the form */
  | "clips"
  /** one picture (a photo, a canvas) → the same drop card with the still */
  | "photo"
  /** a character list → PersonCard + the role versions + the Outfit slot + "+ person 1/3" */
  | "people"
  /** one character → PersonCard (+ the role versions when the workflow has a versions input) */
  | "character"
  /** the picked versions of the character's roles (json `refs`, asset `face`) — drawn inside the character's card */
  | "versions"
  /** an outfit → the WardrobeRow slot (outfit) */
  | "outfit"
  /** a background → the WardrobeRow slot ("Keep the clip’s background · + pick") */
  | "background"
  /** a list of pictures with labels (widget misc) → PropsGrid */
  | "misc"
  /** the notes → a textarea with the count and "read by Gemini" in the corner */
  | "notes"
  /** text → a textarea (FieldRow) */
  | "text"
  /** a switch drawn with the `enhance` widget (the Video's analyze) → the LLM switch card, titled by its own label */
  | "enhance"
  /** a checkbox switch → .st-check */
  | "check"
  /** any other switch → .st-toggle (FieldRow) */
  | "toggle"
  /** a length with "auto" → "Auto · 0:14" | "Custom" */
  | "length"
  /** a choice of ≤ 5 → .st-seg (FieldRow) */
  | "seg"
  /** a choice of more → a dropdown (FieldRow) */
  | "dropdown"
  /** a carousel's slide plan → SlidePlan */
  | "plan"
  /** anything else → FieldRow from the Models form */
  | "field";

const LIST_FILE_ITEMS = ["image", "video", "audio", "file"];

/** the numbers a cells number takes when it has no options: min…max when that is ≤ SEG_MAX values (Batch 1–3) */
function rangeOptions(input: Pick<InputSpec, "min" | "max" | "step">): number[] | null {
  if (input.min === undefined || input.max === undefined) return null;
  const step = input.step ?? 1;
  if (!(step > 0) || !Number.isInteger(input.min) || !Number.isInteger(step)) return null;
  const n = Math.floor((input.max - input.min) / step) + 1;
  if (n < 2 || n > SEG_MAX) return null;
  return Array.from({ length: n }, (_, i) => input.min! + i * step);
}

/** The component that draws an input (CHANGES.md "Inputs in declared order, drawn by type"): the type decides, the
 *  widget refines (a list by its item type). */
export function componentOf(input: Pick<InputSpec, "type" | "widget" | "item" | "options" | "min" | "max" | "step">): RunComponent {
  const w = input.widget;
  if (w === "refs" || w === "face") return "versions";
  switch (input.type) {
    case "video":
      return "clip";
    case "image":
      return "photo";
    case "character":
      return "character";
    case "outfit":
      return "outfit";
    case "background":
      return "background";
    case "list":
      if (input.item === "character") return "people";
      if (input.item === "video") return "clips";
      if (input.item === "image" && w === "misc") return "misc";
      return "field";
    case "text":
      return w === "notes" ? "notes" : "text";
    case "boolean":
      return w === "enhance" ? "enhance" : w === "checkbox" ? "check" : "toggle";
    case "select": {
      const n = input.options?.length ?? 0;
      if (w === "seconds" && (input.options ?? []).includes("auto")) return "length";
      return n <= SEG_MAX ? "seg" : "dropdown";
    }
    case "number": {
      if (input.options?.length) return input.options.length <= SEG_MAX ? "seg" : "dropdown";
      if (w === "cells" && rangeOptions(input)) return "seg";
      return "field";
    }
    case "json":
      return w === "plan" ? "plan" : "field";
    default:
      if (w === "outfit") return "outfit";
      if (w === "background") return "background";
      return "field";
  }
}

/** the components FieldRow draws (their values are the Models form's FieldValues, converted at the run) */
export const FIELDROW_COMPONENTS: readonly RunComponent[] = ["text", "toggle", "seg", "dropdown", "field"];
export const isFieldRow = (c: RunComponent): boolean => FIELDROW_COMPONENTS.includes(c);
/** the compact settings that share one wrapping row (Resolution · Length · Ratio · Sound) */
export const COMPACT_COMPONENTS: readonly RunComponent[] = ["seg", "dropdown", "length", "toggle"];

/** folded under "Advanced N": the inputs marked advanced, and the three the Video bar kept in its sheet (the extra
 *  instruction, the seed, the hand-edited prompt — the designer's "Advanced 3 · Extra instruction · Seed · Prompt") */
export const ADVANCED_WIDGETS: readonly string[] = ["extra", "seed", "prompt"];
export const isAdvanced = (input: Pick<InputSpec, "advanced" | "widget">): boolean =>
  input.advanced === true || (!!input.widget && ADVANCED_WIDGETS.includes(input.widget));

/** "Notes · read by Gemini" → "Notes" (the corner says the rest — any "· read by …" tail, an older copy's words
 *  included); no label → the key in words */
const READ_BY_RE = /\s*·\s*read by\b[^·]*$/i;
export function cleanLabel(input: Pick<InputSpec, "key" | "label">): string {
  const l = (input.label ?? "").replace(READ_BY_RE, "").trim();
  if (l) return l;
  const words = input.key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
/** the notes' corner words ("read by Gemini") when its label says them, or the workflow has a switched LLM step */
export const noteCorner = (input: Pick<InputSpec, "label">, hasGatedLlm: boolean): string | null =>
  READ_BY_RE.test(input.label ?? "") || hasGatedLlm ? RS_WORDS.readByGemini : null;

/** An input as the Models form's FieldSpec (FieldRow draws it): the type → the control kind. */
export function fieldSpecOf(input: InputSpec): FieldSpec {
  const base = {
    name: input.key,
    label: cleanLabel(input),
    // the input's own words (a note says what empty means: "empty = the template's 1.4 MP")
    description: input.description ?? input.note ?? "",
    required: input.required === true,
    ...(input.default !== undefined ? { default: input.default } : {}),
  };
  const num = (k: "min" | "max" | "step") => (input[k] !== undefined ? { [k]: input[k] } : {});
  switch (input.type) {
    case "text": {
      const long = ["notes", "extra", "prompt", "textarea"].includes(input.widget ?? "") || (input.maxLength ?? 0) > 200;
      return { ...base, kind: long ? "textarea" : "text", ...(input.maxLength ? { maxLength: input.maxLength } : {}) };
    }
    case "number": {
      const opts = input.options?.length ? input.options : (input.widget === "cells" ? rangeOptions(input) : null);
      if (opts) return { ...base, kind: "select", options: opts.map((o) => ({ value: o, label: String(o) })) };
      // a slider needs a value to stand on: without a default it is a number field (empty = the workflow's own)
      if (input.widget === "slider" && input.min !== undefined && input.max !== undefined && typeof input.default === "number") {
        return { ...base, kind: "slider", ...num("min"), ...num("max"), ...num("step") };
      }
      const integer = input.widget === "seed" || input.step === undefined || Number.isInteger(input.step);
      return { ...base, kind: integer ? "integer" : "number", ...num("min"), ...num("max"), ...num("step") };
    }
    case "boolean":
      return { ...base, kind: "boolean" };
    case "select":
      return { ...base, kind: "select", options: (input.options ?? []).map((o) => ({ value: o, label: o === "auto" ? "Auto" : String(o) })) };
    case "image":
      return { ...base, kind: "upload", accept: "image" };
    case "video":
      return { ...base, kind: "upload", accept: "video" };
    case "audio":
      return { ...base, kind: "upload", accept: "audio" };
    case "file":
      return { ...base, kind: "upload", accept: "any" };
    case "list": {
      const item = input.item ?? "json";
      const counts = { ...(input.minItems !== undefined ? { minItems: input.minItems } : {}), ...(input.maxItems !== undefined ? { maxItems: input.maxItems } : {}) };
      if (LIST_FILE_ITEMS.includes(item)) {
        return { ...base, kind: "uploads", accept: item === "file" ? "any" : (item as "image" | "video" | "audio"), ...counts };
      }
      return { ...base, kind: "json", ...counts, ...(counts.minItems === undefined && counts.maxItems === undefined ? { maxItems: 100 } : {}) };
    }
    case "json":
    case "trending":
      return { ...base, kind: "json" };
    default:
      // an id (a character / outfit / background / asset drawn on its own) as one line of text
      return { ...base, kind: "text" };
  }
}

/** no value: undefined / null / "" / [] */
export const isEmptyValue = (v: unknown): boolean =>
  v === undefined || v === null || (typeof v === "string" && v.trim() === "") || (Array.isArray(v) && v.length === 0);

/** The form's starting values from run values (engine shape: the request's values over a preset's over the defaults):
 *  a FieldRow input holds its FieldValue, every other input the engine value as is (a clone). */
export function formValuesOf(inputs: readonly InputSpec[], engine: Obj | null | undefined): Obj {
  const out: Obj = {};
  for (const input of inputs) {
    const c = componentOf(input);
    const given = engine && input.key in engine ? engine[input.key] : undefined;
    const v = given !== undefined ? given : input.default;
    if (isFieldRow(c)) {
      const spec = fieldSpecOf(input);
      out[input.key] = valuesFrom([spec], v !== undefined && v !== null ? { [input.key]: v } : null)[input.key] ?? null;
    } else out[input.key] = v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  }
  return out;
}

/** The form's values → the run's values (engine shape): a FieldRow input through the Models form's inputsOf (a number
 *  from its text, a JSON text parsed; an unreadable one left out and named in `bad`), the others as they are; empty
 *  values are left out (the engine then takes the default, or says "required"). */
export function engineValues(inputs: readonly InputSpec[], form: Obj): { values: Obj; bad: Record<string, string> } {
  const values: Obj = {};
  const bad: Record<string, string> = {};
  for (const input of inputs) {
    const v = form[input.key];
    if (isFieldRow(componentOf(input))) {
      const r = inputsOf([fieldSpecOf(input)], { [input.key]: (v ?? null) as FieldValue });
      if (input.key in r.inputs) values[input.key] = r.inputs[input.key];
      if (r.bad[input.key]) bad[input.key] = r.bad[input.key];
      continue;
    }
    if (isEmptyValue(v)) continue;
    values[input.key] = v;
  }
  return { values, bad };
}

/** Inputs in declared order, grouped for the form: consecutive compact inputs (seg / dropdown / length / toggle) share
 *  one wrapping row (the prototype's Resolution · Length · Ratio · Sound), the Background + Misc pair shares one row;
 *  everything else is a row of its own. Advanced inputs are left out (the fold draws them). */
export function formRows<T extends Pick<InputSpec, "key" | "type" | "widget" | "item" | "options" | "min" | "max" | "step" | "advanced">>(
  inputs: readonly T[],
): T[][] {
  const rows: T[][] = [];
  let prev: "compact" | "pair" | null = null;
  for (const input of inputs) {
    if (isAdvanced(input)) continue;
    const c = componentOf(input);
    if (c === "versions") continue; // drawn inside the character's card
    const kind = COMPACT_COMPONENTS.includes(c) ? "compact" : c === "background" || c === "misc" ? "pair" : null;
    if (kind && kind === prev) rows[rows.length - 1].push(input);
    else rows.push([input]);
    prev = kind;
  }
  return rows;
}

// ── the header: the steps in product words ───────────────────────────────────────────────────────────────────────
export type StepLike = Pick<StepSpec, "key" | "kind"> & Partial<Pick<StepSpec, "title" | "when" | "map">> & { with?: Obj };
/** the steps that only shape data (no model, no money) — a script too (RAW, 2026-10-07) */
export const FREE_KINDS: readonly string[] = ["measure", "template", "character", "script"];
const TITLE_PREFIX: Record<string, RegExp> = { llm: /^LLM\s*·\s*/i, model: /^Model\s*·\s*/i, gpu: /^GPU\s*·\s*/i, workflow: /^Workflow\s*·\s*/i };
const KIND_WORD: Record<string, string> = { llm: "LLM", model: "Model", gpu: "GPU", workflow: "Workflow" };
/** an LLM's own name by its catalog id (null = the node's default model); the sheet passes llmCatalog's, loaded on demand */
export type LlmNameOf = (id: string | null) => string | null;

const ACRONYMS: Readonly<Record<string, string>> = { gpt: "GPT", vl: "VL", ai: "AI" };
/** "google/gemini-3.8-flash" → "Gemini 3.8 Flash": an LLM's name from its id while the catalog is not read (studioJobs'
 *  rule — the catalog's own name wins once it is) */
export function llmIdName(id: string): string {
  const last = id.split("/").pop() ?? "";
  return last
    .split(/[-_]+/)
    .filter(Boolean)
    .map((t) => ACRONYMS[t.toLowerCase()] ?? (/^\d/.test(t) ? t : t[0].toUpperCase() + t.slice(1)))
    .join(" ");
}

/** the input a switch-gated LLM step reads in its `when` (a boolean input drawn with the `enhance` widget), else null */
export function gateOf<T extends Pick<InputSpec, "key" | "widget"> & { type?: string }>(step: StepLike, inputs: readonly T[]): T | null {
  if (step.kind !== "llm") return null;
  const m = typeof step.when === "string" ? /^\$inputs\.([A-Za-z_][\w-]*)$/.exec(step.when) : null;
  return (m && inputs.find((i) => i.key === m[1] && i.widget === "enhance" && (i.type === undefined || i.type === "boolean"))) || null;
}
/** an LLM step switched on and off by the run's switch (its `when` reads an `enhance`-widget boolean) */
export const isGatedLlmStep = (step: StepLike, inputs: readonly (Pick<InputSpec, "key" | "widget"> & { type?: string })[]): boolean =>
  gateOf(step, inputs) !== null;

/** a step's model in words (a model id is never shown): a model / GPU step its title without the kind ("Wan 3.0",
 *  "Model · Wan 3.0" → "Wan 3.0"); an LLM step its MODEL — the catalog's name for `with.model` (`llmName`), an old
 *  title's "LLM · <name>", the name read off the id, else "LLM" (its own title, "Who is who", names the step, not the
 *  model); no title → the kind's word */
export function stepModelName(step: StepLike, llmName?: LlmNameOf): string {
  const t = (step.title ?? "").trim();
  if (step.kind === "llm") {
    const raw = isObj(step.with) ? step.with.model : undefined;
    const id = typeof raw === "string" && raw.trim() && !raw.trim().startsWith("$") ? raw.trim() : null;
    if (typeof raw === "string" && raw.trim().startsWith("$")) return KIND_WORD.llm;
    const known = llmName?.(id);
    if (known) return known;
    if (TITLE_PREFIX.llm.test(t)) return t.replace(TITLE_PREFIX.llm, "").trim() || KIND_WORD.llm;
    return id ? llmIdName(id) || KIND_WORD.llm : KIND_WORD.llm;
  }
  const re = TITLE_PREFIX[step.kind];
  const name = t ? (re ? t.replace(re, "") : t).trim() : "";
  return name || KIND_WORD[step.kind] || step.kind;
}

/** The step chips (CHANGES.md "Header 52"): every step that calls a model, in order, by the model's name ("Wan 3.0"; a
 *  fan-out "Nano Banana 2 × n"; consecutive LLM steps on one model folded "Gemini 3.8 Flash × 2" — the free steps
 *  between them do not part them). The free steps are not shown (FR, 2026-10-07): `free` counts them, nothing prints it.
 *  `appName`: what the app's cost line calls the LLM part — the model's name when every LLM step uses the same one, else
 *  "LLM". */
export function stepChips(steps: readonly StepLike[], llmName?: LlmNameOf): {
  chips: string[];
  free: number;
  line: string;
  appName: string;
} {
  const shown: { name: string; n: number; llm: boolean; many: boolean }[] = [];
  const llmNames = new Set<string>();
  let free = 0;
  for (const s of steps) {
    if (FREE_KINDS.includes(s.kind)) {
      free++;
      continue;
    }
    const name = stepModelName(s, llmName);
    const llm = s.kind === "llm";
    const many = !!s.map;
    if (llm) llmNames.add(name);
    const last = shown[shown.length - 1];
    if (llm && last && last.llm && last.name === name && last.many === many) {
      last.n++;
      continue;
    }
    shown.push({ name, n: 1, llm, many });
  }
  const chips = shown.map((c) => `${c.name}${c.n > 1 ? ` × ${c.n}` : ""}${c.many ? " × n" : ""}`);
  const appName = llmNames.size === 1 ? [...llmNames][0] : RS_WORDS.llm;
  return { chips, free, line: chips.join(" → "), appName };
}

/** The LLM switch's card (S4b — the old analysis card, now titled by its own input): the input's label ("Analyze
 *  the clip with Gemini"), the first switched LLM step's model ("Gemini 3.8 Flash" — after a "·", desktop only), the
 *  note's money part as the cost ("≈ $0.01 · app"), and under the title the input's description, else the note's words
 *  ("One Gemini call"), else switchExplainer. */
export function switchCard(
  input: Pick<InputSpec, "key" | "label" | "note" | "description" | "widget"> & { type?: string },
  steps: readonly StepLike[],
  llmName?: LlmNameOf,
): { title: string; model: string | null; cost: string | null; explainer: string } {
  const step = steps.find((s) => gateOf(s, [input]) !== null);
  const note = (input.note ?? "").trim();
  const money = /(?:≈\s*)?\$\s*[\d.,]+.*$/.exec(note);
  const words = (money ? note.slice(0, money.index) : note).replace(/[\s·]+$/, "").trim();
  const explainer = input.description?.trim() || (words ? words.charAt(0).toUpperCase() + words.slice(1) : "") || RS_WORDS.switchExplainer;
  return { title: cleanLabel(input), model: step ? stepModelName(step, llmName) : null, cost: money ? money[0].trim() : null, explainer };
}

/** a workflow whose steps can spend on the user's key (a model step, or a sub-workflow that may hold one) */
export const needsKey = (steps: readonly Pick<StepSpec, "kind">[]): boolean => steps.some((s) => s.kind === "model" || s.kind === "workflow");

/** PK1 (2026-10-30): the providers these steps will bill (providersOfRun — the steps that surely run, given the values)
 *  that have no usable key in `states` (no active key; a RunPod key with no endpoint). The Atlas key is gated by
 *  needsKey / keySaved as before — this answers it too, the callers pass on the others. A sub-workflow's own steps are
 *  not known here: the run route's 428 says it. */
export function missingKeysOf(
  steps: readonly Pick<StepSpec, "kind" | "when">[],
  states: ProviderKeyStates | null | undefined,
  values: Record<string, unknown> = {},
): ProviderId[] {
  if (!states) return [];
  return providersOfRun(steps, values).filter((p) => {
    const active = states[p].keys.find((k) => k.active);
    if (!active) return true;
    return PROVIDERS[p].needsEndpoint && !Object.keys(active.extra?.endpoints ?? {}).length;
  });
}

// ── the run column ───────────────────────────────────────────────────────────────────────────────────────────────
/** "Add the clip" · "Add the photo" — the noun is the input's label */
export const addWord = (input: Pick<InputSpec, "key" | "label">): string => `Add the ${cleanLabel(input).toLowerCase()}`;

/** Why Run cannot go, in the design's order (CHANGES.md "Blocked"): Add the clip (a required clip / photo) · Pick a
 *  character (a required character or people) · Fill in <labels> (the other required inputs, by label, in the form's
 *  order) · then the two this build adds (a clip to trim, an upload still going) · No key saved · add one in Settings ›
 *  Keys · then the route's own words (the dry run's refusal). [] = Run goes. `listKey` = the input a staged list fills
 *  (its value comes from the items). */
export function blockedReasons(s: {
  inputs: readonly InputSpec[];
  values: Obj;
  listKey?: string | null;
  items?: number;
  tooLong?: string | null;
  uploading?: boolean;
  needsKey: boolean;
  /** false = no active key; null = unknown (not blocked on it) */
  keySaved: boolean | null;
  /** PK1: the other providers' missing keys (missingKeysOf — the Atlas one is needsKey / keySaved's) */
  missingKeys?: readonly ProviderId[];
  route?: readonly string[];
}): string[] {
  const out: string[] = [];
  const media: string[] = [];
  const people: string[] = [];
  const fill: string[] = [];
  for (const input of s.inputs) {
    if (input.required !== true) continue;
    if (s.listKey && input.key === s.listKey && (s.items ?? 0) > 0) continue;
    if (!isEmptyValue(s.values[input.key])) continue;
    const c = componentOf(input);
    if (c === "clip" || c === "clips" || c === "photo") media.push(addWord(input));
    else if (c === "people" || c === "character") people.push(RS_WORDS.pickCharacter);
    else fill.push(cleanLabel(input));
  }
  out.push(...new Set(media));
  if (people.length) out.push(RS_WORDS.pickCharacter);
  if (fill.length) out.push(`Fill in ${fill.join(", ")}`);
  if (s.tooLong) out.push(s.tooLong);
  if (s.uploading) out.push(RS_WORDS.uploading);
  if (s.needsKey && s.keySaved === false) out.push(RS_WORDS.noKey);
  for (const p of s.missingKeys ?? []) if (p !== "atlas") out.push(RS_WORDS.noProviderKey(p));
  for (const r of s.route ?? []) if (r && !out.includes(r)) out.push(r);
  return out;
}

/** a clip over the input's length: the words that ask for the trim ("Trim the clip to 14 s"); a length the trim cannot
 *  cut (over its 30 s) asks for a shorter clip ("Use a clip of up to 60 s") */
export const TRIM_MAX_SECONDS = 30;
export const tooLongWord = (input: Pick<InputSpec, "key" | "label" | "maxSeconds">): string =>
  (input.maxSeconds ?? 0) <= TRIM_MAX_SECONDS
    ? `Trim the ${cleanLabel(input).toLowerCase()} to ${input.maxSeconds} s`
    : `Use a ${cleanLabel(input).toLowerCase()} of up to ${input.maxSeconds} s`;

export type EstimateLike = {
  usd: number;
  llmUsd: number;
  paidUsd: number;
  estimated: boolean;
  items: number;
  steps: { key: string; kind: string; usd: number; paidBy: string; text: string }[];
};

/** a model step's estimate words ("480P · $0.0612 /s × 14 s ≈ $0.86 · your key", "… × 8" over a map) → its parts */
export function parseRateText(text: string): { tier: string; rate: string; unit: string; qty: string; times: number; quoted?: boolean } | null {
  // QP1 (2026-10-21): a quoted step — "720P · $0.126 /s × 14 s · quoted on your key $1.76" (≈ before the total when the
  // provider estimates it)
  const qm = /^(?:(.*?) · )?(\$[\d.,]+) ?(\/[^×≈·]+?)(?: × (.+?))? · quoted on your key (?:≈ )?\$[\d.,]+(?: × (\d+))?$/.exec(text.trim());
  if (qm) {
    const tierRaw = (qm[1] ?? "").trim();
    const tier = /[$:÷]/.test(tierRaw) ? "" : tierRaw.replace(/\b(\d{3,4})P\b/g, "$1p");
    return { tier, rate: qm[2], unit: qm[3].trim(), qty: (qm[4] ?? "").trim(), times: qm[5] ? Number(qm[5]) : 1, quoted: true };
  }
  const m = /^(?:(.*?) · )?(\$[\d.,]+) ?(\/[^×≈]+?)(?: × (.+?))? ≈ \$[\d.,]+(?: · your key)?(?: × (\d+))?$/.exec(text.trim());
  if (!m) return null;
  const tierRaw = (m[1] ?? "").trim();
  // a tier label that is a formula (a price page's note) says nothing to a person
  const tier = /[$:÷]/.test(tierRaw) ? "" : tierRaw.replace(/\b(\d{3,4})P\b/g, "$1p");
  return { tier, rate: m[2], unit: m[3].trim(), qty: (m[4] ?? "").trim(), times: m[5] ? Number(m[5]) : 1 };
}

/** "1 image" × 8 → "8 images"; "14 s" × 3 → "3 × 14 s" */
function timesQty(qty: string, times: number): string {
  if (times <= 1 || !qty) return qty;
  const one = /^1 ([a-z]+)$/i.exec(qty);
  return one ? `${times} ${one[1]}s` : `${times} × ${qty}`;
}

/** The run column's cost (CHANGES.md "Run column"): the big figure (what the key pays, else the whole), the note (the
 *  key step's tier · quantity × rate · your key — a list: "12 clips · 480p · auto length · your key"), and the app's
 *  line ("+ Gemini 3.8 Flash ≈ $0.01 · app" — `appName` from stepChips) — PK1 (2026-10-30): the LLM steps are on the
 *  user's key too (estimate.ts puts them in paidUsd, llmUsd 0), so the app line only shows for an older estimate.
 *  No estimate yet: "—". */
export function costView(
  e: EstimateLike | null | undefined,
  opts: { items?: number; noun?: string; length?: string | null; appName?: string } = {},
): { big: string; note: string; app: string | null } {
  if (!e) return { big: "—", note: "", app: null };
  const approx = e.estimated ? "≈ " : "";
  const main = e.paidUsd > 0 ? e.paidUsd : e.usd;
  if (!(e.usd > 0)) return { big: "$0", note: "nothing is charged", app: null };
  const big = `${approx}${fmtCost(main)}`;
  const keyStep = [...e.steps].filter((s) => s.paidBy === "key" && s.usd > 0).sort((a, b) => b.usd - a.usd)[0];
  const parsed = keyStep ? parseRateText(keyStep.text) : null;
  const n = opts.items ?? 0;
  let note: string;
  if (n > 1) {
    note = [`${n} ${opts.noun ?? "clips"}`, parsed?.tier || null, opts.length || null, e.paidUsd > 0 ? (parsed?.quoted ? "quoted on your key" : "your key") : "app"].filter(Boolean).join(" · ");
  } else if (keyStep) {
    note = parsed
      ? [parsed.tier || null, `${parsed.qty ? `${timesQty(parsed.qty, parsed.times)} × ` : ""}${parsed.rate} ${unitWord(parsed.unit)}`, parsed.quoted ? "quoted on your key" : "your key"].filter(Boolean).join(" · ")
      : `${keyStep.text.replace(/\s*≈\s*\$[\d.,]+/, "").replace(/\s*·\s*your key$/, "")} · your key`;
  } else {
    const top = [...e.steps].filter((s) => s.usd > 0).sort((a, b) => b.usd - a.usd)[0];
    note = top ? top.text : "";
  }
  const app = e.paidUsd > 0 && e.llmUsd > 0 ? `+ ${opts.appName ?? RS_WORDS.llm} ≈ ${fmtCost(e.llmUsd)} · app` : null;
  return { big, note, app };
}

/** the phone's pinned line under the cost (2b): "your key · + ≈ $0.01 · app" (the app's part without its name) */
export function phoneCostLine(c: { note: string; app: string | null }, paidByKey: boolean): string {
  const app = c.app ? c.app.replace(/^\+ .*? ≈/, "+ ≈") : null;
  return [paidByKey ? "your key" : c.note, app].filter(Boolean).join(" · ");
}

/** a length value in the list's note: "auto" → "auto length", 5 → "5 s" */
export const lengthWord = (v: unknown): string | null =>
  v === "auto" ? "auto length" : typeof v === "number" && Number.isFinite(v) ? `${v} s` : null;

/** "Run" · "Run 12 clips" */
export const runLabel = (n: number, noun = "clips"): string => (n > 1 ? `Run ${n} ${noun}` : RS_WORDS.run);
/** the toast after Run: "Run 7af6 started · 12 clips" */
export const startedToast = (runId: string, n: number, noun = "clips"): string =>
  `Run ${runId.replace(/-/g, "").slice(0, 4)} started${n > 1 ? ` · ${n} ${noun}` : ""}`;

// ── the list staging (a list input: several clips, or items sent from a selection) ─────────────────────────────
/** a field's scope line in a list (Bulk's): "every clip" · "for 3 selected clips" · "every clip · 1 clip has its own" */
export function scopeLine(s: { selected: number; own: number; noun?: string }): string {
  const noun = s.noun ?? "clip";
  if (s.selected > 0) return `for ${s.selected} selected ${noun}${s.selected === 1 ? "" : "s"}`;
  if (s.own > 0) return `every ${noun} · ${s.own} ${noun}${s.own === 1 ? " has its own" : "s have their own"}`;
  return `every ${noun}`;
}
/** the selection's line: "3 selected" · "Remove 3" · "esc clears" */
export const selectionLine = (n: number): { count: string; remove: string; esc: string } => ({
  count: `${n} selected`,
  remove: `Remove ${n}`,
  esc: RS_WORDS.escClears,
});
/** "12 clips · 2:26 total" (and its parts: the count, the rest) */
export function listSummary(seconds: readonly number[], noun = "clip"): { n: number; rest: string; line: string } {
  const n = seconds.length;
  const total = seconds.reduce((a, b) => a + (Number.isFinite(b) && b > 0 ? b : 0), 0);
  const rest = `${noun}${n === 1 ? "" : "s"} · ${fmtClock(total)} total`;
  return { n, rest, line: `${n} ${rest}` };
}
/** the add tile's count: "12 / 50" */
export const addCount = (n: number, max = LIST_MAX): string => `${n} / ${max}`;

/** One field's value across a list: the selected items' own value (or the shared one) — all the same → it; different →
 *  MIXED. No selection → the shared value. */
export const MIXED = Symbol("mixed");
export function scopedValue(
  shared: unknown,
  own: readonly (Obj | undefined)[],
  key: string,
): unknown | typeof MIXED {
  if (!own.length) return shared;
  const vals = own.map((o) => (o && key in o ? o[key] : shared));
  const first = JSON.stringify(vals[0] ?? null);
  return vals.every((v) => JSON.stringify(v ?? null) === first) ? vals[0] : MIXED;
}

// ── the phone: the main inputs, then one fold ────────────────────────────────────────────────────────────────────
/** The phone's form (2b): the media, the people, the notes, the LLM switch and the first setting stay open; the other
 *  settings fold under one line named after them + "Advanced N" (the rest): "Length · Ratio · Sound · Advanced 6". */
export function phoneFold<T extends Pick<InputSpec, "key" | "label" | "type" | "widget" | "item" | "options" | "min" | "max" | "step" | "advanced">>(
  inputs: readonly T[],
): { main: T[]; named: T[]; rest: T[]; label: string } {
  const main: T[] = [];
  const named: T[] = [];
  const rest: T[] = [];
  let firstSetting = false;
  for (const input of inputs) {
    const c = componentOf(input);
    if (c === "versions") continue;
    if (!isAdvanced(input) && ["clip", "clips", "photo", "people", "character", "notes", "enhance", "plan"].includes(c)) main.push(input);
    else if (!isAdvanced(input) && COMPACT_COMPONENTS.includes(c)) {
      if (!firstSetting) {
        firstSetting = true;
        main.push(input);
      } else named.push(input);
    } else rest.push(input);
  }
  const label = [...named.map((i) => cleanLabel(i)), ...(rest.length ? [`${RS_WORDS.advanced} ${rest.length}`] : [])].join(" · ");
  return { main, named, rest, label };
}

// ── Save as preset ───────────────────────────────────────────────────────────────────────────────────────────────
/** Save as preset goes whenever ANY value is filled (Fable, 2026-10-07: "presets are partial by design — Save as preset
 *  is enabled whenever at least one value is set; only Run is blocked by the missing-required reasons"): an input
 *  holding a non-empty value that is not its default. Dimmed only when nothing at all is filled (the defaults alone). */
export function presetSavable(inputs: readonly InputSpec[], values: Obj): boolean {
  return inputs.some((i) => {
    const v = values[i.key];
    if (isEmptyValue(v)) return false;
    return i.default === undefined || JSON.stringify(v) !== JSON.stringify(i.default);
  });
}

/** what a preset keeps of the run's values: everything set, except the run's own media (the clip, the photo — they
 *  change every run: the designer's "the clip … stays empty") */
export function presetDraft(inputs: readonly InputSpec[], values: Obj): Obj {
  const out: Obj = {};
  for (const input of inputs) {
    const c = componentOf(input);
    if (c === "clip" || c === "clips" || c === "photo") continue;
    const v = values[input.key];
    if (!isEmptyValue(v)) out[input.key] = v;
  }
  return out;
}

/** an input in the preset dialog's sentence: "the clip", "the extra instruction", "the hand-edited prompt" */
export const theLabel = (input: Pick<InputSpec, "key" | "label" | "widget">): string =>
  input.widget === "prompt" ? "the hand-edited prompt" : `the ${cleanLabel(input).toLowerCase()}`;

/** The dialog's words (CHANGES.md "Save as preset"): "values saved: 10 of 14 · the clip, the extra instruction, the
 *  seed and the hand-edited prompt stay empty" (`count` is the mono part) + the foot line. `missing` = the input keys
 *  presetValuesFor left without a value. */
export function presetSaveWords(inputs: readonly InputSpec[], missing: readonly string[]): {
  saved: number;
  total: number;
  count: string;
  rest: string;
  line: string;
  foot: string;
} {
  const total = inputs.length;
  const gone = inputs.filter((i) => missing.includes(i.key));
  const saved = total - gone.length;
  const count = `${saved} of ${total}`;
  const rest = gone.length ? ` · ${joinAnd(gone.map(theLabel))} ${gone.length === 1 ? "stays" : "stay"} empty` : "";
  return { saved, total, count, rest, line: `values saved: ${count}${rest}`, foot: RS_WORDS.presetFoot(saved, total) };
}

/** the preset button's words: "Preset · none ▾" — the name when one is picked */
export const presetButton = (name: string | null): string => `${RS_WORDS.presetLead} ${name ?? RS_WORDS.presetNone}`;

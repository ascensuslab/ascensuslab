// The Workflows library — its pure parts (slice U1, 2026-10-07; the designer's handoff
// design/handoff-workflows-2026-10-07/CHANGES.md "Workflows library /workflows", the look Workflows Library.dc.html 2e
// desktop / 2f phone). No React, no network, no CSS: the library's components and the golden
// (scripts/workflows-library-ui-golden.mts) read these. What lives here:
//   the copy (WORDS, the spec's strings verbatim);
//   the step chips — stepChips(steps, names): a step that calls a model = a chip by the MODEL'S NAME (resolved from the
//     step's id — the card's `model` / `worker` / `workflow` (GET /api/workflows sends them when the field is a literal,
//     EF follow-up), else a definition's `with.*` — through `names`; a model / GPU step's title ("Wan 3.0", or the old
//     "<kind> · <name>") is kept when its words agree with that model — "Wan 3.0" for Wan-3.0-Prime — else the model's
//     own name, its task words cut: "Kling v3.0 Pro"; an LLM step's title is the STEP's name ("Who is who"), never shown
//     here — the library shows models), a workflow-as-step outlined, a map step "× n"; consecutive LLM steps on one
//     model fold ("Gemini 3.8 Flash × 2"); the free steps (measure, character, script, template) are NOT shown (FR,
//     2026-10-07 — Daniel: "if it's free just don't display, if it costs display"): no count, no word — a workflow of
//     free steps only has no chips; never an id (unknown = the title's name, else "LLM" / "Model" / "GPU");
//   the kind seg — firstOutputKind (the first output's declared type, else its producing model's kind, else its words);
//   the words of a row — workflowSub ("system", "v3 · saved 09:14"), presetSub ("Video · Wan 3.0 · 10 of 14 saved"),
//     the side panel's status lines ("system · your first edit saves a copy"), inputRows ("Clip · video · required",
//     "+ 7 more"), givesLine; the system library's words (RAW, 2026-10-07 — Daniel: "built-ins are templates … a system
//     library of workflows; a user can delete them; you can save your own"): "Show system workflows · 2 hidden", Hide
//     (its confirm), Restore, "Video · Wan 3.0 is back";
//   the price — priceLine (the one paid model step's rate "$0.0612 / s · your key" — from the card alone; a GPU step
//     "≈ $0.064 / picture · app" and several paid steps "≈ $1.55 / run" need the estimate: needsEstimate says when;
//     an LLM-only workflow "$0.30 / M tokens · app", nothing paid "" — an empty price, FR);
//   the runs — agoWords / lastRunLine ("last run 2 h ago · 41 runs"), cardRunStat (the card's runs / lastRunAt, else
//     the runs list), runStats (the runs list per workflow / preset),
//     runMedia (a run's first picture or video, for the side panel's tiles);
//   the search + the seg — matchesSearch, filterRows; the Models group — modelRows (ModelPicker's curated set).
// The provider is never named: nothing here prints a model id or a host.

import type { CatalogEntry, FieldSpec } from "@/lib/models/types";
import type { RunEstimate } from "@/lib/workflows/types";
import { fmtCost, fmtRate, lowestPrice, mediaKindOf, type PickerGroup, type PickerKind } from "@/components/models/modelsView";

// ── the copy (CHANGES.md "Workflows library", the prototype's strings; the system library's, S4b 2026-10-07) ─────────────
export const WORDS = {
  title: "Workflows",
  sub: "system, yours, and the presets you saved",
  search: "Search workflows",
  newBtn: "New",
  blank: "Blank",
  blankSub: "an empty canvas",
  fromModel: "From a model",
  importIt: "Import",
  importSub: "a workflow file",
  builtin: "System",
  mine: "Mine",
  presets: "Presets",
  presetsNote: "a workflow with saved values",
  models: "Models",
  modelsNote: "a model is a one-step workflow",
  mineEmpty: "No workflows of yours yet — open a system one and save it to start",
  builtinSub: "system",
  builtinStatus: "system · your first edit saves a copy",
  agent: "agent",
  oneStep: "one step",
  inputs: "Inputs",
  inputsNote: "what the Run sheet asks for",
  required: "required",
  gives: "Gives",
  recent: "Recent runs",
  allRuns: "All runs",
  noRuns: "No runs yet — the agent’s and yours will show here",
  run: "Run",
  open: "Open",
  edit: "Edit",
  editPreset: "Edit preset",
  duplicate: "Duplicate",
  exportIt: "Export",
  deleteIt: "Delete",
  showAll: "Show all",
  // the system library: a system workflow is hidden (nothing deleted) and restored; the route answers the hide's toast
  showSystem: "Show system workflows",
  hidden: (n: number) => `Show system workflows · ${n} hidden`,
  hiddenSub: "hidden",
  hide: "Hide",
  hideConfirm: "Hide workflow",
  hideTitle: (name: string) => `Hide ${name}?`,
  hideBody: "It leaves your library. Show system workflows brings it back — nothing is deleted.",
  restore: "Restore",
  restored: (name: string) => `${name} is back`,
} as const;

/** "any of the 413, as one step" (the live catalog's count; before it is read, no number) */
export const fromModelSub = (total: number | null | undefined): string =>
  total ? `any of the ${total.toLocaleString("en-US")}, as one step` : "any model, as one step";

// ── the step chips ───────────────────────────────────────────────────────────────────────────────────────────────────
export type ChipKind = "model" | "workflow";
export type StepChipView = { text: string; kind: ChipKind };
/** a step as the library knows it: a card's step (no `with`; the literal ids its fields name: `model`, `worker`,
 *  `workflow`) or a definition's step (`with`) */
export type StepLike = {
  key: string; kind: string; title?: string; with?: Record<string, unknown>; map?: string; paid?: boolean;
  model?: string; worker?: string; workflow?: string;
};
export type LlmInfo = { name: string; promptUsdPerM?: number };
/** where the names come from (the page wires the catalogs in; each answers null while it is not read) */
export type Names = {
  /** a catalog model by id (the models list: /api/models, ?all=1) */
  model?: (id: string) => Pick<CatalogEntry, "name" | "kind" | "price"> | null;
  /** an LLM by id; null = the default model (a recipe, or no model given) — llmCatalog.getLlmModel */
  llm?: (id: string | null) => LlmInfo | null;
  /** a GPU worker by id (the node shapes' model name) */
  worker?: (id: string) => string | null;
  /** a workflow by ref (the library's own cards) */
  workflow?: (ref: string) => string | null;
};

const MODEL_KINDS = new Set(["llm", "model", "gpu"]);
const KIND_WORD: Record<string, string> = { llm: "LLM", model: "Model", gpu: "GPU" };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isRefText = (v: unknown): boolean => typeof v === "string" && v.trim().startsWith("$");
/** a literal text field (a `{ $literal }` unwrapped); a reference or anything else = null */
function literalText(v: unknown): string | null {
  const x = isObj(v) && "$literal" in v ? v.$literal : v;
  return typeof x === "string" && x.trim() && !isRefText(x) ? x.trim() : null;
}

/** "LLM · Gemini 3.8 Flash" → "Gemini 3.8 Flash": a title written "<the kind's word> · <name>" (the first built-ins'
 *  titles; old run snapshots keep them) */
export function titleModelName(title: string | undefined, kind: string): string | null {
  if (!title) return null;
  const parts = title.split(" · ");
  if (parts.length < 2) return null;
  const head = parts[0].trim().toLowerCase();
  if (head !== (KIND_WORD[kind] ?? kind).toLowerCase() && head !== kind.toLowerCase()) return null;
  const rest = parts.slice(1).join(" · ").trim();
  return rest || null;
}

const words = (s: string): string[] => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
/** every word of the short name is in the model's own name: the title still names the step's model */
export function namesAgree(short: string, full: string): boolean {
  const have = new Set(words(full));
  const want = words(short);
  return want.length > 0 && want.every((w) => have.has(w));
}

const TASK_WORD = /^((text|image|images|video|audio|reference|speech|frames?|start-end|first-last)-to-[a-z0-9-]+|edit|developer)$/i;
/** a catalog name without its trailing task words: "Kling v3.0 Pro Image-to-Video" → "Kling v3.0 Pro",
 *  "Nano Banana 2 Edit Developer" → "Nano Banana 2" (nothing left = the name as it is) */
export function shortModelName(name: string): string {
  const w = name.trim().split(/\s+/);
  while (w.length > 1 && TASK_WORD.test(w[w.length - 1])) w.pop();
  return w.join(" ");
}

/** the name a step that calls a model shows (never its id) */
/** the id a step's field names: the card's own (`model` / `worker` / `workflow`), else a definition's literal `with.*` */
export const stepId = (s: StepLike, field: "model" | "worker" | "workflow"): string | null =>
  s[field] ?? (s.with ? literalText(s.with[field]) : null);
/** an LLM step reads its model from a reference (known only at run time) — a definition says so; a card cannot (it
 *  sends no id for a reference, as for an unset model: then the default is assumed) */
const llmModelIsRef = (s: StepLike): boolean => !s.model && !!s.with && isRefText(s.with.model);

export function stepModelName(s: StepLike, names: Names = {}): string {
  // a model / GPU step's bare title names its model ("Wan 3.0", "Qwen 2.1" — the system workflows, RAW); an LLM step's
  // bare title is the STEP's name ("Who is who") — only its "LLM · <name>" form names a model
  const bare = s.kind !== "llm" && s.title?.trim() && !s.title.includes(" · ") ? s.title.trim() : null;
  const fromTitle = titleModelName(s.title, s.kind) ?? bare;
  let full: string | null = null;
  let isCatalog = false;
  if (s.kind === "model") {
    const id = stepId(s, "model");
    full = id ? (names.model?.(id)?.name ?? null) : null;
    isCatalog = true;
  } else if (s.kind === "llm") {
    // a recipe runs on its own model (the default); a reference is not known before the run
    full = llmModelIsRef(s) ? null : (names.llm?.(stepId(s, "model"))?.name ?? null);
  } else if (s.kind === "gpu") {
    const id = stepId(s, "worker");
    full = id ? (names.worker?.(id) ?? null) : null;
  }
  if (fromTitle && (!full || namesAgree(fromTitle, full))) return fromTitle;
  if (full) return isCatalog ? shortModelName(full) : full;
  return fromTitle ?? KIND_WORD[s.kind] ?? s.kind;
}

/** one step → its chip (before the folds); null = a free step (measure, character, script, template — or any kind that
 *  costs nothing): never shown (FR) */
function chipOf(s: StepLike, names: Names): { text: string; kind: ChipKind } | null {
  if (s.kind === "workflow") {
    const ref = stepId(s, "workflow");
    return { text: (ref ? names.workflow?.(ref) : null) ?? s.title ?? "workflow", kind: "workflow" };
  }
  if (MODEL_KINDS.has(s.kind)) return { text: stepModelName(s, names), kind: "model" };
  // a kind this list does not know that costs money still reads as a model step (its title, never an id)
  if (s.paid) return { text: s.title ?? s.kind.replace(/[._-]+/g, " ").toLowerCase(), kind: "model" };
  return null;
}

/** a workflow's steps as chips: the steps that call a model (or run a workflow) by name, in order — consecutive LLM steps
 *  on one model folded ("Gemini 3.8 Flash × 2"; the free steps between them do not part them, so two calls with scripts
 *  around them still read as one model twice), a map "× n". The free steps are not shown (FR, 2026-10-07): a workflow
 *  of free steps only has no chips. */
export function stepChips(steps: readonly StepLike[], names: Names = {}): StepChipView[] {
  type Acc = { text: string; kind: ChipKind; count: number; many: boolean; llm: boolean };
  const shown: Acc[] = [];
  for (const s of steps) {
    const c = chipOf(s, names);
    if (!c) continue;
    const many = !!s.map;
    const llm = s.kind === "llm" && c.kind === "model";
    const last = shown[shown.length - 1];
    if (llm && last && last.llm && last.text === c.text && last.many === many) {
      last.count++;
      continue;
    }
    shown.push({ ...c, count: 1, many, llm });
  }
  return shown.map((c) => ({ kind: c.kind, text: `${c.text}${c.count > 1 ? ` × ${c.count}` : ""}${c.many ? " × n" : ""}` }));
}

/** the phone's one line: "Gemini 3.8 Flash × 2 → Wan 3.0" ("" for a workflow of free steps only) */
export const chipLine = (chips: readonly StepChipView[]): string => chips.map((c) => c.text).join(" → ");

// ── the kind seg: by the FIRST output ────────────────────────────────────────────────────────────────────────────────
export type OutKind = "video" | "image" | "audio";
export type KindSeg = "all" | OutKind;
export const SEGS: { k: KindSeg; label: string }[] = [
  { k: "all", label: "All" },
  { k: "video", label: "Video" },
  { k: "image", label: "Image" },
  { k: "audio", label: "Audio" },
];
/** the Models group's picker kind for a seg (Tools models show under All) */
export const pickerKindOf = (seg: KindSeg): PickerKind => seg;

type DefLike = {
  inputs: readonly { key: string; type: string }[];
  steps: readonly StepLike[];
  outputs: readonly { key: string; from?: string; type?: string }[];
};
const TYPE_KIND: Record<string, OutKind> = { video: "video", videos: "video", image: "image", images: "image", audio: "audio" };
/** an output's words → its kind ("video", "clip" · "graded", "raw", "slides", "image" · "audio", "voice") */
export function wordKind(w: string): OutKind | null {
  if (/video|clip|upscal|reel/i.test(w)) return "video";
  if (/image|picture|photo|graded|raw|slide|still|poster|swap/i.test(w)) return "image";
  if (/audio|sound|voice|speech|song|music/i.test(w)) return "audio";
  return null;
}
/** the kind of a workflow's first output: its declared type; else (a definition) the model step it comes from; else
 *  the output's own words; null = none of the three (it shows under All only) */
export function firstOutputKind(def: DefLike, names: Names = {}): OutKind | null {
  const o = def.outputs[0];
  if (!o) return null;
  if (o.type && TYPE_KIND[o.type]) return TYPE_KIND[o.type];
  const from = o.from ?? "";
  const st = /^\$steps\.([A-Za-z_][\w-]*)\.outputs\.([A-Za-z_][\w-]*)/.exec(from);
  if (st) {
    const step = def.steps.find((s) => s.key === st[1]);
    if (step?.kind === "model") {
      const id = stepId(step, "model");
      const k = id ? names.model?.(id)?.kind : null;
      if (k === "video" || k === "image" || k === "audio") return k;
    }
    return wordKind(st[2]) ?? wordKind(o.key);
  }
  const inp = /^\$inputs\.([A-Za-z_][\w-]*)/.exec(from);
  if (inp) {
    const t = def.inputs.find((i) => i.key === inp[1])?.type;
    if (t === "video" || t === "image" || t === "audio") return t;
  }
  return wordKind(o.key);
}

// ── the words of a row and of the side panel ─────────────────────────────────────────────────────────────────────────
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const pad2 = (n: number) => String(n).padStart(2, "0");
const dateWords = (d: Date, now: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === now.getFullYear() ? "" : ` ${d.getFullYear()}`}`;

/** when something was saved: today "09:14", "yesterday", "26 Sep" (another year: "26 Sep 2025") */
export function savedWhen(iso: string | null | undefined, nowMs: number): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  const d = new Date(t);
  const now = new Date(nowMs);
  const days = Math.round((dayStart(now) - dayStart(d)) / 86_400_000);
  if (days <= 0) return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  if (days === 1) return "yesterday";
  return dateWords(d, now);
}

/** how long ago: "just now", "4 min ago", "2 h ago", "yesterday", "3 d ago", "26 Sep" */
export function agoWords(iso: string | null | undefined, nowMs: number): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, (nowMs - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  const d = new Date(t);
  const now = new Date(nowMs);
  const days = Math.round((dayStart(now) - dayStart(d)) / 86_400_000);
  if (days <= 1) return "yesterday";
  if (days < 30) return `${days} d ago`;
  return dateWords(d, now);
}

type CardLike = { readOnly: boolean; version: number; createdBy?: string; updatedAt?: string; createdVia?: string | null };
/** the sub under a workflow's name: "system" · "v3 · saved 09:14" · the agent's: when ("yesterday") */
export function workflowSub(c: CardLike, nowMs: number): string {
  if (c.readOnly) return WORDS.builtinSub;
  const when = savedWhen(c.updatedAt, nowMs);
  if (c.createdBy === "agent") return when;
  return when ? `v${c.version} · saved ${when}` : `v${c.version}`;
}
/** the side panel's status: "system · your first edit saves a copy" · "Saved · 09:14 · v3" · "made by the agent · mac ·
 *  yesterday" */
export function workflowStatus(c: CardLike, nowMs: number): string {
  if (c.readOnly) return WORDS.builtinStatus;
  const when = savedWhen(c.updatedAt, nowMs);
  if (c.createdBy === "agent") return ["made by the agent", c.createdVia, when].filter(Boolean).join(" · ");
  return ["Saved", when, `v${c.version}`].filter(Boolean).join(" · ");
}

/** a value a preset keeps (empty text, an empty list, null: not kept) */
export const hasValue = (v: unknown): boolean =>
  v !== undefined && v !== null && !(typeof v === "string" && v.trim() === "") && !(Array.isArray(v) && v.length === 0);
/** how many of the workflow's inputs a preset keeps */
export function presetCounts(values: Record<string, unknown>, inputs: readonly { key: string }[]): { saved: number; total: number } {
  return { saved: inputs.filter((i) => hasValue(values[i.key])).length, total: inputs.length };
}
/** "Video · Wan 3.0 · 10 of 14 saved" */
export const presetSub = (workflowName: string, saved: number, total: number): string => `${workflowName} · ${saved} of ${total} saved`;
/** "preset of Video · Wan 3.0 · 10 of 14 saved" */
export const presetStatus = (workflowName: string, saved: number, total: number): string => `preset of ${presetSub(workflowName, saved, total)}`;

const TYPE_WORD: Record<string, string> = {
  text: "text", number: "number", boolean: "switch", select: "choice", image: "image", video: "video", audio: "audio",
  file: "file", character: "character", outfit: "outfit", background: "background", asset: "image", trending: "trending item",
  json: "json", list: "list",
};
const WIDGET_ITEM: Record<string, string> = { character: "character", misc: "image", refs: "image", "refs-grid": "image", clip: "video", photo: "image", uploads: "file" };
/** an input's type in words: "video", "character list", "image list", "choice", "switch", "trending item" */
export function inputTypeWord(i: { type: string; item?: string; widget?: string }): string {
  if (i.type === "list") {
    const item = i.item ? TYPE_WORD[i.item] : i.widget ? WIDGET_ITEM[i.widget] : undefined;
    return item ? `${item} list` : "list";
  }
  return TYPE_WORD[i.type] ?? i.type;
}
/** an input's name: its label's first part ("Notes · read by Gemini" → "Notes"), else its key */
export const inputLabel = (i: { key: string; label?: string }): string => i.label?.split(" · ")[0].trim() || i.key;

export const INPUTS_SHOWN = 7;
export type InputRow = { label: string; type: string; required: boolean };
/** the side panel's input rows (declared order, the first 7, then "+ N more"); a preset lists only the inputs it leaves
 *  empty, their type + " · empty" (what the Run sheet still asks for) */
export function inputRows(
  inputs: readonly { key: string; type: string; label?: string; required?: boolean; item?: string; widget?: string }[],
  preset?: Record<string, unknown> | null,
): { rows: InputRow[]; more: number; n: number } {
  const list = preset ? inputs.filter((i) => !hasValue(preset[i.key])) : inputs;
  const rows = list.slice(0, INPUTS_SHOWN).map((i) => ({
    label: inputLabel(i),
    type: preset ? `${inputTypeWord(i)} · empty` : inputTypeWord(i),
    required: i.required === true,
  }));
  return { rows, more: Math.max(0, list.length - INPUTS_SHOWN), n: list.length };
}
/** a model's field type in words (the Models form's kinds): "text", "number", "switch", "choice", "image", "image list" */
export function fieldTypeWord(f: Pick<FieldSpec, "kind" | "accept">): string {
  if (f.kind === "upload") return f.accept && f.accept !== "any" ? f.accept : "file";
  if (f.kind === "uploads") return `${f.accept && f.accept !== "any" ? f.accept : "file"} list`;
  if (f.kind === "textarea" || f.kind === "text") return "text";
  if (f.kind === "integer" || f.kind === "number" || f.kind === "slider") return "number";
  if (f.kind === "boolean") return "switch";
  if (f.kind === "select") return "choice";
  return f.kind;
}
/** a model's inputs as the side panel lists them (the hidden ones left out; the first 7, then "+ N more") */
export function fieldRows(fields: readonly Pick<FieldSpec, "label" | "name" | "kind" | "accept" | "required" | "hidden">[]): { rows: InputRow[]; more: number; n: number } {
  const list = fields.filter((f) => !f.hidden);
  const rows = list.slice(0, INPUTS_SHOWN).map((f) => ({ label: f.label || f.name, type: fieldTypeWord(f), required: f.required === true }));
  return { rows, more: Math.max(0, list.length - INPUTS_SHOWN), n: list.length };
}
/** a preset's first picture by URL (a clip or an asset id is not one) — its second thumb beside the character's face */
export function firstPicture(values: Record<string, unknown>): string | null {
  for (const v of Object.values(values)) {
    for (const x of Array.isArray(v) ? v : [v]) {
      if (typeof x === "string" && /^https?:\/\//i.test(x) && mediaKindOf(x) === "image") return x;
    }
  }
  return null;
}

/** "+ 7 more" */
export const moreInputs = (n: number): string => `+ ${n} more`;
/** "Gives": the outputs' labels or keys — "video · prompt · analysis" */
export const givesLine = (outputs: readonly { key: string; label?: string }[]): string => outputs.map((o) => o.label || o.key).join(" · ");

// ── the price ────────────────────────────────────────────────────────────────────────────────────────────────────────
type EstimateLike = Pick<RunEstimate, "usd" | "steps">;
const isHeavy = (s: StepLike) => s.kind === "model" || s.kind === "gpu" || s.kind === "workflow";
/** the card alone cannot price it: a GPU step (its rate is the estimate's), a workflow as a step, or several paid steps
 *  (the run's total) — the page then reads the workflow's estimate (GET /api/workflows/<ref>), for those cards only */
export function needsEstimate(steps: readonly StepLike[]): boolean {
  const heavy = steps.filter(isHeavy);
  return heavy.length > 1 || heavy.some((s) => s.kind !== "model");
}
/** what a row's price reads (null = not known yet): the ONE paid model / GPU step's rate — a model by its catalog's lowest
 *  tier "$0.0612 / s · your key" (the card alone: a model step bills the user's key), a GPU step by the estimate
 *  "≈ $0.064 / picture · your key"; several paid steps (or a workflow as a step) "≈ $1.55 / run" from the estimate with
 *  the defaults; an LLM-only workflow the model's rate "$0.30 / M tokens · your key"; nothing paid "" (known: an empty
 *  price — FR, a free thing is never priced). PK1 (2026-10-30): every paid step is on the user's own keys ("· app" was
 *  the LLM's and the GPU's until then). */
export function priceLine(def: { steps: readonly StepLike[] }, est: EstimateLike | null | undefined, names: Names = {}): string | null {
  const byKey = new Map((est?.steps ?? []).map((s) => [s.key, s]));
  const heavy = def.steps.filter(isHeavy);
  const paid = est ? heavy.filter((s) => s.kind === "workflow" || (byKey.get(s.key)?.usd ?? 0) > 0) : heavy;
  const total = est && est.usd > 0 ? `≈ ${fmtCost(est.usd)} / run` : null;
  if (paid.length > 1 || paid.some((s) => s.kind === "workflow")) return total;
  if (paid.length === 1) {
    const s = paid[0];
    const e = byKey.get(s.key);
    const by = e?.paidBy === "app" ? "app" : "your key";
    if (s.kind === "model") {
      const id = stepId(s, "model");
      const entry = id ? names.model?.(id) : null;
      if (entry) return `${lowestPrice(entry)} · ${by}`;
      return e && e.usd > 0 ? `≈ ${fmtCost(e.usd)} · ${by}` : null;
    }
    // a GPU step: one picture at the defaults
    return e && e.usd > 0 ? `≈ ${fmtCost(e.usd)} / picture · ${e.paidBy === "key" ? "your key" : "app"}` : null;
  }
  const llm = def.steps.find((s) => s.kind === "llm");
  if (llm) {
    const info = llmModelIsRef(llm) ? null : names.llm?.(stepId(llm, "model"));
    if (info?.promptUsdPerM) return `${fmtRate(info.promptUsdPerM)} / M tokens · your key`;
    return total ? `${total} · your key` : null;
  }
  // nothing that calls a model, nothing the registry marks paid: no price at all (the card knows it without an estimate)
  return est || !def.steps.some((s) => s.paid) ? "" : null;
}

// ── the runs ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export type RunLike = { id: string; status: string; workflow: { ref: string | null }; presetId: string | null; createdAt: string };
export type RunStat = { last: string; count: number | null; runs: RunLike[] };
/** the runs list per workflow ref and per preset ("preset:<id>"), newest first; `complete` = the list holds every run
 *  (fewer than the page asked for), so the counts are exact — else no count */
export function runStats(runs: readonly RunLike[], complete: boolean): Map<string, RunStat> {
  const out = new Map<string, RunStat>();
  const add = (key: string, r: RunLike) => {
    const s = out.get(key);
    if (s) s.runs.push(r);
    else out.set(key, { last: r.createdAt, count: null, runs: [r] });
  };
  const sorted = [...runs].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  for (const r of sorted) {
    if (r.workflow.ref) add(r.workflow.ref, r);
    if (r.presetId) add(`preset:${r.presetId}`, r);
  }
  for (const s of out.values()) s.count = complete ? s.runs.length : null;
  return out;
}
/** a workflow's last run + count: the card's own (GET /api/workflows — `runs` 0 / `lastRunAt` null = never run; `runs`
 *  null = more than the route read, the time still right) whenever it carries `lastRunAt`; else the runs list's */
export function cardRunStat(
  card: { ref: string; runs?: number | null; lastRunAt?: string | null },
  stats: ReadonlyMap<string, RunStat>,
): { last: string | null; count: number | null } {
  if (card.lastRunAt !== undefined) return { last: card.lastRunAt, count: card.runs ?? null };
  const st = stats.get(card.ref);
  return { last: st?.last ?? null, count: st?.count ?? null };
}
/** "last run 2 h ago · 41 runs" (no count known: "last run 2 h ago"); nothing known = null */
export function lastRunLine(last: string | null | undefined, count: number | null | undefined, nowMs: number): string | null {
  if (!last) return null;
  const n = typeof count === "number" ? ` · ${count.toLocaleString("en-US")} ${count === 1 ? "run" : "runs"}` : "";
  return `last run ${agoWords(last, nowMs)}${n}`;
}

export type RunMedia = { url: string; kind: "video" | "image" };
/** a finished run's first picture or video (its declared outputs in order; a list → its first) — the side panel's tile */
export function runMedia(outputs: Record<string, unknown> | null | undefined, order?: readonly string[]): RunMedia | null {
  if (!outputs) return null;
  const pick = (v: unknown, depth: number): RunMedia | null => {
    if (typeof v === "string") {
      if (!/^https?:\/\//i.test(v)) return null;
      const k = mediaKindOf(v);
      return k === "video" || k === "image" ? { url: v, kind: k } : null;
    }
    if (depth > 2) return null;
    if (Array.isArray(v)) {
      for (const x of v) {
        const m = pick(x, depth + 1);
        if (m) return m;
      }
      return null;
    }
    if (isObj(v)) {
      for (const k of ["url", "video", "image", "urls", "images", "graded"]) {
        const m = k in v ? pick(v[k], depth + 1) : null;
        if (m) return m;
      }
    }
    return null;
  };
  const keys = [...(order ?? []), ...Object.keys(outputs).filter((k) => !(order ?? []).includes(k))];
  for (const k of keys) {
    const m = pick(outputs[k], 0);
    if (m) return m;
  }
  return null;
}

// ── the rows, the search and the seg ─────────────────────────────────────────────────────────────────────────────────
export type RowKind = "builtin" | "mine" | "preset" | "model";
export type LibRow = {
  /** unique on the page: the workflow's ref, "preset:<id>", "model:<id>" */
  key: string;
  kind: RowKind;
  /** what the Run sheet opens: builtin:<slug>, a saved workflow's id, a preset's workflow, model:<catalog id> */
  ref: string;
  /** a saved workflow's id · a preset's id · a model's catalog id (null for a system workflow) */
  id: string | null;
  name: string;
  sub: string;
  agent: boolean;
  agentToken: string | null;
  thumbs: string[];
  chips: StepChipView[];
  price: string | null;
  last: string | null;
  outKind: OutKind | null;
  description: string | null;
  readOnly: boolean;
};

/** every word of the query is in the row's name, sub, chips or description */
export function matchesSearch(q: string, hay: readonly (string | null | undefined)[]): boolean {
  const want = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!want.length) return true;
  const text = hay.filter(Boolean).join(" ").toLowerCase();
  return want.every((w) => text.includes(w));
}
/** the seg (by the first output) and the search, over one group's rows */
export function filterRows(rows: readonly LibRow[], seg: KindSeg, q: string): LibRow[] {
  return rows.filter(
    (r) => (seg === "all" || r.outKind === seg) && matchesSearch(q, [r.name, r.sub, r.description, ...r.chips.map((c) => c.text)]),
  );
}

/** the Models group's rows from ModelPicker's groups (the curated set, "Show all", the search over every model): the
 *  name, "Vendor · task", ONE model chip (the name without its task words), the lowest price, HOT or "one step" */
export function modelRows(groups: readonly PickerGroup[]): LibRow[] {
  return groups.flatMap((g) =>
    g.rows.map((r) => ({
      key: `model:${r.id}`,
      kind: "model" as const,
      ref: `model:${r.id}`,
      id: r.id,
      name: r.name,
      sub: r.sub,
      agent: false,
      agentToken: null,
      thumbs: [],
      chips: [{ text: shortModelName(r.name), kind: "model" as const }],
      price: r.price,
      last: r.tag ?? WORDS.oneStep,
      outKind: g.key === "tools" ? null : g.key,
      description: null,
      readOnly: true,
    })),
  );
}

/** "Name (copy)" within the definition's 80 characters */
export function copyName(name: string, max = 80): string {
  const tail = " (copy)";
  return name.length + tail.length <= max ? `${name}${tail}` : `${name.slice(0, max - tail.length).trimEnd()}${tail}`;
}

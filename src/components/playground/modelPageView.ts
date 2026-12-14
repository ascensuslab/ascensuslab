// The Playground's one-model page — its pure parts. No React, no network: ModelPage.tsx, InputsPanel.tsx and
// scripts/models-page-golden.mts read these. What lives here:
//   the copy (PG_COPY);
//   the inputs panel from the model's own schema (panelOf): the Prompt (the model's prompt / text box, "required", the
//     counter "n / max" when the schema gives a maximum), the media groups (an upload field per group; Wan's mixed
//     `refers` list split into "Video" and "Images" — the @Video1 / @Image1 tags numbered per kind, the prompt's words),
//     the Settings rows (a segmented control for a short enum and every switch, a menu for a long one, a number or a
//     text box otherwise; "Sound" for the audio switch), the Seed (the dice);
//   the footer's estimate ("≈ $0.76 a run") and the Output card's cost note from the real numbers ("A 12 s clip costs
//     about $0.76 (12 × $0.0612). $16.34 left on your Atlas Cloud key: about 21 runs." — the key named by its provider)
//     — a zero price is never shown;
//   the tries (tryOf): a run of this version as the Runs strip and the stage show it (its id — the first 4 hex —, its
//     state, its media at its shape), the status words (Idle / Generating / Finished just now / Finished · today), the
//     Next chips per output kind;
//   the hand-off into the page (handOff / takeHandoff): a Next chip opens
//     /playground/<id> with values to prefill.
// Counts only: no percentages, no "about N s left".

import type { CatalogModel, FieldSpec, ModelEstimate, PriceRow } from "@/lib/models/types";
import { readRunParams } from "@/lib/models/types";
import { workflowRunOf, type Job } from "@/lib/jobs";
import { offeredSizeField, offeredSizeValue, type SizeMode } from "@/lib/models/sizeClass";
import { offByOther } from "@/lib/models/onlyWith";
import { SEG_MAX, fmtCost, fmtRate, mediaKindOf, optionDetail, optionLabel, optionTitle, visibleFields, controlOf, type FieldValue, type FormValues } from "@/components/models/modelsView";
import { runShortId } from "@/lib/displayIds";

// ── the copy ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export const PG_COPY = {
  crumbModels: "Models",
  versions: "Versions",
  copyModelId: "Copy the model id",
  backToModels: "Back to Models",
  required: "required",
  promptPlaceholder: "Describe what you want",
  addFromUrl: "Add from a URL",
  add: "Add",
  settings: "Settings",
  seed: "Seed",
  seedHint: "Same seed, same settings: the same result",
  random: "Random",
  newSeed: "New seed",
  reset: "Reset",
  run: "Run",
  runKeys: "⌘↵",
  output: "Output",
  idle: "Idle",
  generating: "Generating",
  justNow: "Finished just now",
  today: "Finished · today",
  failed: "Failed",
  copyId: "Copy id",
  copied: "Copied",
  download: "Download",
  nothingYet: "Nothing yet",
  fillIn: "Fill in the inputs and press Run.",
  next: "Next",
  upscaleIt: "Upscale it",
  imageToVideo: "Image to video",
  runs: "Runs",
  runsMeta: (n: number) => (n > 0 ? `${n} with this version` : "none yet"),
  allInHistory: "All in History",
  allRuns: "All runs",
  /** a try's own run in History (its workflow run — /history/<run id>) */
  openInHistory: "Open in History",
  open: (id: string) => `Open ${id}`,
  noPrice: "The price for this model is shown before it runs.",
  /** the switch's two words ("Sound On / Off") */
  on: "On",
  off: "Off",
  sound: "Sound",
} as const;

/** the models the Next chips open (Upscale it → the app's video upscaler; Image to video → Wan 3.0 Prime's
 *  image-to-video, the account's video model) */
export const UPSCALE_TARGET = "byteplus/video/upscaler";
export const I2V_TARGET = "alibaba/wan-3.0-prime/image-to-video";
export const HISTORY_HREF = "/history";
/** every Playground run, all models (RunsPage) */
export const RUNS_HREF = "/playground/runs";

// ── the inputs panel ─────────────────────────────────────────────────────────────────────────────────────────────────
export type MediaKind = "video" | "image" | "audio" | "any";
export type MediaItem = { url: string; kind: MediaKind; n: number; tag: string; index: number };
export type MediaGroup = {
  key: string;
  field: FieldSpec;
  label: string;
  kind: MediaKind;
  /** many files (an uploads field) or one */
  many: boolean;
  items: MediaItem[];
  /** "3 / 9" beside the label ("" when none is shown) */
  count: string;
  /** no room for another file: the add tile goes */
  full: boolean;
  /** the file picker's accept */
  accept: string;
};
/** "range" = a slider with its number box (DR1: a schema range, e.g. MAGI 2's Duration 4–30) */
export type SettingControl = "seg" | "menu" | "range" | "number" | "line" | "text" | "json";
export type SettingOption = {
  value: string | number | boolean;
  label: string;
  on: boolean;
  /** the hover tip: the model's own name for a size class (SZ1) */
  title?: string;
  /** SZ1c (the Playground): what tells it from a twin of the same label, shown small beside it ("1536²", "768P", "ESR") */
  detail?: string;
};
export type SettingRow = {
  field: FieldSpec;
  label: string;
  hint: string;
  control: SettingControl;
  options: SettingOption[];
  /** AD1 (the Studio only): a range Duration's Auto button — the reference video's length (lib/studio/play.ts) */
  auto?: { on: boolean; seconds: number | null };
};
/** `fixed` = the settings with one value only (nothing to choose: not drawn, still sent as that value) */
export type Panel = { prompt: FieldSpec | null; media: MediaGroup[]; settings: SettingRow[]; seed: FieldSpec | null; fixed: FieldSpec[] };

const isPromptName = (n: string) => /^(prompt|text|user)$/i.test(n);
/** the Prompt box: the model's `prompt` (or `text`, a voice model's; `user`, a chat model's user message), else its
 *  first big text field */
export function promptFieldOf(fields: readonly FieldSpec[]): FieldSpec | null {
  const vis = visibleFields(fields);
  return vis.find((f) => controlOf(f) === "textarea" && isPromptName(f.name)) ?? vis.find((f) => controlOf(f) === "textarea") ?? null;
}
const isSeed = (f: FieldSpec) => /^seed$/i.test(f.name) && (f.kind === "integer" || f.kind === "number" || f.kind === "slider");
/** most numbers a whole-number range draws as a choice (a segment up to SEG_MAX, a menu above) */
const CHOICE_MAX = 10;
/** a setting with a single value (one option): nothing to pick */
const isFixed = (f: FieldSpec) => f.options?.length === 1;
/** AP2: a whole-number range of a few steps (n 1–4, a count): its numbers as options, so it draws as a segmented choice
 *  like any short list — not a slider. Any other field is returned as it is. Pure. */
export function asChoice(f: FieldSpec): FieldSpec {
  if ((f.kind !== "slider" && f.kind !== "integer") || f.options?.length || !isRange(f)) return f;
  const step = f.step && f.step > 0 ? f.step : 1;
  if (!Number.isInteger(f.min) || !Number.isInteger(step)) return f;
  const n = Math.floor((f.max - f.min) / step) + 1;
  if (n > CHOICE_MAX) return f;
  const options = Array.from({ length: n }, (_, i) => ({ value: f.min + i * step, label: String(f.min + i * step) }));
  return { ...f, kind: "select", options };
}
const isMedia = (f: FieldSpec) => f.kind === "upload" || f.kind === "uploads";
/** a mixed list (Wan's refers[{ url, type }]: images, videos and sounds in one list) */
const isMixed = (f: FieldSpec) => f.kind === "uploads" && (f.accept === "any" || !f.accept) && !!f.itemObject?.typeKey;

const ACCEPT: Record<MediaKind, string> = { video: "video/*", image: "image/*", audio: "audio/*", any: "" };
const urlsOf = (v: FieldValue | undefined): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && !!x) : typeof v === "string" && v ? [v] : [];
const kindOfUrl = (url: string): MediaKind => mediaKindOf(url) ?? "any";
/** "Video URL" → "Video" (the schema's label without its "URL") */
const groupLabel = (label: string) => label.replace(/\s+url$/i, "").trim() || label;
/** the switch row "Sound" — the schema calls Wan's switch "Audio" */
export function settingLabel(f: FieldSpec): string {
  if (f.kind === "boolean" && /^(audio|sound|generate_audio|enable_audio)$/i.test(f.name)) return PG_COPY.sound;
  return f.label;
}
/** an option's label in a segment: the words before " — " (the upscaler's "Standard — Scene-template based …") */
const shortLabel = (s: string) => s.split(" — ")[0].trim() || s;
/** the most characters a segmented control holds across its labels before it becomes a menu (the widest:
 *  "Auto · 5 s · 10 s · 14 s" — the 520 px panel's row has ≈ 300 px for it) */
export const SEG_CHARS = 28;
/** the hint under a Duration that offers the model's own length (the schema's −1 "Smart") */
const SMART_HINT = "Smart = the model picks the length";

function optionsOf(f: FieldSpec, cur: FieldValue | undefined, kind?: string | null, mode: SizeMode = "studio"): SettingOption[] {
  if (f.kind === "boolean") {
    const v = cur === true;
    return [
      { value: true, label: PG_COPY.on, on: v },
      { value: false, label: PG_COPY.off, on: !v },
    ];
  }
  // SZ1b (the Studios): one size per class in a shape — the in-between ones are not offered; a value on one selects the
  // kept one. SZ1c (the Playground): every option, a twin told apart by its detail; the value selects itself
  const at = offeredSizeValue(f, cur, kind, mode);
  return (offeredSizeField(f, kind, mode).options ?? []).map((o) => {
    const title = optionTitle(f, o, kind);
    const detail = optionDetail(f, o, kind, mode);
    return { value: o.value, label: optionLabel(f, o, kind, mode), on: at !== null && at !== undefined && at !== "" && String(at) === String(o.value), ...(title ? { title } : {}), ...(detail ? { detail } : {}) };
  });
}

/** The inputs panel from the schema and the values (hidden fields never; the Prompt first; then the media groups in the
 *  schema's order; then every other field as a Settings row — the plain ones first, the schema's advanced ones after;
 *  the Seed last). SZ1c: `mode` = whose size rule — "studio" (SZ1b, the default: Studio, Edit) or "playground" (every
 *  option of the schema). */
export function panelOf(model: Pick<CatalogModel, "fields"> & { kind?: string | null }, values: FormValues, mode: SizeMode = "studio"): Panel {
  const vis = visibleFields(model.fields);
  const prompt = promptFieldOf(model.fields);
  const seed = vis.find(isSeed) ?? null;
  const media: MediaGroup[] = [];
  const numbers: Record<MediaKind, number> = { video: 0, image: 0, audio: 0, any: 0 };
  const tagWord: Record<MediaKind, string> = { video: "Video", image: "Image", audio: "Audio", any: "File" };
  const itemsFor = (urls: { url: string; index: number }[], kind: MediaKind | null): MediaItem[] =>
    urls.map(({ url, index }) => {
      const k = kind ?? kindOfUrl(url);
      numbers[k] += 1;
      return { url, kind: k, n: numbers[k], tag: `@${tagWord[k]}${numbers[k]}`, index };
    });
  for (const f of vis) {
    if (!isMedia(f)) continue;
    const urls = urlsOf(values[f.name]).map((url, index) => ({ url, index }));
    if (isMixed(f)) {
      // one list, shown as one group per kind ("Video" + "Images n / 9"); a sound only once one is in
      const byKind = (k: MediaKind) => urls.filter((u) => kindOfUrl(u.url) === k);
      const full = f.maxItems !== undefined && urls.length >= f.maxItems;
      const vids = byKind("video");
      const imgs = byKind("image");
      const auds = byKind("audio");
      media.push({ key: `${f.name}:video`, field: f, label: "Video", kind: "video", many: true, items: itemsFor(vids, "video"), count: "", full, accept: ACCEPT.video });
      media.push({ key: `${f.name}:image`, field: f, label: "Images", kind: "image", many: true, items: itemsFor(imgs, "image"), count: imgs.length ? String(imgs.length) : "", full, accept: ACCEPT.image });
      if (auds.length) media.push({ key: `${f.name}:audio`, field: f, label: "Audio", kind: "audio", many: true, items: itemsFor(auds, "audio"), count: String(auds.length), full, accept: ACCEPT.audio });
      continue;
    }
    const kind: MediaKind = f.accept === "image" || f.accept === "video" || f.accept === "audio" ? f.accept : "any";
    const many = f.kind === "uploads";
    const items = itemsFor(urls, kind === "any" ? null : kind);
    const count = many && f.maxItems !== undefined ? `${urls.length} / ${f.maxItems}` : "";
    const full = many ? f.maxItems !== undefined && urls.length >= f.maxItems : urls.length >= 1;
    media.push({ key: f.name, field: f, label: groupLabel(f.label), kind, many, items, count, full, accept: ACCEPT[kind] });
  }
  // OW1 (2026-12-14): a setting that only matters with another's value (GPT Image 2.6's Frame count with a gif) is not
  // a row while that other setting holds anything else
  const rest = vis.filter((f) => f !== prompt && f !== seed && !isMedia(f) && !offByOther(f, model.fields, values));
  const fixed = rest.filter(isFixed);
  const ordered = [...rest.filter((f) => !f.advanced), ...rest.filter((f) => f.advanced)].filter((f) => !isFixed(f)).map(asChoice);
  const settings: SettingRow[] = ordered.map((f) => {
    const offered = offeredSizeField(f, model.kind, mode); // SZ1b / SZ1c: a segment or a menu by the options offered
    const ctl = controlOf(offered);
    const cur = values[f.name];
    let control: SettingControl;
    if (ctl === "toggle") control = "seg";
    else if (ctl === "seg" || ctl === "dropdown") {
      const chars = (offered.options ?? []).reduce((a, o) => {
        const detail = optionDetail(f, o, model.kind, mode);
        return a + shortLabel(optionLabel(f, o, model.kind, mode)).length + (detail ? detail.length + 1 : 0);
      }, 0);
      control = ctl === "seg" && chars <= SEG_CHARS ? "seg" : "menu";
    } else if (ctl === "slider" && isRange(f)) control = "range";
    else if (ctl === "number" || ctl === "slider") control = "number";
    else if (ctl === "line") control = "line";
    else if (ctl === "textarea") control = "text";
    else control = "json";
    const options = control === "seg" || control === "menu" ? optionsOf(f, cur, model.kind, mode) : [];
    const segOptions = control === "seg" ? options.map((o) => ({ ...o, label: shortLabel(o.label) })) : options;
    const smart = f.name === "duration" && (f.options ?? []).some((o) => o.value === -1);
    return { field: f, label: settingLabel(f), hint: smart ? SMART_HINT : "", control, options: segOptions };
  });
  return { prompt, media, settings, seed, fixed };
}

/** a numeric field with a finite range a slider can span (min < max) */
export const isRange = (f: Pick<FieldSpec, "min" | "max">): f is FieldSpec & { min: number; max: number } =>
  typeof f.min === "number" && typeof f.max === "number" && Number.isFinite(f.min) && Number.isFinite(f.max) && f.min < f.max;

/** a range's value as sent: a number, snapped to the step from min and clamped; anything unreadable → the fallback */
export function rangeValue(f: Pick<FieldSpec, "min" | "max" | "step">, raw: unknown, fallback: number): number {
  const min = f.min ?? -Infinity;
  const max = f.max ?? Infinity;
  const n = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return fallback;
  const step = f.step && f.step > 0 ? f.step : 0;
  const snapped = step && Number.isFinite(min) ? min + Math.round((n - min) / step) * step : n;
  const fixed = step ? Number(snapped.toFixed(Math.max(0, (String(step).split(".")[1] ?? "").length))) : snapped;
  return Math.min(max, Math.max(min, fixed));
}

/** the Prompt's counter: "231 / 2,000" when the schema gives the box a maximum, else the count alone */
export function promptCounter(f: FieldSpec | null, text: string): string {
  const n = text.length.toLocaleString("en-US");
  return f?.maxLength ? `${n} / ${f.maxLength.toLocaleString("en-US")}` : n;
}

/** a media group's value after adding files (the list keeps its order; a single slot is replaced) */
export function withAdded(g: Pick<MediaGroup, "field" | "many">, cur: FieldValue | undefined, urls: readonly string[]): FieldValue {
  if (!g.many) return urls[urls.length - 1] ?? (typeof cur === "string" ? cur : "");
  const list = urlsOf(cur);
  const max = g.field.maxItems ?? Infinity;
  return [...list, ...urls].slice(0, max);
}
/** the value without the file at `index` of the field's own list */
export function withRemoved(g: Pick<MediaGroup, "many">, cur: FieldValue | undefined, index: number): FieldValue {
  if (!g.many) return "";
  return urlsOf(cur).filter((_, i) => i !== index);
}
/** room left in a group's field (a mixed list counts every kind) */
export function roomOf(g: Pick<MediaGroup, "field" | "many">, cur: FieldValue | undefined): number {
  if (!g.many) return 1;
  return g.field.maxItems === undefined ? Infinity : Math.max(0, g.field.maxItems - urlsOf(cur).length);
}

/** Reset: clears the open version's prompt and settings, and the seed — every field back to its default but the files,
 *  which stay */
export function resetValues(model: Pick<CatalogModel, "fields">, cur: FormValues, initial: FormValues): FormValues {
  const out: FormValues = { ...initial };
  for (const f of visibleFields(model.fields)) if (isMedia(f) && f.name in cur) out[f.name] = cur[f.name];
  return out;
}
/** the dice: a random 4-digit seed */
export const diceSeed = (r: number = Math.random()): string => String(1000 + Math.floor(Math.max(0, Math.min(0.9999, r)) * 9000));
/** a seed box keeps digits only */
export const seedDigits = (s: string): string => s.replace(/\D+/g, "").slice(0, 10);
/** −1 (the schema's "random each run") reads as the empty box, "Random" */
export const seedShown = (v: FieldValue | undefined): string => (v === null || v === undefined || String(v) === "-1" ? "" : String(v));

/** a media prefill: the first upload slot that takes this kind of file (a mixed list takes any) gets the URL */
export function prefillMedia(model: Pick<CatalogModel, "fields">, url: string): Record<string, unknown> {
  const kind = mediaKindOf(url);
  for (const f of visibleFields(model.fields)) {
    if (!isMedia(f)) continue;
    const takes = f.accept === kind || f.accept === "any" || !f.accept;
    if (!takes) continue;
    if (f.kind === "uploads") return { [f.name]: f.itemObject ? [{ [f.itemObject.urlKey]: url, ...(f.itemObject.typeKey && kind ? { [f.itemObject.typeKey]: kind } : {}) }] : [url] };
    return { [f.name]: url };
  }
  return {};
}

// ── the price: the footer's estimate and the Output card's note ──────────────────────────────────────────────────────
function durationOf(model: Pick<CatalogModel, "fields">, values: FormValues): number | null {
  const f = model.fields.find((x) => x.name === "duration");
  if (!f) return null;
  const v = values.duration;
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : typeof f.default === "number" ? f.default : NaN;
  return Number.isFinite(n) ? n : null;
}
const tierOf = (model: Pick<CatalogModel, "price">, e: ModelEstimate): PriceRow | undefined => model.price.rows.find((r) => r.label === e.row);
const perSecond = (unit: string) => unit.startsWith("/s") || unit === "/duration";
const perImage = (unit: string) => unit === "/pic" || unit === "/image";
const countWord = (n: number) => (Number.isInteger(n) ? n.toLocaleString("en-US") : String(Number(n.toFixed(2))));

/** the footer's "≈ $0.76 a run" ("≤" when the model picks the length: the estimate is the longest it may run); null =
 *  no price to show (none yet, or a zero — never displayed) */
export function estimateText(model: Pick<CatalogModel, "fields"> | null, e: ModelEstimate | null | undefined, values: FormValues): string | null {
  if (!model || !e || !(e.usd > 0)) return null;
  const smart = durationOf(model, values) === -1;
  return `${smart ? "≤" : "≈"} ${fmtCost(e.usd)} a run`;
}

/** The Output card's note from the real numbers ("A 12 s clip costs about $0.76 (12 × $0.0612). $16.34 left on your
 *  Atlas key: about 21 runs."): per second — the length × the tier's rate; per image — the rate ("$0.028 an image on
 *  your Atlas key: about 580 pictures with what’s left."); else the run's price. The key's balance (when it was read)
 *  and how many runs it buys; no price → "The price for this model is shown before it runs." */
export function costNote(
  model: Pick<CatalogModel, "fields" | "price"> | null,
  e: ModelEstimate | null | undefined,
  values: FormValues,
  balance: { usd: number; text: string } | null,
): string {
  if (!model || !e || !(e.usd > 0)) return PG_COPY.noPrice;
  const tier = tierOf(model, e);
  const unit = (tier?.unit ?? e.unit).toLowerCase();
  const rate = tier?.usd ?? (e.units > 0 ? e.usd / e.units : e.usd);
  const runs = balance && balance.usd > 0 ? Math.floor(balance.usd / e.usd) : 0;
  const left = balance && balance.usd > 0 ? ` ${balance.text} left on your Atlas Cloud key${runs >= 1 ? `: about ${runs.toLocaleString("en-US")} run${runs === 1 ? "" : "s"}` : ""}.` : "";
  if (perSecond(unit)) {
    const n = countWord(e.units);
    const smart = durationOf(model, values) === -1;
    const head = smart ? `A clip of up to ${n} s costs at most ${fmtCost(e.usd)} (${n} × ${fmtRate(rate)}).` : `A ${n} s clip costs about ${fmtCost(e.usd)} (${n} × ${fmtRate(rate)}).`;
    return head + left;
  }
  if (perImage(unit)) {
    const pics = balance && balance.usd > 0 && rate > 0 ? Math.floor(balance.usd / rate) : 0;
    return pics >= 1
      ? `${fmtRate(rate)} an image on your Atlas Cloud key: about ${pics.toLocaleString("en-US")} pictures with what’s left.`
      : `${fmtRate(rate)} an image on your Atlas Cloud key.`;
  }
  return `A run costs about ${fmtCost(e.usd)}.${left}`;
}

// ── the tries (the Runs strip, the stage) ────────────────────────────────────────────────────────────────────────────
export type TryState = "running" | "done" | "failed";
export type OutKind = "video" | "image" | "audio";
/** a chat model's try is text (the LLM page — llmPageView.llmTryOf) */
export type TryKind = OutKind | "text";
export type Try = {
  key: string;
  /** the id people copy: the run's first 4 hex (a single-output run uses the run id alone) */
  id: string;
  dbId: string | null;
  state: TryState;
  /** the first output (done), else null */
  url: string | null;
  /** the blurred preview while it works: the run's first input file */
  preview: string | null;
  kind: TryKind;
  /** the shape: width / height */
  ar: number;
  startedAt: number;
  completedAt: number | null;
  /** a run of this page's model made with its params (Reuse can fill the form from it) */
  inputs: Record<string, unknown> | null;
  /** the workflow run it belongs to (a Playground Run is a one-step workflow run — its card's id until the row lands,
   *  then the row's params.workflow.runId); null = a row no workflow made */
  runId: string | null;
  /** a text try (the LLM page): the answer as it came, the JSON the step parsed, the tokens, the step's cost, the finish
   *  reason, a failed run's words — absent on a media try */
  text?: string | null;
  json?: unknown;
  tokens?: { in: number; out: number } | null;
  usd?: number | null;
  finish?: string | null;
  error?: string | null;
};

const RATIO_RE = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/;
/** the shape a run asked for (its ratio / aspect_ratio), else the kind's: a clip 9:16, a picture 3:4, a sound 1:1 */
export function shapeOf(kind: OutKind, inputs: Record<string, unknown> | null | undefined): number {
  const r = inputs ? (inputs.ratio ?? inputs.aspect_ratio) : null;
  const m = typeof r === "string" ? RATIO_RE.exec(r.trim()) : null;
  if (m && Number(m[2]) > 0) return Number(m[1]) / Number(m[2]);
  return kind === "video" ? 9 / 16 : kind === "image" ? 3 / 4 : 1;
}
export const outKindOf = (kind: string | null | undefined): OutKind => (kind === "video" ? "video" : kind === "audio" ? "audio" : "image");

/** a model run (useModelRuns' Job) → its try */
export function tryOf(j: Job, fallbackKind: OutKind): Try {
  const run = readRunParams(j.params);
  const kind = outKindOf(run?.kind ?? j.kind ?? fallbackKind);
  const state: TryState = j.status === "done" ? "done" : j.status === "error" ? "failed" : "running";
  const url = state === "done" ? (j.images?.[0] ?? run?.outputs?.[0]?.url ?? null) : null;
  const files = run ? Object.values(run.inputs).flatMap((v) => (Array.isArray(v) ? v : [v])) : [];
  const preview =
    files
      .map((x) => (typeof x === "string" ? x : x && typeof x === "object" && typeof (x as { url?: unknown }).url === "string" ? ((x as { url: string }).url) : ""))
      .find((u) => /^https?:/.test(u) && mediaKindOf(u) === "image") ?? null;
  const dbId = j.dbId ?? null;
  return {
    key: j.id,
    id: runShortId(dbId ?? j.id),
    dbId,
    state,
    url,
    preview,
    kind,
    ar: shapeOf(kind, run?.inputs),
    startedAt: j.startedAt,
    completedAt: j.completedAt ?? null,
    inputs: run?.inputs ?? null,
    // the page's own card (no row yet) is keyed by its run's id
    runId: workflowRunOf(j.params)?.id ?? (dbId ? null : j.id),
  };
}
/** /history/<run id> — a try's own run in History */
export const runHistoryHref = (runId: string): string => `/history/${encodeURIComponent(runId)}`;
/** a finished output the app's own rows made with this model (a Wan bar clip, an upscale) → a try (shown, not re-filled) */
export function tryOfOutput(o: { id: string; url: string; video: boolean; createdAt: number }): Try {
  const kind: OutKind = o.video ? "video" : mediaKindOf(o.url) === "audio" ? "audio" : "image";
  return { key: o.id, id: runShortId(o.id), dbId: o.id, state: "done", url: o.url, preview: null, kind, ar: shapeOf(kind, null), startedAt: o.createdAt, completedAt: o.createdAt, inputs: null, runId: null };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** the Output header's status (Idle / Generating / Finished just now / Finished · today); an older one reads its day
 *  the same way ("Finished · yesterday", "Finished · 9 Oct"); a failed one "Failed" */
export function statusOf(t: Pick<Try, "state" | "completedAt" | "startedAt"> | null, now: number): string {
  if (!t) return PG_COPY.idle;
  if (t.state === "running") return PG_COPY.generating;
  if (t.state === "failed") return PG_COPY.failed;
  const at = t.completedAt ?? t.startedAt;
  if (now - at < 5 * 60_000) return PG_COPY.justNow;
  const d = new Date(at);
  const n = new Date(now);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  if (day(d) === day(n)) return PG_COPY.today;
  if (day(d) === new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1).getTime()) return "Finished · yesterday";
  return `Finished · ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export type NextChip = { label: string; kind: "upscale" | "i2v" };
/** "Next" per output: a clip → Upscale it; a picture → Image to video (not on the phone); a sound → none. */
export function nextChips(kind: OutKind, phone = false): NextChip[] {
  if (kind === "video") return [{ label: PG_COPY.upscaleIt, kind: "upscale" }];
  if (kind === "image") return phone ? [] : [{ label: PG_COPY.imageToVideo, kind: "i2v" }];
  return [];
}

// ── the hand-off into the page (a model's Run from elsewhere, a Next chip) ───────────────────────────────────────────
export type Handoff = { values?: Record<string, unknown>; media?: string };
let handoff: ({ model: string } & Handoff) | null = null;
/** the next /playground/<model> page prefills with these inputs (once): `values` as a run's inputs, `media` a file put
 *  into the first slot that takes it (prefillMedia — the target's schema is read on that page) */
export function handOff(model: string, h: Handoff): void {
  const has = (h.values && Object.keys(h.values).length > 0) || !!h.media;
  handoff = has ? { model, ...h } : null;
}
/** what was handed to this model's page, once */
export function takeHandoff(model: string): Handoff | null {
  const h = handoff;
  if (!h || h.model !== model) return null;
  handoff = null;
  return { values: h.values, media: h.media };
}

// ── /playground?run=<generation id> (History's Reuse; modelsView.runHref) ────────────────────────────────────────────
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isRunId = (s: string | null | undefined): s is string => !!s && UUID_RE.test(s.trim());

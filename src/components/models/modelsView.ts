// The Playground's model form — its pure parts (docs/MODELS.md). No React, no network, no component imports: the
// page's components, the estimate route and the golden (scripts/models-page-golden.mts) all read these.
//   the picker — vendorName, unitWord, fmtRate / fmtCost, lowestPrice, pickerTag (HOT only), pickerGroups;
//   the form — controlOf (a FieldSpec → its control), initialValues, valuesFrom (an example's / a run's inputs → the
//     form), inputsOf (the form → the run's inputs), missingOf (the required fields left empty);
//   the run column — blockedReasons, costView, tierRows;
//   the runs — runStage, runAgent, runWhen, runCostText, runFirstInput, runLength;
//   the estimate route's helper — estimableInputs;
//   History's Reuse on a run — runHref, readRunParam / withoutRunParam.
// Nothing here prints a model's id or a provider URL; the one provider word is the missing key's (WORDS.noKey).

import type { CatalogEntry, CatalogModel, FieldSpec, ModelEstimate, PriceRow } from "@/lib/models/types";
import { readRunParams } from "@/lib/models/types";
import { offByOther } from "@/lib/models/onlyWith";
import { classicLabels, classicText, isSizeField, offeredSizeValue, sizeKindOf, type SizeMode } from "@/lib/models/sizeClass";

/** a price tier's name as people read it (SZ1): a size inside it its class ("Low · 1024×1536" → "Low · 1K", "768P" →
 *  "720p") on a picture or video model; anything else as written */
export const tierText = (label: string, kind: string | null | undefined): string => (kind === "image" || kind === "video" ? classicText(label, kind) : label);
import type { Job } from "@/lib/jobs";

// ── the copy ──
export const WORDS = {
  title: "Models",
  sub: "the models the agent can run · priced on your key",
  pick: "Pick a model",
  pickSub: "The form is made from the model’s own inputs.",
  noRuns: "No runs yet — the agent’s and yours will show here",
  runsSub: "this model · newest first",
  /** the key a media model runs on, named (runSheetView.noProviderKey's words for Atlas Cloud) */
  noKey: "No Atlas Cloud key saved · add one in Settings › Keys",
  onKey: "on your key",
  failed: "failed · nothing charged",
  nothing: "nothing charged",
  tryExample: "Try the example",
  reset: "Reset",
  uploading: "Uploading · Run once it’s up",
  unsupported: "Listed only · it can’t run here",
} as const;

export type PickerKind = "all" | "video" | "image" | "audio" | "tools";
export const KINDS: { k: PickerKind; label: string }[] = [
  { k: "all", label: "All" },
  { k: "video", label: "Video" },
  { k: "image", label: "Image" },
  { k: "audio", label: "Audio" },
  { k: "tools", label: "Tools" },
];

// ── the picker ──
/** the catalog's vendor slugs as people write them */
export const VENDOR: Record<string, string> = {
  alibaba: "Alibaba",
  baidu: "Baidu",
  "black-forest-labs": "Black Forest Labs",
  bytedance: "ByteDance",
  byteplus: "BytePlus",
  elevenlabs: "ElevenLabs",
  google: "Google",
  hi3d: "Hi3D",
  "hidream-o1-1.5": "HiDream",
  ideogram: "Ideogram",
  krea: "Krea",
  "krea-2-turbo": "Krea",
  kwaivgi: "Kuaishou",
  ltx: "LTX",
  "ltx-2.3-quality": "LTX",
  luma: "Luma",
  "meshy-v7": "Meshy",
  "meshy-v7.1": "Meshy",
  microsoft: "Microsoft",
  minimax: "MiniMax",
  nvidia: "NVIDIA",
  openai: "OpenAI",
  pixverse: "PixVerse",
  qwen: "Qwen",
  "qwen-image-3.0": "Qwen",
  "qwen-image-3.0-pro": "Qwen",
  suno: "Suno",
  sync: "Sync.so",
  tencent: "Tencent",
  "tripo-h3.1": "Tripo",
  veed: "VEED",
  vidu: "Vidu",
  xai: "xAI",
  youchuan: "Youchuan",
  "z-image": "Z-Image",
};

/** the vendor as people write it: the map, else the slug's words capitalised; a blank vendor stays blank */
export function vendorName(slug: string | null | undefined): string {
  const s = (slug ?? "").trim();
  if (!s) return "";
  const known = VENDOR[s.toLowerCase()];
  if (known !== undefined) return known;
  return s
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** a price row's unit as the page spells it: "/s" → "/ s", "/pic" → "/ image", "/generation" → "/ run" */
const UNIT_WORD: Record<string, string> = {
  "/s": "/ s",
  "/s (estimated)": "/ s",
  "/duration": "/ s",
  "/pic": "/ image",
  "/image": "/ image",
  "/1k chars": "/ 1K chars",
  "/minute": "/ min",
  "/song": "/ song",
  "/clip": "/ clip",
  "/generation": "/ run",
  "/request": "/ run",
  "/task": "/ run",
  "/video": "/ video",
  "/mp": "/ MP",
};
export function unitWord(unit: string): string {
  const u = unit.trim();
  const known = UNIT_WORD[u.toLowerCase()];
  if (known) return known;
  return u.startsWith("/") ? `/ ${u.slice(1).trim()}` : u;
}

/** a rate: ≥ $1 two decimals, else three significant digits, at least two decimals ("0.0952", "0.143", "0.028", "0.10",
 *  "0.00292") — "$" in front */
export function fmtRate(usd: number): string {
  if (!Number.isFinite(usd)) return "$—";
  let s = usd >= 1 ? usd.toFixed(2) : String(Number(usd.toPrecision(3)));
  if (!s.includes(".")) s += ".00";
  else if (s.split(".")[1].length < 2) s += "0";
  return `$${s}`;
}

/** a cost: ≥ $0.10 two decimals, ≥ $0.001 three, below two significant digits; $0 */
export function fmtCost(usd: number): string {
  if (!Number.isFinite(usd)) return "$—";
  if (usd === 0) return "$0";
  if (usd >= 0.1) return `$${usd.toFixed(2)}`;
  if (usd >= 0.001) return `$${usd.toFixed(3)}`;
  return `$${usd.toPrecision(2)}`;
}

/** the row's lowest price: the cheapest priced tier ("$0.0952 / s", "$0.028 / image", "$0.10 / 1K chars");
 *  no priced tier → "priced per run" */
export function lowestPrice(e: Pick<CatalogEntry, "price">): string {
  const priced = e.price.rows.filter((r) => r.usd > 0);
  if (!priced.length) return "priced per run";
  const t = priced.reduce((a, b) => (b.usd < a.usd ? b : a));
  return `${fmtRate(t.usd)} ${unitWord(t.unit)}`;
}

/** the row's tag: HOT only (the provider puts NEW on nearly every model: noise) */
export function pickerTag(e: Pick<CatalogEntry, "tags">): "HOT" | null {
  return (e.tags ?? []).some((t) => t.toUpperCase() === "HOT") ? "HOT" : null;
}

/** the picker's group: a tools model (task "tools" — the list's own rule) under Tools, else its kind */
export const groupOf = (e: Pick<CatalogEntry, "kind" | "task">): Exclude<PickerKind, "all"> =>
  e.task === "tools" ? "tools" : e.kind;

/** "Vendor · task" (a blank vendor: the task alone) */
export const vendorLine = (e: Pick<CatalogEntry, "vendor" | "task">): string => [vendorName(e.vendor), e.task].filter(Boolean).join(" · ");

/** every word of the query is in the name, the vendor, the task, the family, the tags or the id */
export function matchesQuery(e: CatalogEntry, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [e.name, vendorName(e.vendor), e.vendor, e.task, e.family, e.id, ...(e.tags ?? [])].join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

export type PickerRow = { id: string; name: string; sub: string; price: string; tag: "HOT" | null };
export const pickerRow = (e: CatalogEntry): PickerRow => ({ id: e.id, name: e.name, sub: vendorLine(e), price: lowestPrice(e), tag: pickerTag(e) });

export type PickerGroup = { key: Exclude<PickerKind, "all">; label: string; rows: PickerRow[] };
const GROUPS: { key: Exclude<PickerKind, "all">; label: string }[] = [
  { key: "video", label: "Video" },
  { key: "image", label: "Image" },
  { key: "audio", label: "Audio" },
  { key: "tools", label: "Tools" },
];

/** What the picker lists. The curated set by default (its own order) with "+ N more · search to find them" (N = the
 *  models of the kind the curated set leaves out, once the whole catalog is read); "Show all" = every model; a query
 *  searches every model (the curated ones first). `all` null = not read yet (the curated set stands in). */
export function pickerGroups(opts: {
  curated: readonly CatalogEntry[];
  all: readonly CatalogEntry[] | null;
  kind: PickerKind;
  q: string;
  showAll: boolean;
}): { groups: PickerGroup[]; more: number; noMatch: boolean; total: number | null } {
  const q = opts.q.trim();
  const inKind = (e: CatalogEntry) => opts.kind === "all" || groupOf(e) === opts.kind;
  let base: readonly CatalogEntry[];
  if (q) {
    const every = opts.all ?? opts.curated;
    const curatedIds = new Set(opts.curated.map((e) => e.id));
    base = [...every.filter((e) => curatedIds.has(e.id)), ...every.filter((e) => !curatedIds.has(e.id))].filter((e) => matchesQuery(e, q));
  } else base = opts.showAll && opts.all ? opts.all : opts.curated;
  const shown = base.filter(inKind);
  const groups = GROUPS.map((g) => ({ ...g, rows: shown.filter((e) => groupOf(e) === g.key).map(pickerRow) })).filter((g) => g.rows.length > 0);
  const more = !q && !opts.showAll && opts.all ? Math.max(0, opts.all.filter(inKind).length - opts.curated.filter(inKind).length) : 0;
  return { groups, more, noMatch: !!q && groups.length === 0, total: opts.all ? opts.all.length : null };
}

export const moreLine = (n: number): string => `+ ${n.toLocaleString("en-US")} more · search to find them`;
export const searchPlaceholder = (total: number | null): string => (total ? `Search ${total.toLocaleString("en-US")} models` : "Search models");
export const noMatchLine = (q: string): string => `Nothing matches “${q.trim()}”`;

// ── the form ──
export type FieldValue = string | number | boolean | string[] | null;
export type FormValues = Record<string, FieldValue>;
export type Control = "textarea" | "line" | "seg" | "dropdown" | "toggle" | "slider" | "number" | "upload" | "uploads" | "items" | "json";

/** the most options a seg holds; more → a dropdown */
export const SEG_MAX = 5;

/** a FieldSpec → its control. A slider that keeps its enum (Seedance's duration −1, 4…30) is a select. A json
 *  input with an item count (min/maxItems) is a list of elements, else one JSON value. */
export function controlOf(f: FieldSpec): Control {
  switch (f.kind) {
    case "textarea":
      return "textarea";
    case "text":
      return "line";
    case "select":
      return (f.options?.length ?? 0) <= SEG_MAX ? "seg" : "dropdown";
    case "slider":
      return f.options?.length ? (f.options.length <= SEG_MAX ? "seg" : "dropdown") : "slider";
    case "boolean":
      return "toggle";
    case "integer":
    case "number":
      return "number";
    case "upload":
      return "upload";
    case "uploads":
      return "uploads";
    case "json":
      return f.minItems !== undefined || f.maxItems !== undefined ? "items" : "json";
  }
  return "line";
}

/** the fields the form shows (hidden ones never) */
export const visibleFields = (fields: readonly FieldSpec[]): FieldSpec[] => fields.filter((f) => !f.hidden);

/** a size option's place in its field's options (the same object first, else the same value) — -1 when not a size field */
const sizeAt = (f: FieldSpec, o: { value: string | number; label: string }): number => {
  if (!isSizeField(f.name) || !f.options?.length) return -1;
  const i = f.options.indexOf(o as (typeof f.options)[number]);
  return i >= 0 ? i : f.options.findIndex((x) => String(x.value) === String(o.value));
};

/** an option's label: the schema's, a numeric duration gets " s" ("5 s"; "Smart" stays); a size or resolution its
 *  class (SZ1: "2K", "720p" — lib/models/sizeClass; `kind` = the model's, else read from the options). SZ1c: `mode`
 *  "playground" — an upscale reads "1080p upscale" (its method in optionDetail) */
export function optionLabel(f: FieldSpec, o: { value: string | number; label: string }, kind?: string | null, mode: SizeMode = "studio"): string {
  if (f.name === "duration" && typeof o.value === "number" && o.value > 0 && /^\d+$/.test(o.label)) return `${o.label} s`;
  const at = sizeAt(f, o);
  if (at >= 0) return classicLabels(f.options!, sizeKindOf(f.options, kind), f.name, mode, !!f.ownTiers)[at].label;
  return o.label;
}

/** SZ1c: what tells a Playground size option from a twin of the same label, shown small beside it — the pixels
 *  ("1536²", "1728×2304"), the model's own name ("768P"), an upscale's method ("ESR 60fps"); null when none is needed
 *  (and always in the Studios) */
export function optionDetail(f: FieldSpec, o: { value: string | number; label: string }, kind?: string | null, mode: SizeMode = "studio"): string | null {
  if (mode !== "playground") return null;
  const at = sizeAt(f, o);
  return at >= 0 ? (classicLabels(f.options!, sizeKindOf(f.options, kind), f.name, mode, !!f.ownTiers)[at].detail ?? null) : null;
}

/** an option's hover tip: what the model calls it, when its label is a size class ("2160×2880 px", "768P") — else null */
export function optionTitle(f: FieldSpec, o: { value: string | number; label: string }, kind?: string | null): string | null {
  if (!isSizeField(f.name) || !f.options?.length) return null;
  const at = f.options.findIndex((x) => String(x.value) === String(o.value));
  return at >= 0 ? classicLabels(f.options, sizeKindOf(f.options, kind), f.name, "studio", !!f.ownTiers)[at].title : null;
}

const json = (v: unknown) => JSON.stringify(v, null, 2);

/** one field's starting value: its default, else empty (a toggle: off; a slider: its minimum) */
export function initialValue(f: FieldSpec): FieldValue {
  const d = f.default;
  switch (controlOf(f)) {
    case "textarea":
    case "line":
      return typeof d === "string" ? d : "";
    case "number":
      return typeof d === "number" && Number.isFinite(d) ? String(d) : "";
    case "toggle":
      return typeof d === "boolean" ? d : false;
    case "seg":
    case "dropdown":
      return typeof d === "string" || typeof d === "number" ? d : "";
    case "slider":
      return typeof d === "number" ? d : (f.min ?? 0);
    case "upload":
      return typeof d === "string" ? d : "";
    case "uploads":
      return Array.isArray(d) ? d.filter((x): x is string => typeof x === "string") : [];
    case "items":
      return Array.isArray(d) ? d.map(json) : [];
    case "json":
      return d !== undefined && d !== null ? json(d) : "";
  }
}

/** the form's starting values (every visible field) */
export function initialValues(fields: readonly FieldSpec[]): FormValues {
  const out: FormValues = {};
  for (const f of visibleFields(fields)) out[f.name] = initialValue(f);
  return out;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** one input's value (an example's, a run's params.run.inputs) as the form holds it; undefined = unreadable */
function formValueOf(f: FieldSpec, v: unknown): FieldValue | undefined {
  switch (controlOf(f)) {
    case "textarea":
    case "line":
      return typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : undefined;
    case "number":
      return typeof v === "number" && Number.isFinite(v) ? String(v) : typeof v === "string" ? v : undefined;
    case "toggle":
      return typeof v === "boolean" ? v : undefined;
    case "seg":
    case "dropdown":
      return typeof v === "string" || typeof v === "number" ? v : undefined;
    case "slider":
      return typeof v === "number" ? v : undefined;
    case "upload":
      return typeof v === "string" ? v : isObj(v) && typeof v.url === "string" ? v.url : undefined;
    case "uploads": {
      if (!Array.isArray(v)) return typeof v === "string" ? [v] : undefined;
      const key = f.itemObject?.urlKey ?? "url";
      return v.flatMap((x) => (typeof x === "string" ? [x] : isObj(x) && typeof x[key] === "string" ? [x[key] as string] : []));
    }
    case "items":
      return Array.isArray(v) ? v.map(json) : undefined;
    case "json":
      return v === undefined ? undefined : json(v);
  }
}

/** the defaults overlaid with an example's or a run's inputs (keys the model does not show are left out) */
export function valuesFrom(fields: readonly FieldSpec[], inputs: Record<string, unknown> | null | undefined): FormValues {
  const out = initialValues(fields);
  if (!inputs) return out;
  for (const f of visibleFields(fields)) {
    if (!(f.name in inputs)) continue;
    const v = formValueOf(f, inputs[f.name]);
    if (v !== undefined) out[f.name] = v;
  }
  return out;
}

/** a file's kind for an object item's type key (Wan's refers[{ url, type }]) — by the URL's extension or a data: URI's
 *  type; null = cannot tell (the key is then left out) */
export function mediaKindOf(url: string): "image" | "video" | "audio" | null {
  const data = /^data:([a-z]+)\//i.exec(url);
  if (data) {
    const fam = data[1].toLowerCase();
    return fam === "image" || fam === "video" || fam === "audio" ? fam : null;
  }
  const ext = url.split(/[?#]/)[0].match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase() ?? "";
  if (/^(jpe?g|png|webp|gif|bmp|avif|heic)$/.test(ext)) return "image";
  if (/^(mp4|mov|webm|m4v|mkv)$/.test(ext)) return "video";
  if (/^(mp3|wav|m4a|aac|ogg|flac)$/.test(ext)) return "audio";
  return null;
}

/** the form → the run's inputs: empty values are left out (the server then uses its defaults, or says "required");
 *  `bad` = a local word for a value that cannot be read (left out too). SZ1b: with the model's `kind` (the Playground),
 *  a size the form does not offer (an in-between one: a saved try's, the model's default) is sent as the kept one of
 *  its class — what the control shows selected; without it values go as they are. SZ1c: `mode` "playground" (the
 *  Playground offers every option) sends exactly the option picked. OW1 (2026-12-14): a choice the model does not offer
 *  (an old try's, another model's, a list the provider changed) goes as the model's own default when it offers that,
 *  else is left out — never a value the run refuses; a setting that only matters with another's value (onlyWith) is
 *  left out while that other holds anything else. */
export function inputsOf(fields: readonly FieldSpec[], values: FormValues, kind?: string | null, mode: SizeMode = "studio"): { inputs: Record<string, unknown>; bad: Record<string, string> } {
  const inputs: Record<string, unknown> = {};
  const bad: Record<string, string> = {};
  for (const f of visibleFields(fields)) {
    if (offByOther(f, fields, values)) continue;
    const v = values[f.name];
    switch (controlOf(f)) {
      case "textarea":
      case "line":
        if (typeof v === "string" && v !== "") inputs[f.name] = v;
        break;
      case "number": {
        const s = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : "";
        if (!s) break;
        const n = Number(s);
        if (!Number.isFinite(n) || (f.kind === "integer" && !Number.isInteger(n))) bad[f.name] = f.kind === "integer" ? "a whole number" : "a number";
        else inputs[f.name] = n;
        break;
      }
      case "toggle":
        if (typeof v === "boolean") inputs[f.name] = v;
        break;
      case "seg":
      case "dropdown": {
        if (v === "" || v === null || v === undefined || typeof v === "boolean" || Array.isArray(v)) break;
        const w = kind ? offeredSizeValue(f, v, kind, mode) : v;
        const opts = f.options ?? [];
        const opt = opts.find((o) => String(o.value) === String(w)) ?? (opts.length ? opts.find((o) => o.value === f.default) : undefined);
        if (opt) inputs[f.name] = opt.value;
        else if (!opts.length) inputs[f.name] = v;
        break;
      }
      case "slider":
        if (typeof v === "number" && Number.isFinite(v)) inputs[f.name] = v;
        break;
      case "upload":
        if (typeof v === "string" && v) inputs[f.name] = v;
        break;
      case "uploads": {
        const urls = Array.isArray(v) ? v.filter((x) => typeof x === "string" && x) : [];
        if (!urls.length) break;
        const io = f.itemObject;
        inputs[f.name] = io
          ? urls.map((url) => {
              const kind = io.typeKey ? mediaKindOf(url) : null;
              return { [io.urlKey]: url, ...(io.typeKey && kind ? { [io.typeKey]: kind } : {}) };
            })
          : urls;
        break;
      }
      case "items": {
        const texts = Array.isArray(v) ? v : [];
        const out: unknown[] = [];
        texts.forEach((t, i) => {
          if (!t.trim()) return;
          try {
            out.push(JSON.parse(t));
          } catch {
            bad[f.name] = `element ${i + 1} is not JSON yet — it is left out`;
          }
        });
        if (out.length) inputs[f.name] = out;
        break;
      }
      case "json": {
        const t = typeof v === "string" ? v.trim() : "";
        if (!t) break;
        try {
          inputs[f.name] = JSON.parse(t);
        } catch {
          bad[f.name] = "not JSON yet — it is left out";
        }
        break;
      }
    }
  }
  return { inputs, bad };
}

/** the required fields the form leaves empty, by label, in the form's order */
export function missingOf(fields: readonly FieldSpec[], values: FormValues): string[] {
  const { inputs } = inputsOf(fields, values);
  return visibleFields(fields)
    .filter((f) => f.required && !(f.name in inputs))
    .map((f) => f.label);
}

/** the inputs as the estimate route gets them: a data: URI is left out (megabytes on every keystroke; it never picks
 *  a tier — the route then prices on the rest) */
export function estimateInputs(inputs: Record<string, unknown>): Record<string, unknown> {
  const isData = (x: unknown) => typeof x === "string" && x.startsWith("data:");
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(inputs)) {
    if (isData(v)) continue;
    if (Array.isArray(v)) {
      const kept = v.filter((x) => !isData(x) && !(isObj(x) && Object.values(x).some(isData)));
      if (kept.length) out[k] = kept;
      continue;
    }
    out[k] = v;
  }
  return out;
}

// ── the estimate (POST /api/models/estimate) ──
export type ModelEstimateAnswer =
  | { ok: true; estimate: ModelEstimate; body: Record<string, unknown> }
  | { ok: false; errors: string[]; estimate?: ModelEstimate };

/** the inputs minus every key an error names (validateInputs' errors start with `"<name>"`) and the keys the model
 *  does not show — what a price can still be read from while the form is being filled */
export function estimableInputs(model: Pick<CatalogModel, "fields">, inputs: unknown, errors: readonly string[]): Record<string, unknown> {
  if (!isObj(inputs)) return {};
  const named = new Set(errors.flatMap((e) => {
    const m = /^"([^"]+)"/.exec(e);
    return m ? [m[1]] : [];
  }));
  const shown = new Set(visibleFields(model.fields).map((f) => f.name));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(inputs)) if (shown.has(k) && !named.has(k)) out[k] = v;
  return out;
}

// ── the run column ──
/** Why Run cannot go, in order: Pick a model · not runnable · Fill in <labels> · an upload still going · No key saved.
 *  [] = Run goes. */
export function blockedReasons(s: {
  picked: boolean;
  unsupported?: boolean;
  missing: readonly string[];
  uploading?: boolean;
  /** the shell's key state: false = no active key; null = unknown (not blocked on it) */
  keySaved: boolean | null;
}): string[] {
  const out: string[] = [];
  if (!s.picked) out.push(WORDS.pick);
  else if (s.unsupported) out.push(WORDS.unsupported);
  if (s.picked && s.missing.length) out.push(`Fill in ${s.missing.join(", ")}`);
  if (s.uploading) out.push(WORDS.uploading);
  if (s.keySaved === false) out.push(WORDS.noKey);
  return out;
}

/** the length the run asks for: the form's duration, else the field's default; -1 = smart (the model picks) */
function durationOf(model: Pick<CatalogModel, "fields">, values: FormValues): number | null {
  const f = model.fields.find((x) => x.name === "duration");
  if (!f) return null;
  const v = values.duration;
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : typeof f.default === "number" ? f.default : NaN;
  return Number.isFinite(n) ? n : null;
}

const countWord = (n: number) => (Number.isInteger(n) ? n.toLocaleString("en-US") : String(Number(n.toFixed(2))));

/** The run column's cost and note. "≤ " when the length is smart (duration −1: the estimate is the longest it may
 *  run), else "≈ " when the tier is an estimate; the note is the tier · the rate × the quantity ("1080P · Sound
 *  enabled · $0.143 / s × 5 s"; smart: "× smart length (up to 30 s)"); a tier without a price: "per run" and "<tier> ·
 *  priced when it runs". No model or no answer yet: "—". */
export function costView(model: CatalogModel | null, estimate: ModelEstimate | null | undefined, values: FormValues): { big: string; note: string } {
  if (!model || !estimate) return { big: "—", note: "" };
  if (!(estimate.usd > 0)) return { big: "per run", note: `${estimate.row ? tierText(estimate.row, model.kind) : "No listed price"} · priced when it runs` };
  const smart = durationOf(model, values) === -1;
  const big = `${smart ? "≤ " : estimate.estimated ? "≈ " : ""}${fmtCost(estimate.usd)}`;
  const row: PriceRow | undefined = model.price.rows.find((r) => r.label === estimate.row);
  // a quoted estimate's rate is the quote over its units (the account's own price), not the list's tier
  const rate = estimate.quoted ? (estimate.units > 0 ? estimate.usd / estimate.units : estimate.usd) : (row?.usd ?? (estimate.units > 0 ? estimate.usd / estimate.units : estimate.usd));
  const unit = (row?.unit ?? estimate.unit).toLowerCase();
  let qty = "";
  if (unit.startsWith("/s") || unit === "/duration") qty = smart ? `smart length (up to ${countWord(estimate.units)} s)` : `${countWord(estimate.units)} s`;
  else if (unit === "/pic" || unit === "/image") qty = `${countWord(estimate.units)} image${estimate.units === 1 ? "" : "s"}`;
  else if (unit.includes("chars")) {
    const t = values.text ?? values.prompt;
    const n = typeof t === "string" ? t.length : 0;
    qty = `${n.toLocaleString("en-US")} chars`;
  } else if (unit === "/minute") qty = `${countWord(estimate.units)} min`;
  else if (unit === "/mp") qty = `${countWord(estimate.units)} MP`;
  const rateText = `${fmtRate(rate)} ${unitWord(row?.unit ?? estimate.unit)}${qty ? ` × ${qty}` : ""}`;
  const quoted = estimate.quoted ? (estimate.partial ? "quoted on your key · estimated from the clip" : "quoted on your key") : null;
  return { big, note: [estimate.row ? tierText(estimate.row, model.kind) : null, rateText, quoted].filter(Boolean).join(" · ") };
}

export type TierRow = { label: string; full: string; price: string; on: boolean };
/** the price tiers, the estimate's one on (the first row of that label) */
export function tierRows(model: (Pick<CatalogModel, "price"> & { kind?: string | null }) | null, estimate: ModelEstimate | null | undefined): TierRow[] {
  if (!model) return [];
  let lit = false;
  return model.price.rows.map((r) => {
    const on = !lit && !!estimate && r.label === estimate.row;
    if (on) lit = true;
    return {
      label: tierText(r.label, model.kind),
      full: r.label + (r.estimated ? " · estimated" : ""),
      price: r.usd > 0 ? `${fmtRate(r.usd)} ${unitWord(r.unit)}` : "per run",
      on,
    };
  });
}
export const tierHead = (n: number): string => (n === 1 ? "Price" : `${n} price tiers`);

// ── the runs ──
export type RunStage = "sending" | "queued" | "generating" | "done" | "failed";
/** sending = the page's own card before its row; queued = the row before the provider took it (no job ref yet) */
export function runStage(j: Pick<Job, "status" | "jobRef">): RunStage {
  if (j.status === "submitting") return "sending";
  if (j.status === "done") return "done";
  if (j.status === "error") return "failed";
  return j.jobRef ? "generating" : "queued";
}
export const isWorking = (s: RunStage): boolean => s === "sending" || s === "queued" || s === "generating";

/** the agent's token name when the agent started it (params.via.tokenName), else null (you) */
export function runAgent(j: Pick<Job, "params">): string | null {
  const via = isObj(j.params) && isObj(j.params.via) ? j.params.via : null;
  if (!via) return null;
  return typeof via.tokenName === "string" && via.tokenName ? via.tokenName : "agent";
}

const pad = (n: number) => String(n).padStart(2, "0");
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "just now" · "4 min ago" · "18:41" (today) · "yest. 21:03" · "26 Sep 18:52" — local time */
export function runWhen(ms: number, now: number): string {
  const d = now - ms;
  if (d < 60_000) return "just now";
  if (d < 3_600_000) return `${Math.floor(d / 60_000)} min ago`;
  const t = new Date(ms);
  const hm = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
  const n = new Date(now);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  if (day(t) === day(n)) return hm;
  if (day(t) === new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1).getTime()) return `yest. ${hm}`;
  return `${t.getDate()} ${MONTHS[t.getMonth()]} ${hm}`;
}

/** the run's money: done = its charge on the key (params.atlasUsd, else the estimate; "≈ " when estimated); failed =
 *  "nothing charged"; working = what it is expected to cost */
export function runCostText(j: Pick<Job, "status" | "params">): string {
  if (j.status === "error") return WORDS.nothing;
  const run = readRunParams(j.params);
  const p = isObj(j.params) ? j.params : {};
  const charged = typeof p.atlasUsd === "number" && p.atlasUsd > 0 ? p.atlasUsd : null;
  const usd = charged ?? run?.estimate.usd ?? 0;
  if (!(usd > 0)) return "per run";
  const smart = run?.inputs.duration === -1;
  return `${smart ? "≤ " : run?.estimate.estimated ? "≈ " : ""}${fmtCost(usd)}`;
}

/** every file URL among a run's inputs, in order (strings, string lists, { url } objects) */
export function runFiles(inputs: Record<string, unknown>): { key: string; url: string }[] {
  const out: { key: string; url: string }[] = [];
  for (const [key, v] of Object.entries(inputs)) {
    for (const x of Array.isArray(v) ? v : [v]) {
      const url = typeof x === "string" ? x : isObj(x) && typeof x.url === "string" ? x.url : "";
      if (/^(https?:|data:)/.test(url)) out.push({ key, url });
    }
  }
  return out;
}
/** the run's first input file (the working tile's blurred picture) */
export const runFirstInput = (j: Pick<Job, "params">): string | null => {
  const run = readRunParams(j.params);
  return run ? (runFiles(run.inputs)[0]?.url ?? null) : null;
};

/** m:ss */
export const fmtClock = (sec: number): string => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
};
/** a video run's length as asked ("0:05"); null when it was not given (or smart) */
export function runLength(j: Pick<Job, "params">): string | null {
  const d = readRunParams(j.params)?.inputs.duration;
  const n = typeof d === "number" ? d : typeof d === "string" ? Number(d) : NaN;
  return Number.isFinite(n) && n > 0 ? fmtClock(n) : null;
}
/** an image run's aspect as asked ("4:5"), from aspect_ratio / ratio; null when not given */
export function runAspect(j: Pick<Job, "params">): string | null {
  const i = readRunParams(j.params)?.inputs ?? {};
  const v = i.aspect_ratio ?? i.ratio;
  return typeof v === "string" && /^\d+:\d+$/.test(v) ? v : null;
}
/** completed − created, seconds ("131 s"); null while it works */
export function runTime(j: Pick<Job, "startedAt" | "completedAt">): string | null {
  if (!j.completedAt) return null;
  const s = (j.completedAt - j.startedAt) / 1000;
  return s > 0 ? `${Math.round(s)} s` : null;
}

// ── History's Reuse on a run: /playground?run=<generationId> ──
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** where History's Reuse sends a model run: /playground reads the row's model and opens /playground/<model>?run=<id>,
 *  which fills the form from the run (src/app/(app)/playground/page.tsx) */
export const runHref = (generationId: string): string => `/playground?run=${encodeURIComponent(generationId)}`;
/** the run an address asks for (`?run=<uuid>`), or null */
export function readRunParam(search: string): string | null {
  const id = new URLSearchParams(search).get("run")?.trim() ?? "";
  return UUID_RE.test(id) ? id : null;
}
/** the address without its `run` param (the rest — path, other params, hash — kept) */
export function withoutRunParam(href: string): string {
  const u = new URL(href, "http://x");
  u.searchParams.delete("run");
  const q = u.searchParams.toString();
  return `${u.pathname}${q ? `?${q}` : ""}${u.hash}`;
}

// The run view's PURE model: one ITEM per page, "what went in / what came out" at every step. No React, no browser:
// scripts/runs-ui-golden.mts imports it as is.
// Built on the run's model (src/components/runs/runModel.ts buildModel — the rows under RLS) + each step's resolved
// fields (useStepInputs) + the call view (runs/callView.ts — the LLM's request and response as stored):
//   - the item bar: "fde5/c-005" · "5 of 28" · prev / next · "Failed" (red) · Copy id · Open workflow
//   - the facts row: the character · the workflow + "v2" · "Wed 7 Oct · 11:12 · 27 s" · Spent (hidden at 0)
//   - the Steps: number · title · kind ("Measure", "Script", "LLM · Gemini 3.8 Flash", "Model · Wan 3.0 Prime") · the time
//     ("0.4 s") or "Failed" (red); a step that never ran in a finished item is not listed (a skipped or cancelled
//     helper is not a step of this item); while the item runs, every step is listed, the ones not reached dimmed
//   - per step: the header (title 17 · kind · "14.6 s" / "Failed after 11.2 s") and two columns Went in | Came out of
//     typed blocks — key / value rows, files (84 px, the @tag the prompt uses, a caption), text boxes (prose 13 px /
//     JSON 11.5 mono, each with its max height), the error block ("Failed after 11.2 s · try 1 of 1", the line, "The 5
//     files above were being sent when it stopped."), and for a finished paid step the media it made
//   - a cost shows only where a step costs (an LLM's "Cost $0.007", a model's on the key); free steps show a time only;
//     a zero price is never shown.
// The run-level page (`/history/<run>` of a batch): the facts, the outputs as flush rows (each opens its item), the
// parent's own steps if it has any.
// A step's details name who served it — an LLM step's model row "Gemini 3.8 Flash · OpenRouter", a paid step's
// "Provider · Atlas Cloud" (RunPod for the GPU worker); the step list's kinds and the headers keep the model names only.

import { OWN_TIER_MODELS, classicSize, imageClassOf, isSizeField, videoClassOf } from "@/lib/models/sizeClass";
import { callView, type CallView } from "@/components/runs/callView";
import {
  FREE_KINDS,
  itemMoney,
  jobOf,
  llmModelName,
  modelIdOf,
  nounOf,
  outputsOf,
  type Obj,
  type RunItem,
  type RunModel,
} from "@/components/runs/runModel";
import { runShortId } from "@/lib/displayIds";
import { pctText, progressOf, type SwapProgress } from "@/lib/progressView";
import type { StepStatus, StepView, WorkflowDefinition } from "@/lib/workflows/types";
import { providerName, providerOfStepKind, type ProviderId } from "@/lib/providers";

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

// ── the copy (fixed strings) ────────────────────────────────────────────────────────────────────────────────────
export const RV_COPY = {
  back: "Back (esc)",
  backLabel: "Back",
  crumb: "History",
  prev: "Previous item",
  next: "Next item",
  failed: "Failed",
  running: "Running",
  paused: "Paused",
  copyId: "Copy id",
  copied: "Copied",
  spent: "Spent",
  steps: "Steps",
  wentIn: "Went in",
  cameOut: "Came out",
  position: (n: number, total: number) => `${n} of ${total}`,
  failedAfter: (s: string) => `Failed after ${s}`,
  tries: (n: number, of: number) => `try ${n} of ${of}`,
  sentWhenStopped: (n: number) => `The ${n} files above were being sent when it stopped.`,
  notReached: "Not reached yet.",
  running2: (s: string) => `${s} so far`,
  nothingStored: "Nothing stored.",
  outputs: "Outputs",
  notFound: "No run with that id.",
  loading: "Loading the run…",
} as const;

// ── formatting ─────────────────────────────────────────────────────────────────────────────────────────────────
const secsBetween = (a: string | null | undefined, b: string | null | undefined): number | null => {
  if (!a || !b) return null;
  const s = (Date.parse(b) - Date.parse(a)) / 1000;
  return Number.isFinite(s) && s >= 0 ? s : null;
};
const clock = (s: number) => {
  const t = Math.max(0, Math.round(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};
/** a step's time: "0.4 s" · "14.6 s" · "13 s" · "< 0.1 s" · "2:41" (a minute or more) */
export function stepSecs(s: number): string {
  if (s < 0.05) return "< 0.1 s";
  if (s < 60) return `${Number(s.toFixed(1))} s`;
  return clock(s);
}
/** an item's length on the facts row: "27 s" · "2:41" */
export const itemSecs = (s: number): string => (s < 60 ? `${Math.max(1, Math.round(s))} s` : clock(s));
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Wed 7 Oct · 11:12" (the viewer's local time) */
export function dayTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]} · ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
/** "$0.76" · "$0.007" · "$0.0002" · null at 0 (a zero price is never shown) */
export function price(usd: number | null | undefined): string | null {
  const n = usd ?? 0;
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 0.001) return `$${n.toFixed(Math.min(8, -Math.floor(Math.log10(n))))}`;
  return n < 0.01 ? `$${n.toFixed(3)}` : `$${n.toFixed(2)}`;
}

// ── the blocks ─────────────────────────────────────────────────────────────────────────────────────────────────
export type KvRow = { k: string; v: string };
export type FileCard = { tag: string | null; url: string; video: boolean; cap: string; pos: string };
export type Block =
  | { type: "kv"; title: string; rows: KvRow[] }
  | { type: "files"; title: string; files: FileCard[] }
  | { type: "text"; title: string; text: string; mono: boolean; maxH: number }
  | { type: "error"; title: ""; head: string; line: string; sub: string | null }
  | { type: "media"; title: string; files: FileCard[] }
  | { type: "note"; title: ""; text: string };

/** the text boxes' max heights: Notes 160, System 200, Message for Gemini 240, Answer 380, the Prompt 480 where it is
 *  made / 200 where it is sent; the default 320 */
export const MAX_H = { notes: 160, system: 200, message: 240, answer: 380, promptMade: 480, promptSent: 200, default: 320 } as const;

const MEDIA_RE = /^https?:\/\/[^\s]+\.(mp4|webm|mov|png|jpe?g|webp|gif|avif)(\?|#|$)/i;
const VIDEO_RE = /\.(mp4|webm|mov)(\?|#|$)/i;
const fileName = (url: string) => {
  const last = url.split("#")[0].split("?")[0].split("/").pop() || url;
  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};
/** the media URLs a value holds (a string, a { url }, lists of either), in order */
function mediaUrls(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") {
    if (MEDIA_RE.test(v) && !out.includes(v)) out.push(v);
  } else if (Array.isArray(v)) v.forEach((x) => mediaUrls(x, out));
  else if (isObj(v) && typeof v.url === "string") mediaUrls(v.url, out);
  return out;
}
const isMediaValue = (v: unknown): boolean => {
  if (typeof v === "string") return MEDIA_RE.test(v);
  if (Array.isArray(v)) return v.length > 0 && v.every(isMediaValue);
  return isObj(v) && typeof v.url === "string" && MEDIA_RE.test(v.url) && Object.keys(v).every((k) => ["url", "name", "type", "label", "role"].includes(k));
};

/** the names the prompt uses for its files (@Video1, @Image1 …) and their captions, from the character job (wan/compose
 *  uploads order: the clip, then per person face · body · expressions · outfit …, the background, the props) */
export type FileNames = ReadonlyMap<string, { tag: string; cap: string }>;
const ROLE_CAP: Record<string, string> = { face: "Face", body: "Body", expressions: "Expression sheet", head: "Head", outfit: "Outfit", background: "Background" };
const PIC_ROLES = ["face", "body", "expressions", "head", "outfit"] as const;
const picUrl = (v: unknown): string => (typeof v === "string" ? v : isObj(v) ? str(v.url) : "");
export function fileNamesOf(job: Obj | null, clipSeconds: number | null): Map<string, { tag: string; cap: string }> {
  const out = new Map<string, { tag: string; cap: string }>();
  if (!job) return out;
  const clip = picUrl(job.clip);
  if (clip) out.set(clip, { tag: "@Video1", cap: clipSeconds ? `Clip · ${clock(clipSeconds)}` : "Clip" });
  let n = 0;
  const people = Array.isArray(job.characters) ? job.characters.filter(isObj) : [];
  const many = people.length > 1;
  people.forEach((c, i) => {
    for (const role of PIC_ROLES) {
      const u = picUrl(c[role]);
      if (role !== "face" && !u) continue;
      n++;
      if (u && !out.has(u)) out.set(u, { tag: `@Image${n}`, cap: many ? `${ROLE_CAP[role]} · ${i + 1}` : ROLE_CAP[role] });
    }
  });
  const bg = picUrl(job.background);
  if (bg) {
    n++;
    if (!out.has(bg)) out.set(bg, { tag: `@Image${n}`, cap: ROLE_CAP.background });
  }
  for (const p of Array.isArray(job.props) ? job.props.filter(isObj) : []) {
    const u = picUrl(p.url);
    if (!u) continue;
    n++;
    if (!out.has(u)) out.set(u, { tag: `@Image${n}`, cap: str(p.label) || fileName(u) });
  }
  return out;
}
const card = (url: string, names: FileNames, fallbackTag: string | null = null): FileCard => {
  const known = names.get(url);
  const cap = known?.cap ?? fileName(url);
  return { tag: known?.tag ?? fallbackTag, url, video: VIDEO_RE.test(url), cap, pos: /^Face/.test(cap) ? "50% 12%" : "50% 50%" };
};

// the words of the keys ("Longest", "Length", "Size", "Frames" …); the rest humanized
const LABEL: Record<string, string> = {
  maxSeconds: "Longest",
  seconds: "Length",
  duration: "Length",
  fps: "Frames",
  resolution: "Resolution",
  ratio: "Ratio",
  audio: "Sound",
  seed: "Seed",
  temperature: "Temperature",
  model: "Model",
  notes: "Notes",
  extra: "Extra instruction",
  prompt: "Prompt",
  system: "System",
  text: "Text",
  json: "Answer",
  describe: "Describe",
  analyze: "Analyze",
};
const HIDE = new Set(["code", "ports", "usdOnRow", "budget", "characterIds", "analysisUsd", "enable_thinking", "generationId", "usd", "poster", "tokens", "request", "response", "promptWire", "estimate"]);
export const humanize = (key: string): string => {
  const s = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim().toLowerCase();
  return s ? s[0].toUpperCase() + s.slice(1) : key;
};
const labelOf = (key: string) => LABEL[key] ?? humanize(key);
const SECONDS_KEYS = new Set(["maxSeconds", "seconds", "duration"]);
/** SZ1: an object's width × height as its class — a clip's ("720p") when the object names a length, else a picture's ("2K") */
function sizeWordOf(o: Obj): string {
  const w = Number(o.width);
  const h = Number(o.height);
  const video = Object.keys(o).some((k) => SECONDS_KEYS.has(k) || k === "fps" || k === "frames");
  return video ? videoClassOf(w, h) : imageClassOf(w, h);
}
function scalarWord(key: string, v: unknown, tiers = false): string {
  if (typeof v === "boolean") return v ? "on" : "off";
  if (typeof v === "number") {
    if (SECONDS_KEYS.has(key)) return `${Number(v.toFixed(1))} s`;
    if (key === "fps") return `${Number(v.toFixed(2))} a second`;
    return String(v);
  }
  if (v === null || v === undefined || v === "") return key === "seed" ? "random" : "none";
  // SZ1: a size or resolution value reads its class ("1080p", "2K"); a p name is a clip's, pixels a picture's
  // PL3: a model with its own tiers (Seedream) names its 1.5K
  if (typeof v === "string" && isSizeField(key)) return classicSize(v, /^\d{3,4}p/i.test(v.trim()) ? "video" : "image", key, tiers)?.label ?? String(v);
  return String(v);
}
const isScalar = (v: unknown) => v === null || ["string", "number", "boolean"].includes(typeof v);
const LONG = 64;
/** the keys that are prose wherever they appear (a short prompt is still a prompt) */
const TEXT_KEYS = new Set(["prompt", "composedPrompt", "notes", "system", "extra", "text"]);

/** a plain object → blocks: its media as files, its short values as key / value rows (width + height as "Size"), its
 *  long texts as text boxes, its objects as JSON (mono) — in that order */
function valueBlocks(o: Obj, names: FileNames, opts: { filesTitle?: string; promptH?: number; skip?: ReadonlySet<string> } = {}): Block[] {
  const files: FileCard[] = [];
  const rows: KvRow[] = [];
  const texts: Block[] = [];
  const jsons: Block[] = [];
  const keys = Object.keys(o).filter((k) => !HIDE.has(k) && !opts.skip?.has(k));
  const hasSize = num(o.width) !== null && num(o.height) !== null;
  for (const k of keys) {
    const v = o[k];
    if (v === undefined) continue;
    if (hasSize && (k === "width" || k === "height")) {
      // SZ1: the size as its class ("1080p" for a clip — the object names a length — else "2K")
      if (k === "width") rows.push({ k: "Size", v: sizeWordOf(o) });
      continue;
    }
    if (isMediaValue(v)) {
      for (const u of mediaUrls(v)) files.push(card(u, names));
      continue;
    }
    if (typeof v === "string" && (v.length > LONG || v.includes("\n") || TEXT_KEYS.has(k))) {
      const h = k === "prompt" || k === "composedPrompt" ? (opts.promptH ?? MAX_H.promptMade) : k === "notes" ? MAX_H.notes : k === "system" ? MAX_H.system : MAX_H.default;
      texts.push({ type: "text", title: labelOf(k), text: v, mono: looksJson(v), maxH: h });
      continue;
    }
    if (isScalar(v)) {
      rows.push({ k: labelOf(k), v: scalarWord(k, v) });
      continue;
    }
    if (Array.isArray(v) && v.length && v.length <= 12 && v.every((x) => typeof x === "string" && x.length <= 40)) {
      rows.push({ k: labelOf(k), v: (v as string[]).join(", ") });
      continue;
    }
    jsons.push({ type: "text", title: labelOf(k), text: JSON.stringify(v, null, 2), mono: true, maxH: MAX_H.default });
  }
  const out: Block[] = [];
  if (files.length) out.push({ type: "files", title: opts.filesTitle ?? "", files });
  if (rows.length) out.push({ type: "kv", title: "", rows });
  return [...out, ...texts, ...jsons];
}
const looksJson = (s: string) => /^\s*[[{]/.test(s) && (() => {
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
})();
const prettyJson = (s: string): { text: string; mono: boolean } => {
  if (!looksJson(s)) return { text: s, mono: false };
  try {
    return { text: JSON.stringify(JSON.parse(s), null, 2), mono: true };
  } catch {
    return { text: s, mono: false };
  }
};

/** message parts — the llm node's own shape ({ text } | { file, kind }) or the request's ({ type: "text" | "image_url" | …
 *  }) — → the text, each text part on its own line, `[video]` / `[image]` where a file sits, and the files in order */
function partsOf(v: unknown, names: FileNames): { text: string; files: FileCard[] } | null {
  if (!Array.isArray(v) || !v.length || !v.every((p) => isObj(p) && (typeof p.text === "string" || typeof p.file === "string" || typeof p.type === "string"))) return null;
  const lines: string[] = [];
  const files: FileCard[] = [];
  const add = (w: string) => {
    if (lines.length) lines[lines.length - 1] += ` ${w}`;
    else lines.push(w);
  };
  for (const p of v as Obj[]) {
    if (typeof p.text === "string" && (p.type === undefined || p.type === "text")) {
      lines.push(p.text);
      continue;
    }
    const inner = typeof p.type === "string" && isObj(p[p.type]) ? (p[p.type] as Obj) : null;
    const url = str(p.file) || str(p.url) || str(inner?.url);
    const kind = str(p.kind) || (p.type === "video_url" ? "video" : p.type === "input_audio" ? "audio" : "");
    const video = kind === "video" || (!kind && VIDEO_RE.test(url));
    add(video ? "[video]" : kind === "audio" ? "[audio]" : "[image]");
    if (url && !url.startsWith("data:")) files.push(card(url, names));
  }
  return { text: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(), files };
}

// ── the steps ──────────────────────────────────────────────────────────────────────────────────────────────────
const KIND_WORD: Record<string, string> = {
  measure: "Measure",
  character: "Character",
  script: "Script",
  template: "Template",
  llm: "LLM",
  model: "Model",
  gpu: "GPU",
  workflow: "Workflow",
  "core.wan": "Model",
  "core.upscale": "Model",
  "core.carousel": "Model",
  "core.swap": "GPU",
};
const PAID = (kind: string) => kind === "model" || kind === "gpu" || kind.startsWith("core.");

export type StepGroup = { key: string; kind: string; title: string; status: StepStatus; lead: StepView; kids: StepView[] };
/** one entry per step key: its row (a map step: its first child stands for it, the children ride along) */
export function groupSteps(steps: readonly StepView[]): StepGroup[] {
  const out: StepGroup[] = [];
  const at = new Map<string, StepGroup>();
  for (const s of steps) {
    let g = at.get(s.key);
    if (!g) {
      g = { key: s.key, kind: s.kind, title: s.title, status: s.status, lead: s, kids: [] };
      at.set(s.key, g);
      out.push(g);
    }
    if (s.mapIndex === null || s.mapIndex === undefined) {
      g.lead = s;
      g.status = s.status;
    } else g.kids.push(s);
  }
  for (const g of out) {
    if (g.lead.mapIndex === null || !g.kids.length) continue;
    const st = g.kids.map((k) => k.status);
    g.status = st.includes("failed") ? "failed" : st.includes("running") ? "running" : st.every((x) => x === "done" || x === "skipped") ? "done" : "pending";
  }
  return out;
}

export type StepRow = {
  n: number;
  key: string;
  title: string;
  kind: string;
  /** "0.4 s" · "Failed" · "0:41" (running) · "" (not reached) */
  time: string;
  failed: boolean;
  running: boolean;
  /** not reached yet (a live item) */
  dim: boolean;
  /** a running step's REAL progress, beside its time — a gpu step: the worker's "42 %"; a map step (the carousel's
   *  edit): "3 of 8" made; null = none (no bar, the clock only — a Wan step sends no number) */
  live: { pct: number; text: string; sweep: boolean } | null;
};

/** a running group's real progress (see StepRow.live): the gpu step's row progress, else a map step's items done */
export function stepLiveOf(g: Pick<StepGroup, "kind" | "status" | "lead" | "kids">, swap?: Readonly<Record<string, SwapProgress | null>>): StepRow["live"] {
  if (g.status !== "running") return null;
  const gid = g.lead.generationId?.toLowerCase();
  if ((g.kind === "gpu" || g.kind === "core.swap") && gid && swap && gid in swap) {
    const p = swap[gid];
    if (!p) return { pct: 0, text: pctText({ pct: 0 }), sweep: false };
    const v = progressOf(p);
    return { pct: v.pct ?? 0, text: v.sweep ? v.words : pctText(v), sweep: v.sweep };
  }
  if (g.kids.length > 1) {
    const done = g.kids.filter((k) => k.status === "done").length;
    const v = progressOf({ done, total: g.kids.length });
    return { pct: v.pct ?? 0, text: `${done} of ${g.kids.length}`, sweep: false };
  }
  return null;
}

const stepTitle = (def: WorkflowDefinition | null, g: Pick<StepGroup, "key" | "title">) => (def?.steps.find((s) => s.key === g.key)?.title ?? g.title ?? g.key).trim() || g.key;
/** "LLM · Gemini 3.8 Flash" · "Model · Wan 3.0 Prime" · "Script" — a title that already leads with the kind ("LLM · …",
 *  an old run's) keeps its own model */
export function stepKind(def: WorkflowDefinition | null, g: Pick<StepGroup, "key" | "kind" | "title" | "lead">, names: Readonly<Record<string, string>>): string {
  const word = KIND_WORD[g.kind] ?? humanize(g.kind);
  let model: string | null = null;
  if (g.kind === "llm") model = llmModelName(def, { key: g.key, title: g.title, outputs: g.lead.outputs }, names);
  else if (PAID(g.kind)) {
    const id = modelIdOf(def, g.key, g.lead.outputs) ?? str(isObj(g.lead.inputs) ? g.lead.inputs.model : null);
    model = id ? (names[id] ?? null) : null;
  }
  return model ? `${word} · ${model}` : word;
}
const groupTimes = (g: StepGroup) => {
  const rows = g.kids.length ? g.kids : [g.lead];
  const starts = rows.map((r) => r.startedAt).filter((x): x is string => !!x).sort();
  const ends = rows.map((r) => r.finishedAt).filter((x): x is string => !!x).sort();
  return { start: g.lead.startedAt ?? starts[0] ?? null, end: g.lead.finishedAt ?? ends[ends.length - 1] ?? null };
};
const ran = (g: StepGroup) => g.status === "done" || g.status === "failed" || g.status === "running" || !!groupTimes(g).start;

/** the sidebar's rows: the steps of this item in the definition's order (runModel.stepViewsOf); a finished item lists
 *  only the steps that ran (or failed); a live one lists all, the ones not reached dimmed */
export function stepRows(
  m: Pick<RunModel, "def">,
  it: Pick<RunItem, "steps" | "status">,
  names: Readonly<Record<string, string>>,
  now: number,
  /** the running gpu steps' row progress (useSwapProgress — generation id → progress) */
  swap?: Readonly<Record<string, SwapProgress | null>>,
): { rows: StepRow[]; groups: StepGroup[] } {
  const live = it.status === "running" || it.status === "queued" || it.status === "paused";
  const groups = groupSteps(it.steps).filter((g) => (live ? g.status !== "skipped" && g.status !== "cancelled" : ran(g)));
  const rows = groups.map((g, i): StepRow => {
    const { start, end } = groupTimes(g);
    const failed = g.status === "failed";
    const running = g.status === "running";
    const took = secsBetween(start, end);
    const time = failed ? RV_COPY.failed : running ? (start ? clock((now - Date.parse(start)) / 1000) : "") : took !== null ? stepSecs(took) : "";
    return { n: i + 1, key: g.key, title: stepTitle(m.def, g), kind: stepKind(m.def, g, names), time, failed, running, dim: !failed && !running && g.status !== "done", live: stepLiveOf(g, swap) };
  });
  return { rows, groups };
}
/** the step a page opens on: the failed one, else the running one, else the last that ran */
export function defaultStep(rows: readonly StepRow[]): number {
  const f = rows.findIndex((r) => r.failed);
  if (f >= 0) return f;
  const r = rows.findIndex((x) => x.running);
  if (r >= 0) return r;
  for (let i = rows.length - 1; i >= 0; i--) if (!rows[i].dim) return i;
  return 0;
}

// ── one step's two columns ─────────────────────────────────────────────────────────────────────────────────────
export type StepView2 = { title: string; kind: string; meta: string; wentIn: Block[]; cameOut: Block[] };

export type StepCtx = {
  def: WorkflowDefinition | null;
  /** model id → its own name */
  names: Readonly<Record<string, string>>;
  /** model id → who serves it (useRunData's lookups); absent → the step kind's provider */
  providers?: Readonly<Record<string, ProviderId>>;
  /** the step's resolved fields (useStepInputs; null = not read / none) */
  inputs: Obj | null;
  /** the character job of the item (the character step's outputs.job) */
  files: FileNames;
  now: number;
  /** every step of the item (a script's "From" names the steps it reads) */
  groups: readonly StepGroup[];
};

const refSteps = (v: unknown, out: Set<string> = new Set()): Set<string> => {
  if (typeof v === "string") {
    const m = /^\$steps\.([A-Za-z_][\w-]*)\./.exec(v);
    if (m) out.add(m[1]);
  } else if (Array.isArray(v)) v.forEach((x) => refSteps(x, out));
  else if (isObj(v)) Object.values(v).forEach((x) => refSteps(x, out));
  return out;
};
const GATE_RE = /^\$inputs\.([A-Za-z_][\w-]*)$/;

/** the error block: "Failed after 11.2 s · try 1 of 1" · the error, verbatim · what it was doing when it stopped */
export function errorBlock(g: StepGroup, def: WorkflowDefinition | null, sentFiles: number): Block {
  const row = g.kids.find((k) => k.status === "failed") ?? g.lead;
  const took = secsBetween(row.startedAt, row.finishedAt);
  const spec = def?.steps.find((s) => s.key === g.key);
  const of = 1 + (spec?.retry?.times ?? 0);
  const n = Math.max(1, Math.min(of, row.attempt || 1));
  const head = [took !== null ? RV_COPY.failedAfter(stepSecs(took)) : RV_COPY.failed, RV_COPY.tries(n, of)].join(" · ");
  const line = str(row.error).trim() || RV_COPY.failed;
  const sub = sentFiles > 0 && /sending the files/i.test(line) ? RV_COPY.sentWhenStopped(sentFiles) : null;
  return { type: "error", title: "", head, line, sub };
}

export function stepColumns(g: StepGroup, ctx: StepCtx): StepView2 {
  const { def, names, files: fnames } = ctx;
  const title = stepTitle(def, g);
  const kind = stepKind(def, g, names);
  const { start, end } = groupTimes(g);
  const took = secsBetween(start, end);
  const failed = g.status === "failed";
  const running = g.status === "running";
  const meta = failed
    ? took !== null
      ? RV_COPY.failedAfter(stepSecs(took))
      : RV_COPY.failed
    : running
      ? start
        ? RV_COPY.running2(stepSecs((ctx.now - Date.parse(start)) / 1000))
        : RV_COPY.running
      : took !== null
        ? stepSecs(took)
        : "";
  const spec = def?.steps.find((s) => s.key === g.key);
  const ins: Obj = isObj(ctx.inputs) ? ctx.inputs : isObj(g.lead.inputs) ? g.lead.inputs : {};
  const outs: Obj = isObj(g.lead.outputs) ? g.lead.outputs : {};
  const wentIn: Block[] = [];
  const cameOut: Block[] = [];
  let sentFiles = 0;

  if (g.status === "pending" || g.status === "ready") {
    return { title, kind, meta, wentIn: [{ type: "note", title: "", text: RV_COPY.notReached }], cameOut: [] };
  }

  if (g.kind === "llm") {
    const cv: CallView | null = callView(g.lead, (id) => names[id] ?? null);
    if (cv) {
      const req = isObj(outs.request) ? (outs.request as Obj) : {};
      const rf = isObj(req.response_format) ? (req.response_format as Obj) : null;
      const js = rf && isObj(rf.json_schema) ? (rf.json_schema as Obj) : null;
      // the model and who served it ("Gemini 3.8 Flash · OpenRouter")
      const rows: KvRow[] = [{ k: "Model", v: [cv.model, providerName(cv.provider)].filter(Boolean).join(" · ") }];
      const t = num(req.temperature);
      if (t !== null) rows.push({ k: "Temperature", v: String(t) });
      if (rf) rows.push({ k: "Answer shape", v: str(js?.name) || str(rf.type) || "set" });
      wentIn.push({ type: "kv", title: "", rows });
      if (cv.system !== null) wentIn.push({ type: "text", title: "System", text: cv.system, mono: false, maxH: MAX_H.system });
      const fileParts = cv.user.filter((p) => p.t === "file").map((p) => (p.t === "file" ? card(p.url, fnames) : null)).filter((x): x is FileCard => !!x && !!x.url);
      const word = (n: number) => `${n} file${n === 1 ? "" : "s"}`;
      if (cv.userText && fileParts.length) wentIn.push({ type: "text", title: `Message: text and ${word(fileParts.length)}`, text: cv.userText, mono: false, maxH: MAX_H.message });
      else if (cv.userText) wentIn.push({ type: "text", title: "Message", text: cv.userText, mono: false, maxH: MAX_H.message });
      if (fileParts.length) wentIn.push({ type: "files", title: cv.userText ? "" : `Message: ${word(fileParts.length)}`, files: fileParts });
      if (cv.response) {
        const rows2: KvRow[] = [];
        if (took !== null) rows2.push({ k: "Took", v: stepSecs(took) });
        const cost = price(Math.max(num(g.lead.usd) ?? 0, num(outs.usd) ?? 0));
        if (cost) rows2.push({ k: "Cost", v: cost });
        if (rows2.length) cameOut.push({ type: "kv", title: "", rows: rows2 });
        const a = prettyJson(cv.response.content);
        cameOut.push({ type: "text", title: "Answer", text: a.text, mono: a.mono, maxH: MAX_H.answer });
      }
    } else {
      wentIn.push(...valueBlocks(ins, fnames));
      if (!failed) cameOut.push(...valueBlocks(outs, fnames));
    }
  } else if (g.kind === "measure") {
    // the clip is @Video1 whatever the job says (files @Video1 "Clip · 0:13"), even before a job exists
    const clip = str(ins.video);
    const sec = num(outs.seconds);
    const own = new Map(fnames);
    if (clip && !own.has(clip)) own.set(clip, { tag: "@Video1", cap: sec ? `Clip · ${clock(sec)}` : "Clip" });
    wentIn.push(...valueBlocks(ins, own));
    if (!failed) cameOut.push(...valueBlocks(outs, fnames));
  } else if (g.kind === "character") {
    const job = isObj(outs.job) ? (outs.job as Obj) : null;
    const people = job && Array.isArray(job.characters) ? job.characters.filter(isObj) : [];
    const rows: KvRow[] = [];
    if (people.length) rows.push({ k: people.length > 1 ? "Characters" : "Character", v: people.map((c) => str(c.name)).filter(Boolean).join(", ") });
    const outfit = people.map((c) => (isObj(c.outfit) ? str(c.outfit.name) || fileName(picUrl(c.outfit)) : "")).filter(Boolean);
    if (job) rows.push({ k: "Outfit", v: outfit.length ? outfit.join(", ") : "none" });
    if (job) rows.push({ k: "Background", v: job.background ? str((job.background as Obj).name) || fileName(picUrl(job.background)) : "none" });
    if (rows.length) wentIn.push({ type: "kv", title: "", rows });
    else wentIn.push(...valueBlocks(ins, fnames, { skip: new Set(["characters", "clip", "notes", "extra"]) }));
    if (str(ins.notes).trim()) wentIn.push({ type: "text", title: "Notes", text: str(ins.notes), mono: false, maxH: MAX_H.notes });
    if (str(ins.extra).trim()) wentIn.push({ type: "text", title: "Extra instruction", text: str(ins.extra), mono: false, maxH: MAX_H.notes });
    if (!failed && job) {
      const pics = [...fnames.entries()].filter(([, v]) => v.tag.startsWith("@Image")).map(([url]) => card(url, fnames));
      if (pics.length) cameOut.push({ type: "files", title: "Pictures it found", files: pics });
    }
  } else if (g.kind === "script" || g.kind === "template") {
    const from = [...refSteps(spec?.with ?? {})].map((k) => stepTitle(def, { key: k, title: ctx.groups.find((x) => x.key === k)?.title ?? k }));
    const rows: KvRow[] = [];
    if (from.length) rows.push({ k: "From", v: from.join(", ") });
    const gate = typeof spec?.when === "string" ? GATE_RE.exec(spec.when) : null;
    if (gate) rows.push({ k: labelOf(gate[1]), v: "on" });
    for (const [k, v] of Object.entries(spec?.with ?? {})) {
      if (HIDE.has(k) || (typeof v === "string" && v.startsWith("$")) || !isScalar(v) || v === null) continue;
      rows.push({ k: labelOf(k), v: scalarWord(k, v) });
    }
    if (rows.length) wentIn.push({ type: "kv", title: "", rows });
    if (!failed) {
      const rest: Obj = {};
      const consumer = def?.steps.find((s) => s.kind === "llm" && refSteps(s.with).has(g.key));
      const forWho = consumer ? llmModelName(def, { key: consumer.key, title: consumer.title }, names) : null;
      for (const [k, v] of Object.entries(outs)) {
        const p = partsOf(v, fnames);
        if (p) {
          if (p.text) cameOut.push({ type: "text", title: forWho ? `Message for ${forWho.split(" ")[0]}` : "Message", text: p.text, mono: false, maxH: MAX_H.message });
          if (p.files.length) cameOut.push({ type: "files", title: "Files in the message", files: p.files });
          continue;
        }
        if (k === "composedPrompt" && v === outs.prompt) continue;
        rest[k] = v;
      }
      cameOut.push(...valueBlocks(rest, fnames, { promptH: MAX_H.promptMade }));
    }
  } else if (PAID(g.kind)) {
    // the files sent, with the names the prompt uses; the settings; the prompt
    const all: string[] = [];
    for (const [k, v] of Object.entries(ins)) if (!HIDE.has(k) && k !== "prompt" && isMediaValue(v)) mediaUrls(v, all);
    let iv = 0;
    let ii = 0;
    const sent = all.map((u) => card(u, fnames, VIDEO_RE.test(u) ? `@Video${++iv}` : `@Image${++ii}`));
    sentFiles = sent.length;
    if (sent.length) wentIn.push({ type: "files", title: "Files sent", files: sent });
    const id = modelIdOf(def, g.key, outs) ?? str(ins.model);
    const rows: KvRow[] = [];
    if (id) rows.push({ k: "Model", v: names[id] ?? id });
    // who served it (Atlas Cloud's models, RunPod's worker)
    const by = providerName((id ? ctx.providers?.[id] : undefined) ?? providerOfStepKind(g.kind));
    if (by) rows.push({ k: "Provider", v: by });
    const set: Obj = {};
    for (const [k, v] of Object.entries(ins)) {
      if (HIDE.has(k) || k === "model" || k === "prompt" || k === "note" || k === "characterId" || isMediaValue(v)) continue;
      set[k] = v;
    }
    if (!("seed" in set) && ("duration" in set || "resolution" in set)) set.seed = null;
    const tiers = !!id && OWN_TIER_MODELS.test(id);
    for (const [k, v] of Object.entries(set)) if (isScalar(v)) rows.push({ k: labelOf(k), v: scalarWord(k, v, tiers) });
    if (rows.length) wentIn.push({ type: "kv", title: "", rows });
    if (str(ins.prompt).trim()) wentIn.push({ type: "text", title: "Prompt", text: str(ins.prompt), mono: false, maxH: MAX_H.promptSent });
    if (str(ins.note).trim()) wentIn.push({ type: "text", title: "Note", text: str(ins.note), mono: false, maxH: MAX_H.notes });
    if (!failed && g.status === "done") {
      const made = mediaUrls([outs.urls, outs.url, outs.video, outs.image, outs.videos, outs.images, outs.graded]);
      const rows2: KvRow[] = [];
      if (took !== null) rows2.push({ k: "Took", v: stepSecs(took) });
      const kids = g.kids.length ? g.kids : [g.lead];
      const cost = price(kids.reduce((s, r) => s + (num(r.outputs?.usd) ?? 0), 0));
      if (cost) rows2.push({ k: "Cost", v: `${cost} · your key` });
      if (made.length) cameOut.push({ type: "media", title: "", files: made.map((u) => card(u, new Map())) });
      if (rows2.length) cameOut.push({ type: "kv", title: "", rows: rows2 });
    }
  } else {
    wentIn.push(...valueBlocks(ins, fnames));
    if (!failed) cameOut.push(...valueBlocks(outs, fnames));
  }

  if (failed) cameOut.push(errorBlock(g, def, sentFiles));
  else if (g.status === "done" && !cameOut.length) cameOut.push({ type: "note", title: "", text: RV_COPY.nothingStored });
  return { title, kind, meta, wentIn, cameOut };
}

// ── the page: which item, the bar, the facts ───────────────────────────────────────────────────────────────────
export type ItemRef = {
  /** the item (a batch child, or the run's one item) */
  it: RunItem;
  /** "fde5/c-005" · "fde5" */
  id: string;
  /** "c-005" — the URL's item segment; null = the run alone */
  seg: string | null;
  /** 1-based place + how many (null = a single-output run: no position) */
  n: number | null;
  total: number;
  prevSeg: string | null;
  nextSeg: string | null;
};
/** what a run has to page through: a batch's items, or a single run's outputs (a picture set: p-001 …) */
export function pagesOf(m: RunModel): { segs: string[]; letter: "c" | "p" } {
  const noun = nounOf(m.def);
  if (m.batch) {
    const letter = noun === "photo" && !m.items.some((it) => outputsOf(m.def, it).some((u) => VIDEO_RE.test(u))) ? "p" : "c";
    return { segs: m.items.map((it) => `${letter}-${String(it.index + 1).padStart(3, "0")}`), letter };
  }
  const outs = m.items[0] ? outputsOf(m.def, m.items[0]) : [];
  if (outs.length <= 1) return { segs: [], letter: "c" };
  const letter = outs.every((u) => VIDEO_RE.test(u)) ? "c" : "p";
  return { segs: outs.map((_, i) => `${letter}-${String(i + 1).padStart(3, "0")}`), letter };
}
/** the item a URL names ("c-005" → the 5th; the letter is not checked — the number is the place); null = the run alone
 *  (a batch's run-level page) */
export function itemOf(m: RunModel, seg: string | null): ItemRef | null {
  const short = runShortId(m.id);
  const { segs } = pagesOf(m);
  const k = seg ? Number(/^[a-z]-(\d{1,6})$/i.exec(seg)?.[1] ?? NaN) - 1 : NaN;
  if (m.batch) {
    if (!Number.isFinite(k) || k < 0) return null;
    const it = m.items.find((x) => x.index === k);
    if (!it) return null;
    const pos = m.items.indexOf(it);
    return { it, id: `${short}/${segs[pos]}`, seg: segs[pos], n: pos + 1, total: m.items.length, prevSeg: segs[pos - 1] ?? null, nextSeg: segs[pos + 1] ?? null };
  }
  const it = m.items[0];
  if (!it) return null;
  if (!segs.length) return { it, id: short, seg: null, n: null, total: 1, prevSeg: null, nextSeg: null };
  const pos = Number.isFinite(k) && k >= 0 && k < segs.length ? k : 0;
  return { it, id: `${short}/${segs[pos]}`, seg: segs[pos], n: pos + 1, total: segs.length, prevSeg: segs[pos - 1] ?? null, nextSeg: segs[pos + 1] ?? null };
}

export type Facts = { workflow: string; version: string | null; date: string; spent: string | null };
/** the facts row: the workflow + "v2", "Wed 7 Oct · 11:12 · 27 s", what the item spent (the key + the app; hidden at 0) */
export function factsOf(m: RunModel, it: RunItem | null, now: number): Facts {
  const start = (it?.startedAt ?? m.startedAt ?? m.createdAt) || m.createdAt;
  const live = it ? it.status === "running" || it.status === "queued" : m.status === "running";
  const end = it ? it.finishedAt : m.finishedAt;
  const took = live ? (now - Date.parse(start)) / 1000 : secsBetween(start, end);
  const money = it ? itemMoney(it) : m.items.map(itemMoney).reduce((s, x) => ({ keyUsd: s.keyUsd + x.keyUsd, appUsd: s.appUsd + x.appUsd }), { keyUsd: 0, appUsd: 0 });
  const v = m.def?.version;
  return {
    workflow: m.name,
    version: typeof v === "number" ? `v${v}` : null,
    date: [dayTime(start), took !== null && took > 0 ? itemSecs(took) : null].filter(Boolean).join(" · "),
    spent: price(money.keyUsd + money.appUsd),
  };
}

/** the item's status in the bar: "Failed" (red — the only drawn case), "Running" while it works, "Paused" while it waits
 *  to be continued (NV2: it said Running, with nothing running), nothing when done */
export function itemWord(it: Pick<RunItem, "status"> | null): { word: string; red: boolean } | null {
  if (!it) return null;
  if (it.status === "failed") return { word: RV_COPY.failed, red: true };
  if (it.status === "paused") return { word: RV_COPY.paused, red: false };
  if (it.status === "running" || it.status === "queued") return { word: RV_COPY.running, red: false };
  return null;
}

/** the item's file names (the job's, the clip's length from the measure step) */
export function itemFiles(it: Pick<RunItem, "steps">): FileNames {
  const job = jobOf(it.steps);
  let secs: number | null = null;
  for (const s of it.steps) if (s.kind === "measure" && typeof s.outputs?.seconds === "number") secs = s.outputs.seconds as number;
  return fileNamesOf(job, secs);
}

/** the run-level page's outputs (a batch, no item): one per item, its first output or its state, each opening its item */
export type RunOut = { seg: string; id: string; url: string | null; video: boolean; state: "done" | "work" | "fail" };
export function runOutputs(m: RunModel): RunOut[] {
  const short = runShortId(m.id);
  const { segs } = pagesOf(m);
  return m.items.map((it, i) => {
    const url = it.status === "done" ? (outputsOf(m.def, it)[0] ?? null) : null;
    const state = it.status === "done" && url ? "done" : it.status === "failed" || it.status === "cancelled" ? "fail" : "work";
    return { seg: segs[i], id: `${short}/${segs[i]}`, url, video: url ? VIDEO_RE.test(url) : nounOf(m.def) !== "photo", state };
  });
}

/** the model ids whose names the page asks for (an LLM's, a paid step's) */
export function modelIdsOf(m: RunModel): string[] {
  const ids = new Set<string>();
  for (const it of m.items)
    for (const s of it.steps) {
      if (FREE_KINDS.has(s.kind)) continue;
      const id = modelIdOf(m.def, s.key, s.outputs) ?? (isObj(s.inputs) ? str(s.inputs.model) : "");
      if (id) ids.add(id);
      if (s.kind === "llm" && isObj(s.outputs?.request)) {
        const r = str((s.outputs!.request as Obj).model);
        if (r) ids.add(r);
      }
    }
  return [...ids].sort();
}

// ── the phone ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** the open step's parts, stacked: "Went in", "Came out" — and for a paid step the Prompt as its own part AFTER the
 *  error (the error is on screen without scrolling past the prompt, and "The 5 files above…" becomes true), its text
 *  box untitled. Empty parts are left out. */
export type PhonePart = { label: string; blocks: Block[] };
export const RV_PHONE_COPY = { steps: "Steps", prompt: "Prompt", spent: "Spent", copyId: "Copy id", copied: "Copied" } as const;
export function phoneParts(col: Pick<StepView2, "wentIn" | "cameOut">, kind: string): PhonePart[] {
  const paid = PAID(kind);
  const prompt = paid ? col.wentIn.find((b) => b.type === "text" && b.title === "Prompt") : undefined;
  const wentIn = prompt ? col.wentIn.filter((b) => b !== prompt) : col.wentIn;
  const parts: PhonePart[] = [
    { label: RV_COPY.wentIn, blocks: wentIn },
    { label: RV_COPY.cameOut, blocks: col.cameOut },
    ...(prompt && prompt.type === "text" ? [{ label: RV_PHONE_COPY.prompt, blocks: [{ ...prompt, title: "" }] }] : []),
  ];
  return parts.filter((p) => p.blocks.length > 0);
}
/** the kind of a step row (for phoneParts) */
export const groupKind = (groups: readonly StepGroup[], key: string): string => groups.find((g) => g.key === key)?.kind ?? "";

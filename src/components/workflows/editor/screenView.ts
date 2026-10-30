// The Workflows screen in Hairline — its PURE parts (slice U3a, 2026-10-12; design/handoff-agent-2026-10-12/CHANGES.md
// §8.1–8.4, 8.11; the prototype Workflows.dc.html). No React, no network: the sidebar, the toolbar, the toasts and the
// golden (scripts/editor-ui-golden.mts §K) read these.
//   the copy — WF_WORDS (§8.2 / §8.3 / §8.11 copy tables, verbatim);
//   a workflow row — chainLine ("Gemini × 2 → Wan 3.0": the paid steps by their model, an LLM by its family's first
//     word as the spec's rows print it, consecutive calls of one family folded, a fan-out "× n"), perOutput ("≈ $0.77 a
//     clip", "under $0.01 a clip", never "$0.00" — a zero price is never displayed) and the key that pays ("your key" /
//     "app"), metaLine ("≈ $0.77 a clip · your key");
//   the toolbar — statusWords (Running · k of n / Done · k of n · m failed / the agent writing), copyIdsWord, zoomStep
//     (§8.4: ± 0.1 from where it is, 50–140 %), zoomLabel;
//   the Nodes tab — NODE_LIBRARY (§8.2's table: groups, names, descriptions, the socket glyph's types, what a click
//     makes), nodePrice (the catalog's real prices: "from" the cheapest model of that kind, the LLM's default call, the
//     upscaler's own rate — a free node has none), filterLibrary (name + description, case-insensitive; an empty group
//     hides), LEGEND + TYPE_COLOR (§8.5's table), typeOf (an editor type word → the legend's type);
//   the placement of a node added from the library (below the graph, three to a row — the prototype's).
// Hosts are never named; a model is named by its own name.

import type { CatalogEntry } from "@/lib/models/types";
import type { RunEstimate } from "@/lib/workflows/types";
import { fmtRate } from "@/components/models/modelsView";
import { firstOutputKind, shortModelName, stepModelName, type Names, type StepLike } from "@/components/workflows/libraryView";

// ── the copy (§8.2, §8.3, §8.11 — verbatim) ──────────────────────────────────────────────────────────────────────
export const WF_WORDS = {
  tabWorkflows: "Workflows",
  tabNodes: "Nodes",
  searchWorkflows: "Search workflows",
  newTip: "New workflow · the agent drafts it",
  /** the phone list's "+" (R2, 2026-10-17: it opened the Agent tab, which went — now a blank workflow in the editor) */
  newPhone: "New workflow",
  yours: "Yours",
  system: "System",
  presetRowTip: "Preset · this workflow with these values",
  openTag: "open",
  footWorkflows: "System workflows are read-only. Your first edit makes a copy under Yours. A preset is a workflow with its values saved.",
  searchNodes: "Search nodes",
  nodeRowTip: "Drag onto the board, or click to add",
  footNodes: "Only the default nodes. For anything else, add a Script and tell the agent what the step should do.",
  hideSidebar: "Hide the sidebar",
  showSidebar: "Show the sidebar",
  badgeYours: "Yours",
  badgeSystem: "System",
  preset: "Preset",
  edited: "· edited",
  presetSwitchTip: "Presets: this workflow with saved values",
  savePreset: "Save preset",
  copyIdsTip: "Copy the failed ids to ask the agent",
  duplicate: "Duplicate",
  duplicateTip: "Make a copy of this workflow",
  editCopy: "Edit a copy",
  editCopyTip: "System workflows are read-only: this makes your own copy",
  zoomOut: "Zoom out",
  zoomIn: "Zoom in",
  run: "Run",
  stop: "Stop",
  writing: "The agent is writing a step",
  runWaits: "Run waits until it’s wired",
  /** the preset row's "…" menu (the designer's open point 9: a preset row has no rename or delete — built here) */
  rename: "Rename",
  delete: "Delete",
  noPreset: "No preset",
  // the toasts (§8.11)
  toastSystemEdit: "System workflows are read-only: your edit made a copy under Yours.",
  toastEditCopy: "Copied under Yours · edit away",
  toastDuplicated: "Duplicated under Yours",
  toastSavedNew: "Saved as a new preset",
  toastStopped: "Stopped · what finished is in History",
} as const;

export const savedToWords = (preset: string) => `Saved to “${preset}”`;
/** "28 clips started · follow them in History" (the noun follows the run's media: clips, pictures, else runs) */
export const startedWords = (n: number, noun: "clip" | "picture" | "run" = "clip") => `${n} ${n === 1 ? noun : `${noun}s`} started · follow them in History`;
export const doneWords = (n: number) => `Done · ${n} of ${n} · in History`;
export const addedWords = (name: string) => `${name} added below · drag from a socket to wire it`;
/** a copy of a system workflow is named "{name} · copy" (§8.11) */
export const copyNameOf = (name: string) => `${name} · copy`.slice(0, 80);

// ── a workflow row: the chain, the price per output ──────────────────────────────────────────────────────────────
const PAID_KINDS = new Set(["llm", "model", "gpu"]);
/** "Gemini 3.8 Flash" → "Gemini" — the spec's rows print an LLM by its family ("Gemini × 2 → Wan 3.0") */
const llmFamily = (name: string) => name.trim().split(/\s+/)[0] || name;

/** the chain on a row's meta line: every paid step by its model, in order; consecutive LLM calls of one family folded
 *  ("Gemini × 2"), a fan-out "× n"; the free steps are never shown — "" for a workflow that costs nothing */
export function chainLine(steps: readonly StepLike[], names: Names = {}): string {
  type Acc = { text: string; n: number; llm: boolean; many: boolean };
  const out: Acc[] = [];
  for (const s of steps) {
    if (!PAID_KINDS.has(s.kind) && !s.paid && s.kind !== "workflow") continue;
    const many = !!s.map;
    const llm = s.kind === "llm";
    const name = s.kind === "workflow" ? (s.title ?? "workflow") : stepModelName(s, names);
    const text = llm ? llmFamily(name) : displayModelName(name);
    const last = out[out.length - 1];
    if (llm && last && last.llm && last.text === text && last.many === many) {
      last.n++;
      continue;
    }
    out.push({ text, n: 1, llm, many });
  }
  return out.map((c) => `${c.text}${c.n > 1 ? ` × ${c.n}` : ""}${c.many ? " × n" : ""}`).join(" → ");
}

export type OutNoun = "clip" | "picture" | "run";
/** what one output of the workflow is called: its first output's kind (a clip, a picture), a GPU step's picture */
export function outputNoun(def: { inputs: readonly { key: string; type: string }[]; steps: readonly StepLike[]; outputs: readonly { key: string; from?: string; type?: string }[] }, names: Names = {}): OutNoun {
  const k = firstOutputKind(def as Parameters<typeof firstOutputKind>[0], names);
  if (k === "video") return "clip";
  if (k === "image") return "picture";
  if (def.steps.some((s) => s.kind === "gpu")) return "picture";
  return "run";
}

/** how many outputs one run gives: a paid fan-out's count (the estimate's "× 8"), else 1 */
function outputsPerRun(est: Pick<RunEstimate, "steps">, steps: readonly StepLike[]): number {
  for (const s of steps) {
    if (!s.map) continue;
    const e = est.steps.find((x) => x.key === s.key);
    const m = e ? /× (\d+)$/.exec(e.text.trim()) : null;
    if (m) return Math.max(1, Number(m[1]));
  }
  return 1;
}
const money2 = (usd: number) => `$${usd.toFixed(2)}`;
/** "≈ $0.77 a clip" · "under $0.01 a clip" · null when nothing costs (a zero price is never displayed) */
export function perOutput(est: Pick<RunEstimate, "usd" | "steps"> | null | undefined, steps: readonly StepLike[], noun: OutNoun): string | null {
  if (!est || !(est.usd > 0)) return null;
  const one = est.usd / outputsPerRun(est, steps);
  if (one < 0.005) return `under $0.01 a ${noun}`;
  return `≈ ${money2(one)} a ${noun}`;
}
/** who pays: the user's key when any step bills it (PK1, 2026-10-30: every paid step — the LLM and the GPU too); "app"
 *  only for an older estimate whose money is all the app's */
export function payerWords(est: Pick<RunEstimate, "paidUsd" | "llmUsd" | "usd"> | null | undefined): "your key" | "app" | null {
  if (!est || !(est.usd > 0)) return null;
  return est.paidUsd > 0 || !(est.llmUsd > 0) ? "your key" : "app";
}
/** the toolbar's meta: "≈ $0.77 a clip · your key" (null = nothing to say) */
export function metaLine(per: string | null, payer: string | null): string | null {
  return per ? (payer ? `${per} · ${payer}` : per) : null;
}

/** "a" or "an" before a word (open point 15: "an image"; a vowel SOUND — "a user", "a unit", "an hour" left aside) */
export const aOrAn = (word: string) => (/^(?:[aeio]|u(?!s|ni|r|ti|ra))/i.test(word.trim()) ? "an" : "a");
/** the missing input's line (§8.6 "Missing input: needs line"): "Needs a prompt. Run waits until it’s wired." */
export const needsWords = (input: string) => `Needs ${aOrAn(input)} ${input}. Run waits until it’s wired.`;

// ── the toolbar ──────────────────────────────────────────────────────────────────────────────────────────────────
export type ToolbarStatus =
  | { t: "running"; done: number; total: number }
  | { t: "failed"; done: number; total: number; failed: number }
  | { t: "writing" };
/** the status in words: the ink part and the red part (§8.3 copy) */
export function statusWords(s: ToolbarStatus | null): { text: string; red: string | null; spark: boolean } | null {
  if (!s) return null;
  if (s.t === "running") return { text: `Running · ${s.done} of ${s.total}`, red: null, spark: false };
  if (s.t === "failed") return { text: `Done · ${s.done} of ${s.total} ·`, red: `${s.failed} failed`, spark: false };
  return { text: WF_WORDS.writing, red: null, spark: true };
}
/** "Copy 2 ids" (one: "Copy 1 id") */
export const copyIdsWord = (n: number) => `Copy ${n} ${n === 1 ? "id" : "ids"}`;

export const ZOOM = { min: 0.5, max: 1.4, step: 0.1, default: 0.82 } as const;
const round2 = (n: number) => Math.round(n * 100) / 100;
/** − / + (§8.4): a step of 0.1 from where the zoom is, held inside 50–140 % (82 → 92 … 132 → 140; 82 → 72 … 52 → 50) */
export function zoomStep(k: number, dir: 1 | -1): number {
  return Math.min(ZOOM.max, Math.max(ZOOM.min, round2(k + dir * ZOOM.step)));
}
export const clampZoom = (k: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, k));
export const zoomLabel = (k: number) => `${Math.round(k * 100)}%`;

// ── types, colours, the legend (§8.5) ────────────────────────────────────────────────────────────────────────────
export type SockType = "video" | "image" | "text" | "json" | "number" | "audio";
export const TYPE_COLOR: Record<SockType, string> = {
  video: "oklch(0.72 0.15 60)",
  image: "oklch(0.64 0.13 250)",
  text: "oklch(0.66 0.14 150)",
  json: "oklch(0.62 0.15 310)",
  number: "oklch(0.58 0.02 260)",
  audio: "oklch(0.64 0.17 15)",
};
export const TYPE_NAME: Record<SockType, string> = { video: "Video", image: "Picture", text: "Text", json: "JSON", number: "Number", audio: "Sound" };
export const LEGEND: readonly { t: SockType; label: string }[] = (["video", "image", "text", "json", "number", "audio"] as const).map((t) => ({ t, label: TYPE_NAME[t] }));
/** an editor type word (graph.ts: "video", "images", "text", "switch", "choice", "character list", …) → the legend's type */
export function typeOf(word: string | null | undefined): SockType {
  const w = (word ?? "").toLowerCase();
  if (/video/.test(w)) return "video";
  if (/image|picture|photo|outfit|background|face|body/.test(w)) return "image";
  if (/audio|sound|voice/.test(w)) return "audio";
  if (/^(text|prompt|textarea|notes?)$/.test(w) || w.endsWith(" text")) return "text";
  if (/number|integer|slider|switch|boolean|seed|seconds/.test(w)) return "number";
  if (/choice|select/.test(w)) return "text";
  return "json";
}

// ── the Nodes tab (§8.2 "Node library") ──────────────────────────────────────────────────────────────────────────
/** what a click on a library row makes */
export type LibMake =
  | { kind: "input"; type: "video" | "image" | "text" | "number" | "boolean" }
  | { kind: "character" }
  | { kind: "llm" }
  | { kind: "model"; model: string; mediaKind: "image" | "video" | "audio" }
  | { kind: "upscale"; model: string }
  | { kind: "script" }
  | { kind: "output"; what: "video" | "pictures" };
export type LibItem = { id: string; name: string; desc: string; ins: SockType[]; out: SockType; make: LibMake };
export type LibGroup = { label: string; items: LibItem[] };
/** the default models a new AI node starts on (§8.5 "Fields of nodes added from the library") */
export const DEFAULT_MODELS = {
  image: "google/nano-banana-2/edit-developer",
  video: "alibaba/wan-3.0-prime/image-to-video",
  audio: "elevenlabs/v3/text-to-speech",
  upscale: "byteplus/video/upscaler",
} as const;
export const NODE_LIBRARY: readonly LibGroup[] = [
  {
    label: "Inputs",
    items: [
      { id: "clip", name: "Clip", desc: "A video to work from", ins: [], out: "video", make: { kind: "input", type: "video" } },
      { id: "picture", name: "Picture", desc: "A picture, or a set", ins: [], out: "image", make: { kind: "input", type: "image" } },
      { id: "text", name: "Text", desc: "Notes, or a prompt", ins: [], out: "text", make: { kind: "input", type: "text" } },
      { id: "number", name: "Number", desc: "A whole or decimal number", ins: [], out: "number", make: { kind: "input", type: "number" } },
      { id: "toggle", name: "Toggle", desc: "On or off", ins: [], out: "number", make: { kind: "input", type: "boolean" } },
    ],
  },
  { label: "Character", items: [{ id: "character", name: "Character", desc: "Face, body, outfit and voice", ins: [], out: "image", make: { kind: "character" } }] },
  {
    label: "AI models",
    items: [
      { id: "llm", name: "LLM", desc: "Gemini and others · text or JSON", ins: ["text", "image"], out: "json", make: { kind: "llm" } },
      { id: "image-model", name: "Image model", desc: "Qwen, Nano Banana, Flux", ins: ["text", "image"], out: "image", make: { kind: "model", model: DEFAULT_MODELS.image, mediaKind: "image" } },
      { id: "video-model", name: "Video model", desc: "Wan, Kling, Veo", ins: ["text", "image"], out: "video", make: { kind: "model", model: DEFAULT_MODELS.video, mediaKind: "video" } },
      { id: "audio-model", name: "Audio model", desc: "ElevenLabs, MiniMax", ins: ["text"], out: "audio", make: { kind: "model", model: DEFAULT_MODELS.audio, mediaKind: "audio" } },
      { id: "upscale", name: "Upscale", desc: "BytePlus Video Upscaler", ins: ["video"], out: "video", make: { kind: "upscale", model: DEFAULT_MODELS.upscale } },
    ],
  },
  { label: "Script", items: [{ id: "script", name: "Script", desc: "Any step: the agent writes it in JavaScript", ins: ["text"], out: "text", make: { kind: "script" } }] },
  {
    label: "Output",
    items: [
      { id: "save-video", name: "Save video", desc: "Keep the video", ins: ["video"], out: "video", make: { kind: "output", what: "video" } },
      { id: "save-pictures", name: "Save pictures", desc: "Keep the pictures", ins: ["image"], out: "image", make: { kind: "output", what: "pictures" } },
    ],
  },
];

/** the Nodes search: case-insensitive on name + description, every word; a group with no match is left out */
export function filterLibrary(q: string, groups: readonly LibGroup[] = NODE_LIBRARY): LibGroup[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return groups.map((g) => ({ ...g, items: [...g.items] }));
  return groups
    .map((g) => ({ ...g, items: g.items.filter((it) => words.every((w) => `${it.name} ${it.desc}`.toLowerCase().includes(w))) }))
    .filter((g) => g.items.length > 0);
}

type PriceRow = { usd: number; unit: string };
const pricedRows = (e: Pick<CatalogEntry, "price">): PriceRow[] => e.price.rows.filter((r) => r.usd > 0);
/** the cheapest priced row of a kind's models (the tools — upscalers — left out), optionally of one unit */
function cheapest(catalog: readonly Pick<CatalogEntry, "kind" | "task" | "price">[], kind: string, unit?: RegExp): number | null {
  let best: number | null = null;
  for (const e of catalog) {
    if (e.kind !== kind || e.task === "tools") continue;
    for (const r of pricedRows(e)) {
      if (unit && !unit.test(r.unit.trim().toLowerCase())) continue;
      if (best === null || r.usd < best) best = r.usd;
    }
  }
  return best;
}
/** a library row's price (paid kinds only; null = no price shown — a free node, or the catalog not read yet):
 *  the LLM's call on its default model (`llmCallUsd`, the catalog's own estimate), "from" the cheapest image / video /
 *  audio model of the catalog, the upscaler's own lowest rate */
export function nodePrice(
  item: Pick<LibItem, "make">,
  ctx: { catalog: readonly Pick<CatalogEntry, "id" | "kind" | "task" | "price">[] | null; llmCallUsd: number | null },
): string | null {
  const m = item.make;
  if (m.kind === "llm") return ctx.llmCallUsd && ctx.llmCallUsd > 0 ? `≈ ${fmtRate(ctx.llmCallUsd)} / call` : null;
  if (!ctx.catalog) return null;
  if (m.kind === "model") {
    if (m.mediaKind === "video") {
      const n = cheapest(ctx.catalog, "video", /^\/s/);
      return n ? `from ${fmtRate(n)} / s` : null;
    }
    if (m.mediaKind === "audio") {
      const n = cheapest(ctx.catalog, "audio", /1k/);
      return n ? `from ${fmtRate(n)} / 1K` : null;
    }
    const n = cheapest(ctx.catalog, "image");
    return n ? `from ${fmtRate(n)}` : null;
  }
  if (m.kind === "upscale") {
    const e = ctx.catalog.find((x) => x.id === m.model);
    const rows = e ? pricedRows(e) : [];
    if (!rows.length) return null;
    const r = rows.reduce((a, b) => (b.usd < a.usd ? b : a));
    const unit = /minute/i.test(r.unit) ? "min" : r.unit.replace(/^\//, "").trim();
    return `${fmtRate(r.usd)} / ${unit}`;
  }
  return null;
}

/** the new Script's template (§8.8 "A new Script from the library"): the two comment lines the spec shows, then a pass-
 *  through so the workflow stays valid (and saved) until the agent writes the step; `in` → OUT, both text */
export const SCRIPT_TEMPLATE = (): Record<string, unknown> => ({
  code: "// Tell the agent what this step does.\n// It writes the code and the sockets.\n({ in: text }) => ({ out: text })",
  ports: { inputs: [{ key: "in", type: "text" }], outputs: [{ key: "out", type: "text" }] },
});
/** a catalog model's name as a node / a line names it: its task words cut, "Wan-3.0-Prime" → "Wan 3.0 Prime" */
export const displayModelName = (name: string) => shortModelName(name).replace(/([A-Za-z0-9])-(?=\d|[A-Z])/g, "$1 ");

// ── a node added from the library: below the graph (the prototype: x 300 + (k mod 3) × 270, y 760 + ⌊k / 3⌋ × 120) ──
export function placeBelow(rects: readonly { x: number; y: number; w: number; h: number }[], k: number): { x: number; y: number } {
  const x0 = rects.length ? Math.min(...rects.map((r) => r.x)) : 20;
  const bottom = rects.length ? Math.max(...rects.map((r) => r.y + r.h)) : 0;
  return { x: Math.round(x0 + 280 + (k % 3) * 270), y: Math.round(bottom + 40 + Math.floor(k / 3) * 120) };
}

// ── run status from a run view (the toolbar) ────────────────────────────────────────────────────────────────────
export type RunLikeView = {
  status: string;
  counts: { items?: number; itemsDone?: number; itemsFailed?: number };
  children?: readonly { status: string }[];
};
const LIVE = new Set(["queued", "running", "paused"]);
/** the toolbar's status for the run on the board: live → Running · done of total; finished with failures → Done · …
 *  · n failed; a clean finish → none (the toast said it) */
export function runStatusOf(run: RunLikeView | null | undefined): ToolbarStatus | null {
  if (!run) return null;
  const kids = run.children ?? [];
  const total = run.counts.items ?? (kids.length || 1);
  const done = kids.length ? kids.filter((k) => k.status === "done").length : run.counts.itemsDone ?? (run.status === "done" ? 1 : 0);
  const failed = kids.length ? kids.filter((k) => k.status === "failed" || k.status === "cancelled").length : run.counts.itemsFailed ?? (run.status === "failed" ? 1 : 0);
  if (LIVE.has(run.status)) return { t: "running", done, total };
  if (failed > 0) return { t: "failed", done, total, failed };
  return null;
}

// ── the phone (design/handoff-phone-2026-10-12/CHANGES.md §5 "Workflows list", "Workflow editor") ────────────────
export const PHONE_WORDS = {
  back: "Back to Workflows",
  addNode: "Add a node",
  more: "More",
  close: "Close",
  closePresets: "Close the presets",
  closeMenu: "Close the menu",
  less: "Less",
  moreStep: "More",
  fit: "Fit",
  fitTip: "Fit the whole workflow",
  noPreset: "No preset",
  presetNote: "A preset is a workflow with its values saved.",
  copied: "Copied",
  changeInputs: "Change inputs",
  done: "Done",
  character: "Character",
  notes: "Notes",
  toastSystemEdit: "Read-only: your edit made a copy under Yours.",
} as const;
/** "Preset {name}[ · edited]" — the sub-bar switcher's accessible name */
export const presetAria = (name: string, edited: boolean) => `Preset ${name}${edited ? " · edited" : ""}`;
/** "Preset · {name}" — a list row's accessible name */
export const presetRowAria = (name: string) => `Preset · ${name}`;
/** the phone's shortened toasts (one line at 390 px): "{name} added below", "Read-only: your edit made a copy under Yours." */
export function phoneToast(text: string): string {
  if (text === WF_WORDS.toastSystemEdit) return PHONE_WORDS.toastSystemEdit;
  const m = /^(.*) added below · drag from a socket to wire it$/.exec(text);
  return m ? `${m[1]} added below` : text;
}
/** the phone board: the visible area under the 44 px sub-bar and over the 80 px run bar (the board's top is the strip's bottom) */
export const PHONE_BOARD = { sub: 44, bar: 80, min: 0.25, max: 1.4, open: 0.62 } as const;
/** the phone's zoom steps (25–140 %) */
export const phoneZoomStep = (k: number, dir: 1 | -1) => Math.min(PHONE_BOARD.max, Math.max(PHONE_BOARD.min, Math.round((k + dir * 0.1) * 100) / 100));
/** zoom to a node (the first tap — the phone's answer to node fields under 44 px): the node centred in the visible area at
 *  `k` (100 %): pan x = round((W − w·k) / 2 − x·k); pan y = round(44 + (H − h·k) / 2 − y·k) with H = the board − 44 − 80 */
export function focusView(n: { x: number; y: number; w: number; h: number }, board: { w: number; h: number }, k = 1): { x: number; y: number; k: number } {
  const H = board.h - PHONE_BOARD.sub - PHONE_BOARD.bar;
  return { k, x: Math.round((board.w - n.w * k) / 2 - n.x * k), y: Math.round(PHONE_BOARD.sub + (H - n.h * k) / 2 - n.y * k) };
}
/** Fit (phone): every node into the visible area less 12 px a side, at most 100 %, k rounded down to 0.01, centred */
export function fitPhone(rects: readonly { x: number; y: number; w: number; h: number }[], board: { w: number; h: number }): { x: number; y: number; k: number } {
  if (!rects.length) return { x: 0, y: PHONE_BOARD.sub, k: 1 };
  const x0 = Math.min(...rects.map((r) => r.x));
  const y0 = Math.min(...rects.map((r) => r.y));
  const x1 = Math.max(...rects.map((r) => r.x + r.w));
  const y1 = Math.max(...rects.map((r) => r.y + r.h));
  const W = board.w - 24;
  const H = board.h - PHONE_BOARD.sub - PHONE_BOARD.bar - 24;
  const k = Math.max(PHONE_BOARD.min, Math.floor(Math.min(1, W / Math.max(1, x1 - x0), H / Math.max(1, y1 - y0)) * 100) / 100);
  return { k, x: Math.round((board.w - (x1 - x0) * k) / 2 - x0 * k), y: Math.round(PHONE_BOARD.sub + (board.h - PHONE_BOARD.sub - PHONE_BOARD.bar - (y1 - y0) * k) / 2 - y0 * k) };
}
/** the phone's opening view: 62 %, the graph's top-left at the board's left edge, under the sub-bar */
export function openPhone(rects: readonly { x: number; y: number }[]): { x: number; y: number; k: number } {
  const k = PHONE_BOARD.open;
  const x0 = rects.length ? Math.min(...rects.map((r) => r.x)) : 0;
  const y0 = rects.length ? Math.min(...rects.map((r) => r.y)) : 0;
  return { k, x: Math.round(12 - x0 * k), y: Math.round(PHONE_BOARD.sub + 16 - y0 * k) };
}
/** the list's search (phone §5 "Workflows list"): name + chain, case-insensitive; a workflow stays when one of its
 *  presets matches — then only the matching presets show, unless the workflow itself matches */
export function listMatch<P extends { name: string }>(q: string, w: { name: string; chain: string }, presets: readonly P[]): { show: boolean; presets: P[] } {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { show: true, presets: [...presets] };
  const hit = (s: string) => words.every((x) => s.toLowerCase().includes(x));
  if (hit(`${w.name} ${w.chain}`)) return { show: true, presets: [...presets] };
  const ps = presets.filter((p) => hit(p.name));
  return { show: ps.length > 0, presets: ps };
}

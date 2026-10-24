// A node in Hairline — its PURE parts (slice U3b, 2026-10-12; design/handoff-agent-2026-10-12/CHANGES.md §8.5–8.8, the
// prototypes Workflows.dc.html / WF-States.dc.html; the Hairline README §3 for the socket rows and the wire geometry).
// No React, no network: Node.tsx, Canvas.tsx, useEditorState's node views and the golden (scripts/editor-ui-golden.mts
// §L) read these.
//   the geometry — the header 30, the socket block (padding 4, rows of 22), the socket centre at top + 45 + 22·i (the
//     wires end there, nothing is measured), the node's widths, its height estimated for Tidy / Fit (fieldH);
//   the header — titleOf (a paid node: its MODEL — "Wan 3.0 Prime"; a free one: its own title / the input's label; the
//     Output: "Save video" / "Save pictures"), the right slot (a paid node: its price; a free one: its type tag — never a
//     price), the dot (ink on a paid node, faint on a free one);
//   the sockets vs the fields — splitPorts: a port that is wired, or that carries media / JSON (nothing to type), is a
//     socket row; every other argument is a small field on the node (select, stepper, toggle, a library pick, a read-only
//     value), and only prompts, notes and code get a big box (§8.13);
//   the numbers — stepShown ("0.20" under a step of 1, "4170" otherwise), stepBy;
//   the refused wire — refusedWords ("A clip can’t go into Picture: Gemini reads pictures here. A Script can pick
//     frames.") from what the wire carries, the socket's type name (the legend's) and what the field takes (the
//     validator's own type rule — graph.ts fieldTakes / wireTakes; no conversion added, open point 7);
//   the states — stateOf (idle · selected · running · done · failed · missing · writing) and the header's right slot for
//     each (§8.6's table).

import type { InputSpec, StepSpec } from "@/lib/workflows/types";
import type { Carry, FieldLike, InPort, OutPort } from "./graph";
import { TYPE_NAME, aOrAn, typeOf, type SockType } from "./screenView";

export const SOCK = { header: 30, pad: 4, row: 22 } as const;
/** a socket's centre, from the node's top (§8.5: top + 45 + 22 × index) */
export const socketY = (i: number) => SOCK.header + SOCK.pad + SOCK.row / 2 + SOCK.row * i;
/** the node's width by what it is (§8.5: 180–290; 220 for a node added from the library) */
export function nodeWidth(role: "input" | "step" | "output", kind?: string): number {
  if (role === "input") return 210;
  if (role === "output") return 190;
  if (kind === "script") return 280;
  return 240;
}
export const ADDED_W = 220;

export const PAID = new Set(["llm", "model", "gpu"]);
export const isPaidKind = (kind: string | null | undefined) => !!kind && PAID.has(kind);

// ── the header ──────────────────────────────────────────────────────────────────────────────────────────────────
/** a free node's type tag (§8.5 "Copy (right slot of the header, idle)": Input · Character · Text · Script · Number ·
 *  Output) — an input by its type, a step by its kind */
export function inputTag(i: Pick<InputSpec, "type" | "item">): string {
  if (i.type === "text") return "Text";
  if (i.type === "number") return "Number";
  if (i.type === "boolean") return "Toggle";
  if (i.type === "character" || (i.type === "list" && i.item === "character")) return "Character";
  return "Input";
}
export function stepTag(kind: string): string {
  switch (kind) {
    case "script":
      return "Script";
    case "template":
      return "Text";
    case "character":
      return "Character";
    case "measure":
      return "Measure";
    case "workflow":
      return "Workflow";
    default:
      return kind.charAt(0).toUpperCase() + kind.slice(1);
  }
}
/** the Output node's title by its first output: "Save video" / "Save pictures" / "Output" */
export function outputTitle(kind: "video" | "image" | "audio" | null): string {
  return kind === "video" ? "Save video" : kind === "image" ? "Save pictures" : kind === "audio" ? "Save sound" : "Output";
}

// ── sockets and fields ──────────────────────────────────────────────────────────────────────────────────────────
/** the field kinds a value is typed into (the rest — files, JSON, anything — come by a wire) */
const TYPED = new Set(["select", "integer", "number", "slider", "boolean", "text", "textarea"]);
/** a port as a field on the node, or a socket row: a wired port and a port nothing can be typed into are sockets */
export function isFieldPort(p: Pick<InPort, "state" | "field" | "name">): boolean {
  if (p.state === "wired" || p.state === "gone" || !p.field) return false;
  if (p.name.startsWith("$")) return false;
  return TYPED.has(p.field.kind);
}
/** the in-ports split: the socket rows (in order) and the fields */
export function splitPorts<P extends Pick<InPort, "state" | "field" | "name" | "shown">>(ins: readonly P[]): { sockets: P[]; fields: P[] } {
  const sockets: P[] = [];
  const fields: P[] = [];
  for (const p of ins) (isFieldPort(p) ? fields : sockets).push(p);
  return { sockets, fields };
}
/** a socket's type for its colour: an in-port by its field, an out-port by its type word */
export const inSockType = (p: Pick<InPort, "field" | "type">): SockType => typeOf(p.type || (p.field ? p.field.kind : "json"));
export const outSockType = (p: Pick<OutPort, "type">): SockType => typeOf(p.type);
/** the rows a node draws: max(inputs, outputs, 1) (§8.5) */
export const rowsOf = (ins: number, outs: number) => Math.max(ins, outs, 1);

/** a big box: prompts, notes, code (§8.5 "Big boxes are only for prompts, notes and code") */
export const isBigText = (f: Pick<FieldLike, "kind" | "widget" | "maxLength">) =>
  f.kind === "textarea" || ["notes", "prompt", "extra", "textarea", "code"].includes(f.widget ?? "") || (f.maxLength ?? 0) > 200;

// ── numbers (the stepper) ───────────────────────────────────────────────────────────────────────────────────────
/** §8.5 "Stepper": a step below 1 shows 2 decimals ("0.20"), otherwise a whole number ("4170") */
export function stepShown(v: number | null | undefined, step: number): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return step < 1 ? v.toFixed(2) : String(Math.round(v));
}
/** ◀ / ▶: the step added / taken, held inside min–max, rounded to the step's decimals */
export function stepBy(v: number | null | undefined, step: number, dir: 1 | -1, min?: number, max?: number): number {
  const base = typeof v === "number" && Number.isFinite(v) ? v : (min ?? 0);
  const d = step < 1 ? Math.max(2, String(step).split(".")[1]?.length ?? 2) : 0;
  let n = Number((base + dir * step).toFixed(d));
  if (min !== undefined) n = Math.max(min, n);
  if (max !== undefined) n = Math.min(max, n);
  return n;
}
/** the stepper's step for a field: its own, else 1 for a whole number, 0.1 for a number between 0 and 2 (a
 *  temperature), else 1 */
export function stepOf(f: Pick<FieldLike, "kind" | "step" | "min" | "max">): number {
  if (typeof f.step === "number" && f.step > 0) return f.step;
  if (f.kind === "integer") return 1;
  if (f.max !== undefined && f.max <= 2) return 0.1;
  return 1;
}

// ── the refused wire (§8.7) ─────────────────────────────────────────────────────────────────────────────────────
/** what a wire carries, in the chip's words ("clip", "picture", "sound", "text") — with its article */
export function whatWords(c: Carry): string {
  switch (c.t) {
    case "media":
      return c.media === "video" ? "A clip" : c.media === "image" ? "A picture" : c.media === "audio" ? "A sound" : "A file";
    case "mediaList":
      return c.media === "video" ? "A list of clips" : c.media === "image" ? "A set of pictures" : c.media === "audio" ? "A list of sounds" : "A list of files";
    case "text":
      return "Text";
    case "number":
      return "A number";
    case "boolean":
      return "A switch";
    case "select":
      return "A choice";
    case "entity":
      return `${aOrAn(c.name) === "an" ? "An" : "A"} ${c.name}`;
    case "job":
      return "A job";
    case "list":
      return "A list";
    default:
      return "A value";
  }
}
/** what a field takes, in the chip's words (the validator's fieldWords, as the product says them) */
export function takesWords(f: Pick<FieldLike, "kind" | "accept">): string {
  switch (f.kind) {
    case "upload":
      return f.accept === "video" ? "a clip" : f.accept === "image" ? "a picture" : f.accept === "audio" ? "a sound" : "a file";
    case "uploads":
      return f.accept === "video" ? "clips" : f.accept === "image" ? "pictures" : f.accept === "audio" ? "sounds" : "files";
    case "text":
    case "textarea":
      return "text";
    case "integer":
    case "number":
    case "slider":
      return "a number";
    case "boolean":
      return "on or off";
    case "select":
      return "one of its options";
    default:
      return "a value";
  }
}
/** the socket type name of a field (the legend's: Video, Picture, Text, JSON, Number, Sound) */
export function fieldTypeName(f: Pick<FieldLike, "kind" | "accept">): string {
  const t: SockType =
    f.kind === "upload" || f.kind === "uploads"
      ? f.accept === "video"
        ? "video"
        : f.accept === "image"
          ? "image"
          : f.accept === "audio"
            ? "audio"
            : "json"
      : f.kind === "text" || f.kind === "textarea" || f.kind === "select"
        ? "text"
        : f.kind === "integer" || f.kind === "number" || f.kind === "slider" || f.kind === "boolean"
          ? "number"
          : "json";
  return TYPE_NAME[t];
}
/** the node's short name in the chip: a model's first word ("Gemini", "Wan"), else the node's title */
export const shortNodeName = (title: string, paid: boolean) => (paid ? title.trim().split(/\s+/)[0] || title : title);
/** "A {what} can’t go into {type}: {why}." + an optional fix — the validator's type rule decides (no conversion is
 *  added): an LLM "reads … here", any other node "needs …"; a clip into a picture: "A Script can pick frames." */
export function refusedWords(c: Carry, f: Pick<FieldLike, "kind" | "accept">, node: { title: string; kind: string | null }): string {
  const paid = isPaidKind(node.kind);
  const who = shortNodeName(node.title, paid);
  const why = node.kind === "llm" ? `${who} reads ${takesWords(f)} here` : `${who} needs ${takesWords(f)}`;
  const fix = c.t === "media" && c.media === "video" && (f.kind === "upload" || f.kind === "uploads") && f.accept === "image" ? " A Script can pick frames." : "";
  return `${whatWords(c)} can’t go into ${fieldTypeName(f)}: ${why}.${fix}`;
}

// ── the states (§8.6) ───────────────────────────────────────────────────────────────────────────────────────────
export type NodeState = "idle" | "running" | "done" | "failed" | "missing" | "writing";
export type Counts = { done: number; failed: number; running: number; total: number };
/** the header's right slot for a state: the price / tag at rest; "11 of 28" running; a tick + "28" done ("" for an
 *  input: the tick alone); "26 done ·" + "2 failed" failed; "writing" */
export function rightSlot(state: NodeState, rest: string | null, counts: Counts | null, isInput: boolean): { text: string; red: string | null; tick: boolean; spark: boolean } {
  switch (state) {
    case "running":
      return { text: counts ? `${counts.done} of ${counts.total}` : (rest ?? ""), red: null, tick: false, spark: false };
    case "done":
      return { text: isInput || !counts ? "" : String(counts.done), red: null, tick: true, spark: false };
    case "failed":
      return { text: counts ? `${counts.done} done ·` : "", red: `${counts?.failed ?? 1} failed`, tick: false, spark: false };
    case "writing":
      return { text: "writing", red: null, tick: false, spark: true };
    default:
      return { text: rest ?? "", red: null, tick: false, spark: false };
  }
}
/** a node's state from its run counts, its problems and the agent */
export function stateOf(p: { writing: boolean; counts: Counts | null; motion: "queued" | "running" | "done" | "failed" | null; missing: boolean }): NodeState {
  if (p.writing) return "writing";
  if (p.counts && p.counts.failed > 0 && p.counts.running === 0 && p.counts.done + p.counts.failed >= p.counts.total) return "failed";
  if (p.motion === "failed") return "failed";
  if (p.counts && (p.counts.running > 0 || (p.counts.done > 0 && p.counts.done + p.counts.failed < p.counts.total))) return "running";
  if (p.motion === "running") return "running";
  if (p.motion === "done" || (p.counts && p.counts.total > 0 && p.counts.done === p.counts.total)) return "done";
  if (p.missing) return "missing";
  return "idle";
}
/** the output id of a batch item: "c-005" (clips), "p-012" (pictures) — the run view's address */
export const itemId = (index: number, noun: "clip" | "picture" = "clip") => `${noun === "picture" ? "p" : "c"}-${String(index + 1).padStart(3, "0")}`;
/** the failed error's one line (the stored error verbatim — open point 14) and its tooltip ("c-005, c-021: …") */
export function errorWords(errors: readonly { item: string; error: string }[]): { line: string; tip: string } | null {
  if (!errors.length) return null;
  const first = errors[0].error;
  return { line: first, tip: `${errors.map((e) => e.item).join(", ")}: ${first}` };
}

// ── the agent writing a script (§8.8) ───────────────────────────────────────────────────────────────────────────
export const AGENT_WORDS = {
  /** §8.8 "Agent line": the fallback (the agent's own sentence — "Rewriting this step: …" — comes with the in-app agent, A3) */
  writing: "Writing this step.",
  stop: "Stop",
  askChange: "Ask for a change",
  readOnly: "read-only while it writes",
  addInput: "+ input",
  addOutput: "+ output",
  addInputTip: "Add an input socket",
  addOutputTip: "Add an output socket",
  byAgent: "JavaScript · by the agent",
  copyIds: "Copy ids",
} as const;
/** the code box's reserved height while the code streams in (§8.8: lines × 15.75 + 14) */
export const codeMinH = (code: string) => Math.round(code.split("\n").length * 15.75 + 14);
/** the ports a new declaration adds (the "new" pulse) */
export function addedPorts(before: { inputs: { key: string }[]; outputs: { key: string }[] } | null, after: { inputs: { key: string }[]; outputs: { key: string }[] }): string[] {
  const had = new Set([...(before?.inputs ?? []), ...(before?.outputs ?? [])].map((p) => p.key));
  return [...after.inputs, ...after.outputs].map((p) => p.key).filter((k) => !had.has(k));
}

// ── the height (Tidy and Fit need it; the wires do not) ────────────────────────────────────────────────────────────
export type FieldBox =
  | { k: "small" }
  | { k: "text"; chars: number }
  | { k: "code"; lines: number }
  | { k: "preview"; h: number }
  | { k: "thumbs" }
  | { k: "note" }
  | { k: "agent" }
  | { k: "row" };
/** a field's height at width w (the big boxes up to 200 px — they scroll inside) */
export function fieldH(f: FieldBox, w: number): number {
  switch (f.k) {
    case "small":
      return 22;
    case "text": {
      const perLine = Math.max(10, Math.floor((w - 32) / 5.6));
      return Math.min(200, Math.ceil(Math.max(1, f.chars) / perLine) * 16 + 12);
    }
    case "code":
      return Math.min(200, Math.round(f.lines * 15.75 + 14));
    case "preview":
      return f.h;
    case "thumbs":
      return 64;
    case "note":
      return 14;
    case "agent":
      return 40;
    case "row":
      return 22;
  }
}
/** the node's height: the header, the socket rows, the fields (gap 4, padding 0 8 8), the needs / error block */
export function nodeHeight(p: { rows: number; fields: readonly FieldBox[]; w: number; block: "none" | "needs" | "error" }): number {
  const sockets = SOCK.pad * 2 + SOCK.row * p.rows;
  const fields = p.fields.length ? p.fields.reduce((a, f) => a + fieldH(f, p.w), 0) + 4 * (p.fields.length - 1) + 8 : 0;
  const block = p.block === "needs" ? 32 : p.block === "error" ? 58 : 0;
  return SOCK.header + sockets + fields + block;
}

/** a step's literal (a `{ $literal }` unwrapped) */
export const literalOf = (s: Pick<StepSpec, "with">, key: string): unknown => {
  const v = s.with?.[key];
  return v && typeof v === "object" && !Array.isArray(v) && "$literal" in (v as object) ? (v as { $literal: unknown }).$literal : v;
};

// ── the fields on a node (§8.5 "Fields": every argument is one of these) ─────────────────────────────────────────
/** where a field's value lives: a step's own `with` (a definition edit — a system workflow's first one makes the copy),
 *  or an input's run value (the run's values / the preset — never a definition edit) */
export type FieldSrc = { t: "with"; step: string; port: string } | { t: "value"; input: string };
/** a select's option; a model menu's (AR4, 2026-10-24) may carry the twin's "for" line (`sub`), the ★ of a favourite and
 *  its group's words (Favourites · Important · Others — catalogView.modelMenuOptions) */
export type SelectOption = { value: string | number | boolean; label: string; sub?: string; star?: boolean; group?: string };
export type NodeField =
  | { k: "select"; label: string; src: FieldSrc; options: SelectOption[]; def?: unknown; selector?: "llm" | "model" }
  | { k: "stepper"; label: string; src: FieldSrc; step: number; min?: number; max?: number; def?: unknown }
  | { k: "toggle"; label: string; src: FieldSrc; def?: unknown }
  | { k: "line"; label: string; src: FieldSrc; def?: unknown }
  | { k: "text"; label: string; src: FieldSrc; def?: unknown; placeholder?: string }
  | { k: "code"; text: string }
  | { k: "value"; label: string; text: string }
  | { k: "lib"; label: string; what: "outfit" | "background"; src: FieldSrc; tip: string }
  | { k: "media"; label: string; what: "clip" | "picture"; input: string }
  | { k: "people"; input: string }
  | { k: "character"; input: string }
  | { k: "preview"; w: number; h: number; url: string }
  | { k: "thumbs"; srcs: string[] }
  | { k: "note"; text: string }
  | { k: "adapt"; step: string }
  | { k: "more"; n: number; open: boolean };

/** a port's label on the node: lower case words ("enable thinking"), the LLM's images "pictures" */
export const fieldLabel = (p: Pick<InPort, "label">) => p.label.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
/** the fields a step never shows on the board (its bookkeeping) */
export const QUIET_FIELDS: readonly string[] = ["usdOnRow", "vars", "budget", "note", "code", "ports"];
/** one port as its field (null = not a field: a socket, or a field the node never shows) */
export function portField(p: Pick<InPort, "name" | "label" | "field" | "state">, src: FieldSrc): NodeField | null {
  const f = p.field;
  if (!f || p.state === "wired" || p.state === "gone") return null;
  const label = fieldLabel(p);
  const def = f.default;
  switch (f.kind) {
    case "select":
      return { k: "select", label, src, def, options: (f.options ?? []).map((o) => ({ value: o.value as string | number | boolean, label: String(o.label ?? o.value) })) };
    case "integer":
    case "number":
    case "slider":
      return { k: "stepper", label, src, def, step: stepOf(f), ...(f.min !== undefined ? { min: f.min } : {}), ...(f.max !== undefined ? { max: f.max } : {}) };
    case "boolean":
      return { k: "toggle", label, src, def };
    case "text":
    case "textarea":
      return isBigText(f) ? { k: "text", label, src, def } : { k: "line", label, src, def };
    default:
      return null;
  }
}
/** is this port drawn as a field on the node (shown) — a set value, a required one, or one the step asks for that is not
 *  advanced; the rest wait behind "+ n more" */
export const fieldShown = (p: Pick<InPort, "name" | "state" | "required" | "relevant" | "field">, expanded: boolean) =>
  !QUIET_FIELDS.includes(p.name) && (expanded || p.state === "set" || p.required || (p.relevant && !p.field?.advanced));
/** a JSON field with a literal: the read-only value ("answer · wan_replace_analysis" for a response format) */
export function jsonValueField(p: Pick<InPort, "name" | "label" | "field" | "state">, literal: unknown): NodeField | null {
  if (!p.field || p.field.kind !== "json" || p.state !== "set" || QUIET_FIELDS.includes(p.name)) return null;
  if (p.name === "response_format") {
    const r = literal as { json_schema?: { name?: unknown }; type?: unknown } | null;
    const name = r && typeof r === "object" ? (typeof r.json_schema?.name === "string" ? r.json_schema.name : typeof r.type === "string" ? r.type : "{…}") : "{…}";
    return { k: "value", label: "answer", text: name };
  }
  const text = Array.isArray(literal) ? `[${literal.length}]` : literal && typeof literal === "object" ? "{…}" : String(literal ?? "");
  return { k: "value", label: fieldLabel(p), text };
}
/** an input's field(s), by its type (the run's value — the preset's) */
export function inputFields(i: Pick<InputSpec, "key" | "type" | "item" | "options" | "widget" | "min" | "max" | "step" | "default" | "maxLength">): NodeField[] {
  const src: FieldSrc = { t: "value", input: i.key };
  const label = "value";
  switch (i.type) {
    case "video":
      return [{ k: "media", label: "clip", what: "clip", input: i.key }];
    case "image":
      return [{ k: "media", label: "picture", what: "picture", input: i.key }];
    case "text":
      return [["notes", "prompt", "extra"].includes(i.widget ?? "") || (i.maxLength ?? 0) > 200 ? { k: "text", label: "text", src, def: i.default } : { k: "line", label: "text", src, def: i.default }];
    case "number":
      return [{ k: "stepper", label, src, def: i.default, step: typeof i.step === "number" && i.step > 0 ? i.step : 1, ...(i.min !== undefined ? { min: i.min } : {}), ...(i.max !== undefined ? { max: i.max } : {}) }];
    case "boolean":
      return [{ k: "toggle", label: "on", src, def: i.default }];
    case "select":
      return [{ k: "select", label: "choice", src, def: i.default, options: (i.options ?? []).map((o) => ({ value: o, label: String(o) })) }];
    case "character":
      return [{ k: "character", input: i.key }];
    case "list":
      if (i.item === "character") return [{ k: "people", input: i.key }];
      return [];
    case "outfit":
    case "background":
      return [{ k: "lib", label: i.type, what: i.type, src, tip: i.type === "outfit" ? "Pick in the Library · opens in “outfits”" : "Pick in the Library · opens in “backgrounds”" }];
    default:
      return [];
  }
}
/** a field's box for the height estimate */
export function fieldBox(f: NodeField, literalText: string | null): FieldBox {
  switch (f.k) {
    case "text":
      return { k: "text", chars: (literalText ?? "").length || 20 };
    case "code":
      return { k: "code", lines: f.text.split("\n").length };
    case "preview":
      return { k: "preview", h: f.h };
    case "thumbs":
      return { k: "thumbs" };
    case "note":
    case "more":
      return { k: "note" };
    case "people":
      return { k: "preview", h: 22 + 4 + 22 + 4 + 64 };
    default:
      return { k: "small" };
  }
}

// ── a step as the board draws it (pure: the golden builds the real system workflows' nodes with it) ───────────────
const KIND_TITLE: Record<string, string> = { llm: "LLM", model: "Model", gpu: "GPU", script: "Script", template: "Template", measure: "Measure", character: "Character", workflow: "Workflow" };
const SELECTOR: Record<string, readonly string[]> = { llm: ["model"], model: ["model"], gpu: ["worker"], workflow: ["workflow"] };
const SCRIPT_OWN: readonly string[] = ["code", "ports"];
const fmt3 = (usd: number) => {
  let s = usd >= 1 ? usd.toFixed(2) : String(Number(usd.toPrecision(3)));
  if (!s.includes(".")) s += ".00";
  else if (s.split(".")[1].length < 2) s += "0";
  return `$${s}`;
};
export type StepParts = {
  title: string;
  /** the header's right slot at rest: a paid node's price, a free node's tag (never a price) */
  slot: string | null;
  paid: boolean;
  /** the step's own name ("Who is who") — on a paid node the title is the model's, so it is a note under the header */
  tip: string | null;
  sockets: InPort[];
  outs: OutPort[];
  fields: NodeField[];
  /** ports behind "+ n more" */
  hidden: number;
};
/** a step's header, socket rows and fields (§8.5): `ports` = graph.ts boardPorts; the names and prices come in */
export function stepParts(
  s: StepSpec,
  ports: { ins: InPort[]; outs: OutPort[] },
  o: {
    expanded: boolean;
    head: { model: string | null };
    llmName?: string | null;
    llmCallUsd?: number | null;
    model?: { name: string; price: string } | null;
    gpuUsd?: number | null;
  },
): StepParts {
  const paid = isPaidKind(s.kind);
  const own = s.title?.trim() || null;
  let title = own ?? KIND_TITLE[s.kind] ?? s.kind;
  let slot: string | null = stepTag(s.kind);
  if (s.kind === "llm") {
    title = o.llmName ?? o.head.model ?? "LLM";
    slot = o.llmCallUsd && o.llmCallUsd > 0 ? `≈ ${fmt3(o.llmCallUsd)} / call` : null;
  } else if (s.kind === "model") {
    title = o.model?.name ?? own ?? "Model";
    slot = o.model?.price ?? null;
  } else if (s.kind === "gpu") {
    title = (o.head.model ?? own ?? "GPU").replace(/ swap$/, "");
    slot = o.gpuUsd && o.gpuUsd > 0 ? `≈ ${fmt3(o.gpuUsd)} / picture` : null;
  }
  const fields: NodeField[] = [];
  // the step's own name under the header — not a title that only says the kind and the model ("Model · Wan …")
  // (nor a short form of the model's own name — "Wan 3.0" on Wan 3.0 Prime)
  const words = (x: string) => x.toLowerCase().replace(/[^a-z0-9.]+/g, " ").trim().split(" ").filter(Boolean);
  const agrees = !!own && words(own).every((w) => words(title).includes(w));
  if (paid && own && own !== title && !agrees && !/^(LLM|Model|GPU) · /.test(own)) fields.push({ k: "note", text: own });
  if (s.kind === "llm" || s.kind === "model") fields.push({ k: "select", label: "model", src: { t: "with", step: s.key, port: "model" }, options: [], selector: s.kind === "llm" ? "llm" : "model" });
  if (s.kind === "gpu") fields.push({ k: "value", label: "worker", text: o.head.model ?? "" });
  if (s.kind === "workflow") fields.push({ k: "value", label: "workflow", text: o.head.model ?? "" });
  const sel = SELECTOR[s.kind] ?? [];
  const sockets: InPort[] = [];
  let hidden = 0;
  for (const p of ports.ins) {
    if (sel.includes(p.name)) continue;
    if (s.kind === "script") {
      // a script's ports are the ones the agent declared: every one a socket
      if (!SCRIPT_OWN.includes(p.name)) sockets.push(p);
      continue;
    }
    if (isFieldPort(p)) {
      if (!fieldShown(p, o.expanded)) {
        hidden++;
        continue;
      }
      const f = portField(p, { t: "with", step: s.key, port: p.name });
      if (f) fields.push(f);
      continue;
    }
    // the step's bookkeeping (a budget stand-in, the cost-on-the-row switch, a note) never draws unless a wire feeds it
    if (QUIET_FIELDS.includes(p.name) && !o.expanded) {
      hidden++;
      continue;
    }
    const jv = jsonValueField(p, literalOf(s, p.name));
    if (jv) {
      if (fieldShown(p, o.expanded)) fields.push(jv);
      else hidden++;
      continue;
    }
    if (p.state === "wired" || p.state === "gone" || p.name.startsWith("$") || p.required || (p.shown && p.field?.kind !== "json")) sockets.push(p);
    else hidden++;
  }
  if (s.kind === "script") {
    const code = literalOf(s, "code");
    fields.push({ k: "code", text: typeof code === "string" ? code : "" }, { k: "adapt", step: s.key });
  }
  if (s.kind === "template" && typeof literalOf(s, "text") === "string" && !fields.some((f) => f.k === "text")) fields.push({ k: "text", label: "text", src: { t: "with", step: s.key, port: "text" } });
  const outs = ports.outs.filter((x) => x.shown);
  hidden += ports.outs.length - outs.length;
  if (hidden > 0 || o.expanded) fields.push({ k: "more", n: hidden, open: o.expanded });
  return { title, slot, paid, tip: own, sockets, outs, fields, hidden };
}

// ── resize from any corner (Daniel, 2026-10-12: "resizable from ALL FOUR corners, in both directions") ──────────────
export type Corner = "tl" | "tr" | "bl" | "br";
export const RESIZE_MIN_W = 180;
/** the node's smallest height: its header and its socket rows (the fields scroll inside a node made shorter) */
export const minNodeH = (rows: number) => SOCK.header + SOCK.pad * 2 + SOCK.row * Math.max(1, rows);
/** a corner dragged by (dx, dy) board px: the OPPOSITE corner stays put — a left / top corner moves the origin while the
 *  node shrinks or grows; width and height keep their minimums (the origin stops where the minimum is reached) */
export function resizeFrom(
  corner: Corner,
  r: { x: number; y: number; w: number; h: number },
  dx: number,
  dy: number,
  min: { w: number; h: number } = { w: RESIZE_MIN_W, h: 60 },
): { x: number; y: number; w: number; h: number } {
  const left = corner === "tl" || corner === "bl";
  const top = corner === "tl" || corner === "tr";
  const w = Math.max(min.w, Math.round(left ? r.w - dx : r.w + dx));
  const h = Math.max(min.h, Math.round(top ? r.h - dy : r.h + dy));
  return { x: left ? r.x + (r.w - w) : r.x, y: top ? r.y + (r.h - h) : r.y, w, h };
}

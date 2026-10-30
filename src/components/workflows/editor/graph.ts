// The editor's graph (slice U4, 2026-10-07 — the designer's handoff design/handoff-workflows-2026-10-07/CHANGES.md "Editor
// `/workflows/<id>` — direction A" + "Editor · turn 4 (Daniel's board notes)"; Daniel on the canvas draft: "I love this, this
// is what we need to do"). PURE and client-safe: the canvas, the inspector, the banner and scripts/editor-ui-golden.mts all
// read it. The DEFINITION is the source of truth (src/lib/workflows/types.ts); the graph is a view over it:
//   nodes  = the inputs (one out-port each, named by the key) · the steps (in list order, numbered 1…) · "$outputs"
//   wires  = the references: every `$inputs.x…` / `$steps.k.outputs.y…` in a step's `with` (at any depth — a list entry,
//            an object's key: `images[1]`, `characters[0].characterId`), a step's `map` (port "$map") and `when` (port
//            "$when"), and every output's `from` (the "$outputs" node, port = the output's key). A reference with a path
//            past the port (`$steps.who.outputs.job.characters[0].face.url`) keeps it as the wire's `tail`.
//   edits  = connect / disconnect / setWith / add / remove — each rewrites the definition (a wire IS its reference);
//            graphToDefinition re-derives every reference from the wires, so definition → graph → definition is the
//            identity (the golden checks it on the four built-ins).
// Port types: what a port carries is the validator's own table (validate.ts rule 9: `inputShape` / `outputShape` /
// `takes`, restated here as `inputCarry` / `outputCarry` / `fieldTakes` — the golden holds the two equal on every pair);
// drawing a NEW wire is stricter: "a wire only takes the same type" (`wireTakes`: video ↔ video, image ↔ image / a list
// of images (appended), text ↔ text, json ↔ anything, a character ↔ a character field).
// The words are the handoff's, verbatim where it gives them ("1 problem · step 3 needs a video — nothing gives one",
// "the clip’s wire has nowhere to go — Claude Sonnet 5.5 doesn’t read video", "No problems · 4 steps · every wire
// matches its type"); the provider is never named (model names only).
// RAW (slice S4a, 2026-10-07 — docs/WORKFLOWS_RAW.md; Daniel: "the point of this is to be able to see the exact prompt that
// goes into every LLM"; "a node would also need to accept some sort of script… the agent can also change the script"): an
// `llm` step's fields ARE the request — `model` the selector; `user` / `parts` / `images` (printed "pictures") / `video` /
// `audio` ports; `system`, `response_format`, the sampling fields inspector-only — and a `script` step's ports are the ones
// its `with.ports` declares, read HERE client-side (`scriptShape`, mirroring nodes/script.ts readPorts + its kind table) so
// the board redraws the moment the declaration changes. The named calls and helpers of the first build are gone from the
// board (a template is plain text with {{blanks}}; its one-option field stays hidden).

import {
  KEY_RE,
  OUTPUTS_NODE_KEY,
  OUTPUT_TYPES,
  isLiteralWrapper,
  isRef,
  parseRef,
  type InputSpec,
  type InputType,
  type OutputSpec,
  type OutputType,
  type RunView,
  type StepSpec,
  type StepStatus,
  type ValidationError,
  type WorkflowDefinition,
} from "@/lib/workflows/types";
import type { FieldSpec } from "@/lib/models/types";
import { stepDeps, topoOrder } from "@/lib/workflows/graph";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

// ── node ids ─────────────────────────────────────────────────────────────────────────────────────────────────────
export const OUT_ID = OUTPUTS_NODE_KEY;
export const inId = (key: string) => `in:${key}`;
export const stId = (key: string) => `st:${key}`;
export type NodeRole = "input" | "step" | "output";
export function parseNodeId(id: string): { role: NodeRole; key: string } {
  if (id === OUT_ID) return { role: "output", key: OUT_ID };
  if (id.startsWith("in:")) return { role: "input", key: id.slice(3) };
  return { role: "step", key: id.startsWith("st:") ? id.slice(3) : id };
}
/** the board's key for a node (types.ts BoardSchema: inputs and steps by their key, the outputs node "$outputs"); a step
 *  whose key an input also has (the Carousel's `plan` — the engine tells $inputs.plan from $steps.plan) is "$step:<key>",
 *  so the two never share a place on the board (S4a, 2026-10-07) */
export const STEP_BOARD_PREFIX = "$step:";
export function boardKeyOf(id: string, def?: Pick<WorkflowDefinition, "inputs">): string {
  const { role, key } = parseNodeId(id);
  return role === "step" && def?.inputs.some((i) => i.key === key) ? `${STEP_BOARD_PREFIX}${key}` : key;
}
/** a board key back to its node id */
export function nodeIdOfBoardKey(def: Pick<WorkflowDefinition, "inputs">, key: string): string {
  if (key === OUTPUTS_NODE_KEY) return OUT_ID;
  if (key.startsWith(STEP_BOARD_PREFIX)) return stId(key.slice(STEP_BOARD_PREFIX.length));
  return def.inputs.some((i) => i.key === key) ? inId(key) : stId(key);
}

/** the step's number on the board (1-based, list order) */
export const stepNumber = (def: Pick<WorkflowDefinition, "steps">, key: string) => def.steps.findIndex((s) => s.key === key) + 1;

// ── references ↔ wire ends ───────────────────────────────────────────────────────────────────────────────────────
export type Seg = string | number;
export type WireFrom = { node: string; port: string; tail: string };
export type WireTo = { node: string; port: string; at: Seg[] };
export type Wire = { id: string; from: WireFrom; to: WireTo; ref: string };
export const MAP_PORT = "$map";
export const WHEN_PORT = "$when";

export const formatTail = (path: readonly Seg[]) => path.map((p) => (typeof p === "number" ? `[${p}]` : `.${p}`)).join("");

/** a reference → where its wire starts (null: `$item…`, `$run.id`, or a malformed step reference) */
export function refFrom(ref: string): WireFrom | null {
  const r = parseRef(ref);
  if (!r) return null;
  if (r.root === "inputs" && typeof r.path[0] === "string") return { node: inId(r.path[0]), port: r.path[0], tail: formatTail(r.path.slice(1)) };
  if (r.root === "steps" && typeof r.path[0] === "string" && r.path[1] === "outputs" && typeof r.path[2] === "string")
    return { node: stId(r.path[0]), port: r.path[2], tail: formatTail(r.path.slice(3)) };
  return null;
}
/** a wire's start → its reference */
export function refOf(from: WireFrom): string {
  const { role, key } = parseNodeId(from.node);
  return role === "input" ? `$inputs.${key}${from.tail}` : `$steps.${key}.outputs.${from.port}${from.tail}`;
}

/** every reference inside a value, with its path (a `{ $literal }` is never walked) */
export function refsAt(v: unknown, at: Seg[] = []): { at: Seg[]; ref: string }[] {
  if (typeof v === "string") return isRef(v) ? [{ at, ref: v }] : [];
  if (isLiteralWrapper(v)) return [];
  if (Array.isArray(v)) return v.flatMap((x, i) => refsAt(x, [...at, i]));
  if (isObj(v)) return Object.entries(v).flatMap(([k, x]) => refsAt(x, [...at, k]));
  return [];
}

const wireId = (to: WireTo) => `${to.node}|${to.port}|${to.at.join(".")}`;

// ── the graph ────────────────────────────────────────────────────────────────────────────────────────────────────
export type GNode = { id: string; role: NodeRole; key: string; kind: string; n: number };
export type Graph = { def: WorkflowDefinition; nodes: GNode[]; wires: Wire[] };

export function stepWires(s: Pick<StepSpec, "key" | "with" | "map" | "when">): Wire[] {
  const out: Wire[] = [];
  const node = stId(s.key);
  for (const [port, v] of Object.entries(s.with ?? {})) {
    for (const { at, ref } of refsAt(v)) {
      const from = refFrom(ref);
      if (!from) continue;
      const to: WireTo = { node, port, at };
      out.push({ id: wireId(to), from, to, ref });
    }
  }
  for (const [port, v] of [[MAP_PORT, s.map], [WHEN_PORT, s.when]] as const) {
    if (typeof v !== "string" || !isRef(v)) continue;
    const from = refFrom(v);
    if (!from) continue;
    const to: WireTo = { node, port, at: [] };
    out.push({ id: wireId(to), from, to, ref: v });
  }
  return out;
}

export function definitionToGraph(def: WorkflowDefinition): Graph {
  const nodes: GNode[] = [
    ...def.inputs.map((i): GNode => ({ id: inId(i.key), role: "input", key: i.key, kind: i.type, n: 0 })),
    ...def.steps.map((s, k): GNode => ({ id: stId(s.key), role: "step", key: s.key, kind: s.kind, n: k + 1 })),
    { id: OUT_ID, role: "output", key: OUT_ID, kind: "output", n: 0 },
  ];
  const wires: Wire[] = def.steps.flatMap((s) => stepWires(s));
  for (const o of def.outputs) {
    const from = refFrom(o.from);
    if (!from) continue;
    const to: WireTo = { node: OUT_ID, port: o.key, at: [] };
    wires.push({ id: wireId(to), from, to, ref: o.from });
  }
  return { def, nodes, wires };
}

/** write `v` at `at` inside `base` (immutable; undefined = delete there: an array entry is spliced, an object key dropped) */
export function setAt(base: unknown, at: readonly Seg[], v: unknown): unknown {
  if (!at.length) return v;
  const [head, ...rest] = at;
  if (typeof head === "number") {
    const arr = Array.isArray(base) ? base.slice() : [];
    if (rest.length === 0 && v === undefined) {
      arr.splice(head, 1);
      return arr;
    }
    arr[head] = setAt(arr[head], rest, v);
    return arr;
  }
  const o: Obj = isObj(base) ? { ...base } : {};
  if (rest.length === 0 && v === undefined) {
    delete o[head];
    return o;
  }
  o[head] = setAt(o[head], rest, v);
  return o;
}

/** the graph back to a definition: every reference re-derived from its wire (the identity when nothing moved) */
export function graphToDefinition(g: Graph): WorkflowDefinition {
  const byStep = new Map<string, Wire[]>();
  const outs = new Map<string, Wire>();
  for (const w of g.wires) {
    if (w.to.node === OUT_ID) outs.set(w.to.port, w);
    else {
      const k = parseNodeId(w.to.node).key;
      byStep.set(k, [...(byStep.get(k) ?? []), w]);
    }
  }
  const steps = g.def.steps.map((s) => {
    const ws = byStep.get(s.key) ?? [];
    if (!ws.length) return s;
    let next: StepSpec = s;
    for (const w of ws) {
      const ref = refOf(w.from);
      if (w.to.port === MAP_PORT) next = { ...next, map: ref };
      else if (w.to.port === WHEN_PORT) next = { ...next, when: ref };
      else next = { ...next, with: { ...next.with, [w.to.port]: setAt(next.with[w.to.port], w.to.at, ref) } };
    }
    return next;
  });
  const outputs = g.def.outputs.map((o) => {
    const w = outs.get(o.key);
    return w ? { ...o, from: refOf(w.from) } : o;
  });
  return { ...g.def, steps, outputs };
}

// ── edits (each returns a new definition) ────────────────────────────────────────────────────────────────────────
const mapStep = (def: WorkflowDefinition, key: string, f: (s: StepSpec) => StepSpec): WorkflowDefinition => ({
  ...def,
  steps: def.steps.map((s) => (s.key === key ? f(s) : s)),
});

/** a key not used by any input, step or output ("clip", "clip2", …) — the board shares one namespace */
export function freeKey(def: Pick<WorkflowDefinition, "inputs" | "steps" | "outputs">, base: string): string {
  const clean = (base.replace(/[^\w-]/g, "_").replace(/^[^A-Za-z_]+/, "") || "node").slice(0, 36);
  const used = new Set([...def.inputs.map((x) => x.key), ...def.steps.map((x) => x.key), ...def.outputs.map((x) => x.key)]);
  if (!used.has(clean)) return clean;
  for (let i = 2; ; i++) if (!used.has(`${clean}${i}`)) return `${clean}${i}`;
}
const freeOutputKey = (def: WorkflowDefinition, base: string) => {
  const clean = (base.replace(/[^\w-]/g, "_").replace(/^[^A-Za-z_]+/, "") || "result").slice(0, 36);
  const used = new Set(def.outputs.map((o) => o.key));
  if (!used.has(clean)) return clean;
  for (let i = 2; ; i++) if (!used.has(`${clean}${i}`)) return `${clean}${i}`;
};

/** wire `from` into `to`: a step's port (replace, or `append` into a list port), $map / $when, or the outputs node (its
 *  port = an output's key; an unknown / empty port makes a new output named after the source port) */
export function connect(def: WorkflowDefinition, from: Omit<WireFrom, "tail"> & { tail?: string }, to: { node: string; port: string }, mode: "whole" | "append" = "whole"): WorkflowDefinition {
  const ref = refOf({ ...from, tail: from.tail ?? "" });
  if (to.node === OUT_ID) {
    if (to.port && def.outputs.some((o) => o.key === to.port)) return { ...def, outputs: def.outputs.map((o) => (o.key === to.port ? { ...o, from: ref } : o)) };
    const key = freeOutputKey(def, to.port || from.port);
    return { ...def, outputs: [...def.outputs, { key, from: ref }] };
  }
  const { key } = parseNodeId(to.node);
  return mapStep(def, key, (s) => {
    if (to.port === MAP_PORT) return { ...s, map: ref };
    if (to.port === WHEN_PORT) return { ...s, when: ref };
    const cur = s.with?.[to.port];
    if (mode === "append") {
      const list = Array.isArray(cur) ? cur.slice() : cur === undefined || cur === null || cur === "" ? [] : [cur];
      if (!list.includes(ref)) list.push(ref);
      return { ...s, with: { ...s.with, [to.port]: list } };
    }
    return { ...s, with: { ...s.with, [to.port]: ref } };
  });
}

/** take one wire out (its reference removed where it sits; an emptied list port goes; an output goes with its wire) */
export function disconnect(def: WorkflowDefinition, w: Pick<Wire, "to">): WorkflowDefinition {
  if (w.to.node === OUT_ID) return { ...def, outputs: def.outputs.filter((o) => o.key !== w.to.port) };
  const { key } = parseNodeId(w.to.node);
  return mapStep(def, key, (s) => {
    if (w.to.port === MAP_PORT) {
      const { map: _m, expect: _e, concurrency: _c, ...rest } = s;
      void _m; void _e; void _c;
      return rest as StepSpec;
    }
    if (w.to.port === WHEN_PORT) {
      const { when: _w, ...rest } = s;
      void _w;
      return rest as StepSpec;
    }
    const withNext = { ...s.with };
    if (!w.to.at.length) delete withNext[w.to.port];
    else {
      const v = setAt(withNext[w.to.port], w.to.at, undefined);
      if (Array.isArray(v) && v.length === 0) delete withNext[w.to.port];
      else withNext[w.to.port] = v;
    }
    return { ...s, with: withNext };
  });
}

/** a step's field as a literal (undefined = left out: the node's default applies) */
export function setWith(def: WorkflowDefinition, stepKey: string, port: string, v: unknown): WorkflowDefinition {
  return mapStep(def, stepKey, (s) => {
    const w = { ...s.with };
    if (v === undefined) delete w[port];
    else w[port] = v;
    return { ...s, with: w };
  });
}
export const patchStep = (def: WorkflowDefinition, key: string, patch: Partial<StepSpec>): WorkflowDefinition => mapStep(def, key, (s) => ({ ...s, ...patch }));
export const patchInput = (def: WorkflowDefinition, key: string, patch: Partial<InputSpec>): WorkflowDefinition => ({
  ...def,
  inputs: def.inputs.map((i) => (i.key === key ? ({ ...i, ...patch } as InputSpec) : i)),
});

/** every wire that reads from a node (its consumers) */
export const wiresFrom = (g: Pick<Graph, "wires">, nodeId: string) => g.wires.filter((w) => w.from.node === nodeId);
export const wiresInto = (g: Pick<Graph, "wires">, nodeId: string) => g.wires.filter((w) => w.to.node === nodeId);

/** a node out of the workflow: its spec, every wire from it, its board entry */
export function removeNode(def: WorkflowDefinition, nodeId: string): WorkflowDefinition {
  const { role, key } = parseNodeId(nodeId);
  const bkey = boardKeyOf(nodeId, def);
  let next = def;
  // one wire at a time, the graph read again after each (a list entry spliced shifts the ones after it)
  for (let guard = 0; guard < 1000; guard++) {
    const w = wiresFrom(definitionToGraph(next), nodeId)[0];
    if (!w) break;
    next = disconnect(next, w);
  }
  if (role === "input") next = { ...next, inputs: next.inputs.filter((i) => i.key !== key) };
  else if (role === "step") next = { ...next, steps: next.steps.filter((s) => s.key !== key) };
  else next = { ...next, outputs: [] };
  if (next.board?.nodes && own(next.board.nodes, bkey)) {
    const nodes = { ...next.board.nodes };
    delete nodes[bkey];
    next = { ...next, board: { nodes } };
  }
  return next;
}

/** a node's place on the board (x, y, w, and h = the MEDIA box's height — the node's own height follows its ports) */
export function placeNode(def: WorkflowDefinition, nodeId: string, at: { x: number; y: number; w?: number; h?: number }): WorkflowDefinition {
  const key = boardKeyOf(nodeId, def);
  const prev = def.board?.nodes?.[key];
  const next = { ...prev, ...at, x: Math.round(at.x), y: Math.round(at.y) };
  if (next.w !== undefined) next.w = Math.round(next.w);
  if (next.h !== undefined) next.h = Math.round(next.h);
  for (const k of ["w", "h"] as const) if (next[k] === undefined) delete next[k];
  return { ...def, board: { nodes: { ...(def.board?.nodes ?? {}), [key]: next } } };
}

// ── what a port carries (validate.ts rule 9, restated) ───────────────────────────────────────────────────────────
export type Media = "image" | "video" | "audio" | "file";
export type Carry =
  | { t: "any" | "text" | "number" | "boolean" | "job" | "list" }
  | { t: "entity"; name: string }
  | { t: "select"; nums: boolean; strs: boolean }
  | { t: "media"; media: Media }
  | { t: "mediaList"; media: Media };
/** a node field as the editor needs it (the routes' portView: a FieldSpec + widget) */
export type FieldLike = Pick<FieldSpec, "name" | "kind"> &
  Partial<Pick<FieldSpec, "label" | "description" | "required" | "default" | "options" | "accept" | "advanced" | "hidden" | "itemObject" | "nullable" | "min" | "max" | "step" | "maxLength" | "minItems" | "maxItems" | "forced">> & {
    widget?: string;
    dependsOn?: string[];
  };

const MEDIA_INPUT: Partial<Record<InputType, Media>> = { image: "image", video: "video", audio: "audio", file: "file" };
const ENTITY_INPUT: readonly string[] = ["character", "outfit", "background", "asset", "trending"];

export function inputCarry(spec: Pick<InputSpec, "type" | "item" | "options">): Carry {
  const m = MEDIA_INPUT[spec.type];
  if (m) return { t: "media", media: m };
  if (ENTITY_INPUT.includes(spec.type)) return { t: "entity", name: spec.type };
  switch (spec.type) {
    case "text":
      return { t: "text" };
    case "number":
      return { t: "number" };
    case "boolean":
      return { t: "boolean" };
    case "select":
      return { t: "select", nums: (spec.options ?? []).some((o) => typeof o === "number"), strs: (spec.options ?? []).some((o) => typeof o === "string") };
    case "list":
      return spec.item && MEDIA_INPUT[spec.item] ? { t: "mediaList", media: MEDIA_INPUT[spec.item]! } : { t: "list" };
    default:
      return { t: "any" };
  }
}
export function outputCarry(type: string): Carry {
  switch (type) {
    case "image":
    case "video":
    case "audio":
    case "file":
      return { t: "media", media: type };
    case "images":
      return { t: "mediaList", media: "image" };
    case "videos":
      return { t: "mediaList", media: "video" };
    case "files":
      return { t: "mediaList", media: "file" };
    case "text":
      return { t: "text" };
    case "number":
      return { t: "number" };
    case "boolean":
      return { t: "boolean" };
    case "job":
      return { t: "job" };
    default:
      return { t: "any" };
  }
}
const accepts = (accept: FieldLike["accept"], media: Media) => !accept || accept === "any" || media === "file" || accept === media;

/** the validator's check (rule 9): may this field take what the reference carries */
export function fieldTakes(f: FieldLike, c: Carry): boolean {
  if (c.t === "any" || f.kind === "json") return true;
  switch (f.kind) {
    case "upload":
      return c.t === "media" && accepts(f.accept, c.media);
    case "uploads":
      return (c.t === "mediaList" && accepts(f.accept, c.media)) || c.t === "list";
    case "text":
    case "textarea":
      return c.t === "text" || c.t === "media" || c.t === "entity" || (c.t === "select" && !c.nums);
    case "select":
      return c.t === "text" || c.t === "number" || c.t === "entity" || c.t === "select";
    case "integer":
    case "number":
    case "slider":
      return c.t === "number" || (c.t === "select" && c.nums && !c.strs);
    case "boolean":
      return c.t === "boolean";
    default:
      return true;
  }
}
/** rule 9b: one entry of a list written in a file-list field */
export function entryTakes(f: FieldLike, c: Carry): boolean {
  return !((c.t === "media" && !accepts(f.accept, c.media)) || c.t === "number" || c.t === "boolean" || c.t === "job");
}

/** DRAWING a new wire — "a wire only takes the same type": the whole port, appended into a list port, or not at all.
 *  Every pair it allows the validator allows too (the golden holds it). */
export function wireTakes(f: FieldLike, c: Carry): "whole" | "append" | null {
  if (f.kind === "json") return "whole";
  if (c.t === "any") return null;
  const w = f.widget ?? "";
  switch (f.kind) {
    case "upload":
      return c.t === "media" && (f.accept === c.media || !f.accept || f.accept === "any") && accepts(f.accept, c.media) ? "whole" : null;
    case "uploads":
      if (c.t === "mediaList" && (f.accept === c.media || !f.accept || f.accept === "any")) return "whole";
      if (c.t === "media" && (f.accept === c.media || !f.accept || f.accept === "any")) return "append";
      return null;
    case "text":
    case "textarea":
      if (c.t === "entity") return w === c.name ? "whole" : null;
      return c.t === "text" || (c.t === "select" && !c.nums) ? "whole" : null;
    case "select":
      if (c.t === "entity") return w === c.name ? "whole" : null;
      return c.t === "select" || c.t === "text" ? "whole" : null;
    case "integer":
    case "number":
    case "slider":
      return c.t === "number" || (c.t === "select" && c.nums && !c.strs) ? "whole" : null;
    case "boolean":
      return c.t === "boolean" ? "whole" : null;
    default:
      return null;
  }
}

// ── display types ────────────────────────────────────────────────────────────────────────────────────────────────
/** an input's type word ("video", "character list", "switch", "choice") */
export function inputTypeWord(spec: Pick<InputSpec, "type" | "item">): string {
  if (spec.type === "list") return spec.item ? `${inputTypeWord({ type: spec.item })} list` : "list";
  if (spec.type === "boolean") return "switch";
  if (spec.type === "select") return "choice";
  return spec.type;
}
/** a field's type word on a port row */
export function fieldTypeWord(f: FieldLike): string {
  const w = f.widget ?? "";
  if (["character", "outfit", "background"].includes(w) && (f.kind === "text" || f.kind === "select")) return w;
  switch (f.kind) {
    case "upload":
      return f.accept === "video" ? "video" : f.accept === "image" ? "image" : f.accept === "audio" ? "audio" : "file";
    case "uploads":
      return f.accept === "image" ? "images" : f.accept === "video" ? "videos" : f.accept === "audio" ? "audio list" : "media list";
    case "text":
    case "textarea":
      return "text";
    case "integer":
    case "number":
    case "slider":
      return "number";
    case "boolean":
      return "switch";
    case "select":
      return "choice";
    default:
      return "json";
  }
}
export const outputTypeWord = (type: string) => (type === "boolean" ? "switch" : type);
/** the carry a field's own type stands for (a port drawn into empty space looks for nodes that give it) */
export function fieldCarry(f: FieldLike): Carry {
  switch (f.kind) {
    case "upload":
      return { t: "media", media: f.accept === "video" || f.accept === "image" || f.accept === "audio" ? f.accept : "file" };
    case "uploads":
      return { t: "mediaList", media: f.accept === "video" || f.accept === "image" || f.accept === "audio" ? f.accept : "file" };
    case "text":
    case "textarea":
      return ["character", "outfit", "background"].includes(f.widget ?? "") ? { t: "entity", name: f.widget! } : { t: "text" };
    case "integer":
    case "number":
    case "slider":
      return { t: "number" };
    case "boolean":
      return { t: "boolean" };
    case "select":
      return { t: "select", nums: (f.options ?? []).some((o) => typeof o.value === "number"), strs: (f.options ?? []).some((o) => typeof o.value === "string") };
    default:
      return { t: "any" };
  }
}
/** the declared type a script port takes for a carry (a new script made from a dragged wire declares it) */
export function carryType(c: Carry): OutputType {
  switch (c.t) {
    case "media":
      return c.media;
    case "mediaList":
      return c.media === "image" ? "images" : c.media === "video" ? "videos" : "files";
    case "text":
    case "number":
    case "boolean":
    case "job":
      return c.t;
    case "select":
      return c.nums && !c.strs ? "number" : "text";
    case "entity":
      return "text";
    case "list":
      return "json";
    default:
      return "any";
  }
}
/** "a video", "an image", "pictures", "text" — what a problem says a port needs / a node gives */
export function carryWords(c: Carry): string {
  switch (c.t) {
    case "media":
      return c.media === "image" ? "an image" : c.media === "audio" ? "audio" : `a ${c.media}`;
    case "mediaList":
      return c.media === "image" ? "pictures" : `${c.media}s`;
    case "entity":
      return `a ${c.name}`;
    case "select":
      return "a choice";
    case "boolean":
      return "a switch";
    case "number":
      return "a number";
    case "job":
      return "a job";
    case "list":
      return "a list";
    case "text":
      return "text";
    default:
      return "JSON";
  }
}
/** the input type a needed carry is declared as ("Add an input · video") */
export function inputTypeFor(c: Carry): { type: InputType; item?: InputType } {
  switch (c.t) {
    case "media":
      return { type: c.media };
    case "mediaList":
      return { type: "list", item: c.media };
    case "entity":
      return { type: (["character", "outfit", "background", "asset", "trending"].includes(c.name) ? c.name : "text") as InputType };
    case "select":
      return { type: "text" };
    case "boolean":
      return { type: "boolean" };
    case "number":
      return { type: "number" };
    case "text":
      return { type: "text" };
    default:
      return { type: "json" };
  }
}

// ── ports ────────────────────────────────────────────────────────────────────────────────────────────────────────
/** a step's resolved ports: the route's exact shape (an adaptive kind after the pick), or the kind's base */
export type ShapeLike = {
  inputs: FieldLike[];
  outputs: { key: string; type: string; description?: string }[];
  /** true = these are the step's exact ports (a field outside them is "not read by this model") */
  exact: boolean;
  model?: { id: string; name: string } | null;
  problems?: string[];
};
export type PortState = "wired" | "set" | "empty" | "gone";
export type InPort = {
  name: string;
  /** the name the node prints ("pictures" for an LLM's images) */
  label: string;
  /** the type word shown when it differs from the name */
  type: string;
  field: FieldLike | null;
  state: PortState;
  /** the set value (or the default) as the node prints it, mono */
  value: string | null;
  required: boolean;
  /** shown on the node (else behind "+ n more") */
  shown: boolean;
  /** a field this step asks for as it is written (not an advanced one; an llm with `parts`: not `user` / the files) */
  relevant: boolean;
  wires: Wire[];
};
export type OutPort = { name: string; type: string; carry: Carry; shown: boolean; wired: boolean };
export type NodePorts = { ins: InPort[]; outs: OutPort[]; more: number };

/** fields the inspector edits that the node shows only when a wire feeds them (RAW: an LLM's system text, its response
 *  format, its sampling fields; a script's code and its declared ports) */
export const INSPECTOR_ONLY: Record<string, readonly string[]> = {
  llm: ["system", "vars", "response_format", "temperature", "seed", "max_tokens", "reasoning", "usdOnRow"],
  script: ["code", "ports"],
  model: ["note"],
};
/** a field never drawn and never edited: an advanced choice with ONE option and its default — nothing to choose (a
 *  template's leftover one-option field; a saved definition that writes it still loads, the board says nothing of it) */
export const noChoice = (f: Pick<FieldLike, "kind" | "options" | "default" | "advanced">): boolean =>
  f.kind === "select" && !!f.advanced && f.default !== undefined && (f.options?.length ?? 0) === 1;
/** a port's printed name (the handoff: an LLM's images read "pictures") */
export const portLabel = (kind: string, name: string) => (kind === "llm" && name === "images" ? "pictures" : name);

/** the step's selector fields: shown in the head and the inspector, never as ports */
export const SELECTORS: Record<string, readonly string[]> = {
  llm: ["model"],
  model: ["model"],
  gpu: ["worker"],
  workflow: ["workflow"],
};
const plain = (v: unknown) => (isLiteralWrapper(v) ? v.$literal : v);
export const selectorValue = (s: Pick<StepSpec, "with">, name: string): string | null => {
  const v = plain(s.with?.[name]);
  return typeof v === "string" && v.trim() && !v.startsWith("$") ? v.trim() : null;
};

// ── a script's ports, client-side (nodes/script.ts readPorts + PORT_FIELD, restated — the golden holds them equal) ──
export type ScriptPortSpec = { key: string; type: OutputType; label?: string; optional?: boolean };
export type ScriptPorts = { inputs: ScriptPortSpec[]; outputs: ScriptPortSpec[] };
/** a declared input as the field the canvas reads, by its type (the node's own table) */
export const SCRIPT_PORT_FIELD: Record<OutputType, Pick<FieldLike, "kind" | "accept" | "widget">> = {
  text: { kind: "textarea", widget: "textarea" },
  number: { kind: "number", widget: "number" },
  boolean: { kind: "boolean", widget: "checkbox" },
  image: { kind: "upload", widget: "upload", accept: "image" },
  video: { kind: "upload", widget: "upload", accept: "video" },
  audio: { kind: "upload", widget: "upload", accept: "audio" },
  file: { kind: "upload", widget: "upload", accept: "any" },
  images: { kind: "uploads", widget: "uploads", accept: "image" },
  videos: { kind: "uploads", widget: "uploads", accept: "video" },
  files: { kind: "uploads", widget: "uploads", accept: "any" },
  json: { kind: "json", widget: "json" },
  job: { kind: "json", widget: "json" },
  any: { kind: "json", widget: "json" },
};
/** the script's own fields — never an input's key (nodes/script.ts SCRIPT_OWN_KEYS) */
export const SCRIPT_OWN_KEYS: readonly string[] = ["code", "ports"];
export const SCRIPT_PORT_MAX = 20;
const SCRIPT_CODE_FIELD: FieldLike = { name: "code", kind: "textarea", label: "Code", required: true, widget: "code" };
const SCRIPT_PORTS_FIELD: FieldLike = { name: "ports", kind: "json", label: "Ports", required: true, widget: "json" };
/** a new script step's fields (the palette's default) */
export const NEW_SCRIPT_WITH = (): Obj => ({ code: "(inputs) => {\n  return {};\n}", ports: { inputs: [], outputs: [] } });

/** `with.ports` read as the node reads it: the declared ports, or the first problem in words (null = not declared / a
 *  reference — the base). Pure; the server's validator says the same in its own words at save. */
export function readScriptPorts(v: unknown): { ok: true; ports: ScriptPorts } | { ok: false; error: string } | null {
  const x = plain(v);
  if (x === undefined || x === null || (typeof x === "string" && x.startsWith("$"))) return null;
  if (!isObj(x)) return { ok: false, error: "the ports are { inputs: […], outputs: […] }" };
  const out: ScriptPorts = { inputs: [], outputs: [] };
  for (const side of ["inputs", "outputs"] as const) {
    const list = x[side] ?? [];
    if (!Array.isArray(list)) return { ok: false, error: `${side} is a list` };
    if (list.length > SCRIPT_PORT_MAX) return { ok: false, error: `${list.length} ${side} — at most ${SCRIPT_PORT_MAX}` };
    const seen = new Set<string>();
    for (const p of list) {
      if (!isObj(p)) return { ok: false, error: `an entry of ${side} is not { key, type }` };
      const key = p.key;
      if (typeof key !== "string" || !KEY_RE.test(key) || key === "__proto__") return { ok: false, error: `“${String(key ?? "")}” is not a key — a letter or _ first, then letters, digits, _ or -` };
      if (side === "inputs" && SCRIPT_OWN_KEYS.includes(key)) return { ok: false, error: `“${key}” is the script’s own field — name the input otherwise` };
      if (seen.has(key)) return { ok: false, error: `“${key}” is declared twice` };
      seen.add(key);
      if (typeof p.type !== "string" || !(OUTPUT_TYPES as readonly string[]).includes(p.type)) return { ok: false, error: `“${key}” has no type — one of ${OUTPUT_TYPES.join(", ")}` };
      out[side].push({
        key,
        type: p.type as OutputType,
        ...(typeof p.label === "string" && p.label.trim() ? { label: p.label } : {}),
        ...(side === "inputs" && p.optional === true ? { optional: true } : {}),
      });
    }
  }
  return { ok: true, ports: out };
}
/** a script step's EXACT ports from its own declaration (the node's `shape`, client-side): code + ports, then the
 *  declared inputs (kind by type, required unless optional), the declared outputs. A reference / no ports: the base
 *  (open); unreadable ports: code + ports only and the problem. */
export function scriptShape(w: Obj | undefined): ShapeLike & { problem?: string } {
  const r = readScriptPorts(w?.ports);
  const own = [SCRIPT_CODE_FIELD, SCRIPT_PORTS_FIELD];
  if (r === null) return { exact: false, inputs: own, outputs: [] };
  if (!r.ok) return { exact: true, inputs: own, outputs: [], problem: r.error };
  return {
    exact: true,
    inputs: [
      ...own,
      ...r.ports.inputs.map((p): FieldLike => ({ name: p.key, label: p.label ?? p.key, required: !p.optional, ...(p.optional ? { nullable: true } : {}), ...SCRIPT_PORT_FIELD[p.type] })),
    ],
    outputs: r.ports.outputs.map((o) => ({ key: o.key, type: o.type, ...(o.label ? { description: o.label } : {}) })),
  };
}
/** the declared ports edited: `next` written, a removed input's `with.<key>` dropped (its wire with it), a renamed one's
 *  value moved; a renamed output re-points every wire that read it */
export function editScriptPorts(
  def: WorkflowDefinition,
  stepKey: string,
  next: ScriptPorts,
  rename?: { side: "inputs" | "outputs"; from: string; to: string },
): WorkflowDefinition {
  const step = def.steps.find((s) => s.key === stepKey);
  if (!step) return def;
  const before = readScriptPorts(step.with?.ports);
  const was = before && before.ok ? before.ports : { inputs: [], outputs: [] };
  const w: Obj = { ...step.with, ports: { inputs: next.inputs, outputs: next.outputs } };
  if (rename?.side === "inputs" && rename.from !== rename.to && own(w, rename.from)) {
    w[rename.to] = w[rename.from];
    delete w[rename.from];
  }
  const keep = new Set(next.inputs.map((p) => p.key));
  for (const p of was.inputs) if (!keep.has(p.key) && !(rename?.side === "inputs" && rename.from === p.key)) delete w[p.key];
  let out: WorkflowDefinition = { ...def, steps: def.steps.map((s) => (s.key === stepKey ? { ...s, with: w } : s)) };
  if (rename?.side === "outputs" && rename.from !== rename.to) {
    const g = definitionToGraph(out);
    out = graphToDefinition({ ...g, wires: g.wires.map((x) => (x.from.node === stId(stepKey) && x.from.port === rename.from ? { ...x, from: { ...x.from, port: rename.to } } : x)) });
  }
  return out;
}

/** a literal as the node prints it (mono): on / off, numbers, a short text, [n], {…} */
export function literalWords(v: unknown, f?: FieldLike | null): string | null {
  const x = plain(v);
  if (x === undefined) return null;
  if (x === null) return f?.name === "seed" ? "random" : "—";
  if (typeof x === "boolean") return x ? "on" : "off";
  if (typeof x === "number") return f?.name === "duration" ? `${x} s` : String(x);
  if (typeof x === "string") {
    if (!x) return null;
    // a map step's own item ($item.prompt): "item.prompt"
    if (/^\$item\b/.test(x)) return x.slice(1);
    const one = x.replace(/\s+/g, " ").trim();
    return one.length > 18 ? `${one.slice(0, 17)}…` : one;
  }
  if (Array.isArray(x)) return `[${x.length}]`;
  return "{…}";
}

/** the {{key}} blanks of a text ("Describe {{angle}} in {{ notes.0 }}" → angle, notes) */
export const blanksOf = (t: unknown): string[] =>
  typeof t === "string" && !t.startsWith("$") ? [...new Set([...t.matchAll(/\{\{\s*([A-Za-z_][\w-]*)(?:\.[\w-]+)*\s*\}\}/g)].map((m) => m[1]))] : [];
/** the llm fields a `parts` message excludes (the user text and its attachments) */
const USER_SIDE: readonly string[] = ["user", "images", "video", "audio"];

/** the in-ports of a step: its shape's fields (selectors out), the `with` keys outside an exact shape ("gone"), map / when.
 *  The llm's {{key}} value ports of a literal user / system text are added here (the route's shape is read for the model
 *  only). An llm step with `parts` takes the message from it: `user` and the files are not asked for. */
export function stepPorts(step: StepSpec, shape: ShapeLike | null, wires: readonly Wire[], opts: { expanded?: boolean; primaryOuts?: string[] } = {}): NodePorts {
  const sel = SELECTORS[step.kind] ?? [];
  const hidden = (shape?.inputs ?? []).filter(noChoice).map((f) => f.name);
  const w = step.with ?? {};
  const byPort = new Map<string, Wire[]>();
  for (const x of wires) if (x.to.node === stId(step.key)) byPort.set(x.to.port, [...(byPort.get(x.to.port) ?? []), x]);
  const fields = (shape?.inputs ?? []).filter((f) => !f.hidden && f.name !== "*" && !sel.includes(f.name) && !hidden.includes(f.name));
  const hasParts = step.kind === "llm" && w.parts !== undefined;
  // the llm's {{key}} values of a literal user / system text
  if (step.kind === "llm") {
    const names = new Set(fields.map((f) => f.name));
    for (const t of [plain(w.user), plain(w.system)]) {
      for (const k of blanksOf(t)) {
        if (names.has(k) || [...USER_SIDE, "parts", "response_format"].includes(k)) continue;
        names.add(k);
        fields.push({ name: k, kind: "json", label: `{{${k}}}`, required: !(isObj(plain(w.vars)) && own(plain(w.vars) as Obj, k)), widget: "json" });
      }
    }
  }
  const relevant = (f: FieldLike): boolean => {
    if (f.advanced) return false;
    if (step.kind === "llm") {
      if (f.name === "parts") return hasParts;
      if (USER_SIDE.includes(f.name)) return !hasParts;
    }
    return true;
  };
  const ins: InPort[] = [];
  const seen = new Set<string>(hidden);
  for (const f of fields) {
    seen.add(f.name);
    const ws = byPort.get(f.name) ?? [];
    const set = own(w, f.name) && w[f.name] !== undefined && !ws.length;
    const state: PortState = ws.length ? "wired" : set ? "set" : "empty";
    const hasDefault = f.default !== undefined || f.forced !== undefined;
    const required = !!f.required && !hasDefault && !(hasParts && f.name === "user");
    const value = ws.length ? null : set ? literalWords(w[f.name], f) : f.default !== undefined ? literalWords(f.default, f) : f.name === "seed" ? "random" : null;
    const quiet = (INSPECTOR_ONLY[step.kind] ?? []).includes(f.name) && state !== "wired";
    const shown = !!opts.expanded || (!quiet && (state !== "empty" || required || relevant(f)));
    ins.push({ name: f.name, label: portLabel(step.kind, f.name), type: fieldTypeWord(f), field: f, state, value, required, shown, relevant: relevant(f), wires: ws });
  }
  // a `with` key the exact shape does not take: wired → "not read by this model"; a literal → the same (the validator refuses it)
  for (const k of Object.keys(w)) {
    if (seen.has(k) || sel.includes(k)) continue;
    const ws = byPort.get(k) ?? [];
    if (!shape || !shape.exact) {
      // the kind's base is open here (or the shape is not read yet): the key is taken as written
      const quiet = (INSPECTOR_ONLY[step.kind] ?? []).includes(k) && !ws.length;
      ins.push({ name: k, label: portLabel(step.kind, k), type: "", field: null, state: ws.length ? "wired" : "set", value: ws.length ? null : literalWords(w[k]), required: false, shown: !quiet || !!opts.expanded, relevant: true, wires: ws });
      continue;
    }
    ins.push({ name: k, label: portLabel(step.kind, k), type: "", field: null, state: "gone", value: ws.length ? null : literalWords(w[k]), required: false, shown: true, relevant: true, wires: ws });
  }
  for (const [port, v] of [[WHEN_PORT, step.when], [MAP_PORT, step.map]] as const) {
    const ws = byPort.get(port) ?? [];
    if (!ws.length && v === undefined) continue;
    ins.push({
      name: port,
      label: port === WHEN_PORT ? "when" : "each",
      type: port === WHEN_PORT ? "switch" : `× ${typeof step.expect === "number" ? step.expect : "n"}`,
      field: null,
      state: ws.length ? "wired" : "set",
      value: ws.length ? null : literalWords(v),
      required: false,
      shown: true,
      relevant: true,
      wires: ws,
    });
  }
  const outs: OutPort[] = (shape?.outputs ?? [])
    .filter((o) => o.key !== "*")
    .map((o) => {
      const wired = false;
      return { name: o.key, type: outputTypeWord(o.type), carry: outputCarry(o.type), shown: true, wired };
    });
  const more = ins.filter((p) => !p.shown).length;
  return { ins, outs, more };
}

/** which outputs a step shows without "+ n more": the wired ones and its primary ones */
export function primaryOutputs(step: StepSpec, outs: readonly { key: string; type: string; description?: string }[]): string[] {
  const keys = outs.map((o) => o.key);
  const first = (pred: (o: { key: string; type: string; description?: string }) => boolean) => outs.find(pred)?.key;
  switch (step.kind) {
    case "model": {
      const m = first((o) => ["video", "image", "audio"].includes(o.type) && o.key === o.type) ?? first((o) => ["video", "image", "audio"].includes(o.type));
      return m ? [m] : keys.slice(0, 1);
    }
    case "gpu":
      return [first((o) => o.type === "images") ?? keys[0]].filter(Boolean) as string[];
    case "llm":
      // an answer to a JSON schema gives json first; a plain answer its text
      return [step.with?.response_format !== undefined ? "json" : "text"].filter((k) => keys.includes(k));
    case "measure":
      return keys.filter((k) => ["seconds", "width", "height", "fps"].includes(k));
    case "character":
      return keys.filter((k) => k === "job" || k === "face");
    case "template":
      return keys.includes("text") ? ["text"] : keys.slice(0, 1);
    default:
      return keys;
  }
}

/** a step's ports with the outputs marked shown / wired (the board's rows) */
export function boardPorts(step: StepSpec, shape: ShapeLike | null, g: Pick<Graph, "wires">, expanded = false): NodePorts {
  const p = stepPorts(step, shape, g.wires, { expanded });
  const usedOut = new Set(g.wires.filter((x) => x.from.node === stId(step.key)).map((x) => x.from.port));
  const primary = new Set(primaryOutputs(step, shape?.outputs ?? []));
  const outs = p.outs.map((o) => ({ ...o, wired: usedOut.has(o.name), shown: expanded || usedOut.has(o.name) || primary.has(o.name) }));
  // a wire FROM a port the shape does not list (an old output name): drawn as a port of its own so the wire lands
  for (const name of usedOut) if (!outs.some((o) => o.name === name)) outs.push({ name, type: "", carry: { t: "any" }, shown: true, wired: true });
  return { ins: p.ins, outs, more: p.ins.filter((x) => !x.shown).length + outs.filter((x) => !x.shown).length };
}

// ── the words on a node ──────────────────────────────────────────────────────────────────────────────────────────
export const KIND_WORDS: Record<string, string> = {
  input: "input",
  llm: "LLM",
  script: "Script",
  model: "Model",
  gpu: "GPU",
  template: "Template",
  measure: "Measure",
  character: "Character",
  workflow: "Workflow",
  output: "Output",
};
export const kindWord = (kind: string) => KIND_WORDS[kind] ?? kind;
/** what an LLM reads, in the picker's words: "text · pictures · video · audio" */
export function readsWords(m: { vision?: boolean; video?: boolean; modalities?: { input: string[] } }): string {
  const parts = ["text"];
  if (m.vision) parts.push("pictures");
  if (m.video) parts.push("video");
  if (m.modalities?.input.includes("audio")) parts.push("audio");
  return parts.join(" · ");
}
/** "$0.75 / M" (the LLM picker) */
export const perM = (usd: number) => `$${usd >= 1 ? usd.toFixed(2) : usd >= 0.1 ? usd.toFixed(2) : String(Number(usd.toPrecision(2)))} / M`;

/** `title`: the step's own name when it says what the step is for ("Who is who", "Build the who-message") — an llm, a
 *  script or a template; null for a title that only repeats the kind or the model ("LLM · Gemini 3.8 Flash") */
export type HeadWords = { kind: string; model: string | null; sub: string; rate: string | null; selector: string | null; search: boolean; title: string | null };
export type HeadCtx = {
  /** the llm's catalog entry by id (name, reads, price per M in) */
  llm?: (id: string) => { name: string; vision?: boolean; video?: boolean; modalities?: { input: string[] }; pricing?: { prompt: number } } | null;
  /** a model's catalog entry by id (its name, task, the lowest price "$0.0612 / s") */
  model?: (id: string) => { name: string; task?: string; price?: string } | null;
  /** a sub-workflow's name by its ref */
  workflow?: (ref: string) => { name: string; steps: number } | null;
  /** the GPU worker's name by id */
  worker?: (id: string) => string | null;
  /** the run's estimate per step (≈ $0.064 for the GPU) */
  usd?: (stepKey: string) => number | null;
  /** an llm / model node created on the board and not picked yet */
  unpicked?: boolean;
  /** the models count for "Search 413 models" */
  modelCount?: number;
  defaultLlm?: string;
};
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const titleTail = (title: string | undefined) => {
  const t = (title ?? "").split(" · ").slice(1).join(" · ").trim();
  return t || null;
};
/** the kinds whose title names their purpose (a model / GPU step's title is its model's short name) */
const TITLED: readonly string[] = ["llm", "script", "template"];
/** the step's own title when it is more than "<Kind>" / "<Kind> · <model>" / the model's name */
export function ownTitle(step: Pick<StepSpec, "kind" | "title" | "key">, model: string | null = null): string | null {
  if (!TITLED.includes(step.kind)) return null;
  const t = (step.title ?? "").trim();
  if (!t || t === step.key) return null;
  const k = kindWord(step.kind).toLowerCase();
  const head = t.split(" · ")[0].trim().toLowerCase();
  if (head === k || t.toLowerCase() === k || (model && t === model)) return null;
  return t;
}
/** the script's sub line: "JavaScript · 2 in → 1 out" ("no ports yet" when it declares none) */
export function scriptSub(w: Obj | undefined): string {
  const r = readScriptPorts(w?.ports);
  if (r === null) return "JavaScript · its ports are read at the run";
  if (!r.ok) return "JavaScript · its ports need fixing";
  const n = r.ports.inputs.length;
  const m = r.ports.outputs.length;
  return n + m === 0 ? "JavaScript · no ports yet" : `JavaScript · ${n} in → ${m} out`;
}

/** the node's head: kind · model, the sub line (what it is / what the model reads), the rate, the selector, its title —
 *  a free node (script, template, measure, character) has no rate (FR, 2026-10-07 — Daniel: "if it's free just don't
 *  display"; the board still draws the node: the nodes ARE the workflow) */
export function headWords(step: StepSpec, ctx: HeadCtx = {}): HeadWords {
  const kind = kindWord(step.kind);
  const base: HeadWords = { kind, model: null, sub: "", rate: null, selector: null, search: false, title: ownTitle(step) };
  switch (step.kind) {
    case "llm": {
      const id = selectorValue(step, "model") ?? (ctx.unpicked ? null : (ctx.defaultLlm ?? null));
      if (!id) return { ...base, sub: "no ports until a model is picked", rate: "no model yet", selector: "Pick a model" };
      const m = ctx.llm?.(id);
      const name = m?.name ?? titleTail(step.title);
      return { ...base, model: name, sub: m ? `reads ${readsWords(m)}` : "", rate: m?.pricing ? `${perM(m.pricing.prompt)} tokens · your key` : null, title: ownTitle(step, name) };
    }
    case "script":
      return { ...base, sub: scriptSub(step.with) };
    case "model": {
      const id = selectorValue(step, "model");
      if (!id) return { ...base, sub: "its ports are the model’s own fields", rate: "no model yet", selector: ctx.modelCount ? `Search ${ctx.modelCount.toLocaleString("en-US")} models` : "Search models", search: true };
      const m = ctx.model?.(id);
      return { ...base, model: m?.name ?? titleTail(step.title), sub: m?.task ? cap(m.task) : "", rate: m?.price ? `${m.price} · your key` : null };
    }
    case "gpu": {
      const id = selectorValue(step, "worker") ?? "qwen21-bfs";
      const name = ctx.worker?.(id) ?? titleTail(step.title);
      const usd = ctx.usd?.(step.key);
      // PK1: the GPU is the user's own (their RunPod key + endpoint)
      return { ...base, model: name ? name.replace(/ swap$/, "") : null, sub: "your GPU · fixed ports", rate: usd ? `≈ $${Number(usd.toPrecision(2))} / picture · your key` : "your GPU · your key" };
    }
    case "template":
      return { ...base, sub: "helper · text with {{blanks}}" };
    case "measure":
      return { ...base, sub: "helper · the clip’s length and size" };
    case "character":
      return { ...base, sub: "helper · a saved character’s pictures" };
    case "workflow": {
      const ref = selectorValue(step, "workflow");
      const wf = ref ? ctx.workflow?.(ref) : null;
      return { ...base, model: wf?.name ?? ref, sub: "a workflow as one step · its inputs are this node’s ports", rate: null };
    }
    default:
      return { ...base, sub: step.title ?? "" };
  }
}
/** the head as the node draws it: the step's own title leads when it has one ("Who is who · Gemini 3.8 Flash"), the kind
 *  word then opens the sub line ("LLM · reads text · pictures"); else "LLM · Gemini 3.8 Flash" over the sub line */
export function nodeHead(h: Pick<HeadWords, "kind" | "model" | "sub" | "title">): { lead: string; model: string | null; sub: string } {
  if (!h.title) return { lead: h.kind, model: h.model, sub: h.sub };
  return { lead: h.title, model: h.model, sub: h.sub ? `${h.kind} · ${h.sub}` : h.kind };
}

// ── problems (the editor's own check, live) ──────────────────────────────────────────────────────────────────────
export type ProblemAct =
  | { t: "goto"; node: string }
  | { t: "addInput"; type: InputType; item?: InputType; to: { node: string; port: string } }
  | { t: "removeWire"; wire: string }
  | { t: "setModel"; step: string; model: string }
  | { t: "pick"; node: string };
export type ProblemAction = { label: string; act: ProblemAct };
export type EditorProblem = {
  kind: "dropped" | "nothing" | "unwired" | "type" | "dangling" | "cycle" | "empty" | "pick" | "server";
  node: string | null;
  port: string | null;
  /** the banner's sentence after "1 problem" */
  text: string;
  /** the quieter second part ("step 2 gives an image") */
  sub?: string;
  /** the words beside the port on the node ("nothing gives one", "not read by this model") */
  portNote?: string;
  /** the inspector card's line ("Nothing before it gives a video.") */
  card?: string;
  actions: ProblemAction[];
};

/** what the editor knows about each node to check it */
export type CheckCtx = {
  /** a step's resolved shape (null = not known yet: the step is not checked) */
  shape: (stepKey: string) => ShapeLike | null;
  /** an llm / model node not picked yet */
  unpicked?: (stepKey: string) => boolean;
  /** the model a step had before the switch (for "Back to …") */
  previousModel?: (stepKey: string) => { id: string; name: string } | null;
  /** a model's name by id (llm or model) */
  modelName?: (stepKey: string) => string | null;
};

/** the source's possessive: "the clip’s" (an input, by its Run sheet label), "step 2’s" */
export function sourceWords(def: WorkflowDefinition, from: WireFrom): string {
  const { role, key } = parseNodeId(from.node);
  if (role === "input") {
    const spec = def.inputs.find((i) => i.key === key);
    return `the ${(spec?.label ?? key).split(" · ")[0].toLowerCase()}’s`;
  }
  return `step ${stepNumber(def, key)}’s`;
}
/** a wire's source by name: "the clip input", "step 2" */
export function sourceName(def: WorkflowDefinition, from: WireFrom): string {
  const { role, key } = parseNodeId(from.node);
  if (role === "input") {
    const spec = def.inputs.find((i) => i.key === key);
    return `the ${(spec?.label ?? key).split(" · ")[0].toLowerCase()} input`;
  }
  return `step ${stepNumber(def, key)}`;
}
const PORT_READ_WORDS: Record<string, string> = { images: "pictures", video: "video", audio: "audio", schema: "a JSON schema" };

/** the carry of a wire's source (null when it cannot be told: a path past the port, an unknown port) */
export function sourceCarry(def: WorkflowDefinition, from: WireFrom, ctx: Pick<CheckCtx, "shape">): Carry | null {
  if (from.tail) return null;
  const { role, key } = parseNodeId(from.node);
  if (role === "input") {
    const spec = def.inputs.find((i) => i.key === key);
    return spec ? inputCarry(spec) : null;
  }
  const out = ctx.shape(key)?.outputs.find((o) => o.key === from.port);
  return out ? outputCarry(out.type) : null;
}

/** every node that gives a carry the field takes — "nothing gives one" when none */
function givers(def: WorkflowDefinition, f: FieldLike, ctx: Pick<CheckCtx, "shape">, except: string): string[] {
  const out: string[] = [];
  for (const i of def.inputs) if (wireTakes(f, inputCarry(i))) out.push(inId(i.key));
  for (const s of def.steps) {
    if (s.key === except) continue;
    if ((ctx.shape(s.key)?.outputs ?? []).some((o) => o.key !== "*" && wireTakes(f, outputCarry(o.type)))) out.push(stId(s.key));
  }
  return out;
}
/** the nearest step before `key` that gives some media, in words ("step 2 gives an image") */
function nearestGives(def: WorkflowDefinition, key: string, ctx: Pick<CheckCtx, "shape">): string | undefined {
  const k = def.steps.findIndex((s) => s.key === key);
  for (let i = k - 1; i >= 0; i--) {
    const o = (ctx.shape(def.steps[i].key)?.outputs ?? []).find((x) => ["image", "images", "video", "videos", "audio"].includes(x.type));
    if (o) return `step ${i + 1} gives ${carryWords(outputCarry(o.type))}`;
  }
  return undefined;
}

/** the editor's own problems, in board order (steps by number) — live, before any save */
export function localProblems(def: WorkflowDefinition, ctx: CheckCtx): EditorProblem[] {
  const out: EditorProblem[] = [];
  if (!def.steps.length) return [{ kind: "empty", node: null, port: null, text: "a workflow needs at least one step — add a node to start", actions: [] }];
  const g = definitionToGraph(def);
  const inputs = new Map(def.inputs.map((i) => [i.key, i]));
  const stepKeys = new Set(def.steps.map((s) => s.key));
  for (const s of def.steps) {
    const node = stId(s.key);
    const n = stepNumber(def, s.key);
    const goto: ProblemAction = { label: `Go to step ${n}`, act: { t: "goto", node } };
    if (ctx.unpicked?.(s.key)) {
      out.push({ kind: "pick", node, port: null, text: `step ${n} has no model yet — pick one`, actions: [{ label: "Pick a model", act: { t: "pick", node } }] });
      continue;
    }
    const shape = ctx.shape(s.key);
    const ports = stepPorts(s, shape, g.wires);
    for (const p of ports.ins) {
      for (const w of p.wires) {
        // the source must exist
        const { role, key } = parseNodeId(w.from.node);
        const exists = role === "input" ? inputs.has(key) : stepKeys.has(key);
        if (!exists) {
          out.push({
            kind: "dangling",
            node,
            port: p.name,
            text: `step ${n} reads ${role === "input" ? `an input “${key}”` : `a step “${key}”`} — there is none`,
            portNote: "nothing gives one",
            actions: [goto, { label: "Remove the wire", act: { t: "removeWire", wire: w.id } }],
          });
          continue;
        }
        if (p.state === "gone" || (w.to.port !== MAP_PORT && w.to.port !== WHEN_PORT && !p.field && shape?.exact)) {
          const model = ctx.modelName?.(s.key) ?? "this model";
          const back = ctx.previousModel?.(s.key);
          const read = PORT_READ_WORDS[p.name];
          out.push({
            kind: "dropped",
            node,
            port: p.name,
            text: `${sourceWords(def, w.from)} wire has nowhere to go — ${model} ${read ? `doesn’t read ${read}` : `has no ${p.name}`}`,
            portNote: "not read by this model",
            card: `The ports follow the model. ${model} has no ${p.name} port, so the wire has nowhere to go.`,
            actions: [...(back ? [{ label: `Back to ${back.name}`, act: { t: "setModel", step: s.key, model: back.id } as ProblemAct }] : []), { label: "Remove the wire", act: { t: "removeWire", wire: w.id } }],
          });
          continue;
        }
        // the source's port must exist on it
        if (role === "step") {
          const srcShape = ctx.shape(key);
          if (srcShape && srcShape.exact && !srcShape.outputs.some((o) => o.key === w.from.port || o.key === "*")) {
            out.push({
              kind: "dangling",
              node,
              port: p.name,
              text: `step ${n} reads step ${stepNumber(def, key)}’s ${w.from.port} — step ${stepNumber(def, key)} gives no ${w.from.port}`,
              portNote: "nothing gives one",
              actions: [goto, { label: "Remove the wire", act: { t: "removeWire", wire: w.id } }],
            });
            continue;
          }
        }
        // the type (the validator's own rule — a list entry by rule 9b; a path past the port is not judged)
        if (p.field) {
          const c = sourceCarry(def, w.from, ctx);
          const listEntry = w.to.at.length === 1 || (w.to.at.length === 2 && p.field.itemObject && w.to.at[1] === p.field.itemObject.urlKey);
          const ok = !c ? true : w.to.at.length === 0 ? fieldTakes(p.field, c) : listEntry && p.field.kind === "uploads" ? entryTakes(p.field, c) : true;
          if (!ok && c) {
            out.push({
              kind: "type",
              node,
              port: p.name,
              text: `step ${n}’s ${p.name} takes ${carryWords(fieldCarry(p.field))} — ${sourceName(def, w.from)} gives ${carryWords(c)}`,
              portNote: `takes ${carryWords(fieldCarry(p.field))}`,
              actions: [goto, { label: "Remove the wire", act: { t: "removeWire", wire: w.id } }],
            });
          }
        }
      }
      // a required port with nothing on it
      if (p.state === "empty" && p.required && p.field && shape) {
        const c = fieldCarry(p.field);
        const media = c.t === "media" || c.t === "mediaList" || c.t === "entity";
        const nobody = givers(def, p.field, ctx, s.key).length === 0;
        const add = inputTypeFor(c);
        const writable = !media && ["text", "textarea", "integer", "number", "slider", "select", "boolean", "json"].includes(p.field.kind);
        out.push({
          kind: nobody && !writable ? "nothing" : "unwired",
          node,
          port: p.name,
          text: writable
            ? `step ${n} needs its ${p.label} — wire it or ${p.field.kind === "text" || p.field.kind === "textarea" ? "write it" : "set it"}`
            : nobody
              ? `step ${n} needs ${carryWords(c)} — nothing gives one`
              : `step ${n} needs ${carryWords(c)} — its ${p.label} is not wired`,
          sub: nobody && media ? nearestGives(def, s.key, ctx) : undefined,
          portNote: nobody && !writable ? "nothing gives one" : "required",
          card: nobody && !writable ? `Nothing before it gives ${carryWords(c)}.` : `Its ${p.label} needs a wire or a value.`,
          actions: [goto, { label: `Add an input · ${inputTypeWord(add)}`, act: { t: "addInput", type: add.type, item: add.item, to: { node, port: p.name } } }],
        });
      }
    }
  }
  // outputs that read nothing
  for (const o of def.outputs) {
    const from = refFrom(o.from);
    if (!from) continue;
    const { role, key } = parseNodeId(from.node);
    if (!(role === "input" ? inputs.has(key) : stepKeys.has(key))) {
      const wire = g.wires.find((x) => x.to.node === OUT_ID && x.to.port === o.key);
      out.push({ kind: "dangling", node: OUT_ID, port: o.key, text: `the output “${o.key}” reads ${role === "input" ? `an input “${key}”` : `a step “${key}”`} — there is none`, portNote: "nothing gives one", actions: wire ? [{ label: "Remove the wire", act: { t: "removeWire", wire: wire.id } }] : [] });
    }
  }
  const topo = topoOrder(def);
  if (!topo.ok) out.unshift({ kind: "cycle", node: stId(topo.cycle[0]), port: null, text: `the steps wait for each other in a loop: ${topo.cycle.map((k) => `step ${stepNumber(def, k)}`).join(" → ")}`, actions: [{ label: `Go to step ${stepNumber(def, topo.cycle[0])}`, act: { t: "goto", node: stId(topo.cycle[0]) } }] });
  // the worst first: a wire with nowhere to go, a wrong type, a source that is gone, a loop — then a node with no model,
  // then the ports that still need something (the board order inside each)
  const rank: Record<EditorProblem["kind"], number> = { dropped: 0, type: 1, dangling: 2, cycle: 3, pick: 4, nothing: 5, unwired: 6, empty: 7, server: 8 };
  return out.map((p, i) => [p, i] as const).sort((a, b) => rank[a[0].kind] - rank[b[0].kind] || a[1] - b[1]).map(([p]) => p);
}

/** a server answer's errors (paths like "steps[2].with.clip") as board problems, in the server's words */
export function serverProblems(def: WorkflowDefinition, errors: readonly ValidationError[]): EditorProblem[] {
  return errors.map((e) => {
    const m = /^steps\[(\d+)\](?:\.(?:with\.([A-Za-z_*][\w-]*)|(map|when)))?/.exec(e.path);
    const im = /^inputs\[(\d+)\]/.exec(e.path);
    const om = /^outputs\[(\d+)\]/.exec(e.path);
    if (m) {
      const s = def.steps[Number(m[1])];
      const node = s ? stId(s.key) : null;
      const port = m[2] ?? (m[3] === "map" ? MAP_PORT : m[3] === "when" ? WHEN_PORT : null);
      return { kind: "server", node, port, text: s ? `step ${Number(m[1]) + 1} · ${e.message}` : e.message, portNote: port ? "see the banner" : undefined, actions: node ? [{ label: `Go to step ${Number(m[1]) + 1}`, act: { t: "goto", node } as ProblemAct }] : [] };
    }
    if (im) {
      const i = def.inputs[Number(im[1])];
      return { kind: "server", node: i ? inId(i.key) : null, port: null, text: e.message, actions: i ? [{ label: "Go to the input", act: { t: "goto", node: inId(i.key) } as ProblemAct }] : [] };
    }
    if (om) {
      const o = def.outputs[Number(om[1])];
      return { kind: "server", node: OUT_ID, port: o?.key ?? null, text: e.message, actions: [{ label: "Go to the output", act: { t: "goto", node: OUT_ID } as ProblemAct }] };
    }
    return { kind: "server", node: null, port: null, text: e.path ? `${e.path} · ${e.message}` : e.message, actions: [] };
  });
}

/** the banner: "1 problem" + the first problem's words + its actions; or the all-clear after Validate */
export type Banner = { tone: "problem"; head: string; text: string; sub?: string; actions: ProblemAction[]; problem: EditorProblem } | { tone: "ok"; head: string; text: string };
export const problemsHead = (n: number) => `${n} ${n === 1 ? "problem" : "problems"}`;
export function bannerOf(problems: readonly EditorProblem[]): Banner | null {
  const p = problems[0];
  if (!p) return null;
  return { tone: "problem", head: problemsHead(problems.length), text: p.text, ...(p.sub ? { sub: p.sub } : {}), actions: p.actions, problem: p };
}
export function okBanner(def: Pick<WorkflowDefinition, "steps">): Banner {
  const n = def.steps.length;
  return { tone: "ok", head: "No problems", text: `${n} ${n === 1 ? "step" : "steps"} · every wire matches its type` };
}
/** a ValidationResult → the banner (ok → the all-clear; errors → the first, in the server's words) */
export function bannerFromValidation(def: WorkflowDefinition, r: { ok: true } | { ok: false; errors: readonly ValidationError[] }): Banner {
  return r.ok ? okBanner(def) : (bannerOf(serverProblems(def, r.errors)) ?? okBanner(def));
}

// ── motion (the run on the board — the run view shares the four states) ─────────────────────────────────────────
export type Motion = "queued" | "running" | "done" | "failed";
export function motionOf(status: StepStatus | string | null | undefined): Motion {
  switch (status) {
    case "running":
      return "running";
    case "done":
      return "done";
    case "failed":
      return "failed";
    default:
      // pending · ready · skipped · cancelled · unknown: quiet
      return "queued";
  }
}
/** a wire's look from its source's motion: a pulse while the source runs, solid once done, dashed before */
export const wireMotion = (m: Motion): "pulse" | "on" | "wait" => (m === "running" ? "pulse" : m === "done" ? "on" : "wait");

export type NodeMotion = { motion: Motion; error: string | null; usd: number; items?: { done: number; total: number } };
/** every node's motion for a run of this workflow (the run's definition is expanded: a Workflow step = its inner steps) */
export function boardMotion(def: WorkflowDefinition, run: Pick<RunView, "status" | "steps">): Map<string, NodeMotion> {
  const out = new Map<string, NodeMotion>();
  for (const i of def.inputs) out.set(inId(i.key), { motion: "done", error: null, usd: 0 });
  const top = new Map(run.steps.filter((s) => s.mapIndex === null).map((s) => [s.key, s]));
  for (const s of def.steps) {
    const row = top.get(s.key);
    if (row) {
      const kids = run.steps.filter((x) => x.key === s.key && x.mapIndex !== null);
      out.set(stId(s.key), {
        motion: motionOf(row.status),
        error: row.error,
        usd: row.usd,
        ...(kids.length ? { items: { done: kids.filter((k) => k.status === "done").length, total: kids.length } } : {}),
      });
      continue;
    }
    // a Workflow step: its inlined steps (`<key>__<inner>`)
    const inner = run.steps.filter((x) => x.key.startsWith(`${s.key}__`) && x.mapIndex === null);
    if (inner.length) {
      const st = inner.map((x) => motionOf(x.status));
      const motion: Motion = st.includes("failed") ? "failed" : st.includes("running") ? "running" : st.every((x) => x === "done") ? "done" : st.some((x) => x === "done") ? "running" : "queued";
      out.set(stId(s.key), { motion, error: inner.find((x) => x.error)?.error ?? null, usd: inner.reduce((a, x) => a + x.usd, 0) });
    } else out.set(stId(s.key), { motion: "queued", error: null, usd: 0 });
  }
  out.set(OUT_ID, { motion: run.status === "done" ? "done" : run.status === "failed" ? "failed" : "queued", error: null, usd: 0 });
  return out;
}
/** "failed · nothing charged" when the step spent nothing, else "failed" */
export const failedWords = (usd: number) => (usd > 0 ? "failed" : "failed · nothing charged");

// ── the definition's small reads ─────────────────────────────────────────────────────────────────────────────────
/** a step's direct upstream steps / downstream steps, by number ("waits for · steps 1 · 2", "feeds · steps 3 · 4") */
export function waitsFor(def: WorkflowDefinition, key: string): number[] {
  const deps = stepDeps(def).get(key) ?? new Set<string>();
  return [...deps].map((k) => stepNumber(def, k)).sort((a, b) => a - b);
}
export function feeds(def: WorkflowDefinition, key: string): number[] {
  const deps = stepDeps(def);
  return def.steps.filter((s) => deps.get(s.key)?.has(key)).map((s) => stepNumber(def, s.key));
}
export const stepsList = (nums: readonly number[]) => (nums.length === 1 ? `step ${nums[0]}` : `steps ${nums.join(" · ")}`);

/** "from · Notes" / "from · step 1 · clip" — a wire's source as the inspector's chip reads it */
export function fromWords(def: WorkflowDefinition, from: WireFrom): string {
  const { role, key } = parseNodeId(from.node);
  if (role === "input") {
    const spec = def.inputs.find((i) => i.key === key);
    return `${(spec?.label ?? key).split(" · ")[0]}${from.tail}`;
  }
  return `step ${stepNumber(def, key)} · ${from.port}${from.tail}`;
}

/** `runs when · Analyze the clip with Gemini is on` (the gating input's own label) */
export function whenWords(def: WorkflowDefinition, step: StepSpec): string | null {
  if (step.when === undefined) return null;
  if (typeof step.when === "boolean") return step.when ? "always" : "never (off)";
  const from = refFrom(step.when);
  if (!from) return step.when;
  const { role, key } = parseNodeId(from.node);
  if (role === "input") {
    const spec = def.inputs.find((i) => i.key === key);
    return `${spec?.label ?? key} is on`;
  }
  return `step ${stepNumber(def, key)} · ${from.port} is set`;
}

/** an output spec for a new wire into the Output node */
export const outputOf = (def: WorkflowDefinition, key: string): OutputSpec | null => def.outputs.find((o) => o.key === key) ?? null;

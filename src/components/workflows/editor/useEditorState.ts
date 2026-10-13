"use client";

// The editor's state (slice U4, 2026-10-07 — design/handoff-workflows-2026-10-07/CHANGES.md "Editor · turn 4"). One hook:
// the definition being edited (the source of truth — graph.ts reads it as nodes and wires), the board's selection and
// folds, undo / redo, and everything the canvas reads beside it, each through the client cache:
//   the workflow        GET /api/workflows/<id> (`builtin:<slug>`, an id or a slug) · `new` = a blank workflow ·
//                       `?model=<id>` = a one-step workflow from a model (its own fields as the inputs)
//   the node kinds      GET /api/workflows?nodes=1 (each kind's base ports; the built-ins + yours for the Workflow node)
//   a node's ports      GET /api/workflows?nodes=1&model=<id> | &worker=<id> — the EXACT ports of an LLM / Model / GPU
//                       node for its pick (docs/WORKFLOWS.md §4 NN "Adaptive shape"; Daniel: "it can't even accept images
//                       if the model can't take images")
//   the model catalog   GET /api/models (+ ?all=1) — the Models page's cache keys, shared
//   the LLM catalog     src/lib/workflows/llmCatalog.ts (client-safe; loaded on first use)
//   the last run        GET /api/workflows/runs → GET /api/workflows/runs/<id> while it lives (polled 5 s) + Realtime on
//                       workflow_runs / workflow_steps (useUserRowsChannel): the board's motion and its media
// VALIDATE (no dry validation route exists for an unsaved definition — the routes validate on POST / PATCH and refuse a bad
// definition with every problem's path, saving nothing): the editor's own check first (graph.ts localProblems, live — a
// model switch's dropped port, a port nothing gives, a wrong type, a loop); then a built-in or an unchanged workflow is
// read again (GET answers `problems`), and a changed one is SAVED — POST / PATCH is the server's validation: a refusal's
// paths land on the board, a pass is "Saved · 09:14 · v4" + "No problems · …". ⌘S does the same. Run (→ the Run sheet)
// and Save as preset validate first. A changed saved workflow keeps a draft in this browser (localStorage
// "rs.wf.draft.<id>") until it is saved — per-viewer convenience only.
// SYSTEM workflows (RAW, slice S4a, 2026-10-07 — Daniel: "built-ins are templates: workflows I found working; a system
// library of workflows … you can save your own"): editable here like any other — no lock, no "duplicate to edit". The
// first save (Run / Save as preset) PATCHes `builtin:<slug>`, the route answers 201 with the user's COPY (`saved: "copy"`,
// `copiedFrom`, the toast's `note` "Saved as a copy — Video · Wan 3.0 (yours).") and the address moves to the copy, so
// the user keeps editing THEIR workflow. A changed system workflow's draft is kept under "rs.wf.draft.builtin:<slug>".
// `meta.readOnly` stays for a workflow the user cannot edit for another reason (none today).
// A SCRIPT step's ports are read client-side from its own `with.ports` (graph.ts scriptShape) — the board redraws the
// moment the declaration changes; the server's check still lands in the banner at save / Validate.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cachedFetch, invalidate } from "@/lib/clientCache";
import { WF_KEYS, WorkflowsApiError, getLibrary, getNodeShapes, getRun, getWorkflow, listRuns, saveWorkflow, type LibraryAnswer, type NodeCard, type RunSummary, validateWorkflow } from "@/lib/workflows/client";
import {
  OUTPUTS_NODE_KEY,
  isTerminalRun,
  type InputSpec,
  type InputType,
  type RunView,
  type StepSpec,
  type ValidationError,
  type WorkflowDefinition,
} from "@/lib/workflows/types";
import type { CatalogEntry, CatalogModel, ModelInfoAnswer, ModelListAnswer } from "@/lib/models/types";
import type { LlmModel } from "@/lib/workflows/llmCatalog";
import { fetchCharacters, type CharacterWithAssets } from "@/lib/characters";
import { lowestPrice, mediaKindOf } from "@/components/models/modelsView";
import { posterUrlOf } from "@/lib/poster";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";
import { toast } from "@/components/ui/feedback";
import { showToast } from "./hwToast";
import { WF_WORDS, copyNameOf } from "./screenView";
import {
  OUT_ID,
  bannerFromValidation,
  blanksOf,
  boardKeyOf,
  carryType,
  editScriptPorts,
  readScriptPorts,
  fieldCarry,
  bannerOf,
  boardMotion,
  boardPorts,
  connect as gConnect,
  definitionToGraph,
  disconnect as gDisconnect,
  freeKey,
  headWords,
  inId,
  inputCarry,
  inputTypeWord,
  kindWord,
  localProblems,
  NEW_SCRIPT_WITH,
  okBanner,
  parseNodeId,
  patchInput as gPatchInput,
  patchStep as gPatchStep,
  placeNode,
  refFrom,
  removeNode as gRemoveNode,
  scriptShape,
  selectorValue,
  serverProblems,
  setWith as gSetWith,
  stId,
  SELECTORS,
  outputCarry,
  wireTakes,
  type Banner,
  type Carry,
  type EditorProblem,
  type FieldLike,
  type Graph,
  type HeadCtx,
  type HeadWords,
  type InPort,
  type NodeMotion,
  type NodeRole,
  type OutPort,
  type ShapeLike,
  type Wire,
} from "./graph";
import { tidy } from "./layout";
import { addedPorts, minNodeH, fieldBox, inputFields, inputTag, literalOf, nodeHeight, nodeWidth, outputTitle, rowsOf, stepParts, type NodeField } from "./nodeView";
import { displayModelName } from "./screenView";
import { cleanLabel } from "@/components/run/runSheetView";
import { EMPTY_META, draftKeyOf, isCopy, metaOf, saveTargetOf, savedMeta, type Meta, type SaveOut } from "./meta";

type Obj = Record<string, unknown>;
type ScriptPortSpecType = import("./graph").ScriptPortSpec["type"];
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

// ── the catalogs (the Models page's cache keys: one read serves both pages) ──────────────────────────────────────
const LIST_TTL = 10 * 60_000;
async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  const body = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !body) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body;
}
export const readModelList = (all: boolean) =>
  cachedFetch(all ? "models:list:all" : "models:list", () => getJson<ModelListAnswer>(`/api/models${all ? "?all=1" : ""}`), { ttlMs: LIST_TTL });
export const readModelInfo = (id: string) =>
  cachedFetch(`models:info:${id}`, () => getJson<ModelInfoAnswer>(`/api/models/info?model=${encodeURIComponent(id)}`), { ttlMs: LIST_TTL });
type LlmCatalog = typeof import("@/lib/workflows/llmCatalog");
let llmCatalogP: Promise<LlmCatalog> | null = null;
export const loadLlmCatalog = () => (llmCatalogP ??= import("@/lib/workflows/llmCatalog"));

// ── definitions the editor makes ─────────────────────────────────────────────────────────────────────────────────
export const BLANK_NAME = "Untitled workflow";
export const blankDefinition = (): WorkflowDefinition => ({ name: BLANK_NAME, version: 1, inputs: [], steps: [], outputs: [] });

/** a model field → the input the Run sheet asks for (a one-step workflow from a model) */
function inputFromField(f: CatalogModel["fields"][number]): InputSpec | null {
  const base = { key: f.name, label: f.label || f.name, ...(f.required ? { required: true } : {}), ...(f.description ? { description: f.description.slice(0, 300) } : {}) };
  const def = f.default;
  switch (f.kind) {
    case "upload":
      return { ...base, type: f.accept === "video" ? "video" : f.accept === "audio" ? "audio" : f.accept === "image" ? "image" : "file" };
    case "uploads":
      return { ...base, type: "list", item: f.accept === "video" ? "video" : f.accept === "audio" ? "audio" : f.accept === "image" ? "image" : "file", ...(f.maxItems ? { maxItems: f.maxItems } : {}) };
    case "text":
    case "textarea":
      return { ...base, type: "text", ...(f.maxLength ? { maxLength: f.maxLength } : {}), ...(typeof def === "string" && def ? { default: def } : {}) };
    case "integer":
    case "number":
    case "slider":
      if (f.options?.length) return { ...base, type: "select", options: f.options.map((o) => o.value), ...(def !== undefined ? { default: def } : {}) };
      return { ...base, type: "number", ...(f.min !== undefined ? { min: f.min } : {}), ...(f.max !== undefined ? { max: f.max } : {}), ...(typeof def === "number" ? { default: def } : {}) };
    case "boolean":
      return { ...base, type: "boolean", ...(typeof def === "boolean" ? { default: def } : {}) };
    case "select":
      return { ...base, type: "select", options: (f.options ?? []).map((o) => o.value), ...(def !== undefined ? { default: def } : {}) };
    default:
      return { ...base, type: "json" };
  }
}
/** "a model is a one-step workflow": its visible fields as inputs, one Model step, its kind as the output */
export function modelDefinition(m: CatalogModel): WorkflowDefinition {
  const fields = m.fields.filter((f) => !f.hidden && !f.advanced);
  const inputs = fields.map(inputFromField).filter((x): x is InputSpec => !!x);
  const step: StepSpec = { key: "run", kind: "model", title: `Model · ${m.name}`, with: { model: m.id, ...Object.fromEntries(inputs.map((i) => [i.key, `$inputs.${i.key}`])) } };
  return { name: m.name.slice(0, 80), version: 1, inputs, steps: [step], outputs: [{ key: m.kind, from: `$steps.run.outputs.${m.kind}` }] };
}

/** an input spec as a field (a Workflow node's in-ports are its workflow's inputs) */
export function fieldOfInput(i: InputSpec): FieldLike {
  const base = { name: i.key, label: i.label ?? i.key, required: !!i.required, ...(i.default !== undefined ? { default: i.default } : {}), ...(i.advanced ? { advanced: true as const } : {}) };
  switch (i.type) {
    case "video":
    case "image":
    case "audio":
      return { ...base, kind: "upload", accept: i.type };
    case "file":
      return { ...base, kind: "upload", accept: "any" };
    case "list":
      return i.item === "image" || i.item === "video" || i.item === "audio" ? { ...base, kind: "uploads", accept: i.item } : { ...base, kind: "json", widget: i.item };
    case "text":
      return { ...base, kind: "textarea" };
    case "number":
      return { ...base, kind: "number" };
    case "boolean":
      return { ...base, kind: "boolean" };
    case "select":
      return { ...base, kind: "select", options: (i.options ?? []).map((o) => ({ value: o, label: String(o) })) };
    case "character":
    case "outfit":
    case "background":
      return { ...base, kind: "text", widget: i.type };
    default:
      return { ...base, kind: "json" };
  }
}
const OUTPUT_WORDS = new Set(["text", "json", "number", "boolean", "image", "images", "video", "videos", "audio", "file", "files", "job"]);
/** a sub-workflow as a node: its inputs in, its outputs out (an output's type: declared, else by the port it reads) */
export function workflowShape(sub: WorkflowDefinition): ShapeLike {
  return {
    exact: true,
    inputs: sub.inputs.map(fieldOfInput),
    outputs: sub.outputs.map((o) => {
      const from = refFrom(o.from);
      const port = from?.tail ? "" : (from?.port ?? "");
      const type = o.type ?? (OUTPUT_WORDS.has(port) ? port : /prompt|text|caption/.test(port) ? "text" : "any");
      return { key: o.key, type };
    }),
  };
}

/** a NodeCard (the route's port view) as the editor's shape */
const cardShape = (c: NodeCard, exact: boolean): ShapeLike => ({
  exact,
  inputs: c.inputs as unknown as FieldLike[],
  outputs: c.outputs,
  model: c.model ?? null,
  ...(c.problems?.length ? { problems: c.problems } : {}),
});
const ADAPTIVE = new Set(["llm", "model", "gpu"]);
export const shapeKeyOf = (step: StepSpec, defaultLlm: string): string | null => {
  if (step.kind === "llm") return `model=${selectorValue(step, "model") ?? defaultLlm}`;
  if (step.kind === "model") {
    const m = selectorValue(step, "model");
    return m ? `model=${m}` : null;
  }
  if (step.kind === "gpu") return `worker=${selectorValue(step, "worker") ?? "qwen21-bfs"}`;
  return null;
};
const shapeQuery = (k: string): { model?: string; worker?: string } => (k.startsWith("model=") ? { model: k.slice(6) } : { worker: k.slice(7) });

// ── media on the board ───────────────────────────────────────────────────────────────────────────────────────────
export type MediaSpec =
  | { k: "video"; src: string; poster: string | null; badge: string | null }
  | { k: "image"; src: string; badge: string | null }
  | { k: "face"; src: string | null; cap: string }
  | { k: "thumbs"; srcs: string[] }
  | { k: "text"; text: string; mono?: boolean }
  | { k: "json"; keys: string; line: string }
  | { k: "tint" };
const isUrl = (v: unknown): v is string => typeof v === "string" && /^(https?:|blob:|data:)/.test(v);
function jsonMedia(v: Obj): MediaSpec {
  const keys = Object.keys(v);
  const firstKey = keys.find((k) => typeof v[k] === "string" && (v[k] as string).trim()) ?? keys[0];
  const fv = firstKey !== undefined ? v[firstKey] : undefined;
  const line = firstKey === undefined ? "" : `${firstKey}: ${typeof fv === "string" ? fv : JSON.stringify(fv)}`;
  return { k: "json", keys: `{ ${keys.slice(0, 6).join(", ")}${keys.length > 6 ? ", …" : ""} }`, line: line.slice(0, 200) };
}
/** one value as media (a URL by its extension, text, JSON) */
export function valueMedia(v: unknown, badge: string | null = null): MediaSpec | null {
  if (isUrl(v)) {
    const kind = mediaKindOf(v);
    if (kind === "video") return { k: "video", src: v, poster: posterUrlOf(v), badge };
    if (kind === "image") return { k: "image", src: v, badge };
    return null;
  }
  if (Array.isArray(v)) {
    const first = v.find(isUrl);
    if (first) return valueMedia(first, badge);
    return v.length ? { k: "text", text: v.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" · ").slice(0, 300) } : null;
  }
  if (typeof v === "string" && v.trim()) return { k: "text", text: v.slice(0, 400) };
  if (isObj(v) && Object.keys(v).length) return jsonMedia(v);
  return null;
}


// ── the node views (what the canvas draws — Hairline, U3b: CHANGES §8.5) ──────────────────────────────────────
export type NodeView = {
  id: string;
  role: NodeRole;
  key: string;
  n: number;
  x: number;
  y: number;
  w: number;
  /** the node's size (its height estimated — Tidy and Fit read it; the wires end at the socket rows, nothing measured) */
  box: { w: number; h: number };
  head: HeadWords;
  /** the header's title (a paid node: its model), its right slot at rest (a paid node: the price; a free one: its type
   *  tag), a paid node's dot, the step's own name (the tooltip) */
  title: string;
  slot: string | null;
  paid: boolean;
  tip: string | null;
  /** the socket rows: the inputs that come by a wire, in order; the outputs */
  ins: InPort[];
  /** every in-port, shown or not */
  allIns: InPort[];
  outs: OutPort[];
  /** every argument as a small field (§8.5 "Fields") */
  fields: NodeField[];
  more: number;
  expanded: boolean;
  motion: NodeMotion | null;
  bad: boolean;
  notes: Record<string, string>;
  /** a required socket nothing feeds: its name (the hollow red socket + the needs line) */
  needed: string[];
  /** the board holds this node's height (a corner resize): drawn at it, the fields scroll inside */
  fixedH?: boolean;
  step: StepSpec | null;
  input: InputSpec | null;
};

/** what a new node is: its key (free in the definition as it is now) and its spec */
/** `with`: a step's starting fields (the library's Script carries its template — §8.8); `label`: an input's own */
export type NewNode = { kind: string; type?: InputType; item?: InputType; workflow?: string; model?: string; with?: Obj; label?: string; at: { x: number; y: number } };
const planNode = (d: WorkflowDefinition, spec: NewNode): { id: string; add: (d: WorkflowDefinition) => WorkflowDefinition } => {
  if (spec.kind === "input") {
    const type = spec.type ?? "text";
    const key = freeKey(d, spec.item ? `${spec.item}s` : type === "boolean" ? "switch" : type === "select" ? "choice" : type);
    const label = spec.label ?? inputTypeWord({ type, item: spec.item }).replace(/^\w/, (c) => c.toUpperCase());
    const input = { key, type, ...(spec.item ? { item: spec.item } : {}), label, ...(type === "select" ? { options: ["a", "b"] } : {}) } as InputSpec;
    return { id: inId(key), add: (x) => placeNode({ ...x, inputs: [...x.inputs, input] }, inId(key), spec.at) };
  }
  if (spec.kind === "output") return { id: OUT_ID, add: (x) => placeNode(x, OUT_ID, spec.at) };
  const key = freeKey(d, spec.kind === "workflow" ? "flow" : spec.kind);
  const w: Obj =
    spec.kind === "gpu"
      ? { worker: "qwen21-bfs" }
      : spec.kind === "template"
        ? { text: "" }
        : spec.kind === "script"
          ? NEW_SCRIPT_WITH()
          : spec.kind === "workflow"
            ? { workflow: spec.workflow ?? "builtin:upscale" }
            : spec.model
              ? { model: spec.model }
              : {};
  const step: StepSpec = { key, kind: spec.kind, with: spec.with ?? w };
  return { id: stId(key), add: (x) => placeNode({ ...x, steps: [...x.steps, step] }, stId(key), spec.at) };
};

// ── the hook ─────────────────────────────────────────────────────────────────────────────────────────────────────
export type { Meta } from "./meta";
type Core = {
  def: WorkflowDefinition;
  meta: Meta;
  dirty: boolean;
  past: WorkflowDefinition[];
  future: WorkflowDefinition[];
};
export type EditorStatus = "loading" | "ready" | "missing";
export type Busy = null | "validate" | "duplicate" | "run";

const DRAFT = (id: string) => `rs.wf.draft.${id}`;
function readDraft(id: string, version: number | null): WorkflowDefinition | null {
  try {
    const raw = window.localStorage.getItem(DRAFT(id));
    if (!raw) return null;
    const d = JSON.parse(raw) as { version: number | null; def: WorkflowDefinition };
    return d.version === version && isObj(d.def) ? d.def : null;
  } catch {
    return null;
  }
}
function writeDraft(id: string, version: number | null, def: WorkflowDefinition | null) {
  try {
    if (def) window.localStorage.setItem(DRAFT(id), JSON.stringify({ version, def }));
    else window.localStorage.removeItem(DRAFT(id));
  } catch {
    /* storage off: the draft is a convenience */
  }
}



export function useEditorState(params: { id: string; model?: string | null }) {
  const router = useRouter();
  const [status, setStatus] = useState<EditorStatus>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [core, setCore] = useState<Core>({ def: blankDefinition(), meta: EMPTY_META, dirty: false, past: [], future: [] });
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedWire, setSelectedWire] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string[]>([]);
  const [, setFolds] = useState<string[]>([]);
  const [unpicked, setUnpicked] = useState<string[]>([]);
  const [prevModel, setPrevModel] = useState<Record<string, { id: string; name: string }>>({});
  const [serverBanner, setServerBanner] = useState<Banner | null>(null);
  /** every problem of the server's last answer (the banner shows the first; a card shows its own — a script's code) */
  const [serverErrors, setServerErrors] = useState<readonly ValidationError[]>([]);
  const [busy, setBusy] = useState<Busy>(null);
  const [focusReq, setFocusReq] = useState<{ node: string; at: number } | null>(null);

  // data beside the definition
  const [lib, setLib] = useState<LibraryAnswer | null>(null);
  /** the newest library read (reloadLib) */
  const libSeq = useRef(0);
  /** the route's shaped nodes per "model=<id>" / "worker=<id>" (every adaptive kind that takes it), or the read's error */
  const [shapes, setShapes] = useState<Record<string, NodeCard[] | { error: string }>>({});
  const [catalog, setCatalog] = useState<{ all: CatalogEntry[] | null; curated: CatalogEntry[] }>({ all: null, curated: [] });
  const [llm, setLlm] = useState<LlmCatalog | null>(null);
  const [subs, setSubs] = useState<Record<string, WorkflowDefinition | null>>({});
  const [runId, setRunId] = useState<string | null>(null);
  const [run, setRun] = useState<RunView | null>(null);
  const [runLive, setRunLive] = useState(false);
  const [item, setItem] = useState<RunView | null>(null);
  const [characters, setCharacters] = useState<CharacterWithAssets[] | null>(null);
  const [, setDurations] = useState<Record<string, number>>({});

  const { def, meta, dirty } = core;
  const defaultLlm = llm?.DEFAULT_LLM ?? "google/gemini-3.8-flash";

  // ── load ──
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (params.id === "new") {
          if (params.model) {
            const info = await readModelInfo(params.model);
            if (!alive) return;
            setCore({ def: modelDefinition(info.model), meta: EMPTY_META, dirty: true, past: [], future: [] });
          } else setCore({ def: blankDefinition(), meta: EMPTY_META, dirty: true, past: [], future: [] });
          setStatus("ready");
          return;
        }
        const a = await getWorkflow(params.id);
        if (!alive) return;
        const m = metaOf(a);
        const dk = draftKeyOf(m);
        // a system workflow never reopens a draft: its first edit makes the copy at once (U3a — §8.11)
        const draft = dk && !m.system ? readDraft(dk, a.version) : null;
        setCore({ def: draft ?? a.definition, meta: m, dirty: !!draft, past: [], future: [] });
        if (a.problems?.length && !draft) {
          setServerBanner(bannerFromValidation(a.definition, { ok: false, errors: a.problems }));
          setServerErrors(a.problems);
        }
        setStatus("ready");
      } catch (e) {
        if (!alive) return;
        setLoadError(e instanceof Error ? e.message : String(e));
        setStatus("missing");
      }
    })();
    return () => {
      alive = false;
    };
  }, [params.id, params.model]);

  useEffect(() => {
    let alive = true;
    void getLibrary({ nodes: true }).then((x) => alive && setLib(x)).catch(() => {});
    void loadLlmCatalog().then((m) => alive && setLlm(m));
    void readModelList(false).then((x) => alive && setCatalog((c) => ({ ...c, curated: x.models }))).catch(() => {});
    void readModelList(true).then((x) => alive && setCatalog((c) => ({ ...c, all: x.models }))).catch(() => {});
    void fetchCharacters().then((x) => alive && setCharacters(x)).catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // the exact ports of every adaptive step (once per model / worker)
  const shapeKeys = useMemo(() => [...new Set(def.steps.map((s) => (unpicked.includes(s.key) ? null : shapeKeyOf(s, defaultLlm))).filter((k): k is string => !!k))], [def.steps, unpicked, defaultLlm]);
  useEffect(() => {
    let alive = true;
    for (const k of shapeKeys) {
      if (shapes[k]) continue;
      void getNodeShapes(shapeQuery(k))
        .then((a) => {
          if (!alive) return;
          setShapes((m) => ({ ...m, [k]: a.nodes }));
        })
        .catch((e) => alive && setShapes((m) => ({ ...m, [k]: { error: e instanceof Error ? e.message : String(e) } })));
    }
    return () => {
      alive = false;
    };
  }, [shapeKeys, shapes]);

  // sub-workflows (a Workflow node)
  const subRefs = useMemo(() => [...new Set(def.steps.filter((s) => s.kind === "workflow").map((s) => selectorValue(s, "workflow")).filter((x): x is string => !!x))], [def.steps]);
  useEffect(() => {
    let alive = true;
    for (const r of subRefs) {
      if (r in subs) continue;
      void getWorkflow(r)
        .then((a) => alive && setSubs((m) => ({ ...m, [r]: a.definition })))
        .catch(() => alive && setSubs((m) => ({ ...m, [r]: null })));
    }
    return () => {
      alive = false;
    };
  }, [subRefs, subs]);

  // ── the shapes ──
  const baseCard = useCallback((kind: string) => lib?.nodes?.find((n) => n.kind === kind) ?? null, [lib]);
  const shapeOf = useCallback(
    (key: string): ShapeLike | null => {
      const s = def.steps.find((x) => x.key === key);
      if (!s) return null;
      if (unpicked.includes(key)) return null;
      if (s.kind === "workflow") {
        const r = selectorValue(s, "workflow");
        const sub = r ? subs[r] : null;
        return sub ? workflowShape(sub) : null;
      }
      // a script's ports are its own declaration, read here (no round trip)
      if (s.kind === "script") return scriptShape(s.with);
      if (ADAPTIVE.has(s.kind)) {
        const k = shapeKeyOf(s, defaultLlm);
        if (!k) return null; // a model without a pick
        const got = shapes[k];
        if (!got) return null;
        if (!Array.isArray(got)) {
          const b = baseCard(s.kind);
          return b ? cardShape(b, false) : null;
        }
        const card = got.find((n) => n.kind === s.kind);
        if (!card) return null;
        if (card.problems?.length) return { ...cardShape(card, false), inputs: [], outputs: [] };
        return cardShape(card, true);
      }
      const b = baseCard(s.kind);
      return b ? cardShape(b, true) : null;
    },
    [def.steps, unpicked, subs, defaultLlm, shapes, baseCard],
  );

  // ── words ──
  const llmModel = useCallback((id: string): LlmModel | null => llm?.getLlmModel(id) ?? null, [llm]);
  const catalogEntry = useCallback((id: string) => catalog.all?.find((e) => e.id === id) ?? catalog.curated.find((e) => e.id === id) ?? null, [catalog]);
  const headCtx = useCallback(
    (step: StepSpec): HeadCtx => ({
      llm: (id) => llmModel(id),
      model: (id) => {
        const e = catalogEntry(id);
        return e ? { name: e.name, task: e.task, price: lowestPrice(e) } : null;
      },
      workflow: (r) => {
        const sub = subs[r];
        const card = [...(lib?.builtins ?? []), ...(lib?.workflows ?? [])].find((c) => c.ref === r || c.id === r || c.slug === r);
        return sub || card ? { name: (sub?.name ?? card?.name)!, steps: (sub?.steps.length ?? card?.steps.length) || 0 } : null;
      },
      worker: () => {
        const c = shapes[`worker=${selectorValue(step, "worker") ?? "qwen21-bfs"}`];
        return Array.isArray(c) ? (c.find((n) => n.kind === "gpu")?.model?.name ?? null) : null;
      },
      usd: (key) => meta.estimate?.steps.find((x) => x.key === key)?.usd ?? null,
      unpicked: unpicked.includes(step.key),
      modelCount: catalog.all?.length ?? undefined,
      defaultLlm,
    }),
    [llmModel, catalogEntry, subs, lib, shapes, meta.estimate, unpicked, catalog.all, defaultLlm],
  );
  const modelNameOf = useCallback(
    (key: string): string | null => {
      const s = def.steps.find((x) => x.key === key);
      return s ? headWords(s, headCtx(s)).model : null;
    },
    [def.steps, headCtx],
  );

  // ── problems (live) and the banner ──
  const graph: Graph = useMemo(() => definitionToGraph(def), [def]);
  const problems: EditorProblem[] = useMemo(
    () =>
      status !== "ready"
        ? []
        : localProblems(def, {
            shape: shapeOf,
            unpicked: (k) => unpicked.includes(k),
            previousModel: (k) => prevModel[k] ?? null,
            modelName: modelNameOf,
          }),
    [status, def, shapeOf, unpicked, prevModel, modelNameOf],
  );
  const banner: Banner | null = bannerOf(problems) ?? serverBanner;
  /** the server's problems on the board (by node and port) */
  const serverList: EditorProblem[] = useMemo(() => (serverErrors.length ? serverProblems(def, serverErrors) : []), [def, serverErrors]);

  // ── the last run of this workflow on the board ──
  const isOurs = useCallback((r: Pick<RunSummary, "workflow">) => !!meta.ref && (r.workflow.ref === meta.ref || (!!meta.id && r.workflow.id === meta.id)), [meta.ref, meta.id]);
  useEffect(() => {
    if (!meta.ref) return;
    let alive = true;
    void listRuns({ limit: 30 })
      .then((a) => {
        if (!alive) return;
        const hit = a.runs.find(isOurs);
        if (hit) setRunId((cur) => cur ?? hit.id);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [meta.ref, isOurs]);
  const refreshRun = useCallback(async (id: string, fresh: boolean) => {
    if (fresh) invalidate(WF_KEYS.run(id));
    const v = await getRun(id);
    setRun((cur) => (cur && cur.id !== v.id ? cur : v));
    // the board MOVES only for a run that lives (or ended in the last half hour); an older one only lends its media
    const end = v.finishedAt ? new Date(v.finishedAt).getTime() : 0;
    setRunLive(!isTerminalRun(v.status) || (!!end && Date.now() - end < 30 * 60_000));
    if (v.children?.length) {
      const child = v.children.find((c) => c.status === "running") ?? v.children.find((c) => !isTerminalRun(c.status)) ?? v.children[0];
      if (fresh) invalidate(WF_KEYS.run(child.id));
      setItem(await getRun(child.id));
    } else setItem(null);
    return v;
  }, []);
  useEffect(() => {
    if (!runId) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async (fresh: boolean) => {
      try {
        const v = await refreshRun(runId, fresh);
        if (!alive) return;
        if (!isTerminalRun(v.status) && v.status !== "paused") timer = setTimeout(() => void tick(true), 5_000);
      } catch {
        if (alive) timer = setTimeout(() => void tick(true), 10_000);
      }
    };
    void tick(false);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [runId, refreshRun]);
  const runIdRef = useRef(runId);
  useEffect(() => {
    runIdRef.current = runId;
  });
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  useUserRowsChannel<{ id: string; run_id: string }>(
    "workflow_steps",
    "wf-editor-steps",
    (row) => {
      const id = runIdRef.current;
      if (!id || (row.run_id !== id && row.run_id !== item?.id)) return;
      if (pending.current) clearTimeout(pending.current);
      pending.current = setTimeout(() => void refreshRun(id, true).catch(() => {}), 300);
    },
    () => {},
  );
  useUserRowsChannel<{ id: string; workflow_id: string | null; workflow_slug: string | null; parent_run_id: string | null }>(
    "workflow_runs",
    "wf-editor-runs",
    (row) => {
      if (row.parent_run_id) return;
      if ((meta.id && row.workflow_id === meta.id) || (meta.ref && row.workflow_slug === meta.ref)) setRunId(row.id);
    },
    () => {},
  );
  const boardRun = item ?? run;
  const motion = useMemo(() => (boardRun && runLive ? boardMotion(def, boardRun) : null), [boardRun, runLive, def]);

  // ── the agent writing a script (§8.8): a save of THIS workflow from elsewhere (the MCP's save_workflow, the in-app
  // agent later) lands as a Realtime change on its row → the definition read again; each script whose code or ports
  // changed shows "the agent is writing" for 3 s (its code streams in), then the "new" pulse on the sockets it added.
  // The workflows table is in the supabase_realtime publication since 2026-10-12 (applied for this listener).
  const [writing, setWriting] = useState<Record<string, { code: string; added: string[] }>>({});
  const [fresh, setFresh] = useState<Record<string, string[]>>({});
  const remote = useRef({ id: meta.id, version: meta.version, dirty, def });
  useLayoutEffect(() => {
    remote.current = { id: meta.id, version: meta.version, dirty, def };
  });
  useUserRowsChannel<{ id: string; version?: number }>(
    "workflows",
    "wf-editor-self",
    (row) => {
      const r = remote.current;
      if (!r.id || row.id !== r.id || r.dirty) return;
      if (typeof row.version === "number" && r.version !== null && row.version <= r.version) return;
      invalidate(WF_KEYS.workflow(r.id));
      void getWorkflow(r.id)
        .then((a) => {
          const was = remote.current.def;
          const changed: Record<string, { code: string; added: string[] }> = {};
          for (const st of a.definition.steps) {
            if (st.kind !== "script") continue;
            const old = was.steps.find((x) => x.key === st.key);
            const code = typeof st.with?.code === "string" ? st.with.code : "";
            const oldPorts = old ? readScriptPorts(old.with?.ports) : null;
            const nowPorts = readScriptPorts(st.with?.ports);
            const before = oldPorts && oldPorts.ok ? oldPorts.ports : null;
            const after = nowPorts && nowPorts.ok ? nowPorts.ports : { inputs: [], outputs: [] };
            if (!old || old.with?.code !== st.with?.code || JSON.stringify(before) !== JSON.stringify(after)) changed[stId(st.key)] = { code, added: addedPorts(before, after) };
          }
          setCore((c) => (c.dirty ? c : { ...c, def: a.definition, meta: metaOf(a), past: [...c.past.slice(-49), c.def], future: [] }));
          if (!Object.keys(changed).length) return;
          setWriting(changed);
          setTimeout(() => {
            setWriting({});
            setFresh(Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.added])));
            setTimeout(() => setFresh({}), 6000);
          }, 3000);
        })
        .catch(() => {});
    },
    () => {},
  );

  // ── edits ──
  const commit = useCallback((f: (d: WorkflowDefinition) => WorkflowDefinition) => {
    setCore((c) => {
      if (c.meta.readOnly) return c;
      const next = f(c.def);
      if (next === c.def) return c;
      return { ...c, def: next, dirty: true, past: [...c.past.slice(-49), c.def], future: [] };
    });
    setServerBanner(null);
    setServerErrors([]);
  }, []);
  const undo = useCallback(() => setCore((c) => (c.past.length ? { ...c, def: c.past[c.past.length - 1], past: c.past.slice(0, -1), future: [c.def, ...c.future], dirty: true } : c)), []);
  const redo = useCallback(() => setCore((c) => (c.future.length ? { ...c, def: c.future[0], future: c.future.slice(1), past: [...c.past, c.def], dirty: true } : c)), []);

  // the draft (a changed saved or system workflow, this browser only)
  const draftKey = draftKeyOf(meta);
  useEffect(() => {
    if (!draftKey || meta.readOnly) return;
    const t = setTimeout(() => writeDraft(draftKey, meta.version, dirty ? def : null), 400);
    return () => clearTimeout(t);
  }, [def, dirty, draftKey, meta.version, meta.readOnly]);

  const setName = useCallback((name: string) => commit((d) => ({ ...d, name: name.slice(0, 80) })), [commit]);
  const move = useCallback((id: string, at: { x: number; y: number; w?: number; h?: number }) => commit((d) => placeNode(d, id, at)), [commit]);
  const connectPorts = useCallback(
    (from: { node: string; port: string }, to: { node: string; port: string }, mode: "whole" | "append" = "whole") => commit((d) => gConnect(d, from, to, mode)),
    [commit],
  );
  const removeWire = useCallback(
    (wireId: string) => {
      const w = graph.wires.find((x) => x.id === wireId);
      if (w) commit((d) => gDisconnect(d, w));
      setSelectedWire(null);
    },
    [graph.wires, commit],
  );
  const setWith = useCallback((step: string, port: string, v: unknown) => commit((d) => gSetWith(d, step, port, v)), [commit]);
  const patchStep = useCallback((key: string, patch: Partial<StepSpec>) => commit((d) => gPatchStep(d, key, patch)), [commit]);
  const patchInput = useCallback((key: string, patch: Partial<InputSpec>) => commit((d) => gPatchInput(d, key, patch)), [commit]);
  const removeNode = useCallback(
    (id: string) => {
      commit((d) => gRemoveNode(d, id));
      setSelected((s) => (s === id ? null : s));
    },
    [commit],
  );

  /** the definition as it is NOW (an async action reads it after an await — a closure's copy may be a render old) */
  const defRef = useRef(def);
  useLayoutEffect(() => {
    defRef.current = def;
  });

  /** a new node at a board point; returns its id (an LLM / Model node starts as its selector only) */
  const addNode = useCallback(
    (spec: NewNode): string => {
      const plan = planNode(defRef.current, spec);
      commit(plan.add);
      if ((spec.kind === "llm" || spec.kind === "model") && !spec.model) setUnpicked((u) => [...u, parseNodeId(plan.id).key]);
      setSelected(plan.id);
      return plan.id;
    },
    [commit],
  );

  /** the ports a node WILL have (a model / worker read first; a workflow's inputs; a helper's base) */
  const portsAhead = useCallback(
    async (spec: NewNode): Promise<ShapeLike | null> => {
      if (spec.kind === "input" || spec.kind === "output") return null;
      if (spec.kind === "workflow") {
        const a = await getWorkflow(spec.workflow ?? "builtin:upscale");
        return workflowShape(a.definition);
      }
      if (spec.kind === "llm" || spec.kind === "model" || spec.kind === "gpu") {
        const q = spec.kind === "gpu" ? { worker: "qwen21-bfs" } : { model: spec.model ?? defaultLlm };
        const a = await getNodeShapes(q);
        setShapes((m) => ({ ...m, [q.worker ? `worker=${q.worker}` : `model=${q.model}`]: a.nodes }));
        const card = a.nodes.find((n) => n.kind === spec.kind && !n.problems?.length);
        return card ? cardShape(card, true) : null;
      }
      const b = baseCard(spec.kind);
      return b ? cardShape(b, true) : null;
    },
    [defaultLlm, baseCard],
  );

  /** a node made from the search (3c): created, its model picked, and the dragged wire landed on its first port that
   *  takes it — one edit */
  const addNodeWired = useCallback(
    async (spec: NewNode, link: { node: string; port: string; dir: "in" | "out"; carry?: Carry | null; field?: FieldLike | null } | null): Promise<string> => {
      const withModel = spec.kind === "llm" && !spec.model ? { ...spec, model: defaultLlm } : spec;
      const shape = link ? await portsAhead(withModel).catch(() => null) : null;
      const plan = planNode(defRef.current, withModel);
      const { key } = parseNodeId(plan.id);
      let wire: null | { from: { node: string; port: string }; to: { node: string; port: string }; mode: "whole" | "append" } = null;
      // a script made from a dragged wire DECLARES the port the wire needs (an input of its type, or an output)
      if (withModel.kind === "script" && link) {
        const name = (link.port.replace(/[^\w-]/g, "_").replace(/^[^A-Za-z_]+/, "") || "value").slice(0, 40);
        const k = name === "code" || name === "ports" ? `${name}_in` : name;
        const type = link.dir === "out" ? (link.carry ? carryType(link.carry) : "any") : link.field ? carryType(fieldCarry(link.field)) : "any";
        commit((d) => {
          const next = plan.add(d);
          if (link.dir === "out") return gConnect(editScriptPorts(next, key, { inputs: [{ key: k, type }], outputs: [] }), link, { node: plan.id, port: k });
          return gConnect(editScriptPorts(next, key, { inputs: [], outputs: [{ key: k, type }] }), { node: plan.id, port: k }, link);
        });
        setSelected(plan.id);
        return plan.id;
      }
      if (link && link.dir === "out" && link.carry) {
        if (withModel.kind === "output") wire = { from: link, to: { node: OUT_ID, port: "" }, mode: "whole" };
        else if (shape) {
          for (const f of shape.inputs) {
            if (f.hidden || (SELECTORS[withModel.kind] ?? []).includes(f.name)) continue;
            const m = wireTakes(f, link.carry);
            if (m) {
              wire = { from: link, to: { node: plan.id, port: f.name }, mode: m };
              break;
            }
          }
        }
      } else if (link && link.dir === "in" && link.field) {
        if (withModel.kind === "input") wire = { from: { node: plan.id, port: key }, to: link, mode: link.field.kind === "uploads" && withModel.type !== "list" ? "append" : "whole" };
        else if (shape) {
          const o = shape.outputs.find((x) => x.key !== "*" && wireTakes(link.field!, outputCarry(x.type)));
          if (o) wire = { from: { node: plan.id, port: o.key }, to: link, mode: wireTakes(link.field, outputCarry(o.type)) ?? "whole" };
        }
      }
      commit((d) => {
        const next = plan.add(d);
        if (!wire) return next;
        return gConnect(next, wire.from, wire.to, wire.mode);
      });
      setSelected(plan.id);
      return plan.id;
    },
    [defaultLlm, portsAhead, commit],
  );

  /** "Add an input · video" — a new input of that type, wired into the port */
  const addInputFor = useCallback(
    (type: InputType, item: InputType | undefined, to: { node: string; port: string }) => {
      const d0 = defRef.current;
      const key = freeKey(d0, to.port);
      const label = to.port.replace(/^\w/, (c) => c.toUpperCase());
      const input = { key, type, ...(item ? { item } : {}), label } as InputSpec;
      const target = d0.board?.nodes?.[boardKeyOf(to.node, d0)];
      const at = target ? { x: Math.max(0, target.x - 240), y: target.y } : { x: 24, y: 24 };
      commit((d) => gConnect(placeNode({ ...d, inputs: [...d.inputs, input] }, inId(key), at), { node: inId(key), port: key }, to));
    },
    [commit],
  );

  /** a model picked for an LLM / Model node: its exact ports read first, then the switch — a literal on a port the new
   *  model drops goes, a wire stays (it is then "not read by this model": the banner offers the way back) */
  const pickModel = useCallback(
    async (key: string, id: string) => {
      const step0 = defRef.current.steps.find((s) => s.key === key);
      if (!step0) return;
      const kind = step0.kind;
      const was = selectorValue(step0, "model") ?? (kind === "llm" && !unpicked.includes(key) ? defaultLlm : null);
      const wasName = was ? (kind === "llm" ? (llmModel(was)?.name ?? null) : (catalogEntry(was)?.name ?? null)) : null;
      let card: NodeCard | null = null;
      try {
        const a = await getNodeShapes({ model: id });
        card = a.nodes.find((n) => n.kind === kind && !n.problems?.length) ?? null;
        setShapes((m) => ({ ...m, [`model=${id}`]: a.nodes }));
      } catch {
        /* the ports are read again by the effect */
      }
      const keep = new Set((card?.inputs ?? []).map((f) => String((f as { name?: unknown }).name)));
      const name = kind === "model" ? (card?.model?.name ?? catalogEntry(id)?.name ?? null) : (llmModel(id)?.name ?? card?.model?.name ?? null);
      commit((d) => {
        const s = d.steps.find((x) => x.key === key);
        if (!s) return d;
        const wired = new Set(definitionToGraph(d).wires.filter((w) => w.to.node === stId(key)).map((w) => w.to.port));
        // the request's own fields stay (a model that does not take one says so on the board); the rest follows the shape
        const blanks = kind === "llm" ? new Set([...blanksOf(s.with?.user), ...blanksOf(s.with?.system)]) : new Set<string>();
        const w = Object.fromEntries(Object.entries({ ...s.with, model: id }).filter(([k]) => k === "model" || !card || keep.has(k) || wired.has(k) || blanks.has(k)));
        // a Model step's title is its model's name: it follows the pick; an LLM's follows only while it is "<Kind> · <model>"
        // (or empty) — its own name ("Who is who") stays
        const kw = kindWord(kind);
        const auto = kind === "model" || !s.title || s.title === kw || s.title.startsWith(`${kw} · `);
        return gPatchStep(d, key, { with: w, ...(name && auto ? { title: `${kw} · ${name}` } : {}) });
      });
      setUnpicked((u) => u.filter((k) => k !== key));
      if (was && wasName && was !== id) setPrevModel((p) => ({ ...p, [key]: { id: was, name: wasName } }));
    },
    [unpicked, defaultLlm, llmModel, catalogEntry, commit],
  );

  const tidyBoardNow = useCallback(
    (sizes: (id: string) => { w: number; h: number }) => {
      commit((d) => {
        const pos = tidy(d, sizes);
        const nodes = { ...(d.board?.nodes ?? {}) };
        for (const [k, p] of Object.entries(pos)) nodes[k] = { ...(nodes[k] ?? {}), x: p.x, y: p.y };
        return { ...d, board: { nodes } };
      });
    },
    [commit],
  );

  // ── validate · duplicate · run ──
  const cleanDef = useCallback((d: WorkflowDefinition): WorkflowDefinition => {
    const keys = new Set([...d.inputs.map((i) => i.key), ...d.steps.map((s) => boardKeyOf(stId(s.key), d)), OUTPUTS_NODE_KEY]);
    const board = d.board ? { nodes: Object.fromEntries(Object.entries(d.board.nodes).filter(([k]) => keys.has(k))) } : undefined;
    return { ...d, name: d.name.trim() || BLANK_NAME, ...(board ? { board } : {}) };
  }, []);
  const goto = useCallback((node: string) => {
    setSelected(node);
    setFocusReq({ node, at: Date.now() });
  }, []);

  /** SAVE (Hairline, U3a 2026-10-12 — CHANGES §8.11; the toolbar has no Save: every edit is kept). The editor's own
   *  check first; then POST / PATCH (the server's validation — a refusal's paths land on the board, nothing is saved).
   *  A system workflow's PATCH answers the user's COPY: it is named "{name} · copy", the toast says so (§8.11's words —
   *  the first edit's, or Edit a copy's) and the address moves to the copy. An edit made while the save is in flight
   *  stays unsaved (the autosave sends it next). `quiet` = the autosave: no "No problems" banner after it. */
  const saveNow = useCallback(
    async (opts: { quiet?: boolean; copyToast?: string; force?: boolean } = {}): Promise<{ ok: boolean; ref: string | null }> => {
      if (problems.length) {
        if (!opts.quiet && problems[0].node) goto(problems[0].node);
        return { ok: false, ref: null };
      }
      if (!opts.force && (meta.readOnly || (!dirty && meta.ref))) return { ok: true, ref: meta.ref };
      setBusy("validate");
      const sent = defRef.current;
      try {
        const d0 = cleanDef(sent);
        const d = meta.system ? { ...d0, name: copyNameOf(d0.name) } : d0;
        // a system workflow: PATCH builtin:<slug> → 201, the user's copy (store.ts copy-on-edit)
        const out = (await saveWorkflow(d, saveTargetOf(meta))) as SaveOut;
        const now = new Date().toISOString();
        const copied = isCopy(meta, out);
        setCore((c) => ({ ...c, def: { ...c.def, slug: out.slug, version: out.version, ...(copied ? { name: d.name } : {}) }, dirty: c.def !== sent, meta: savedMeta(c.meta, out, now) }));
        writeDraft(out.id, null, null);
        setServerErrors([]);
        setServerBanner(opts.quiet ? null : okBanner(d));
        libSeq.current++;
        const seq = libSeq.current;
        void getLibrary({ nodes: true })
          .then((x) => seq === libSeq.current && setLib(x))
          .catch(() => {});
        if (copied) {
          showToast(opts.copyToast ?? WF_WORDS.toastSystemEdit);
          // the user keeps editing THEIR copy
          router.replace(`/workflows/${out.id}`);
          return { ok: true, ref: out.id };
        }
        if (!meta.id) {
          try {
            window.history.replaceState(null, "", `/workflows/${out.id}`);
          } catch {
            /* the address keeps "new" — the workflow is saved either way */
          }
        }
        return { ok: true, ref: out.id };
      } catch (e) {
        if (e instanceof WorkflowsApiError && e.errors?.length) {
          const b = bannerFromValidation(sent, { ok: false, errors: e.errors });
          setServerBanner(b);
          setServerErrors(e.errors);
          if (!opts.quiet && b.tone === "problem" && b.problem.node) goto(b.problem.node);
        } else toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
        return { ok: false, ref: null };
      } finally {
        setBusy(null);
      }
    },
    [problems, meta, dirty, cleanDef, goto, router],
  );
  const validateAndSave = useCallback(() => saveNow(), [saveNow]);

  // the autosave: a changed workflow of the user's saves 900 ms after its last edit; a SYSTEM workflow's first edit
  // makes the copy at once (§8.11, open point 10: any edit — a field, a node, a wire); a new workflow once it has a step.
  // Nothing goes while the editor's own check finds a problem (the board says what), or after the server refused this
  // very definition (the banner says why — the next edit tries again).
  const refusedRef = useRef<WorkflowDefinition | null>(null);
  useEffect(() => {
    if (status !== "ready" || !dirty || meta.readOnly || problems.length || busy) return;
    if (!meta.id && !meta.system && !def.steps.length) return;
    if (refusedRef.current === def) return;
    const t = setTimeout(
      () => {
        const at = defRef.current;
        void saveNow({ quiet: true }).then((r) => {
          if (!r.ok) refusedRef.current = at;
        });
      },
      meta.system ? 0 : 900,
    );
    return () => clearTimeout(t);
  }, [status, dirty, def, meta.readOnly, meta.id, meta.system, problems.length, busy, saveNow]);

  /** the Validate button: the editor's check, then the server's dry check (`POST /api/workflows/validate`) — nothing is saved */
  const validate = useCallback(async (): Promise<{ ok: boolean; ref: string | null }> => {
    if (problems.length) {
      if (problems[0].node) goto(problems[0].node);
      return { ok: false, ref: null };
    }
    setBusy("validate");
    try {
      if (meta.readOnly || (!dirty && meta.ref)) {
        const ref = meta.ref!;
        invalidate(WF_KEYS.workflow(ref));
        const a = await getWorkflow(ref);
        const errs = a.problems ?? [];
        setServerBanner(bannerFromValidation(def, errs.length ? { ok: false, errors: errs } : { ok: true }));
        setServerErrors(errs);
        return { ok: !errs.length, ref };
      }
      const d = cleanDef(def);
      const v = await validateWorkflow(d);
      if (!v.ok) {
        const b = bannerFromValidation(def, { ok: false, errors: v.problems });
        setServerBanner(b);
        setServerErrors(v.problems);
        if (b.tone === "problem" && b.problem.node) goto(b.problem.node);
        return { ok: false, ref: meta.ref ?? null };
      }
      setServerBanner(okBanner(d));
      setServerErrors([]);
      return { ok: true, ref: meta.ref ?? null };
    } catch (e) {
      toast({ kind: "err", title: "Not checked", detail: e instanceof Error ? e.message : String(e) });
      return { ok: false, ref: null };
    } finally {
      setBusy(null);
    }
  }, [problems, meta, dirty, def, cleanDef, goto]);

  /** Duplicate (a workflow of the user's): a new workflow "{name} · copy" under Yours — its id (§8.11 "Duplicated under
   *  Yours"); Edit a copy (a system workflow): the copy made and opened, "Copied under Yours · edit away" */
  const duplicate = useCallback(async (): Promise<string | null> => {
    if (meta.system) {
      const r = await saveNow({ copyToast: WF_WORDS.toastEditCopy, force: true, quiet: true });
      return r.ok ? r.ref : null;
    }
    setBusy("duplicate");
    try {
      const { slug: _s, ...rest } = cleanDef(def);
      void _s;
      const out = await saveWorkflow({ ...rest, name: copyNameOf(def.name), version: 1 });
      const seq = ++libSeq.current;
      void getLibrary({ nodes: true })
        .then((x) => seq === libSeq.current && setLib(x))
        .catch(() => {});
      showToast(WF_WORDS.toastDuplicated);
      return out.id;
    } catch (e) {
      toast({ kind: "err", title: "Not duplicated", detail: e instanceof Error ? e.message : String(e) });
      return null;
    } finally {
      setBusy(null);
    }
  }, [def, cleanDef, meta.system, saveNow]);
  /** the run the popover just started: the board watches it (its counts, the toolbar's status) */
  const watchRun = useCallback((id: string) => {
    setRun(null);
    setItem(null);
    setRunId(id);
  }, []);
  /** the library read again (a save, a preset saved / renamed / deleted): only the newest answer lands — an older read
   *  still in flight never undoes a newer one (libSeq); `dropPreset` takes a deleted preset off at once */
  const reloadLib = useCallback(() => {
    const seq = ++libSeq.current;
    void getLibrary({ nodes: true })
      .then((x) => seq === libSeq.current && setLib(x))
      .catch(() => {});
  }, []);
  const renamePresetHere = useCallback((id: string, name: string) => {
    libSeq.current++;
    setLib((l) => (l ? { ...l, presets: l.presets.map((p) => (p.id === id ? { ...p, name } : p)) } : l));
  }, []);
  const dropPreset = useCallback((id: string) => {
    libSeq.current++;
    setLib((l) => (l ? { ...l, presets: l.presets.filter((p) => p.id !== id) } : l));
  }, []);

  // ── the node views ──
  const nodes: NodeView[] = useMemo(() => {
    if (status !== "ready") return [];
    const out: NodeView[] = [];
    const problemNodes = new Map<string, EditorProblem[]>();
    const all = [...problems, ...serverList];
    for (const p of all) if (p.node) problemNodes.set(p.node, [...(problemNodes.get(p.node) ?? []), p]);
    const notesOf = (id: string) => Object.fromEntries((problemNodes.get(id) ?? []).filter((p) => p.port && p.portNote).map((p) => [p.port!, p.portNote!]));
    const neededOf = (id: string) => [...new Set((problemNodes.get(id) ?? []).filter((p) => p.port && (p.kind === "unwired" || p.kind === "nothing")).map((p) => p.port!))];
    const board = def.board?.nodes ?? {};
    const sized: { id: string; w: number; h: number }[] = [];
    const llmName = (id: string | null) => (id ? (llmModel(id)?.name ?? null) : null);
    // a call on the model with nothing in it yet (the catalog's own estimate; the LLM catalog is read on demand)
    const estimateLlmCall = (id: string) => (llm ? llm.estimateLlmUsd(id).usd : null);

    // inputs: a value of the run (the preset's) as its fields; one output socket
    for (const i of def.inputs) {
      const id = inId(i.key);
      const w = board[i.key]?.w ?? nodeWidth("input");
      const head: HeadWords = { kind: "input", model: inputTypeWord(i), sub: i.label ?? i.key, rate: null, selector: null, search: false, title: null };
      const outs: OutPort[] = [{ name: i.key, type: inputTypeWord(i), carry: inputCarry(i), shown: true, wired: graph.wires.some((x) => x.from.node === id) }];
      const fields = inputFields(i);
      const h = nodeHeight({ rows: 1, fields: fields.map((f) => fieldBox(f, typeof i.default === "string" ? i.default : null)), w, block: "none" });
      out.push({ id, role: "input", key: i.key, n: 0, x: 0, y: 0, w, box: { w, h }, head, title: cleanLabel(i), slot: inputTag(i), paid: false, tip: null, ins: [], allIns: [], outs, fields, more: 0, expanded: false, motion: motion?.get(id) ?? null, bad: problemNodes.has(id), notes: {}, needed: [], step: null, input: i });
      sized.push({ id, w, h });
    }
    // steps: the model as the title on a paid node; sockets for what comes by a wire, fields for every other argument
    def.steps.forEach((s, k) => {
      const id = stId(s.key);
      const w = board[boardKeyOf(id, def)]?.w ?? nodeWidth("step", s.kind);
      const shape = shapeOf(s.key);
      const exp = expanded.includes(id);
      const ports = boardPorts(s, shape, graph, exp);
      const head = headWords(s, headCtx(s));
      const usd = meta.estimate?.steps.find((x) => x.key === s.key)?.usd ?? null;
      const mid = s.kind === "llm" ? (selectorValue(s, "model") ?? (unpicked.includes(s.key) ? null : defaultLlm)) : s.kind === "model" ? selectorValue(s, "model") : null;
      const entry = s.kind === "model" && mid ? catalogEntry(mid) : null;
      const parts = stepParts(s, ports, {
        expanded: exp,
        head,
        llmName: s.kind === "llm" ? llmName(mid) : null,
        llmCallUsd: s.kind === "llm" ? (usd && usd > 0 ? usd : mid ? estimateLlmCall(mid) : null) : null,
        model: entry ? { name: displayModelName(entry.name), price: lowestPrice(entry) } : null,
        gpuUsd: s.kind === "gpu" ? usd : null,
      });
      const { title, slot, paid, fields, outs, hidden } = parts;
      const own = parts.tip;
      const sockets = parts.sockets;
      const needed = neededOf(id).filter((x) => sockets.some((p) => p.name === x));
      const h = nodeHeight({ rows: rowsOf(sockets.length, outs.length), fields: fields.map((f) => fieldBox(f, f.k === "text" && f.src.t === "with" ? String(literalOf(s, f.src.port) ?? "") : null)), w, block: needed.length ? "needs" : "none" });
      out.push({ id, role: "step", key: s.key, n: k + 1, x: 0, y: 0, w, box: { w, h }, head, title, slot, paid, tip: own, ins: sockets, allIns: ports.ins, outs, fields, more: hidden, expanded: exp, motion: motion?.get(id) ?? null, bad: problemNodes.has(id), notes: notesOf(id), needed, step: s, input: null });
      sized.push({ id, w, h });
    });
    // the outputs node (once there is a step): "Save video" / "Save pictures", its sockets = the outputs
    if (def.steps.length) {
      const id = OUT_ID;
      const w = board[OUTPUTS_NODE_KEY]?.w ?? nodeWidth("output");
      const ins: InPort[] = def.outputs.map((o) => {
        const ws = graph.wires.filter((x) => x.to.node === OUT_ID && x.to.port === o.key);
        const from = refFrom(o.from);
        let type = o.type ?? "";
        if (!type && from && !from.tail) {
          const { role, key } = parseNodeId(from.node);
          if (role === "input") {
            const spec = def.inputs.find((x) => x.key === key);
            type = spec ? inputTypeWord(spec) : "";
          } else type = shapeOf(key)?.outputs.find((x) => x.key === from.port)?.type ?? "";
        }
        return { name: o.key, label: o.key, type, field: null, state: ws.length ? "wired" : "set", value: null, required: false, shown: true, relevant: true, wires: ws };
      });
      const first = def.outputs[0];
      const v = first && boardRun?.outputs ? boardRun.outputs[first.key] : undefined;
      const m = valueMedia(v);
      const fields: NodeField[] = [{ k: "value", label: "name", text: def.slug ?? "run" }];
      const pic = m && m.k === "video" ? m.poster : m && m.k === "image" ? m.src : null;
      if (pic) fields.push({ k: "preview", w: 110, h: 196, url: pic });
      const kindOut = ins[0] ? (/video/.test(ins[0].type) ? "video" : /image|graded|picture/.test(ins[0].type) ? "image" : /audio/.test(ins[0].type) ? "audio" : null) : null;
      const head: HeadWords = { kind: "Output", model: null, sub: "", rate: null, selector: null, search: false, title: null };
      const h = nodeHeight({ rows: rowsOf(ins.length, 0) + 1, fields: fields.map((f) => fieldBox(f, null)), w, block: "none" });
      out.push({ id, role: "output", key: OUTPUTS_NODE_KEY, n: 0, x: 0, y: 0, w, box: { w, h }, head, title: outputTitle(kindOut), slot: "Output", paid: false, tip: null, ins, allIns: ins, outs: [], fields, more: 0, expanded: false, motion: motion?.get(id) ?? null, bad: problemNodes.has(id), notes: notesOf(id), needed: [], step: null, input: null });
      sized.push({ id, w, h });
    }
    // a height the board keeps (a corner resize — Daniel, 2026-10-12): drawn at it, never under the header and the socket
    // rows (the fields scroll inside a shorter node)
    for (const n of out) {
      const bh = board[boardKeyOf(n.id, def)]?.h;
      if (typeof bh !== "number" || !(bh > 0)) continue;
      n.box = { w: n.w, h: Math.max(bh, minNodeH(rowsOf(n.ins.length, n.outs.length))) };
      n.fixedH = true;
      const sz = sized.find((x) => x.id === n.id);
      if (sz) sz.h = n.box.h;
    }
    // positions: the board's, else Tidy's (a workflow with no board; a node the board does not know)
    const missing = out.some((n) => !board[boardKeyOf(n.id, def)]);
    const auto = missing ? tidy(def, (id) => sized.find((x) => x.id === id) ?? { w: 240, h: 120 }) : {};
    for (const n of out) {
      const bk = boardKeyOf(n.id, def);
      const pos = board[bk] ?? auto[bk] ?? { x: 24, y: 24 };
      n.x = pos.x;
      n.y = pos.y;
    }
    return out;
  }, [status, def, problems, serverList, boardRun, graph, shapeOf, expanded, headCtx, motion, unpicked, defaultLlm, llmModel, catalogEntry, meta.estimate, llm]);

  /** + input / + output on a Script (§8.8): one port added to its declaration (the engine validates it at the save) */
  const addScriptPort = useCallback(
    (step: string, side: "inputs" | "outputs", key: string, type: string) =>
      commit((d) => {
        const s0 = d.steps.find((x) => x.key === step);
        const r = s0 ? readScriptPorts(s0.with?.ports) : null;
        const cur = r && r.ok ? r.ports : { inputs: [], outputs: [] };
        if ([...cur.inputs, ...cur.outputs].some((p) => p.key === key)) return d;
        const add = { key, type: type as ScriptPortSpecType };
        return editScriptPorts(d, step, side === "inputs" ? { inputs: [...cur.inputs, add], outputs: cur.outputs } : { inputs: cur.inputs, outputs: [...cur.outputs, add] });
      }),
    [commit],
  );
  const setDuration = useCallback((src: string, s: number) => setDurations((d) => (d[src] ? d : { ...d, [src]: s })), []);
  const toggleExpanded = useCallback((id: string) => setExpanded((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id])), []);
  const toggleFold = useCallback((id: string) => setFolds((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id])), []);

  return {
    status,
    loadError,
    def,
    meta,
    dirty,
    writing,
    fresh,
    canUndo: core.past.length > 0,
    canRedo: core.future.length > 0,
    graph,
    nodes,
    problems,
    banner,
    serverBanner,
    serverList,
    selected,
    selectedWire,
    busy,
    focusReq,
    lib,
    catalog,
    llm,
    characters,
    run,
    item,
    boardRun,
    unpicked,
    prevModel,
    shapeOf,
    headCtx,
    defaultLlm,
    actions: {
      select: setSelected,
      selectWire: setSelectedWire,
      goto,
      setName,
      move,
      connect: connectPorts,
      removeWire,
      setWith,
      patchStep,
      patchInput,
      removeNode,
      addNode,
      addNodeWired,
      addInputFor,
      pickModel,
      tidy: tidyBoardNow,
      undo,
      redo,
      validate,
      validateAndSave,
      saveNow,
      duplicate,
      watchRun,
      reloadLib,
      dropPreset,
      renamePresetHere,
      addScriptPort,
      setDuration,
      toggleExpanded,
      toggleFold,
      clearBanner: () => {
        setServerBanner(null);
        setServerErrors([]);
      },
      commit,
    },
  };
}
export type EditorState = ReturnType<typeof useEditorState>;
export type { Wire };

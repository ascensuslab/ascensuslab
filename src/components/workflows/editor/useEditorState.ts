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
  parseRef,
  type InputSpec,
  type InputType,
  type RunView,
  type StepSpec,
  type ValidationError,
  type WorkflowDefinition,
} from "@/lib/workflows/types";
import type { CatalogEntry, CatalogModel, ModelInfoAnswer, ModelListAnswer } from "@/lib/models/types";
import type { LlmModel } from "@/lib/workflows/llmCatalog";
import { fetchCharacters, characterAvatar, type CharacterWithAssets } from "@/lib/characters";
import { lowestPrice, mediaKindOf } from "@/components/models/modelsView";
import { posterUrlOf } from "@/lib/poster";
import { useUserRowsChannel } from "@/lib/useUserRowsChannel";
import { runSheet, useRunSheet } from "@/components/run/useRunSheet";
import { toast } from "@/components/ui/feedback";
import {
  OUT_ID,
  bannerFromValidation,
  blanksOf,
  boardKeyOf,
  carryType,
  editScriptPorts,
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
import { NODE, boxOf, defaultMediaH, defaultWidth, tidy, type Box, type MediaKind } from "./layout";
import { EMPTY_META, copiedWords, draftKeyOf, isCopy, metaOf, saveTargetOf, savedMeta, type Meta, type SaveOut } from "./meta";

type Obj = Record<string, unknown>;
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
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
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
const mediaKind = (m: MediaSpec | null, role: NodeRole): MediaKind => {
  if (!m) return "none";
  switch (m.k) {
    case "video":
    case "image":
      return role === "input" ? m.k : "still";
    case "face":
      return "face";
    case "thumbs":
      return "thumbs";
    case "json":
      return "json";
    case "text":
      return m.mono ? "facts" : "text";
    case "tint":
      return "still";
  }
};

/** a reference's value in a run (for the badges: a model's resolution) — inputs and step outputs, a path walked */
function resolveIn(run: RunView, v: unknown): unknown {
  if (typeof v !== "string") return v;
  const r = parseRef(v);
  if (!r) return v;
  let cur: unknown;
  let path = r.path;
  if (r.root === "inputs") cur = run.inputs;
  else if (r.root === "steps") {
    const step = run.steps.find((s) => s.key === r.path[0] && s.mapIndex === null);
    cur = step?.outputs ?? null;
    path = r.path.slice(2);
  } else return null;
  for (const seg of path) {
    if (cur === null || cur === undefined) return null;
    cur = (cur as Record<string | number, unknown>)[seg as never];
  }
  return cur;
}

// ── the node views (what the canvas draws) ───────────────────────────────────────────────────────────────────────
export type NodeView = {
  id: string;
  role: NodeRole;
  key: string;
  n: number;
  x: number;
  y: number;
  w: number;
  box: Box;
  head: HeadWords;
  /** the rows on the board, in order (the hidden ones behind "+ n more") */
  ins: InPort[];
  /** every in-port, shown or not (the inspector lists them all) */
  allIns: InPort[];
  outs: OutPort[];
  more: number;
  expanded: boolean;
  fold: null | { open: boolean; lines: string[]; count: number };
  media: MediaSpec | null;
  mediaH: number;
  /** the picture the working / failed tint is made from (the clip upstream) */
  tintSrc: string | null;
  motion: NodeMotion | null;
  bad: boolean;
  notes: Record<string, string>;
  step: StepSpec | null;
  input: InputSpec | null;
};

/** what a new node is: its key (free in the definition as it is now) and its spec */
export type NewNode = { kind: string; type?: InputType; item?: InputType; workflow?: string; model?: string; at: { x: number; y: number } };
const planNode = (d: WorkflowDefinition, spec: NewNode): { id: string; add: (d: WorkflowDefinition) => WorkflowDefinition } => {
  if (spec.kind === "input") {
    const type = spec.type ?? "text";
    const key = freeKey(d, spec.item ? `${spec.item}s` : type === "boolean" ? "switch" : type === "select" ? "choice" : type);
    const label = inputTypeWord({ type, item: spec.item }).replace(/^\w/, (c) => c.toUpperCase());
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
  const step: StepSpec = { key, kind: spec.kind, with: w };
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
  const [folds, setFolds] = useState<string[]>([]);
  const [unpicked, setUnpicked] = useState<string[]>([]);
  const [prevModel, setPrevModel] = useState<Record<string, { id: string; name: string }>>({});
  const [serverBanner, setServerBanner] = useState<Banner | null>(null);
  /** every problem of the server's last answer (the banner shows the first; a card shows its own — a script's code) */
  const [serverErrors, setServerErrors] = useState<readonly ValidationError[]>([]);
  const [busy, setBusy] = useState<Busy>(null);
  const [focusReq, setFocusReq] = useState<{ node: string; at: number } | null>(null);

  // data beside the definition
  const [lib, setLib] = useState<LibraryAnswer | null>(null);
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
  const [durations, setDurations] = useState<Record<string, number>>({});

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
        const draft = dk ? readDraft(dk, a.version) : null;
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
  const sheet = useRunSheet();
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
  // a run started from the Run sheet opened here (Realtime on workflow_runs hears it too — this is the quick path)
  const [seenSheetRun, setSeenSheetRun] = useState(sheet.lastRunId);
  if (sheet.lastRunId !== seenSheetRun) {
    setSeenSheetRun(sheet.lastRunId);
    if (sheet.lastRunId && sheet.request?.source === "editor") setRunId(sheet.lastRunId);
  }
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

  /** the editor's check, then the server's, AND a save when the workflow changed — what Run and Save as preset need (a run
   *  needs a saved workflow). The Validate button uses `validate` below, which never saves (2026-10-08). */
  const validateAndSave = useCallback(async (): Promise<{ ok: boolean; ref: string | null }> => {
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
      // a system workflow: PATCH builtin:<slug> → 201, the user's copy (store.ts copy-on-edit)
      const out = (await saveWorkflow(d, saveTargetOf(meta))) as SaveOut;
      const now = new Date().toISOString();
      const copied = isCopy(meta, out);
      setCore((c) => ({ ...c, def: { ...c.def, slug: out.slug, version: out.version }, dirty: false, meta: savedMeta(c.meta, out, now) }));
      writeDraft(out.id, null, null);
      if (copied) {
        const was = draftKeyOf(meta);
        if (was) writeDraft(was, null, null);
        toast({ kind: "ok", title: copiedWords(out) });
        setServerBanner(okBanner(d));
        setServerErrors([]);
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
      setServerBanner(okBanner(d));
      setServerErrors([]);
      return { ok: true, ref: out.id };
    } catch (e) {
      if (e instanceof WorkflowsApiError && e.errors?.length) {
        setServerBanner(bannerFromValidation(def, { ok: false, errors: e.errors }));
        setServerErrors(e.errors);
        const first = bannerFromValidation(def, { ok: false, errors: e.errors });
        if (first.tone === "problem" && first.problem.node) goto(first.problem.node);
      } else toast({ kind: "err", title: "Not saved", detail: e instanceof Error ? e.message : String(e) });
      return { ok: false, ref: null };
    } finally {
      setBusy(null);
    }
  }, [problems, meta, dirty, def, cleanDef, goto, router]);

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

  const duplicate = useCallback(async (): Promise<string | null> => {
    setBusy("duplicate");
    try {
      const { slug: _s, ...rest } = cleanDef(def);
      void _s;
      const out = await saveWorkflow({ ...rest, name: `${def.name} (copy)`.slice(0, 80), version: 1 });
      return out.id;
    } catch (e) {
      toast({ kind: "err", title: "Not duplicated", detail: e instanceof Error ? e.message : String(e) });
      return null;
    } finally {
      setBusy(null);
    }
  }, [def, cleanDef]);

  /** Run (and Save as preset): the workflow validated — saved when changed — then the Run sheet */
  const openSheet = useCallback(
    async (values?: Record<string, unknown>) => {
      if (meta.readOnly && meta.ref) {
        runSheet.open({ workflow: meta.ref, source: "editor", ...(values ? { values } : {}) });
        return;
      }
      setBusy("run");
      const v = dirty || !meta.ref ? await validateAndSave() : { ok: true, ref: meta.ref };
      setBusy(null);
      if (v.ok && v.ref) runSheet.open({ workflow: v.ref, source: "editor", ...(values ? { values } : {}) });
    },
    [meta.readOnly, meta.ref, dirty, validateAndSave],
  );

  // ── the node views ──
  const nodes: NodeView[] = useMemo(() => {
    if (status !== "ready") return [];
    const out: NodeView[] = [];
    const problemNodes = new Map<string, EditorProblem[]>();
    const all = [...problems, ...serverList];
    for (const p of all) if (p.node) problemNodes.set(p.node, [...(problemNodes.get(p.node) ?? []), p]);
    const notesOf = (id: string) => Object.fromEntries((problemNodes.get(id) ?? []).filter((p) => p.port && p.portNote).map((p) => [p.port!, p.portNote!]));
    const board = def.board?.nodes ?? {};
    const runIn = boardRun?.inputs ?? {};
    const charName = (cid: unknown) => characters?.find((c) => c.id === cid) ?? null;
    // the upstream picture of each node (the working tint's colours)
    const inputPic = (key: string): string | null => {
      const v = runIn[key];
      const first = Array.isArray(v) ? v.find(isUrl) : v;
      if (!isUrl(first)) return null;
      return mediaKindOf(first) === "video" ? posterUrlOf(first) : mediaKindOf(first) === "image" ? first : null;
    };
    const tintFor = (id: string): string | null => {
      const seen = new Set<string>();
      const queue = [id];
      while (queue.length) {
        const cur = queue.shift()!;
        if (seen.has(cur)) continue;
        seen.add(cur);
        for (const w of graph.wires) {
          if (w.to.node !== cur) continue;
          const { role, key } = parseNodeId(w.from.node);
          if (role === "input") {
            const pic = inputPic(key);
            if (pic) return pic;
          } else queue.push(w.from.node);
        }
      }
      return null;
    };
    const stepOutputs = (key: string): Obj | null => {
      const rows = boardRun?.steps.filter((s) => s.key === key) ?? [];
      const top = rows.find((s) => s.mapIndex === null);
      const kid = rows.find((s) => s.mapIndex !== null && s.outputs);
      return (top?.outputs as Obj | null) ?? (kid?.outputs as Obj | null) ?? null;
    };
    const badgeFor = (stepKey: string, src: string): string | null => {
      const s = def.steps.find((x) => x.key === stepKey);
      const res = s && boardRun ? resolveIn(boardRun, s.with?.resolution) : null;
      const planned = s && boardRun ? resolveIn(boardRun, s.with?.duration) : null;
      const d = durations[src] ?? (typeof planned === "number" && planned > 0 ? planned : undefined);
      const parts = [d ? `▶ ${clock(d)}` : "▶", typeof res === "string" ? res : null].filter(Boolean);
      return parts.join(" · ");
    };

    const place = (id: string, w: number, h: number) => ({ id, w, h });
    const sized: { id: string; w: number; h: number }[] = [];

    // inputs
    for (const i of def.inputs) {
      const id = inId(i.key);
      const b = board[i.key];
      const w = b?.w ?? defaultWidth("input");
      const v = runIn[i.key];
      let media: MediaSpec | null = null;
      if (i.type === "character" || (i.type === "list" && i.item === "character")) {
        const cid = Array.isArray(v) ? (isObj(v[0]) ? v[0].characterId : v[0]) : isObj(v) ? v.characterId : v;
        const c = charName(cid);
        if (c) media = { k: "face", src: characterAvatar(c), cap: c.name };
      } else if (v !== undefined && v !== null && i.type !== "boolean" && i.type !== "number" && i.type !== "select") media = valueMedia(v);
      const mk = mediaKind(media, "input");
      const mediaH = media ? (b?.h ?? defaultMediaH(mk, w)) : 0;
      const box = boxOf({ role: "input", w, rate: false, selector: false, ins: 0, outs: 1, more: false, fold: null, mediaH });
      const head: HeadWords = { kind: "input", model: inputTypeWord(i), sub: i.label ?? i.key, rate: null, selector: null, search: false, title: null };
      const outs: OutPort[] = [{ name: i.key, type: inputTypeWord(i), carry: inputCarry(i), shown: true, wired: graph.wires.some((x) => x.from.node === id) }];
      out.push({ id, role: "input", key: i.key, n: 0, x: 0, y: 0, w, box, head, ins: [], allIns: [], outs, more: 0, expanded: false, fold: null, media, mediaH, tintSrc: null, motion: motion?.get(id) ?? null, bad: problemNodes.has(id), notes: {}, step: null, input: i });
      sized.push(place(id, w, box.h));
    }
    // steps
    def.steps.forEach((s, k) => {
      const id = stId(s.key);
      const b = board[boardKeyOf(id, def)];
      const w = b?.w ?? defaultWidth("step");
      const shape = shapeOf(s.key);
      const exp = expanded.includes(id);
      const ports = boardPorts(s, shape, graph, exp);
      const head = headWords(s, headCtx(s));
      const ins = ports.ins.filter((p) => p.shown);
      const outs = ports.outs.filter((p) => p.shown);
      const mo = motion?.get(id) ?? null;
      // media: the last run's output
      const o = stepOutputs(s.key);
      let media: MediaSpec | null = null;
      if (o) {
        if (s.kind === "measure" && typeof o.seconds === "number") media = { k: "text", mono: true, text: [clock(o.seconds), o.width && o.height ? `${o.width}×${o.height}` : null, o.fps ? `${Math.round(Number(o.fps))} fps` : null].filter(Boolean).join(" · ") };
        else if (s.kind === "character") {
          const srcs = ["image1", "image2", "image3"].map((x) => o[x]).filter(isUrl);
          if (srcs.length) media = { k: "thumbs", srcs };
        } else if (s.kind === "llm") media = valueMedia(isObj(o.json) ? o.json : o.text);
        else if (s.kind === "template") media = valueMedia(o.text ?? null);
        else if (s.kind === "script") media = null; // a script's values are in its card (Inputs / Outputs), not on the board
        else if (s.kind === "gpu") {
          const graded = Array.isArray(o.graded) ? o.graded.filter(isUrl) : [];
          const first = graded[0] ?? (isUrl(o.image) ? o.image : null);
          if (first) media = { k: "image", src: first, badge: `graded ×${Math.max(1, graded.length)}` };
        } else {
          const v = o.video ?? o.image ?? (Array.isArray(o.images) ? o.images[0] : null) ?? o.url ?? null;
          const m0 = valueMedia(v);
          if (m0 && (m0.k === "video" || m0.k === "image")) media = { ...m0, badge: m0.k === "video" ? badgeFor(s.key, m0.src) : null };
        }
      } else if (s.kind === "workflow" && boardRun) {
        const inner = boardRun.steps.filter((x) => x.key.startsWith(`${s.key}__`) && x.outputs);
        const last = [...inner].reverse().find((x) => x.outputs && (isUrl((x.outputs as Obj).video) || isUrl((x.outputs as Obj).image)));
        if (last) media = valueMedia((last.outputs as Obj).video ?? (last.outputs as Obj).image);
      }
      if (!media && mo && (mo.motion === "running" || mo.motion === "failed")) media = { k: "tint" };
      if (media && mo?.motion === "queued") media = { k: "tint" };
      const mk = mediaKind(media, "step");
      const big = s.kind === "model" || s.kind === "gpu" || s.kind === "workflow";
      const mediaH = media ? (b?.h ?? defaultMediaH(media.k === "tint" && !big ? "text" : mk, w)) : 0;
      const sub = s.kind === "workflow" ? subs[selectorValue(s, "workflow") ?? ""] : null;
      const foldOpen = folds.includes(id);
      const fold = s.kind === "workflow" ? { open: foldOpen, count: sub?.steps.length ?? 0, lines: (sub?.steps ?? []).map((x, j) => `${j + 1} ${headWords(x, headCtx(x)).kind}${headWords(x, headCtx(x)).model ? ` · ${headWords(x, headCtx(x)).model}` : ""}`) } : null;
      const box = boxOf({ role: "step", w, rate: !!head.rate, selector: !!head.selector, ins: ins.length, outs: outs.length, more: ports.more > 0 || exp, fold: fold ? (fold.open ? fold.count : 0) : null, mediaH });
      out.push({
        id,
        role: "step",
        key: s.key,
        n: k + 1,
        x: 0,
        y: 0,
        w,
        box,
        head,
        ins,
        allIns: ports.ins,
        outs,
        more: ports.more,
        expanded: exp,
        fold,
        media,
        mediaH,
        tintSrc: tintFor(id),
        motion: mo,
        bad: problemNodes.has(id),
        notes: notesOf(id),
        step: s,
        input: null,
      });
      sized.push(place(id, w, box.h));
    });
    // the outputs node (once there is a step)
    if (def.steps.length) {
      const id = OUT_ID;
      const b = board[OUTPUTS_NODE_KEY];
      const w = b?.w ?? defaultWidth("output");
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
      let media = valueMedia(v);
      if (media && media.k === "video") {
        const producer = refFrom(first.from);
        media = { ...media, badge: producer ? badgeFor(parseNodeId(producer.node).key, media.src) : null };
      }
      const mo = motion?.get(id) ?? null;
      if (!media && mo && mo.motion !== "queued" && boardRun && !isTerminalRun(boardRun.status)) media = { k: "tint" };
      const mk = mediaKind(media, "output");
      const mediaH = media ? (b?.h ?? defaultMediaH(mk, w)) : 0;
      const box = boxOf({ role: "output", w, rate: true, selector: false, ins: ins.length, outs: 0, more: true, fold: null, mediaH });
      out.push({ id, role: "output", key: OUTPUTS_NODE_KEY, n: 0, x: 0, y: 0, w, box, head: { kind: "Output", model: null, sub: "the run’s result", rate: "the Feed shows its first port", selector: null, search: false, title: null }, ins, allIns: ins, outs: [], more: 0, expanded: false, fold: null, media, mediaH, tintSrc: tintFor(id), motion: mo, bad: problemNodes.has(id), notes: notesOf(id), step: null, input: null });
      sized.push(place(id, w, box.h));
    }
    // positions: the board's, else Tidy's (a workflow with no board; a node the board does not know)
    const missing = out.some((n) => !board[boardKeyOf(n.id, def)]);
    const auto = missing ? tidy(def, (id) => sized.find((x) => x.id === id) ?? { w: NODE.stepW, h: 120 }) : {};
    for (const n of out) {
      const bk = boardKeyOf(n.id, def);
      const p = board[bk] ?? auto[bk] ?? { x: 24, y: 24 };
      n.x = p.x;
      n.y = p.y;
    }
    return out;
  }, [status, def, problems, serverList, boardRun, characters, graph, shapeOf, expanded, headCtx, motion, subs, folds, durations]);

  const setDuration = useCallback((src: string, s: number) => setDurations((d) => (d[src] ? d : { ...d, [src]: s })), []);
  const toggleExpanded = useCallback((id: string) => setExpanded((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id])), []);
  const toggleFold = useCallback((id: string) => setFolds((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id])), []);

  return {
    status,
    loadError,
    def,
    meta,
    dirty,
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
      duplicate,
      openSheet,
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

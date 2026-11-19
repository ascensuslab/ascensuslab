// MCP workflows golden (docs/WORKFLOWS.md §4 ED, opus5-changes/2026-10-07-workflows/ed) — offline, free, NO network:
// every fetch throws, the engine (store, runner, tick, cancel, validate, estimate, registry, built-ins, presets, export)
// is a set of fakes injected at registerWorkflows' deps over an in-memory state (the other slices' files are never
// loaded), the guard is a fake that logs, the tools are called through a real SDK Client ↔ McpServer (in-memory).
//   A  the pure parts: refOf, canonicalJson, clean, problemText / problemsView, estimateView, stepView, runHint,
//      runViewAnswer, runSummary, formView, nodeView, presetView
//   B  tools/list: exactly the 17 (WORKFLOW_TOOL_NAMES), every tool and field described, the annotations, the limits in
//      the schemas, NO provider name anywhere in it, no "built-in" / "Prompt enhance" either (RAW, S5)
//   C  list_workflows (system workflows as builtin:<slug>, nodes), get_workflow (the definition as stored — it round-trips;
//      the form; the estimate), export_workflow, validate_workflow (the errors with paths; a sub-workflow resolved),
//      save_workflow (new / new version / a system id → a COPY (copyOf) / invalid / unknown / a taken slug), import_workflow
//   D  run_workflow: the refusals before anything, dry_run writes nothing, THE ORDER (resolve → values → estimate → claim
//      → slot → spend → stamp → createRun → advanceRun), what createRun is handed, the 40 s budget, the guard's refusals
//      (nothing created), the claim (a repeat → skipped; failed / cancelled → a fresh id; allow_repeat; a create race),
//      a batch, a preset, a definition run as is
//   E  get_run (the nudge only while live), wait_for_run (returns when the fake run is done; timeout; paused), list_runs,
//      cancel_run (no confirm → nothing cancelled + what is in flight; confirm → the words), continue_run (the guard)
//   F  save_preset / list_presets / run_preset
//   AD (slice AD, 2026-10-08) the adaptive kinds: nodeView flags them; list_workflows {nodes, model / worker} answers their
//      EXACT ports (shapeView: model, inputs with label / kind / accept / options / default, outputs; problems last,
//      scrubbed); every validation passes resolveShapes: true; validate_workflow hands the validator's notes on
//   G  the guard's second sum (the real createGuard on a fake DB): a workflow_steps row with usd counts toward today's
//      cap; one with generation_id set, another token's, yesterday's, another user's, a 0 do not; the Agent page's per-
//      token figure; a head count first; paging; a failed read counts 0 (the generations read still fails closed)
//   R  RAW (S5, 2026-10-07 — docs/WORKFLOWS_RAW.md): the REAL registry's script node in the listing (its rules in one
//      sentence = the sandbox's globals; the ports sentence) and llm node (request / response); get_workflow on the REAL
//      system workflows (version 4: the definition whole — every text and script in full —, `calls`, `scripts`, the
//      steps' names "<title> · <model>", `line` folding "Gemini 3.8 Flash × 2"); get_run / wait_for_run with an llm step's
//      request / response lifted and a script step's inputs (less code / ports), a long string cut; the system library:
//      list_workflows {include_hidden}, delete_workflow (hide / archive / no confirm / unknown), restore_workflow
//   Z  no answer of this golden names a provider (/atlas|openrouter|runpod/i)
//   npx tsx scripts/mcp-workflows-golden.mts        exit 0 = all passed; otherwise the failures, exit 1

process.env.ATLAS_KEY_SECRET = "mcp-workflows-golden-throwaway-secret";
process.env.OPENROUTER_API_KEY = "golden-not-a-key";
// RAW (S5): the REAL system workflows and node registry (section R) load with the two above — builtins.ts validates them
// against the registry at import; nothing here calls a node's start

let fetched: string[] = [];
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  fetched.push(url);
  throw new Error(`golden: no network (${url})`);
}) as typeof fetch;

const wf = await import("@/lib/mcp/tools/workflows");
const guardLib = await import("@/lib/mcp/guard");
const act = await import("@/lib/mcp/tools/act");
const { McpRefusal } = await import("@/lib/mcp/types");
const { McpServer } = await import("@modelcontextprotocol/sdk/server/mcp.js");
const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
const { InMemoryTransport } = await import("@modelcontextprotocol/sdk/inMemory.js");
const { createHash } = await import("node:crypto");
const T = await import("@/lib/workflows/types");
const REAL = await import("@/lib/workflows/builtins");
const { registry: REAL_REG } = await import("@/lib/workflows/nodes");
const { SCRIPT_GLOBALS } = await import("@/lib/workflows/sandbox");
const { SYSTEM_WORDS } = await import("@/lib/workflows/store");
import type {
  NodeDef, NodeEstimate, NodeInput, NodeRegistry, NodeShape, RunEstimate, RunView, StepView, ValidationResult, WorkflowDefinition,
  WorkflowPresetRow, WorkflowRow, WorkflowRunRow, WorkflowStepRow,
} from "@/lib/workflows/types";

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  const d = typeof detail === "string" ? detail : JSON.stringify(detail);
  if (ok) pass++;
  else fails.push(`${name}${d ? ` — ${d.slice(0, 700)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && d ? ` — ${d.slice(0, 700)}` : ""}`);
}
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : isObj(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canon(x)])) : v;
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
const log: string[] = [];
const at = (s: string) => log.findIndex((l) => l === s || l.startsWith(s));
const has = (s: string) => at(s) >= 0;
const count = (s: string) => log.filter((l) => l === s || l.startsWith(s)).length;
/** any provider's name, any spelling */
const PROVIDER = /atlas|openrouter|runpod/i;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

// ── the fixture ───────────────────────────────────────────────────────────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ELENA = "c0000000-0000-4000-8000-00000000000a";
const THEIRS = "c0000000-0000-4000-8000-000000000009";
const CLIP = `${S}/uploads/${UID}/clips/beach.mp4`;
const CLIP2 = `${S}/uploads/${UID}/clips/gym.mp4`;
const NOW0 = Date.parse("2026-10-07T12:00:30Z");
const STAMP = { via: { token: "tok-golden", tokenName: "golden", at: "2026-10-07T12:00:30.000Z" } };

const F = (name: string, kind: NodeInput["kind"], required = false, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label: name, description: `The ${name}.`, kind, required, ...more });
const node = (kind: string, paid: boolean, inputs: NodeInput[], outputs: NodeDef["outputs"], est: (w: Obj) => NodeEstimate, more: Partial<NodeDef> = {}): NodeDef => ({
  kind, title: kind, paid, timeoutS: 120, maxTimeoutS: 3600, retryable: !paid, inputs, outputs, estimate: est,
  start: async () => ({ ok: true, outputs: {} }), ...more,
});
/** slice AD: an adaptive llm's stub shape — "see" reads pictures and hears audio, "blind" neither; anything else unknown */
async function llmStubShape(w: Obj): Promise<NodeShape> {
  const sel = F("model", "text", false, { default: "google/gemini-3.8-flash", options: [{ value: "see", label: "See 1 via OpenRouter" }, { value: "blind", label: "Blind 1" }] });
  if (w.model !== "see" && w.model !== "blind") return { inputs: [sel], outputs: [], model: null, problems: [`No LLM "${String(w.model)}" on OpenRouter.`] };
  const media = w.model === "see"
    ? [F("images", "uploads", false, { accept: "image", maxItems: 10, label: "Pictures" }), F("audio", "upload", false, { accept: "audio", default: "https://static.atlascloud.ai/a.mp3" })]
    : [];
  return {
    inputs: [sel, F("prompt", "textarea", true), ...media, F("secret", "text", false, { hidden: true })],
    outputs: [{ key: "text", type: "text", description: "the answer from OpenRouter" }],
    model: { id: String(w.model), name: w.model === "see" ? "See 1" : "Blind 1", vendor: "Acme" },
  };
}
const REG: NodeRegistry = {
  llm: node("llm", false, [F("prompt", "textarea", true), F("model", "text", false, { default: "google/gemini-3.8-flash" }), F("key_ref", "text", false, { hidden: true })],
    [{ key: "text", type: "text" }, { key: "usd", type: "number" }],
    () => ({ usd: 0.01, estimated: true, text: "≈ $0.01 · the app's key on OpenRouter", paidBy: "app" }),
    { title: "LLM", description: "Any LLM — served through OpenRouter; images and clips too.", shape: llmStubShape, shapeBy: ["recipe", "model"] }),
  template: node("template", false, [F("renderer", "select", true, { options: [{ value: "text", label: "Text" }] }), F("text", "textarea")],
    [{ key: "text", type: "text" }], () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" }), { title: "Template" }),
  "core.wan": node("core.wan", true, [F("clip", "upload", true, { accept: "video" }), F("prompt", "textarea", true),
    F("resolution", "select", false, { options: [{ value: "480p", label: "480P" }, { value: "720p", label: "720P on Atlas Cloud" }] })],
    [{ key: "video", type: "video" }, { key: "usd", type: "number" }],
    (w) => ({ usd: w.resolution === "720p" ? 0.72 : 0.36, estimated: true, text: `Wan 3.0 · ${String(w.resolution ?? "480p")} on Atlas Cloud`, paidBy: "key" }),
    { title: "Wan 3.0", description: "The Studio's video core, billed to the Atlas key." }),
  "core.upscale": node("core.upscale", true, [F("source", "upload", true, { accept: "video" })], [{ key: "video", type: "video" }],
    () => ({ usd: 0.18, estimated: true, text: "≈ $0.18 · on RunPod GPUs", paidBy: "key" }), { title: "Upscale" }),
  // the GPU worker node (its kind renamed from the host's name across the contract, 2026-10-07)
  gpu: node("gpu", true, [F("worker", "select", true, { options: [{ value: "qwen21-bfs", label: "Qwen 2.1 BFS swap" }] })], [{ key: "graded", type: "images" }],
    () => ({ usd: 0.064, estimated: true, text: "≈ $0.064 / image on RunPod", paidBy: "key" }), {
      title: "GPU worker", description: "A worker on our own GPUs, hosted on RunPod.", shapeBy: ["worker"],
      shape: (w) => (w.worker === "qwen21-bfs"
        ? { inputs: [F("worker", "select", true, { options: [{ value: "qwen21-bfs", label: "Qwen" }] }), F("canvas", "upload", true, { accept: "image" })], outputs: [{ key: "graded", type: "images" }], model: { id: "qwen21-bfs", name: "Qwen 2.1 swap" } }
        : { inputs: [F("worker", "select", true)], outputs: [], model: null, problems: [`No GPU worker "${String(w.worker)}" on RunPod.`] }),
    }),
};
const VIDEO_DEF: WorkflowDefinition = {
  name: "Video", slug: "video", version: 1, description: "A Wan 3.0 video of a character from a clip.",
  inputs: [
    { key: "clip", type: "video", required: true, label: "Clip", widget: "clip", maxSeconds: 14 },
    { key: "character", type: "character", required: true, widget: "character" },
    { key: "notes", type: "text", default: "", widget: "notes", maxLength: 2000 },
    { key: "resolution", type: "select", options: ["480p", "720p"], default: "480p", widget: "cells" },
  ],
  steps: [
    { key: "read", kind: "llm", title: "Read the clip", with: { prompt: "$inputs.notes" } },
    { key: "gen", kind: "core.wan", title: "Wan 3.0", with: { clip: "$inputs.clip", prompt: "$steps.read.outputs.text", resolution: "$inputs.resolution" } },
  ],
  outputs: [{ key: "video", from: "$steps.gen.outputs.video", type: "video" }],
};
const UPSCALE_DEF: WorkflowDefinition = {
  name: "Upscale", slug: "upscale", version: 1, description: "A sharper copy of a clip.",
  inputs: [{ key: "source", type: "video", required: true }],
  steps: [{ key: "up", kind: "core.upscale", with: { source: "$inputs.source" } }],
  outputs: [{ key: "video", from: "$steps.up.outputs.video" }],
};
const BUILTINS: Record<string, WorkflowDefinition> = { video: VIDEO_DEF, upscale: UPSCALE_DEF };
const MINE_DEF: WorkflowDefinition = {
  name: "Trending for Elena", slug: "trending-elena", version: 1,
  inputs: [{ key: "clip", type: "video", required: true }, { key: "character", type: "character", required: true }],
  steps: [{ key: "v", kind: "workflow", with: { workflow: "builtin:video", clip: "$inputs.clip", character: "$inputs.character" } }],
  outputs: [{ key: "video", from: "$steps.v.outputs.video" }],
};
const LLM_ONLY: WorkflowDefinition = {
  name: "Captions", version: 1,
  inputs: [{ key: "topic", type: "text", required: true }],
  steps: [{ key: "write", kind: "llm", with: { prompt: "$inputs.topic" } }],
  outputs: [{ key: "caption", from: "$steps.write.outputs.text" }],
};

// ── the fake engine ────────────────────────────────────────────────────────────────────────────────────────────
const pathStr = (p: readonly (string | number | symbol)[]) =>
  p.reduce<string>((s, x) => (typeof x === "number" ? `${s}[${x}]` : s ? `${s}.${String(x)}` : String(x)), "");
/** every validation's options (slice AD: the MCP passes resolveShapes: true) */
const VALIDATE_OPTS: Any[] = [];
function fakeValidate(def: unknown, reg: NodeRegistry, opts?: Any): ValidationResult {
  VALIDATE_OPTS.push(opts);
  log.push(`validate${opts?.userId ? `:${opts.userId}` : ""}`);
  // slice AD: a definition named "Noted" comes back with the validator's notes (a selector written as a reference)
  if (isObj(def) && def.name === "Noted") {
    const notes = [{ path: "steps[0].with.model", message: '"model" is a reference — checked against the base ports (OpenRouter\'s list).' }];
    return { ok: true, order: ["write"], definition: def as unknown as WorkflowDefinition, notes };
  }
  const p = T.WorkflowDefinitionSchema.safeParse(def);
  if (!p.success) return { ok: false, errors: p.error.issues.map((i) => ({ path: pathStr(i.path), message: i.message })) };
  const errors: { path: string; message: string }[] = [];
  const steps: Any[] = [];
  p.data.steps.forEach((s, i) => {
    if (s.kind === "workflow") {
      const sub = opts?.resolveWorkflow?.(String(s.with.workflow)) as WorkflowDefinition | null;
      if (!sub) errors.push({ path: `steps[${i}].with.workflow`, message: `No workflow "${String(s.with.workflow)}" (the Atlas key cannot help).` });
      else for (const ss of sub.steps) steps.push({ ...ss, key: `${s.key}__${ss.key}` });
      return;
    }
    if (!reg[s.kind]) errors.push({ path: `steps[${i}].kind`, message: `No node "${s.kind}".` });
    for (const [k, v] of Object.entries(s.with)) {
      if (typeof v === "string" && v.startsWith("$steps.")) {
        const target = v.split(".")[1];
        if (!p.data.steps.some((x) => x.key === target)) errors.push({ path: `steps[${i}].with.${k}`, message: `No step "${target}".` });
      }
    }
    steps.push(s);
  });
  if (errors.length) return { ok: false, errors };
  return { ok: true, order: steps.map((s) => s.key), definition: { ...p.data, steps } };
}
function fakePresetValues(def: WorkflowDefinition, values: Obj, opts?: { mode?: string }): Any {
  log.push(`presetValues:${opts?.mode ?? "preset"}`);
  const errors: { path: string; message: string }[] = [];
  const out: Obj = {};
  const missing: string[] = [];
  for (const k of Object.keys(values ?? {})) if (!def.inputs.some((i) => i.key === k)) errors.push({ path: `values.${k}`, message: `No input "${k}" in "${def.name}".` });
  for (const i of def.inputs) {
    const v = values?.[i.key];
    if (v === undefined || v === null) {
      if (i.default !== undefined && i.default !== null) out[i.key] = i.default;
      else if (opts?.mode === "run" && i.required) errors.push({ path: `values.${i.key}`, message: `"${i.key}" needs a value.` });
      else missing.push(i.key);
      continue;
    }
    if (i.type === "select" && i.options && !(i.options as unknown[]).includes(v)) {
      errors.push({ path: `values.${i.key}`, message: `"${i.key}" is one of ${i.options.join(", ")}.` });
      continue;
    }
    out[i.key] = i.type === "character" && typeof v === "string" ? v.toLowerCase() : v;
  }
  return errors.length ? { ok: false, errors } : { ok: true, values: out, missing };
}
function fakeEstimate(def: WorkflowDefinition, inputs: Obj, items: Obj[], reg: NodeRegistry): RunEstimate {
  log.push(`estimate:${items.length}`);
  const runs = items.length ? items : [inputs];
  const steps = def.steps.map((s) => {
    let usd = 0;
    let paidBy: NodeEstimate["paidBy"] = "none";
    let text = "";
    for (const r of runs) {
      const w = Object.fromEntries(Object.entries(s.with).map(([k, v]) => [k, typeof v === "string" && v.startsWith("$inputs.") ? r[v.slice(8)] : v]));
      const e = reg[s.kind].estimate(w);
      usd += e.usd;
      paidBy = e.paidBy;
      text = e.text;
    }
    return { key: s.key, kind: s.kind, usd: r6(usd), paidBy, text };
  });
  const llm = r6(steps.filter((s) => s.paidBy === "app").reduce((a, s) => a + s.usd, 0));
  const paid = r6(steps.filter((s) => s.paidBy === "key").reduce((a, s) => a + s.usd, 0));
  return { usd: r6(llm + paid), llmUsd: llm, paidUsd: paid, estimated: true, items: runs.length, steps, text: `≈ $${(llm + paid).toFixed(2)} (Atlas key $${paid.toFixed(2)} + app $${llm.toFixed(2)} on OpenRouter)` };
}

type State = {
  workflows: Map<string, WorkflowRow>; runs: Map<string, WorkflowRunRow>; steps: Map<string, WorkflowStepRow[]>; presets: Map<string, WorkflowPresetRow>;
  /** the system workflows the owner hid (store.ts marker rows) */
  hidden: Set<string>;
  /** E1: the jobs get_run reads (store.ts readJobBriefs) */
  jobs: Map<string, Any>;
};
const emptyState = (): State => ({ workflows: new Map(), runs: new Map(), steps: new Map(), presets: new Map(), hidden: new Set(), jobs: new Map() });
let st: State = emptyState();
let clock = NOW0;
let freshN = 0;
const fresh = () => `f0000000-0000-4000-8000-${String(++freshN).padStart(12, "0")}`;
const iso = (ms = clock) => new Date(ms).toISOString();
const zeroCounts = () => ({ steps: 0, done: 0, running: 0, failed: 0, skipped: 0, pending: 0 });
function runRow(over: Partial<WorkflowRunRow> & { id: string }): WorkflowRunRow {
  return {
    user_id: UID, workflow_id: null, workflow_slug: "builtin:video", workflow_version: 1, definition: VIDEO_DEF, preset_id: null, parent_run_id: null,
    item_index: null, inputs: {}, items: null, concurrency: 2, status: "queued", outputs: null, error: null,
    cost: { estimatedUsd: 0.37, llmUsd: 0, paidUsd: 0 }, counts: zeroCounts(), params: { source: "mcp" }, stop_after: null,
    lease_until: null, lease_token: null, lease_by: null, next_wake_at: null, created_at: iso(), started_at: null, finished_at: null,
    updated_at: iso(), ...over,
  };
}
/** a run row less what the store's summary leaves out (the definition, inputs, items, outputs, the lease) */
function summaryOf(r: WorkflowRunRow) {
  const out: Obj = { ...r };
  for (const k of ["definition", "inputs", "items", "outputs", "user_id", "lease_until", "lease_token", "lease_by"]) delete out[k];
  return out as Omit<WorkflowRunRow, "definition" | "inputs" | "items" | "outputs" | "user_id" | "lease_until" | "lease_token" | "lease_by">;
}
function stepRow(runId: string, key: string, kind: string, over: Partial<WorkflowStepRow> = {}): WorkflowStepRow {
  return {
    id: `${runId}-${key}`, run_id: runId, user_id: UID, key, kind, map_index: null, status: "pending", attempt: 0, inputs: null, outputs: null,
    generation_id: null, generation_ids: null, usd: 0, via_token: null, error: null, claimed_until: null, claimed_by: null, started_at: null,
    finished_at: null, created_at: iso(), updated_at: iso(), ...over,
  };
}
function fakeRunView(run: WorkflowRunRow, steps: WorkflowStepRow[], children?: WorkflowRunRow[]): RunView {
  const sv: StepView[] = steps.map((s) => ({
    key: s.key, kind: s.kind, title: run.definition.steps.find((x) => x.key === s.key)?.title ?? s.kind, status: s.status, attempt: s.attempt,
    mapIndex: s.map_index, generationId: s.generation_id, generationIds: s.generation_ids, usd: s.usd, error: s.error, startedAt: s.started_at,
    finishedAt: s.finished_at, outputs: s.outputs,
  }));
  return {
    id: run.id, status: run.status, workflow: { id: run.workflow_id, slug: run.workflow_slug, name: run.definition.name, version: run.workflow_version },
    presetId: run.preset_id, parentRunId: run.parent_run_id, itemIndex: run.item_index, counts: run.counts, cost: run.cost, inputs: run.inputs,
    outputs: run.outputs, error: run.error, stopAfter: run.stop_after, steps: sv,
    ...(children
      ? {
          children: children.map((c) => {
            // store.runView's E1 fields: the label, the item's own values (params.itemKeys)
            const keys = Array.isArray(c.params?.itemKeys) ? (c.params.itemKeys as string[]) : null;
            const inputs = keys ? Object.fromEntries(Object.entries(c.inputs ?? {}).filter(([k]) => keys.includes(k))) : (c.inputs ?? {});
            return { id: c.id, itemIndex: c.item_index ?? 0, status: c.status, error: c.error, cost: c.cost, counts: c.counts, label: c.params?.label ?? null, inputs };
          }),
        }
      : {}),
    note: run.params?.note ?? null, createdAt: run.created_at, startedAt: run.started_at, finishedAt: run.finished_at,
  };
}
/** the runner's behaviour per test */
let onAdvance: (run: WorkflowRunRow) => void;
let onTick: (n: number, opts: { budgetMs: number; runId?: string }) => void;
let ticks = 0;
const defaultAdvance = (run: WorkflowRunRow) => {
  run.status = "running";
  run.started_at = iso();
  const steps = run.definition.steps.map((s, i) =>
    i === 0
      ? stepRow(run.id, s.key, s.kind, { status: "done", attempt: 1, usd: s.kind === "llm" ? 0.01 : 0, outputs: { text: "she waves" }, via_token: STAMP.via.token, finished_at: iso() })
      : i === 1
        ? stepRow(run.id, s.key, s.kind, { status: "running", attempt: 1, generation_id: "a0000000-0000-4000-8000-000000000001", started_at: iso() })
        : stepRow(run.id, s.key, s.kind),
  );
  st.steps.set(run.id, steps);
  run.counts = { steps: steps.length, done: 1, running: steps.length > 1 ? 1 : 0, failed: 0, skipped: 0, pending: Math.max(0, steps.length - 2) };
  if (steps.length === 1) run.status = "done";
};
/** PK1: the providers the owner has no key for (the fake missingKeys), and what each run asked about */
let missingNow: string[] = [];
const keysAsked: string[][] = [];
function engine(over: Partial<Any> = {}): Any {
  return {
    // PK1: the pre-check — by default every key is there
    missingKeys: async (_a: unknown, _u: string, providers: readonly string[]) => {
      keysAsked.push([...providers]);
      return missingNow.filter((p) => providers.includes(p));
    },
    registry: () => REG,
    builtins: () => BUILTINS,
    validateDefinition: fakeValidate,
    estimateRun: fakeEstimate,
    createRun: async (_a: unknown, input: Any) => {
      log.push("createRun");
      calls.create.push(input);
      if (st.runs.has(input.id)) throw new Error('duplicate key value violates unique constraint "workflow_runs_pkey"');
      const row = runRow({
        id: input.id, user_id: input.userId, workflow_id: input.workflow.id, workflow_slug: input.workflow.slug, workflow_version: input.workflow.version,
        definition: input.workflow.definition, preset_id: input.presetId ?? null, inputs: input.inputs, items: input.items ?? null,
        concurrency: input.concurrency ?? 2, params: input.params, stop_after: input.stopAfter ?? null,
        cost: { estimatedUsd: input.estimate.usd, llmUsd: 0, paidUsd: 0 },
      });
      st.runs.set(row.id, row);
      (input.items ?? []).forEach((it: Obj, i: number) => {
        const meta = input.itemMeta?.[i];
        const params = { ...input.params, ...(meta?.label ? { label: meta.label } : {}), ...(meta?.keys ? { itemKeys: meta.keys } : {}) };
        st.runs.set(`${row.id}#${i}`, runRow({ id: `${row.id}#${i}`, parent_run_id: row.id, item_index: i, inputs: { ...input.inputs, ...it }, params }));
      });
      return row;
    },
    advanceRun: async (_a: unknown, id: string, opts: Any) => {
      log.push(`advanceRun:${opts.budgetMs}:${opts.source}`);
      const run = st.runs.get(id)!;
      onAdvance(run);
      return { leased: true, status: run.status, started: 1, settled: 0 };
    },
    advanceDueRuns: async (_a: unknown, opts: Any) => {
      log.push(`tick:${opts.userId}:${opts.runId}:${opts.budgetMs}:${opts.source}`);
      onTick(++ticks, opts);
      return { runs: 1, settled: 0, started: 0 };
    },
    cancelRun: async (_a: unknown, userId: string, id: string) => {
      log.push(`cancelRun:${id}`);
      const run = st.runs.get(id);
      if (!run || run.user_id !== userId) return { ok: false, status: 404, error: "No such run" };
      const steps = st.steps.get(id) ?? [];
      const sent = steps.filter((s) => s.status === "running" && s.generation_id).length;
      for (const s of steps) if (s.status === "pending" || s.status === "ready") s.status = "cancelled";
      run.status = "cancelled";
      return { ok: true, sent };
    },
    continueRun: async (_a: unknown, _u: string, id: string, opts: Any) => {
      log.push(`continueRun:${id}:${opts?.budgetMs}:${opts?.source}`);
      const run = st.runs.get(id)!;
      run.status = "running";
      run.stop_after = null;
      return { ok: true, status: "running", started: 1 };
    },
    getRun: async (_a: unknown, userId: string, id: string) => {
      log.push(`getRun:${id}`);
      const r = st.runs.get(id);
      return r && r.user_id === userId ? structuredClone(r) : null;
    },
    listRuns: async (_a: unknown, userId: string, opts: Any) => {
      log.push(`listRuns:${JSON.stringify(opts)}`);
      return [...st.runs.values()]
        .filter((r) => r.user_id === userId && (!opts.parentsOnly || !r.parent_run_id) && (!opts.status || r.status === opts.status))
        .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
        .slice(0, opts.limit ?? 20)
        .map((r) => ({ ...summaryOf(r), name: r.definition.name, itemCount: r.items ? r.items.length : null }));
    },
    getSteps: async (_a: unknown, runId: string) => structuredClone(st.steps.get(runId) ?? []),
    listChildren: async (_a: unknown, parentId: string) => [...st.runs.values()].filter((r) => r.parent_run_id === parentId).sort((a, b) => (a.item_index ?? 0) - (b.item_index ?? 0)),
    runView: fakeRunView,
    saveWorkflow: async (_a: unknown, input: Any) => {
      log.push(`saveWorkflow:${input.createdBy}${input.copyOf ? `:copyOf:${input.copyOf}` : ""}`);
      calls.save.push(input);
      // copy-on-edit (store.ts): the system slug made free among the user's live rows ("video", "video-2" …), version 1
      if (input.copyOf) {
        const base = String(input.copyOf).replace(/^builtin:/, "");
        const live = new Set([...st.workflows.values()].filter((w) => w.user_id === input.userId && !w.archived_at).map((w) => w.slug));
        let slug = base;
        for (let i = 2; live.has(slug); i++) slug = `${base}-${i}`;
        const row: WorkflowRow = {
          id: fresh(), user_id: input.userId, slug, name: input.definition.name, version: 1, definition: { ...input.definition, slug, version: 1 },
          created_by: input.createdBy, created_at: iso(), updated_at: iso(), archived_at: null,
        };
        st.workflows.set(row.id, row);
        return row;
      }
      const slug = input.definition.slug ?? String(input.definition.name).toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const clash = [...st.workflows.values()].find((w) => w.user_id === input.userId && w.slug === slug && w.id !== input.id);
      if (clash) throw Object.assign(new Error(`You have a workflow with the slug "${slug}" — pass its id to update it, or another slug.`), { status: 409 });
      const prev = input.id ? st.workflows.get(input.id) : undefined;
      const row: WorkflowRow = {
        id: prev?.id ?? fresh(), user_id: input.userId, slug, name: input.definition.name, version: prev ? prev.version + 1 : 1, definition: input.definition,
        created_by: input.createdBy, created_at: prev?.created_at ?? iso(), updated_at: iso(), archived_at: null,
      };
      st.workflows.set(row.id, row);
      return row;
    },
    getWorkflow: async (_a: unknown, userId: string, ref: string) =>
      [...st.workflows.values()].find((w) => w.user_id === userId && (w.id === ref || w.slug === ref)) ?? null,
    listWorkflows: async (_a: unknown, userId: string) => [...st.workflows.values()].filter((w) => w.user_id === userId),
    archiveWorkflow: async (_a: unknown, userId: string, id: string) => {
      log.push(`archive:${id}`);
      const w = st.workflows.get(id);
      if (!w || w.user_id !== userId || w.archived_at) return false;
      w.archived_at = iso();
      return true;
    },
    hiddenSystemSlugs: async (_a: unknown, userId: string) => {
      log.push("hiddenSystemSlugs");
      return userId === UID ? ["video", "image", "upscale", "carousel"].filter((x) => st.hidden.has(x)) : [];
    },
    hideSystemWorkflow: async (_a: unknown, userId: string, slug: string, def: WorkflowDefinition, now?: () => number) => {
      log.push(`hide:${slug}`);
      calls.hide.push({ userId, slug, def, now: typeof now === "function" ? now() : null });
      st.hidden.add(slug);
      return { hidden: true };
    },
    restoreSystemWorkflow: async (_a: unknown, _u: string, slug: string) => {
      log.push(`restore:${slug}`);
      const had = st.hidden.delete(slug);
      return { restored: had };
    },
    resolveWorkflowRef: async (_a: unknown, userId: string, ref: string, b: Record<string, WorkflowDefinition>) => {
      log.push(`resolve:${ref}`);
      if (ref.startsWith("builtin:")) {
        const slug = ref.slice(8);
        return b[slug] ? { id: null, slug: `builtin:${slug}`, name: b[slug].name, version: b[slug].version, definition: b[slug] } : null;
      }
      const w = [...st.workflows.values()].find((x) => x.user_id === userId && !x.archived_at && (x.id === ref || x.slug === ref));
      return w ? { id: w.id, slug: w.slug, name: w.name, version: w.version, definition: w.definition } : null;
    },
    savePreset: async (_a: unknown, input: Any) => {
      log.push("savePreset");
      calls.preset.push(input);
      const row: WorkflowPresetRow = {
        id: fresh(), user_id: input.userId, workflow_id: input.workflowId, workflow_slug: input.workflowSlug, name: input.name, values: input.values,
        character_id: input.characterId, created_at: iso(), updated_at: iso(),
      };
      st.presets.set(row.id, row);
      return row;
    },
    getPreset: async (_a: unknown, userId: string, id: string) => {
      const p = st.presets.get(id);
      return p && p.user_id === userId ? p : null;
    },
    listPresets: async (_a: unknown, userId: string, opts: Any = {}) => {
      log.push(`listPresets:${JSON.stringify(opts)}`);
      return [...st.presets.values()].filter((p) => p.user_id === userId && (!opts.workflowId || p.workflow_id === opts.workflowId) &&
        (!opts.workflowSlug || p.workflow_slug === opts.workflowSlug));
    },
    deletePreset: async () => null,
    presetValuesFor: fakePresetValues,
    exportWorkflow: (def: WorkflowDefinition) => ({ schema: 1, app: "realstagram", exportedAt: "2026-10-07T12:00:00.000Z", definition: def }),
    importWorkflow: (json: unknown, reg: NodeRegistry, _validate?: unknown, opts?: Any): ValidationResult => {
      log.push("importWorkflow");
      if (!isObj(json)) return { ok: false, errors: [{ path: "", message: "The file is not a workflow export." }] };
      const errors: { path: string; message: string }[] = [];
      if (json.app !== "realstagram") errors.push({ path: "app", message: "This file is not a Realstagram workflow export." });
      if (json.schema !== 1) errors.push({ path: "schema", message: "The export's schema is missing or unknown." });
      if (errors.length) return { ok: false, errors };
      const r = fakeValidate(json.definition, reg, opts);
      return r.ok ? r : { ok: false, errors: r.errors.map((e) => ({ path: `definition.${e.path}`, message: e.message })) };
    },
    ownsCharacter: async (_a: unknown, userId: string, id: string) => {
      log.push(`owns:${id}`);
      return userId === UID && id === ELENA;
    },
    now: () => clock,
    freshId: () => fresh(),
    sleep: async (ms: number) => {
      log.push(`sleep:${ms}`);
      clock += ms;
    },
    pollMs: 3_000,
    // E1: a batch's items → the jobs their steps linked; the jobs (st.jobs)
    readChildLinks: async (_a: unknown, ids: string[]) => {
      log.push(`readChildLinks:${ids.length}`);
      return new Map(ids.map((id) => [id, (st.steps.get(id) ?? []).flatMap((x) => [...(x.generation_id ? [x.generation_id] : []), ...(x.generation_ids ?? [])])]));
    },
    readJobBriefs: async (_a: unknown, userId: string, ids: string[]) => {
      log.push(`readJobBriefs:${ids.length}`);
      return new Map(ids.filter((id) => st.jobs.has(id) && userId === UID).map((id) => [id, st.jobs.get(id)]));
    },
    ...over,
  };
}
const calls: { create: Any[]; save: Any[]; preset: Any[]; hide: Any[] } = { create: [], save: [], preset: [], hide: [] };

type GuardOpts = { slot?: string; spend?: string };
function fakeGuard(o: GuardOpts) {
  return {
    async assertSlot() { log.push("guard:slot"); if (o.slot) throw new McpRefusal(o.slot); },
    async assertCanSpend(usd: number, what: string) { log.push(`guard:spend:${what}:${usd}`); if (o.spend) throw new McpRefusal(o.spend); },
    stamp() { log.push("guard:stamp"); return STAMP; },
    async budget() { return { capUsd: 1, spentTodayUsd: 0, inFlight: 0, maxInFlight: 1, paused: false }; },
  };
}
/** the tools never read the database themselves — every read is a dep */
const NO_DB = new Proxy({}, { get: (_t, k) => { throw new Error(`golden: a tool touched ctx.admin.${String(k)} directly`); } });
const answers: { tool: string; text: string }[] = [];
async function harness(o: { guard?: GuardOpts; deps?: Any; deadlineMs?: number | null } = {}) {
  const server = new McpServer({ name: "golden", version: "0" });
  const ctx: Any = { userId: UID, tokenId: "tok-golden", tokenName: "golden", admin: NO_DB, guard: fakeGuard(o.guard ?? {}),
    ...(o.deadlineMs === null ? {} : { deadlineMs: o.deadlineMs ?? NOW0 + 280_000 }) };
  wf.registerWorkflows(server, ctx, o.deps ?? engine());
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "golden-client", version: "0" });
  await client.connect(b);
  return {
    client,
    call: async (name: string, args: Obj = {}) => {
      const r = (await client.callTool({ name, arguments: args })) as Any;
      answers.push({ tool: name, text: JSON.stringify(r) });
      return r;
    },
    close: async () => { await client.close(); await server.close(); },
  };
}
function reset(): void {
  log.length = 0;
  fetched = [];
  calls.create = [];
  calls.save = [];
  calls.preset = [];
  calls.hide = [];
  clock = NOW0;
  freshN = 0;
  ticks = 0;
  onAdvance = defaultAdvance;
  onTick = () => {};
  st = emptyState();
  const mine: WorkflowRow = { id: "e0000000-0000-4000-8000-000000000001", user_id: UID, slug: "trending-elena", name: MINE_DEF.name, version: 3, definition: MINE_DEF,
    created_by: "agent", created_at: "2026-10-06T10:00:00Z", updated_at: "2026-10-06T11:00:00Z", archived_at: null };
  const gone: WorkflowRow = { ...mine, id: "e0000000-0000-4000-8000-000000000002", slug: "old", name: "Old one", archived_at: "2026-10-06T12:00:00Z" };
  const theirs: WorkflowRow = { ...mine, id: "e0000000-0000-4000-8000-000000000003", user_id: OTHER, slug: "theirs", name: "Theirs" };
  for (const w of [mine, gone, theirs]) st.workflows.set(w.id, w);
}
const MINE_ID = "e0000000-0000-4000-8000-000000000001";
const text = (r: Any) => String(r?.content?.[0]?.text ?? "");
const sc = (r: Any) => (r?.structuredContent ?? {}) as Any;
const nothingCreated = () => !calls.create.length && !has("createRun") && !has("advanceRun") && !has("guard:") && fetched.length === 0;

// ── A. the pure parts ─────────────────────────────────────────────────────────────────────────────────────────
{
  check("A refOf: a saved one by id, a built-in as builtin:<slug> (with or without the prefix), a definition run as is → null",
    wf.refOf({ id: "x", slug: "s" }) === "x" && wf.refOf({ id: null, slug: "video" }) === "builtin:video" &&
    wf.refOf({ id: null, slug: "builtin:video" }) === "builtin:video" && wf.refOf({ id: null, slug: null }) === null);
  check("A canonicalJson: key order does not matter, array order does", wf.canonicalJson({ b: 1, a: { d: 2, c: [2, 1] } }) === wf.canonicalJson({ a: { c: [2, 1], d: 2 }, b: 1 }) &&
    wf.canonicalJson({ a: [1, 2] }) !== wf.canonicalJson({ a: [2, 1] }) && wf.canonicalJson(undefined) === "null");
  check("A clean: the three providers' names out, the rest kept", wf.clean("Served through OpenRouter; billed on Atlas Cloud; runs on RunPod GPUs.") === "Served; billed; runs GPUs." &&
    wf.clean("the runpod worker and open-router") === "the worker and" && wf.clean("Wan 3.0 · 480p") === "Wan 3.0 · 480p", wf.clean("Served through OpenRouter; billed on Atlas Cloud; runs on RunPod GPUs."));
  check("A problemText: {path, message}, {field, message}, a string — scrubbed", wf.problemText({ path: "steps[1].with.clip", message: "No step \"x\"." }) === "steps[1].with.clip: No step \"x\"." &&
    wf.problemText({ field: "clip", message: "bad" }) === "clip: bad" && wf.problemText("plain") === "plain" && !PROVIDER.test(wf.problemText({ path: "", message: "the Atlas key was refused by RunPod" })));
  check("A problemsView: [{path, message}] for any shape", same(wf.problemsView([{ path: "a", message: "m" }, "s", { field: "f", message: "x" }]), [{ path: "a", message: "m" }, { path: "", message: "s" }, { path: "f", message: "x" }]));
  const ev = wf.estimateView(fakeEstimate(VIDEO_DEF, { resolution: "720p" }, [], REG)) as Any;
  log.length = 0;
  check("A estimateView: usd / llm_usd / paid_usd rounded, steps with paid_by, texts without any provider",
    ev.usd === 0.73 && ev.llm_usd === 0.01 && ev.paid_usd === 0.72 && ev.estimated === true && ev.items === 1 && ev.steps.length === 2 &&
    ev.steps[1].paid_by === "key" && ev.steps[0].paid_by === "app" && !PROVIDER.test(JSON.stringify(ev)), ev);
  const sv: StepView = { key: "gen", kind: "core.wan", title: "Wan 3.0 on Atlas Cloud", status: "failed", attempt: 2, mapIndex: null, generationId: "g1", generationIds: null,
    usd: 0, error: "The provider answered: Atlas Cloud is down", startedAt: "s", finishedAt: "f", outputs: null };
  const s1 = wf.stepView(sv) as Any;
  check("A stepView: no map_index on a plain step, the generation id, error and title scrubbed", !("map_index" in s1) && s1.generation_id === "g1" && !("generation_ids" in s1) &&
    s1.title === "Wan 3.0" && !PROVIDER.test(s1.error) && s1.attempt === 2, s1);
  check("A stepView: a map child carries map_index; a carousel step its generation_ids", (wf.stepView({ ...sv, mapIndex: 3, generationId: null, generationIds: ["a", "b"] }) as Any).map_index === 3 &&
    same((wf.stepView({ ...sv, mapIndex: 3, generationId: null, generationIds: ["a", "b"] }) as Any).generation_ids, ["a", "b"]));
  check("A runHint: paused → the contract's words; live → wait again; done → History; failed → the error; cancelled → none",
    wf.runHint({ status: "paused", stopAfter: "compose", error: null }) === T.WORKFLOW_WORDS.paused("compose") && /wait_for_run again/.test(wf.runHint({ status: "running", stopAfter: null, error: null })!) &&
    /History/.test(wf.runHint({ status: "done", stopAfter: null, error: null })!) && /^Failed: boom/.test(wf.runHint({ status: "failed", stopAfter: null, error: "boom" })!) &&
    wf.runHint({ status: "cancelled", stopAfter: null, error: null }) === null);
  reset();
  const run = runRow({ id: "r1", status: "paused", stop_after: "read", inputs: { clip: `data:video/mp4;base64,${"A".repeat(4000)}` }, params: { note: "for Adam", source: "mcp" } });
  const rv = wf.runViewAnswer(fakeRunView(run, [stepRow("r1", "read", "llm", { status: "done", usd: 0.01 })], [runRow({ id: "c1", item_index: 0, status: "done" })])) as Any;
  check("A runViewAnswer: the ref, counts, cost in usd, inputs echoed (a data: URI shortened), steps, children, note, the paused hint",
    rv.workflow.ref === "builtin:video" && rv.cost.estimated_usd === 0.37 && /^data:video\/mp4, 3 KB/.test(rv.inputs.clip) && rv.steps[0].usd === 0.01 &&
    rv.children[0].id === "c1" && rv.note === "for Adam" && rv.hint === T.WORKFLOW_WORDS.paused("read") && rv.stop_after === "read", rv);
  const base = summaryOf(runRow({ id: "r2", workflow_id: MINE_ID, workflow_slug: "trending-elena", error: "Atlas Cloud said no", params: { note: "n" } }));
  const rs = wf.runSummary({ ...base, name: "Trending for Elena", itemCount: 2 }) as Any;
  check("A runSummary (the store's summary): a saved workflow by its id, its name, items counted, the error scrubbed, the note",
    rs.workflow.ref === MINE_ID && rs.workflow.name === "Trending for Elena" && rs.items === 2 && !PROVIDER.test(rs.error) && rs.note === "n", rs);
  const form = wf.formView({ ...VIDEO_DEF, inputs: [...VIDEO_DEF.inputs, { key: "props", type: "list", item: "image", maxItems: 6 }] }) as Any[];
  check("A formView: key, type, required, default, options, how, description; a list says its item",
    form.length === 5 && form[0].key === "clip" && form[0].required === true && form[0].maxSeconds === 14 && /presign_upload/.test(form[0].how) &&
    /list_characters/.test(form[1].how) && form[3].default === "480p" && same(form[3].options, ["480p", "720p"]) && /^a list of a picture/.test(form[4].how) &&
    form[4].maxItems === 6 && form[0].description === "Clip" && !("widget" in form[0]), form);
  const nv = wf.nodeView(REG.llm) as Any;
  check("A nodeView: kind, title, paid, fields (hidden left out), outputs; every text scrubbed", nv.kind === "llm" && nv.paid === false &&
    same(nv.fields.map((f: Any) => f.name), ["prompt", "model"]) && nv.outputs.length === 2 && !PROVIDER.test(JSON.stringify(nv)) &&
    !PROVIDER.test(JSON.stringify(wf.nodeView(REG["core.wan"]))), nv);
  const pv = wf.presetView({ id: "p1", user_id: UID, workflow_id: null, workflow_slug: "builtin:video", name: "Elena", values: { clip: CLIP }, character_id: ELENA, created_at: "c", updated_at: "u" }) as Any;
  check("A presetView: the workflow as builtin:<slug> or an id", pv.workflow === "builtin:video" && pv.values.clip === CLIP && pv.character_id === ELENA);
}

// ── B. tools/list ─────────────────────────────────────────────────────────────────────────────────────────────
{
  reset();
  const h = await harness();
  const list = await h.client.listTools();
  const tools = list.tools as Any[];
  const names = tools.map((t) => t.name).sort();
  check("B list: exactly the 19 workflow tools (+ delete_workflow, restore_workflow — RAW, S5; + list_recipes, run_recipe — RC3)", names.length === 19 && same(names, [...wf.WORKFLOW_TOOL_NAMES].sort()) &&
    names.includes("delete_workflow") && names.includes("restore_workflow"), names);
  check("B no \"built-in\" and no \"Prompt enhance\" in tools/list (the system library's words; the ref prefix builtin: stays)",
    !/built-in|prompt enhance/i.test(JSON.stringify(list)), JSON.stringify(list).match(/.{40}(built-in|prompt enhance).{40}/i)?.[0]);
  const bare = tools.flatMap((t) => [
    ...((t.description ?? "").length > 80 ? [] : [t.name]),
    ...Object.entries(t.inputSchema.properties ?? {}).filter(([, p]: Any) => !(p.description ?? "").trim() || p.description.length < 15).map(([k]) => `${t.name}.${k}`),
  ]);
  check("B every tool and every input field is described", bare.length === 0, bare);
  check("B no provider name anywhere in tools/list", !PROVIDER.test(JSON.stringify(list)), JSON.stringify(list).match(/.{40}(atlas|openrouter|runpod).{40}/i)?.[0]);
  const t = (n: string) => tools.find((x) => x.name === n);
  const ro = ["list_workflows", "get_workflow", "validate_workflow", "export_workflow", "get_run", "wait_for_run", "list_runs", "list_presets"];
  check("B the reads are read-only; run_workflow / run_preset / continue_run like run_model; cancel_run destructive",
    ro.every((n) => t(n).annotations?.readOnlyHint === true) &&
    ["run_workflow", "run_preset", "continue_run"].every((n) => same(t(n).annotations, { destructiveHint: false, idempotentHint: false, openWorldHint: true })) &&
    t("cancel_run").annotations?.destructiveHint === true && ["save_workflow", "import_workflow", "save_preset"].every((n) => t(n).annotations?.readOnlyHint !== true));
  check("B delete_workflow destructive (idempotent, a confirm), restore_workflow not destructive (idempotent); neither read-only",
    same(t("delete_workflow").annotations, { destructiveHint: true, idempotentHint: true, openWorldHint: false }) &&
    same(t("restore_workflow").annotations, { destructiveHint: false, idempotentHint: true, openWorldHint: false }) &&
    same(t("delete_workflow").inputSchema.required, ["id"]) && t("delete_workflow").inputSchema.properties.confirm.type === "boolean" &&
    same(t("restore_workflow").inputSchema.required, ["ref"]) && t("list_workflows").inputSchema.properties.include_hidden.type === "boolean" &&
    /COPY/.test(t("save_workflow").inputSchema.properties.id.description) && /"prompt"/.test(t("run_workflow").inputSchema.properties.stop_after.description),
    [t("delete_workflow").annotations, t("restore_workflow").annotations]);
  const rp = t("run_workflow").inputSchema.properties;
  check("B run_workflow: nothing required; items ≤ 100, concurrency 1–8, note ≤ 500, preset_id / character_id UUIDs, stop_after, dry_run, allow_repeat",
    !(t("run_workflow").inputSchema.required ?? []).length && rp.items.maxItems === 100 && rp.concurrency.minimum === 1 && rp.concurrency.maximum === 8 &&
    rp.note.maxLength === 500 && typeof rp.preset_id.pattern === "string" && typeof rp.character_id.pattern === "string" && rp.stop_after.type === "string" &&
    rp.dry_run.type === "boolean" && rp.allow_repeat.type === "boolean" && rp.definition.type === "object", rp);
  check("B wait_for_run: timeout_seconds ≤ 50 (default 30); cancel_run: confirm; get_run / continue_run: an id (R1: a uuid or a short id)",
    t("wait_for_run").inputSchema.properties.timeout_seconds.maximum === 50 && t("wait_for_run").inputSchema.properties.timeout_seconds.default === 50 &&
    /47 s or more a paid step/.test(t("wait_for_run").inputSchema.properties.timeout_seconds.description) && /paid step that is waiting starts here/.test(t("wait_for_run").description) &&
    t("cancel_run").inputSchema.properties.confirm.type === "boolean" && t("get_run").inputSchema.properties.id.type === "string" && t("get_run").inputSchema.properties.id.minLength === 4 &&
    same(t("continue_run").inputSchema.required, ["id"]));
  check("B the descriptions say what it costs and what comes next", /Free, reads only/.test(t("list_workflows").description) && /Paid/.test(t("run_workflow").description) &&
    /dry_run/.test(t("run_workflow").description) && /wait_for_run/.test(t("run_workflow").description) && /confirm: true/.test(t("cancel_run").description) &&
    /builtin:video/.test(t("list_workflows").description) && /\$inputs\.clip/.test(t("validate_workflow").description));
  await h.close();
}

// ── C. list / get / export / validate / save / import ──────────────────────────────────────────────────────────
{
  reset();
  const h = await harness();
  const l = sc(await h.call("list_workflows"));
  check("C list_workflows: the built-ins as builtin:<slug> (read-only), then the owner's (archived and others' left out)",
    same(l.builtins.map((b: Any) => b.ref), ["builtin:video", "builtin:upscale"]) && l.builtins.every((b: Any) => b.read_only === true) &&
    same(l.workflows.map((w: Any) => w.ref), [MINE_ID]) && l.workflows[0].version === 3 && l.workflows[0].read_only === false && l.count === 3 && !("nodes" in l), l);
  check("C list_workflows: each with its inputs and steps (paid from the registry)", same(l.builtins[0].inputs, ["clip", "character", "notes", "resolution"]) &&
    same(l.builtins[0].steps, [
      { key: "read", kind: "llm", title: "Read the clip", model: "google/gemini-3.8-flash", name: "Read the clip · Gemini 3.8 Flash", paid: false },
      { key: "gen", kind: "core.wan", title: "Wan 3.0", paid: true },
    ]) && l.builtins[0].line === "Read the clip · Gemini 3.8 Flash → Wan 3.0" && l.builtins[0].system === true && !("hidden" in l.builtins[0]) &&
    /nodes: true/.test(l.note) && /^2 system workflows and 1 of the owner's\. /.test(l.note) && l.hidden === 0 && has("hiddenSystemSlugs"), l);
  const ln = sc(await h.call("list_workflows", { nodes: true }));
  check("C list_workflows {nodes: true}: every node with its fields and outputs, scrubbed — the GPU worker as kind \"gpu\"", same(ln.nodes.map((n: Any) => n.kind), Object.keys(REG)) &&
    ln.nodes.at(-1).kind === "gpu" && ln.nodes.at(-1).description === "A worker on our own GPUs, hosted." &&
    ln.nodes[2].paid === true && ln.nodes[2].fields[2].options[1].label === "720P" && !PROVIDER.test(JSON.stringify(ln)), ln.nodes?.[2]);

  const g = sc(await h.call("get_workflow", { id: "builtin:video" }));
  check("C get_workflow builtin:video: the definition exactly as the built-in (no annotations — it parses strict), read-only, the form, steps, outputs",
    same(g.definition, VIDEO_DEF) && T.WorkflowDefinitionSchema.safeParse(g.definition).success && g.ref === "builtin:video" && g.read_only === true && g.id === null &&
    g.form.length === 4 && g.steps[1].paid === true && same(g.outputs, [{ key: "video", from: "$steps.gen.outputs.video", type: "video" }]) &&
    g.note.startsWith(T.WORKFLOW_WORDS.builtinReadOnly), g);
  check("C get_workflow: the estimate with the defaults (480p), scrubbed", g.estimate?.usd === 0.37 && g.estimate.paid_usd === 0.36 && !PROVIDER.test(JSON.stringify(g.estimate)), g.estimate);
  const gm = sc(await h.call("get_workflow", { slug: "trending-elena" }));
  check("C get_workflow by slug: one of the owner's (its own definition — the sub-workflow still a reference), not read-only",
    gm.id === MINE_ID && gm.read_only === false && gm.definition.steps[0].kind === "workflow" && gm.version === 3, gm);
  const gu = await h.call("get_workflow", { id: "nope" });
  const gn = await h.call("get_workflow", {});
  const gb = await h.call("get_workflow", { id: "builtin:video", slug: "x" });
  const gt = await h.call("get_workflow", { id: "e0000000-0000-4000-8000-000000000003" });
  check("C get_workflow: unknown → the contract's words; none or both → refused; another user's → unknown",
    gu.isError === true && text(gu) === T.WORKFLOW_WORDS.noSuchWorkflow("nope") && gn.isError === true && gb.isError === true && gt.isError === true, [text(gu), text(gn), text(gt)]);

  const ex = sc(await h.call("export_workflow", { id: "builtin:video" }));
  check("C export_workflow builtin:video: {schema 1, app, exportedAt, definition}, a filename, no ids", ex.file.schema === 1 && ex.file.app === "realstagram" &&
    same(ex.file.definition, VIDEO_DEF) && ex.filename === "video.workflow.json" && !JSON.stringify(ex.file).includes(UID), ex);
  const exm = sc(await h.call("export_workflow", { slug: "trending-elena" }));
  check("C export_workflow of the owner's: its definition, its slug's filename", exm.filename === "trending-elena.workflow.json" && same(exm.file.definition, MINE_DEF));

  reset();
  const v = sc(await h.call("validate_workflow", { definition: VIDEO_DEF, sample_inputs: { clip: CLIP, character: ELENA } }));
  check("C validate_workflow valid: the order, the steps, the estimate from the sample; the user handed on (file checks); nothing written",
    v.valid === true && same(v.order, ["read", "gen"]) && v.steps === 2 && v.estimate.usd === 0.37 && has(`validate:${UID}`) && nothingCreated() && !calls.save.length, v);
  const bad = { ...VIDEO_DEF, steps: [{ key: "read", kind: "telepathy", with: {} }, { key: "gen", kind: "core.wan", with: { prompt: "$steps.nope.outputs.text" } }] };
  const vb = await h.call("validate_workflow", { definition: bad });
  check("C validate_workflow invalid: valid false, EVERY problem with its path (an answer, not a refusal)", vb.isError !== true && sc(vb).valid === false &&
    same(sc(vb).errors, [{ path: "steps[0].kind", message: 'No node "telepathy".' }, { path: "steps[1].with.prompt", message: 'No step "nope".' }]) &&
    sc(vb).note === "The workflow is not valid — 2 problems.", sc(vb));
  const vz = sc(await h.call("validate_workflow", { definition: { name: "x", version: 1, inputs: [], steps: [], outputs: [], extra: 1 } }));
  check("C validate_workflow: the shape's own problems with paths (steps empty, an unknown key)", vz.valid === false && vz.errors.length >= 2 &&
    vz.errors.some((e: Any) => e.path === "steps"), vz.errors);
  const vs = sc(await h.call("validate_workflow", { definition: MINE_DEF }));
  check("C validate_workflow: a sub-workflow is read ahead (resolve builtin:video) and expanded", vs.valid === true && same(vs.order, ["v__read", "v__gen"]) && has("resolve:builtin:video"), { vs, log });
  const vx = sc(await h.call("validate_workflow", { definition: { ...MINE_DEF, steps: [{ key: "v", kind: "workflow", with: { workflow: "builtin:nothing" } }] } }));
  check("C validate_workflow: an unknown sub-workflow → its path; the words scrubbed", vx.valid === false && vx.errors[0].path === "steps[0].with.workflow" && !PROVIDER.test(JSON.stringify(vx)), vx);

  reset();
  const s1 = sc(await h.call("save_workflow", { definition: { ...LLM_ONLY, slug: "captions" } }));
  check("C save_workflow new: saved by the agent, the definition as given (parsed), version 1", s1.version === 1 && s1.slug === "captions" && s1.saved === "new workflow" &&
    calls.save[0].createdBy === "agent" && same(calls.save[0].definition, { ...LLM_ONLY, slug: "captions" }) && !("id" in calls.save[0]) && /run_workflow/.test(s1.next), s1);
  const s2 = sc(await h.call("save_workflow", { definition: { ...MINE_DEF, name: "Trending for Elena v4" }, id: MINE_ID }));
  check("C save_workflow with the id of one of the owner's: a new version (4), the sub-workflow kept as a reference (not expanded)",
    s2.id === MINE_ID && s2.version === 4 && s2.saved === "new version" && calls.save[1].id === MINE_ID && calls.save[1].definition.steps[0].kind === "workflow", s2);
  const cp = sc(await h.call("save_workflow", { definition: VIDEO_DEF, id: "builtin:video" }));
  const cpIn = calls.save.at(-1);
  check("C save_workflow with a system id → a COPY of the owner's: saveWorkflow gets copyOf builtin:video (no id, created by the agent); copiedFrom, version 1, the system slug, the store's words",
    cp.saved === "copy" && cp.copiedFrom === "builtin:video" && cp.version === 1 && cp.slug === "video" && cp.id === cp.ref && cp.name === "Video" &&
    cp.note.startsWith(SYSTEM_WORDS.copied("Video")) && cp.note.includes(cp.id) && cpIn.copyOf === "builtin:video" && cpIn.createdBy === "agent" &&
    !("id" in cpIn) && same(cpIn.definition, VIDEO_DEF) && has("saveWorkflow:agent:copyOf:builtin:video") && /run_workflow/.test(cp.next), { cp, cpIn });
  const cp2 = sc(await h.call("save_workflow", { definition: { ...VIDEO_DEF, name: "Video (mine)" }, id: "builtin:video" }));
  const cpn = await h.call("save_workflow", { definition: VIDEO_DEF, id: "builtin:nope" });
  check("C a second copy takes the next free slug (video-2); an unknown system id → the contract's words, nothing saved",
    cp2.slug === "video-2" && cp2.copiedFrom === "builtin:video" && cpn.isError === true && text(cpn) === T.WORKFLOW_WORDS.noSuchWorkflow("builtin:nope") &&
    calls.save.length === 4, [cp2, text(cpn)]);
  for (const w of [...st.workflows.values()]) if (w.slug === "video" || w.slug === "video-2") st.workflows.delete(w.id);
  const before = calls.save.length;
  const si = await h.call("save_workflow", { definition: bad });
  const su = await h.call("save_workflow", { definition: LLM_ONLY, id: "e0000000-0000-4000-8000-000000000003" });
  const sd = await h.call("save_workflow", { definition: { ...LLM_ONLY, name: "Other", slug: "captions" } });
  check("C save_workflow refusals: invalid (every problem with its path), another user's id (unknown), a taken slug — nothing saved",
    /^Not saved — 2 problems:\n- steps\[0\]\.kind: No node "telepathy"\.\n- steps\[1\]\.with\.prompt/.test(text(si)) &&
    text(su) === T.WORKFLOW_WORDS.noSuchWorkflow("e0000000-0000-4000-8000-000000000003") && /You have a workflow with the slug "captions"/.test(text(sd)) &&
    calls.save.length === before + 1 /* the taken slug reached the store, which refused */ && st.workflows.size === 4, [text(si), text(su), text(sd)]);

  reset();
  const file = { schema: 1, app: "realstagram", exportedAt: "2026-10-07T00:00:00Z", definition: { ...LLM_ONLY, slug: "imported" } };
  const im = sc(await h.call("import_workflow", { file }));
  check("C import_workflow (the object): checked, saved as the owner's", im.imported === true && im.slug === "imported" && has("importWorkflow") && calls.save[0].createdBy === "agent" &&
    same(calls.save[0].definition, file.definition), im);
  const imt = sc(await h.call("import_workflow", { file: JSON.stringify({ ...file, definition: { ...file.definition, slug: "imported-2" } }) }));
  check("C import_workflow (its JSON text)", imt.imported === true && imt.slug === "imported-2", imt);
  const n = calls.save.length;
  const inj = await h.call("import_workflow", { file: "{not json" });
  const ina = await h.call("import_workflow", { file: { ...file, app: "elsewhere", schema: 9 } });
  const inv = await h.call("import_workflow", { file: { ...file, definition: bad } });
  check("C import_workflow refusals: not JSON, not ours (app, schema), invalid (paths inside the file) — nothing saved",
    /not JSON/.test(text(inj)) && /^Not imported — 2 problems:\n- app: .*\n- schema: /.test(text(ina)) && /- definition\.steps\[0\]\.kind: No node/.test(text(inv)) && calls.save.length === n,
    [text(inj), text(ina), text(inv)]);
  await h.close();
}

// ── D. run_workflow ──────────────────────────────────────────────────────────────────────────────────────────
const GOOD = { clip: CLIP, character: ELENA.toUpperCase(), notes: "she waves" };
const VALUES = { clip: CLIP, character: ELENA, notes: "she waves", resolution: "480p" };
{
  reset();
  const h = await harness();
  const none = await h.call("run_workflow", { full: true });
  const both = await h.call("run_workflow", { full: true, id: "builtin:video", definition: LLM_ONLY });
  const unk = await h.call("run_workflow", { full: true, id: "builtin:nothing", inputs: GOOD });
  check("D refusals before anything: no workflow named, two named, an unknown one (the contract's words) — nothing created, no guard",
    /Say which workflow/.test(text(none)) && /not both/.test(text(both)) && text(unk) === T.WORKFLOW_WORDS.noSuchWorkflow("builtin:nothing") && nothingCreated(), [text(none), text(both), text(unk)]);
  reset();
  const inv = await h.call("run_workflow", { full: true, definition: { ...VIDEO_DEF, steps: [{ key: "x", kind: "telepathy", with: {} }] }, inputs: GOOD });
  check("D an invalid definition → the contract's words + every problem with its path; no estimate, nothing created",
    inv.isError === true && text(inv) === `${T.WORKFLOW_WORDS.notValid(1)}\n- steps[0].kind: No node "telepathy".` && !has("estimate") && nothingCreated(), text(inv));
  reset();
  const unknownKey = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: { ...GOOD, color: "red" } });
  const missing = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: { notes: "x" } });
  const opt = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: { ...GOOD, resolution: "4k" } });
  check("D bad values: an unknown key, the required ones missing (named), a select out of its options — no estimate, nothing created",
    /^Not run — fix these:\n- values\.color: No input "color"/.test(text(unknownKey)) && text(missing) === 'Not run — fix these:\n- values.clip: "clip" needs a value.\n- values.character: "character" needs a value.\n(get_workflow lists the inputs.)' &&
    /values\.resolution: "resolution" is one of 480p, 720p/.test(text(opt)) && !has("estimate") && nothingCreated(), [text(unknownKey), text(missing), text(opt)]);
  reset();
  const foreign = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD, character_id: THEIRS });
  const stop = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD, stop_after: "compose" });
  check("D a foreign character → refused before the values; an unknown stop_after → its words with the steps — nothing created",
    /no character with that id/.test(text(foreign)) && !log.slice(0, at("owns:") + 1).includes("presetValues") &&
    text(stop) === 'Not run: stop_after "compose" is not a step of this workflow (its steps: read, gen).' && nothingCreated(), [text(foreign), text(stop)]);
  await h.close();
}
{
  // dry_run: the values as they would run, the steps, the estimate — nothing written, no claim read, no guard
  reset();
  const h = await harness();
  const r = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD, character_id: ELENA, dry_run: true, stop_after: "read" });
  const d = sc(r);
  check("D dry_run: answered with the values (defaults filled, the character's id lower case), the order, the steps, the estimate, \"Nothing was run.\"",
    r.isError !== true && d.dry_run === true && same(d.inputs, VALUES) && same(d.order, ["read", "gen"]) && d.steps.length === 2 && d.estimate.usd === 0.37 &&
    d.estimate.steps[1].paid_by === "key" && d.workflow.ref === "builtin:video" && d.character_id === ELENA && d.stop_after === "read" && d.note === "Nothing was run.", d);
  check("D dry_run writes nothing: no claim read, no guard, no createRun, no advance, no fetch", !has("getRun:") && nothingCreated(), log);
  await h.close();
}
{
  // THE ORDER and what createRun is handed
  reset();
  const h = await harness();
  const r = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD, note: "for Adam", character_id: ELENA.toUpperCase(), concurrency: 3 });
  const ids = act.claimIds(["workflow", UID, "builtin:video", sha(wf.canonicalJson({ inputs: VALUES, items: [] }))], NOW0);
  check("D order: resolve → validate → values → estimate → claim (both ids) → slot → spend(estimate, \"workflow run\") → stamp → createRun → advanceRun",
    r.isError !== true && at("resolve:builtin:video") < at("validate") && at("validate") < at("presetValues:run") && at("presetValues:run") < at("estimate:0") &&
    at("estimate:0") < at(`getRun:${ids.current}`) && has(`getRun:${ids.previous}`) && at(`getRun:${ids.previous}`) < at("guard:slot") &&
    at("guard:slot") < at("guard:spend:workflow run:0.37") && at("guard:spend:") < at("guard:stamp") && at("guard:stamp") < at("createRun") &&
    at("createRun") < at("advanceRun:"), log);
  const c = calls.create[0];
  check("D createRun gets: the claim id, the user, the built-in (id null) with the EXPANDED definition, the values, the character, params {via, note, source mcp}, the estimate",
    c.id === ids.current && c.userId === UID && c.workflow.id === null && c.workflow.slug === "builtin:video" && c.workflow.version === 1 && same(c.workflow.definition, VIDEO_DEF) &&
    same(c.inputs, VALUES) && !("items" in c) && c.concurrency === 3 && c.presetId === null && c.characterId === ELENA && same(c.params, { via: STAMP.via, note: "for Adam", source: "mcp" }) &&
    c.stopAfter === null && c.estimate.usd === 0.37, c);
  check("D advanceRun: the run's id, 40 s, source mcp", has(`advanceRun:40000:mcp`), log);
  const a = sc(r);
  check("D the answer: {id, status, steps, estimate, next: \"wait_for_run\"} + the hint", a.id === ids.current && a.status === "running" &&
    same(a.steps.map((s: Any) => [s.key, s.status]), [["read", "done"], ["gen", "running"]]) && a.steps[1].generation_id === "a0000000-0000-4000-8000-000000000001" &&
    a.steps[0].usd === 0.01 && a.estimate.usd === 0.37 && a.next === wf.RUN_NEXT &&
    a.next === "wait_for_run starts the paid steps and waits (≤ 50 s); a step that is still running is picked up by the server every minute" && a.hint === wf.RUN_HINT && a.note === "for Adam" && a.workflow.ref === "builtin:video", a);
  await h.close();
  for (const [deadline, budget] of [[NOW0 + 30_000, 25_000], [null, 40_000]] as const) {
    reset();
    const h2 = await harness({ deadlineMs: deadline });
    await h2.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD });
    check(`D the advance budget: min(40 s, deadline − now − 5 s) → ${budget} ms${deadline === null ? " (no deadline: the route's 280 s)" : ""}`, has(`advanceRun:${budget}:mcp`), log);
    await h2.close();
  }
  reset();
  const h3 = await harness({ deadlineMs: NOW0 + 6_000 });
  const late = sc(await h3.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD }));
  check("D under 2 s left: no advance here — the run is created and the server starts it (the hint says so)", has("createRun") && !has("advanceRun") &&
    late.status === "queued" && /created; the server starts it within a minute/.test(late.hint), late);
  await h3.close();
  reset();
  const h4 = await harness({ deps: engine({ advanceRun: async () => { log.push("advanceRun:boom"); throw new Error("lease table down"); } }) });
  const boom = await h4.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD });
  check("D advanceRun throws → still answered with the run (the tick takes it), never the error", boom.isError !== true && sc(boom).status === "queued" &&
    /starts it within a minute/.test(sc(boom).hint), text(boom));
  await h4.close();
}
{
  // the guard refuses → nothing created
  for (const [opts, words] of [[{ slot: "SLOT REFUSED (golden)" }, "SLOT REFUSED (golden)"], [{ spend: "CAP REFUSED (golden)" }, "CAP REFUSED (golden)"]] as const) {
    reset();
    const h = await harness({ guard: opts });
    const r = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD });
    check(`D the guard refuses (${Object.keys(opts)[0]}) → its words; no stamp, no createRun, no advance`, r.isError === true && text(r) === words && !has("guard:stamp") &&
      !calls.create.length && !has("advanceRun") && ("spend" in opts ? has("guard:slot") : !has("guard:spend")), { t: text(r), log });
    await h.close();
  }
}
{
  // the claim
  const ids = act.claimIds(["workflow", UID, "builtin:video", sha(wf.canonicalJson({ inputs: VALUES, items: [] }))], NOW0);
  const runWith = async (rows: WorkflowRunRow[], extra: Obj = {}, deps?: Any) => {
    reset();
    for (const r of rows) st.runs.set(r.id, r);
    const h = await harness({ deps: deps ?? engine() });
    const r = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD, ...extra });
    await h.close();
    return r;
  };
  const live = await runWith([runRow({ id: ids.current, status: "running" })]);
  check("D a repeat (the claim's run live) → skipped with its id and status; no guard, no createRun", sc(live).skipped === true && sc(live).id === ids.current &&
    sc(live).status === "running" && /allow_repeat: true/.test(sc(live).reason) && sc(live).next === wf.RUN_NEXT && !has("guard:") && !calls.create.length, sc(live));
  const prev = await runWith([runRow({ id: ids.previous, status: "done" })]);
  check("D the previous bucket's finished run → skipped", sc(prev).skipped === true && sc(prev).id === ids.previous && !calls.create.length);
  const failed = await runWith([runRow({ id: ids.current, status: "failed" })]);
  check("D the claim's run failed → a fresh id runs", failed.isError !== true && calls.create[0]?.id?.startsWith("f0000000-") && calls.create[0].id !== ids.current, calls.create[0]?.id);
  const cancelled = await runWith([runRow({ id: ids.current, status: "cancelled" })]);
  check("D the claim's run cancelled → over like a failed one: a fresh id runs", cancelled.isError !== true && calls.create[0]?.id?.startsWith("f0000000-"), calls.create[0]?.id);
  const other = await runWith([runRow({ id: ids.current, status: "running" })], { inputs: { ...GOOD, resolution: "720p" } });
  check("D other values = another claim → run", sc(other).skipped !== true && calls.create.length === 1 && calls.create[0].id !== ids.current);
  const keyOrder = await runWith([runRow({ id: ids.current, status: "running" })], { inputs: { notes: "she waves", character: ELENA, clip: CLIP } });
  check("D the same values in another key order = the same claim → skipped", sc(keyOrder).skipped === true);
  const repeat = await runWith([runRow({ id: ids.current, status: "running" })], { allow_repeat: true });
  check("D allow_repeat: no claim read, run under a fresh id", repeat.isError !== true && !has(`getRun:${ids.current}`) && calls.create[0]?.id?.startsWith("f0000000-"), log);
  const race = await runWith([], {}, engine({ createRun: async () => { log.push("createRun"); throw new Error('duplicate key value violates unique constraint "workflow_runs_pkey" (23505)'); } }));
  check("D a create race (the claim id taken at the insert) → skipped with the claim id", race.isError !== true && sc(race).skipped === true && sc(race).id === ids.current && !has("advanceRun"), sc(race));
  const ad = await runWith([]);
  const adId = calls.create[0]?.id;
  check("D the claim id is the run's id", sc(ad).id === adId && adId === ids.current);
}
{
  // a batch
  reset();
  const h = await harness();
  const items = [{ clip: CLIP }, { clip: CLIP2, resolution: "720p" }];
  const r = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: { character: ELENA }, items, concurrency: 2 });
  const c = calls.create[0];
  check("D a batch: each item's values checked over the shared ones (defaults filled), the estimate × items, the guard asked for the whole",
    r.isError !== true && same(c.items, [{ clip: CLIP, character: ELENA, notes: "", resolution: "480p" }, { clip: CLIP2, character: ELENA, notes: "", resolution: "720p" }]) &&
    same(c.inputs, { character: ELENA }) && c.concurrency === 2 && has("estimate:2") && c.estimate.usd === 1.1 && has("guard:spend:workflow run:1.1") && count("presetValues:run") === 2, { c, log });
  check("D a batch's answer: its children counted", sc(r).children === 2, sc(r));
  reset();
  const bk = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: { character: ELENA }, items: [{ clip: CLIP }, { clip: CLIP, color: "red" }] });
  const bm = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: { character: ELENA }, items: [{ notes: "x" }] });
  const big = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD, items: Array.from({ length: 101 }, () => ({ clip: CLIP })) });
  check("D a batch's refusals: an unknown key (its item's path), a required input missing in an item, more than 100 items (the contract's words) — nothing created",
    /^Not run — fix these:\n- items\[1\]\.color: not an input of this workflow$/.test(text(bk)) && /- items\[0\] values\.clip: "clip" needs a value\./.test(text(bm)) &&
    big.isError === true && text(big).includes(T.WORKFLOW_WORDS.tooManyItems) && nothingCreated(), [text(bk), text(bm), text(big).slice(0, 200)]);
  await h.close();
}
{
  // a definition run as is; a preset
  reset();
  const h = await harness();
  const r = await h.call("run_workflow", { full: true, definition: LLM_ONLY, inputs: { topic: "gym" } });
  const c = calls.create[0];
  const ids = act.claimIds(["workflow", UID, `def:${sha(wf.canonicalJson(LLM_ONLY))}`, sha(wf.canonicalJson({ inputs: { topic: "gym" }, items: [] }))], NOW0);
  check("D a definition run as is: workflow {id null, slug null}, claimed on the definition's hash, done in one advance; ref null",
    r.isError !== true && c.workflow.id === null && c.workflow.slug === null && c.workflow.name === "Captions" && c.id === ids.current && sc(r).status === "done" &&
    sc(r).workflow.ref === null && has("guard:spend:workflow run:0.01"), { c, a: sc(r) });
  reset();
  const preset: WorkflowPresetRow = { id: "b0000000-0000-4000-8000-000000000001", user_id: UID, workflow_id: null, workflow_slug: "builtin:video", name: "Elena 720p",
    values: { character: ELENA, resolution: "720p", notes: "slow pan" }, character_id: ELENA, created_at: "c", updated_at: "u" };
  st.presets.set(preset.id, preset);
  const pr = await h.call("run_workflow", { full: true, preset_id: preset.id, inputs: { clip: CLIP, notes: "fast pan" } });
  const pc = calls.create[0];
  check("D preset_id alone names the workflow; its values, the agent's over them; presetId + its character on the run",
    pr.isError !== true && has("resolve:builtin:video") && same(pc.inputs, { clip: CLIP, character: ELENA, notes: "fast pan", resolution: "720p" }) &&
    pc.presetId === preset.id && pc.characterId === ELENA && pc.estimate.usd === 0.73, pc);
  const mism = await h.call("run_workflow", { full: true, preset_id: preset.id, id: "builtin:upscale" });
  const pdef = await h.call("run_workflow", { full: true, preset_id: preset.id, definition: LLM_ONLY });
  const pno = await h.call("run_workflow", { full: true, preset_id: "b0000000-0000-4000-8000-00000000000f" });
  check("D a preset with another workflow, with a definition, an unknown preset → refused in words", /is for builtin:video, not builtin:upscale/.test(text(mism)) &&
    /preset runs its own workflow/.test(text(pdef)) && /No preset "b0000000-0000-4000-8000-00000000000f"/.test(text(pno)) && calls.create.length === 1, [text(mism), text(pdef), text(pno)]);
  await h.close();
}

// ── E. runs ────────────────────────────────────────────────────────────────────────────────────────────────────
const RUN = "d0000000-0000-4000-8000-000000000001";
function seedRun(status: WorkflowRunRow["status"], over: Partial<WorkflowRunRow> = {}): void {
  const run = runRow({ id: RUN, status, cost: { estimatedUsd: 0.37, llmUsd: 0.01, paidUsd: 0 }, ...over });
  st.runs.set(RUN, run);
  defaultAdvance(run);
  run.status = status;
}
{
  reset();
  seedRun("running");
  const h = await harness();
  const g = sc(await h.call("get_run", { full: true, id: RUN }));
  check("E get_run on a live run: a nudge for this run of this user (10 s, source mcp) first, then the view", has(`tick:${UID}:${RUN}:10000:mcp`) && at("getRun:") < at("tick:") &&
    log.lastIndexOf(`getRun:${RUN}`) > at("tick:") &&
    g.id === RUN && g.status === "running" && g.steps.length === 2 && g.hint && /wait_for_run again/.test(g.hint) && g.cost.llm_usd === 0.01, { g, log });
  reset();
  seedRun("done", { outputs: { video: `${S}/generations/${UID}/x/output.mp4` } });
  const gd = sc(await h.call("get_run", { full: true, id: RUN }));
  check("E get_run on a finished run: no nudge; the outputs and the done hint", !has("tick:") && gd.status === "done" && gd.outputs.video.endsWith("output.mp4") && /History/.test(gd.hint), gd);
  const gu = await h.call("get_run", { full: true, id: "d0000000-0000-4000-8000-00000000000f" });
  st.runs.get(RUN)!.user_id = OTHER;
  const go = await h.call("get_run", { full: true, id: RUN });
  check("E get_run: unknown / another user's → words naming list_runs", gu.isError === true && /list_runs/.test(text(gu)) && go.isError === true, text(gu));
  await h.close();
}
{
  // wait_for_run returns when the fake run is done
  reset();
  seedRun("running");
  onTick = (n) => {
    if (n === 2) {
      const r = st.runs.get(RUN)!;
      r.status = "done";
      r.finished_at = iso();
      r.outputs = { video: `${S}/v.mp4` };
    }
  };
  const h = await harness();
  const w = sc(await h.call("wait_for_run", { full: true, id: RUN, timeout_seconds: 50 }));
  check("E wait_for_run: nudges and re-reads until done → timed_out false, the outputs, elapsed (a 3 s poll between)",
    w.status === "done" && w.timed_out === false && w.outputs.video === `${S}/v.mp4` && ticks === 2 && count("sleep:3000") === 1 && w.elapsed_seconds === 3, { w, log });
  reset();
  seedRun("running");
  const t = sc(await h.call("wait_for_run", { full: true, id: RUN, timeout_seconds: 10 }));
  check("E wait_for_run timeout: timed_out true, the live hint, no longer than asked", t.status === "running" && t.timed_out === true && /wait_for_run again/.test(t.hint) &&
    t.elapsed_seconds <= 10 && ticks >= 2, { t, ticks });
  reset();
  seedRun("paused", { stop_after: "read" });
  const p = sc(await h.call("wait_for_run", { full: true, id: RUN }));
  check("E wait_for_run on a paused run: answered at once (no nudge, no sleep), timed_out false, the continue words", p.status === "paused" && p.timed_out === false &&
    !has("tick:") && !has("sleep:") && p.hint === T.WORKFLOW_WORDS.paused("read"), p);
  await h.close();
}
{
  // a run whose next step is PAID: wait_for_run's first advance gets the whole window (≥ paidStartMinLeftMs), so the fake
  // runner starts the paid step there; later passes get short budgets (run_workflow's 40 s could not start it)
  const seedPaidNext = () => {
    const run = runRow({ id: RUN, status: "running", cost: { estimatedUsd: 0.37, llmUsd: 0.01, paidUsd: 0 } });
    st.runs.set(RUN, run);
    st.steps.set(RUN, [
      stepRow(RUN, "read", "llm", { status: "done", attempt: 1, usd: 0.01, outputs: { text: "she waves" } }),
      stepRow(RUN, "gen", "core.wan"),
    ]);
  };
  const budgets: number[] = [];
  const paidRunner = (n: number, opts: { budgetMs: number }) => {
    budgets.push(opts.budgetMs);
    const gen = st.steps.get(RUN)!.find((x) => x.key === "gen")!;
    // the runner's rule: a paid node starts only with at least paidStartMinLeftMs of budget
    if (gen.status === "pending" && opts.budgetMs >= T.WORKFLOW_LIMITS.paidStartMinLeftMs) {
      log.push("paid-start");
      Object.assign(gen, { status: "running", attempt: 1, generation_id: "a0000000-0000-4000-8000-0000000000aa", started_at: iso() });
    }
    if (n === 3 && gen.status === "running") {
      Object.assign(gen, { status: "done", outputs: { video: `${S}/paid.mp4` }, finished_at: iso() });
      const r = st.runs.get(RUN)!;
      Object.assign(r, { status: "done", outputs: { video: `${S}/paid.mp4` }, finished_at: iso() });
    }
  };
  reset();
  seedPaidNext();
  onTick = paidRunner;
  const h = await harness();
  const w = sc(await h.call("wait_for_run", { full: true, id: RUN }));
  check("E wait_for_run starts a waiting PAID step: the first advance gets the whole window (default 50 s − 2 s = 48 000 ≥ 45 000), the paid step starts in it",
    budgets[0] === 48_000 && budgets[0] >= T.WORKFLOW_LIMITS.paidStartMinLeftMs && at("paid-start") === at("tick:") + 1 &&
    w.steps.find((x: Any) => x.key === "gen")?.generation_id === "a0000000-0000-4000-8000-0000000000aa", { budgets, log });
  check("E … then short advances (≤ 10 s) and 3 s re-reads until done; the outputs", budgets.length === 3 && budgets.slice(1).every((b) => b <= wf.NUDGE_MS) &&
    w.status === "done" && w.timed_out === false && w.outputs.video === `${S}/paid.mp4`, { budgets, w });
  check("E the first advance asks for this run (runId) of this user", has(`tick:${UID}:${RUN}:48000:mcp`), log);
  reset();
  seedPaidNext();
  budgets.length = 0;
  onTick = paidRunner;
  const short = sc(await h.call("wait_for_run", { full: true, id: RUN, timeout_seconds: 30 }));
  check("E with timeout_seconds 30 the first advance gets 28 000 (< 45 000): the paid step waits for the server's minute tick; timed_out",
    budgets[0] === 28_000 && !has("paid-start") && short.timed_out === true && short.steps.find((x: Any) => x.key === "gen")?.status === "pending", { budgets, short });
  reset();
  seedPaidNext();
  budgets.length = 0;
  onTick = paidRunner;
  const h2 = await harness({ deadlineMs: NOW0 + 30_000 });
  await h2.call("wait_for_run", { full: true, id: RUN, timeout_seconds: 50 });
  check("E the first advance never runs past the request's deadline (deadline − 5 s)", budgets[0] === 25_000, budgets);
  await h2.close();
  await h.close();
}
{
  reset();
  st.runs.set("r-a", runRow({ id: "r-a", created_at: "2026-10-07T10:00:00Z", status: "done", params: { note: "first" } }));
  st.runs.set("r-b", runRow({ id: "r-b", created_at: "2026-10-07T11:00:00Z", status: "running", items: [{}, {}] }));
  st.runs.set("r-c", runRow({ id: "r-c", created_at: "2026-10-07T11:00:01Z", parent_run_id: "r-b", item_index: 0 }));
  const h = await harness();
  const l = sc(await h.call("list_runs", {}));
  check("E list_runs: newest first, a batch once (parentsOnly), the summary", same(l.runs.map((r: Any) => r.id), ["r-b", "r-a"]) && l.runs[0].items === 2 && l.runs[1].note === "first" &&
    has('listRuns:{"limit":20,"parentsOnly":true}'), { l, log });
  const ls = sc(await h.call("list_runs", { status: "done", limit: 5 }));
  check("E list_runs {status, limit} handed to the store", same(ls.runs.map((r: Any) => r.id), ["r-a"]) && has('listRuns:{"limit":5,"status":"done","parentsOnly":true}'), log);
  await h.close();
}
{
  reset();
  seedRun("running");
  const h = await harness();
  const n = sc(await h.call("cancel_run", { full: true, id: RUN }));
  check("E cancel_run without confirm: nothing cancelled, what is in flight (1 job sent), the exact sentence to pass confirm: true with the run's id (E1)",
    n.cancelled === false && n.confirm_needed === true && n.in_flight.sent_jobs === 1 && n.in_flight.running_steps === 1 && n.in_flight.not_started_steps === 0 &&
    n.spent_usd === 0.01 && n.estimated_usd === 0.37 && n.saves_up_to_usd === 0.36 && n.note.startsWith(`Nothing was cancelled — pass confirm: true to cancel it: cancel_run {"id": "${RUN}", "confirm": true}.`) &&
    /1 job already sent finish and is billed/.test(n.note) && !has("cancelRun") && st.runs.get(RUN)!.status === "running", n);
  const y = sc(await h.call("cancel_run", { full: true, id: RUN, confirm: true }));
  check("E cancel_run {confirm: true}: cancelRun, the contract's words, the view after", has(`cancelRun:${RUN}`) && y.cancelled === true && y.sent === 1 &&
    y.line === T.WORKFLOW_WORDS.cancelled(1) && y.status === "cancelled", y);
  const again = sc(await h.call("cancel_run", { full: true, id: RUN, confirm: true }));
  check("E cancel_run on a finished run: nothing to cancel (no cancelRun)", again.cancelled === false && /Nothing to cancel: the run is cancelled/.test(again.note) && count("cancelRun") === 1, again);
  reset();
  st.runs.set(RUN, runRow({ id: RUN, status: "running", items: [{}, {}, {}] }));
  st.runs.set("k1", runRow({ id: "k1", parent_run_id: RUN, item_index: 0, status: "running" }));
  st.runs.set("k2", runRow({ id: "k2", parent_run_id: RUN, item_index: 1, status: "queued" }));
  st.runs.set("k3", runRow({ id: "k3", parent_run_id: RUN, item_index: 2, status: "done" }));
  const b = sc(await h.call("cancel_run", { full: true, id: RUN }));
  check("E cancel_run on a batch without confirm: the items running / not started", b.in_flight.running_items === 1 && b.in_flight.queued_items === 1 &&
    /1 item not started never run; 1 running stop/.test(b.note), b);
  reset();
  seedRun("running");
  const h2 = await harness({ deps: engine({ cancelRun: async () => ({ ok: false, status: 409, error: "Atlas Cloud said the run is busy" }) }) });
  const no = await h2.call("cancel_run", { full: true, id: RUN, confirm: true });
  check("E cancelRun refuses → its words, scrubbed", no.isError === true && /^Not cancelled: /.test(text(no)) && !PROVIDER.test(text(no)), text(no));
  await h2.close();
  await h.close();
}
{
  reset();
  seedRun("running");
  const h = await harness();
  const np = await h.call("continue_run", { full: true, id: RUN });
  check("E continue_run on a run that is not paused → refused, no guard", np.isError === true && /the run is running, not paused/.test(text(np)) && !has("guard:"), text(np));
  reset();
  seedRun("paused", { stop_after: "read" });
  const c = sc(await h.call("continue_run", { full: true, id: RUN }));
  check("E continue_run: slot → spend(what is left of the estimate) → continueRun → the view", at("guard:slot") < at("guard:spend:workflow run:0.36") &&
    at("guard:spend:") < at(`continueRun:${RUN}:40000:mcp`) && c.continued === true && c.status === "running" && c.next === wf.RUN_NEXT, { c, log });
  await h.close();
  reset();
  seedRun("paused", { stop_after: "read" });
  const h2 = await harness({ guard: { spend: "CAP REFUSED (golden)" } });
  const cr = await h2.call("continue_run", { full: true, id: RUN });
  check("E continue_run: the guard refuses → its words, the run stays paused", text(cr) === "CAP REFUSED (golden)" && !has("continueRun") && st.runs.get(RUN)!.status === "paused");
  await h2.close();
}

// ── F. presets ─────────────────────────────────────────────────────────────────────────────────────────────────
{
  reset();
  const h = await harness();
  const s = sc(await h.call("save_preset", { workflow: "builtin:video", name: "Elena beach", values: { character: ELENA.toUpperCase(), resolution: "720p" }, character_id: ELENA }));
  const p = calls.preset[0];
  check("F save_preset on a built-in: workflow_slug builtin:video (no id), the values as checked — only the ones given (no defaults), the character",
    p.workflowId === null && p.workflowSlug === "builtin:video" && same(p.values, { character: ELENA, resolution: "720p" }) && p.characterId === ELENA && p.name === "Elena beach" &&
    s.workflow === "builtin:video" && /run_preset/.test(s.next), { p, s });
  const sm = sc(await h.call("save_preset", { workflow: "trending-elena", name: "Mine", values: { clip: CLIP } }));
  check("F save_preset on one of the owner's (by slug): workflow_id = its id", calls.preset[1].workflowId === MINE_ID && calls.preset[1].workflowSlug === null && sm.workflow === MINE_ID, calls.preset[1]);
  const n = calls.preset.length;
  const bad = await h.call("save_preset", { workflow: "builtin:video", name: "x", values: { color: "red" } });
  const foreign = await h.call("save_preset", { workflow: "builtin:video", name: "x", values: {}, character_id: THEIRS });
  const unk = await h.call("save_preset", { workflow: "builtin:nothing", name: "x", values: {} });
  check("F save_preset refusals: an unknown key (its path), a foreign character, an unknown workflow — nothing saved", /^Not saved — fix these:\n- values\.color/.test(text(bad)) &&
    /no character with that id/.test(text(foreign)) && text(unk) === T.WORKFLOW_WORDS.noSuchWorkflow("builtin:nothing") && calls.preset.length === n, [text(bad), text(foreign), text(unk)]);
  const all = sc(await h.call("list_presets", {}));
  const vid = sc(await h.call("list_presets", { workflow: "builtin:video" }));
  const mine = sc(await h.call("list_presets", { workflow: MINE_ID }));
  check("F list_presets: all; narrowed to a built-in; to one of the owner's", all.count === 2 && vid.count === 1 && vid.presets[0].name === "Elena beach" && mine.count === 1 &&
    mine.presets[0].workflow === MINE_ID && has('listPresets:{"workflowSlug":"builtin:video"}') && has(`listPresets:{"workflowId":"${MINE_ID}"}`), { all, vid, mine, log });
  reset();
  const preset: WorkflowPresetRow = { id: "b0000000-0000-4000-8000-000000000002", user_id: UID, workflow_id: null, workflow_slug: "builtin:video", name: "Elena",
    values: { character: ELENA, notes: "slow pan" }, character_id: ELENA, created_at: "c", updated_at: "u" };
  st.presets.set(preset.id, preset);
  const dry = sc(await h.call("run_preset", { full: true, id: preset.id, overrides: { clip: CLIP }, dry_run: true }));
  check("F run_preset dry_run: the preset's values + the overrides, nothing written", dry.dry_run === true && same(dry.inputs, { clip: CLIP, character: ELENA, notes: "slow pan", resolution: "480p" }) &&
    dry.preset_id === preset.id && nothingCreated(), dry);
  const r = sc(await h.call("run_preset", { full: true, id: preset.id, overrides: { clip: CLIP }, note: "batch day" }));
  check("F run_preset: run_workflow's order with the preset (the guard, createRun with presetId, the note)", r.status === "running" && has("guard:spend:workflow run:0.37") &&
    calls.create[0].presetId === preset.id && calls.create[0].params.note === "batch day" && calls.create[0].characterId === ELENA, r);
  const items = sc(await h.call("run_preset", { full: true, id: preset.id, items: [{ clip: CLIP }, { clip: CLIP2 }], allow_repeat: true }));
  check("F run_preset items: a batch over the preset's values", calls.create[1]?.items?.length === 2 && calls.create[1].items[1].clip === CLIP2 && calls.create[1].items[1].notes === "slow pan" &&
    items.children === 2, calls.create[1]);
  const none = await h.call("run_preset", { full: true, id: "b0000000-0000-4000-8000-00000000000f" });
  check("F run_preset unknown → words naming list_presets", none.isError === true && /list_presets/.test(text(none)));
  await h.close();
}

// ── AD. the adaptive kinds (slice AD, 2026-10-08) ─────────────────────────────────────────────────────────────
{
  reset();
  const h = await harness();
  const base = sc(await h.call("list_workflows", { nodes: true }));
  const bl = base.nodes.find((n: Any) => n.kind === "llm");
  const bg = base.nodes.find((n: Any) => n.kind === "gpu");
  check("AD list_workflows {nodes: true}: the adaptive kinds flagged with the sentence (model=<id> / worker=<id>), their fields the base; the others not",
    bl.adaptive === true && /model: "<id>"/.test(bl.ports) && bg.adaptive === true && /worker: "<id>"/.test(bg.ports) &&
    !("adaptive" in base.nodes.find((n: Any) => n.kind === "template")) && same(bl.fields.map((f: Any) => f.name), ["prompt", "model"]) &&
    /model \/ worker/.test(base.note) && !PROVIDER.test(JSON.stringify(base)), { bl, note: base.note });
  const see = sc(await h.call("list_workflows", { nodes: true, model: "see" }));
  const sl = see.nodes;
  check("AD list_workflows {nodes, model: \"see\"}: only the kinds the model shapes (llm), its exact ports: the model, inputs (label, kind, accept, options, default; the hidden left out), outputs",
    same(sl.map((n: Any) => n.kind), ["llm"]) && same(sl[0].model, { id: "see", name: "See 1", vendor: "Acme" }) &&
    same(sl[0].inputs.map((f: Any) => f.name), ["model", "prompt", "images", "audio"]) && sl[0].inputs[2].kind === "uploads" && sl[0].inputs[2].accept === "image" &&
    sl[0].inputs[2].label === "Pictures" && sl[0].inputs[2].maxItems === 10 && sl[0].inputs[0].default === "google/gemini-3.8-flash" && sl[0].inputs[0].options[0].label === "See 1" &&
    sl[0].inputs[1].required === true && same(sl[0].outputs.map((o: Any) => o.key), ["text"]) && /exact ports for model see/.test(see.note), sl);
  check("AD … a default that links the provider dropped, every word scrubbed", !("default" in sl[0].inputs[3]) && !PROVIDER.test(JSON.stringify(see)), JSON.stringify(see).match(/.{30}(atlas|openrouter|runpod).{30}/i)?.[0]);
  const blind = sc(await h.call("list_workflows", { nodes: true, model: "blind" }));
  check("AD model \"blind\": no images / audio port — the model does not read them", same(blind.nodes[0].inputs.map((f: Any) => f.name), ["model", "prompt"]), blind.nodes[0]);
  const both = sc(await h.call("list_workflows", { nodes: true, model: "nope", worker: "qwen21-bfs" }));
  check("AD model \"nope\" + worker: the gpu's exact ports first, the llm's problem last (scrubbed), model null",
    same(both.nodes.map((n: Any) => n.kind), ["gpu", "llm"]) && same(both.nodes[0].inputs.map((f: Any) => f.name), ["worker", "canvas"]) &&
    both.nodes[1].model === null && /^No LLM "nope"/.test(both.nodes[1].problems[0]) && !PROVIDER.test(JSON.stringify(both)), both.nodes);
  const nn = sc(await h.call("list_workflows", { model: "see" }));
  check("AD a model without nodes: true lists no nodes", !("nodes" in nn));
  VALIDATE_OPTS.length = 0;
  const v = sc(await h.call("validate_workflow", { definition: LLM_ONLY }));
  const r = sc(await h.call("run_workflow", { full: true, definition: LLM_ONLY, inputs: { topic: "x" }, dry_run: true }));
  check("AD validate_workflow and run_workflow validate with resolveShapes: true (the exact ports), the user handed on",
    v.valid === true && r.dry_run === true && VALIDATE_OPTS.length === 2 && VALIDATE_OPTS.every((o) => o?.resolveShapes === true && o?.userId === UID), VALIDATE_OPTS);
  const noted = sc(await h.call("validate_workflow", { definition: { ...LLM_ONLY, name: "Noted" } }));
  check("AD validate_workflow hands the validator's notes on (path + words, scrubbed)", noted.valid === true && noted.notes?.length === 1 &&
    noted.notes[0].path === "steps[0].with.model" && /reference/.test(noted.notes[0].message) && !PROVIDER.test(JSON.stringify(noted)), noted);
  check("AD no notes when there are none", !("notes" in v), v);
  await h.close();
}

// ── R. RAW (S5, 2026-10-07 — docs/WORKFLOWS_RAW.md: "one call is one node"; the system library) ─────────────────
{
  // the listing: the REAL script and llm nodes
  const sn = wf.nodeView(REAL_REG.script) as Any;
  const desc = String(sn.description);
  check("R the script node in the listing: its fields code + ports, open (any port), adaptive with the ports sentence",
    sn.kind === "script" && sn.paid === false && same(sn.fields.map((f: Any) => f.name).filter((n: string) => n !== "*"), ["code", "ports"]) &&
    sn.adaptive === true && sn.ports === "Its ports are the ones its `ports` field declares — validate the step for its exact ports.", sn);
  check("R …its rules in one sentence: one synchronous function (inputs) => outputs, no async / network / clock / timers, 5 s, the declared ports",
    desc.includes(wf.SCRIPT_RULES) && /ONE synchronous JavaScript function, \(inputs\) => \{ … return \{ … \} \}/.test(desc) && /no async \/ await \/ promises/.test(desc) &&
    /no network/.test(desc) && /no clock/.test(desc) && /no timers/.test(desc) && /at most 5 s/.test(desc) && /16 MiB/.test(desc) && /Script: <message> \(line N\)/.test(desc) &&
    /its ports are exactly the ones `ports` declares/.test(desc) && !PROVIDER.test(desc), desc);
  const named = (SCRIPT_GLOBALS as readonly string[]).filter((g) => new RegExp(`\\b${g}\\b`).test(wf.SCRIPT_RULES));
  check("R …the globals it names = the sandbox's SCRIPT_GLOBALS (all 20, no other)", named.length === SCRIPT_GLOBALS.length &&
    !/\b(Date|Promise|fetch|setTimeout|globalThis|Intl|Reflect|Proxy)\b,/.test(wf.SCRIPT_RULES), { named: named.length, of: SCRIPT_GLOBALS.length });
  const ln = wf.nodeView(REAL_REG.llm) as Any;
  check("R the llm node in the listing names request / response (what went in / what came out, stored on the step) and says wire usd, not response.usage.cost",
    /outputs\.request/.test(ln.description) && /outputs\.response/.test(ln.description) && /stored on the step/.test(ln.description) &&
    /never response\.usage\.cost/.test(ln.description) && ln.outputs.some((o: Any) => o.key === "request") && ln.outputs.some((o: Any) => o.key === "response") &&
    /model=<id>|model: "<id>"/.test(ln.ports) && !PROVIDER.test(JSON.stringify(ln)), ln.description);
  const tn = wf.nodeView(REAL_REG.template) as Any;
  check("R the other kinds get no rules sentence (template: its own description only)", !tn.description?.includes("Rules:") && !tn.description?.includes("RAW: the fields"), tn.description);

  // get_workflow on the REAL system workflows (the Video's version 5 — EX2: the who step's extrasAsProps; was 4)
  reset();
  const h = await harness({ deps: engine({ builtins: () => REAL.BUILTINS, registry: () => REAL_REG }) });
  const g = sc(await h.call("get_workflow", { id: "builtin:video" }));
  const vdef = REAL.BUILTINS.video;
  const vstep = (k: string) => vdef.steps.find((s) => s.key === k)!;
  check("R get_workflow builtin:video: the definition WHOLE, exactly as the system one (version 5; every text and script in full — nothing cut or scrubbed)",
    same(g.definition, vdef) && g.version === 5 && g.system === true && g.read_only === true &&
    g.definition.steps.find((s: Any) => s.key === "prompt").with.code === vstep("prompt").with.code && String(vstep("prompt").with.code).length > 20_000 &&
    g.definition.steps.find((s: Any) => s.key === "analysis").with.system === vstep("analysis").with.system, { version: g.version, keys: Object.keys(g) });
  const calls0 = g.calls as Any[];
  check("R …calls: the one llm step — Who is who on Gemini 3.8 Flash, the system text in full, the parts wired, the format's name, 0.2, reasoning, the gating",
    same(calls0.map((c) => c.key), ["analysis"]) && calls0[0].title === "Who is who" && calls0[0].kind === "llm" && calls0[0].model === "google/gemini-3.8-flash" &&
    calls0[0].model_name === "Gemini 3.8 Flash" && calls0[0].system === vstep("analysis").with.system && String(calls0[0].system).length > 1000 &&
    calls0[0].parts === "<from step whoMessage>" && !("user" in calls0[0]) && same(calls0[0].response_format, { name: "wan_replace_analysis" }) &&
    calls0[0].temperature === 0.2 && calls0[0].reasoning === true && calls0[0].when === "$inputs.analyze" && calls0.length === 1, calls0);
  const scr = g.scripts as Any[];
  check("R …scripts: the five script steps with their ports by key and their length (the code itself in definition)",
    same(scr.map((x) => x.key), ["whoMessage", "checkWho", "merge", "prompt", "settings"]) &&
    same(scr.find((x) => x.key === "prompt").inputs, ["job", "override"]) &&
    same(scr.find((x) => x.key === "prompt").outputs, ["prompt", "promptWire", "composedPrompt", "edited", "uploads", "refers"]) &&
    scr.find((x) => x.key === "prompt").lines === String(vstep("prompt").with.code).split("\n").length && scr.every((x) => x.lines > 5 && !("code" in x)) &&
    scr[0].title === "Build the who-message" && scr[0].when === "$inputs.analyze", scr);
  check("R …steps name an llm step by its title + model; line names the one Gemini call and counts the free steps",
    g.steps.find((s: Any) => s.key === "analysis").name === "Who is who · Gemini 3.8 Flash" && !g.steps.some((s: Any) => s.key === "bodies") &&
    g.line === "Who is who · Gemini 3.8 Flash → Wan 3.0 Prime + 7 free steps" && g.note.startsWith(T.WORKFLOW_WORDS.builtinReadOnly) && /save_workflow \{id: "builtin:video"/.test(g.note), { line: g.line, note: g.note });
  const gi = sc(await h.call("get_workflow", { id: "builtin:image" }));
  const gc = sc(await h.call("get_workflow", { id: "builtin:carousel" }));
  const gu = sc(await h.call("get_workflow", { id: "builtin:upscale" }));
  check("R the other three: Image's writer (its system from the message script — AR1: the sheet for the pictures that go —, seed 0, 8192, gated by the message), Carousel's reader (no system, its response format wired), Upscale no call",
    gi.line === "Write the prompt · Gemini 3.8 Flash → Qwen 2.1 + 3 free steps" && gi.calls.length === 1 && gi.calls[0].system === "<from step message>" &&
    REAL.BUILTINS.image.steps.find((s) => s.key === "write")!.with.system === "$steps.message.outputs.system" &&
    gi.calls[0].seed === 0 && gi.calls[0].max_tokens === 8192 && gi.calls[0].when === "$steps.message.outputs.needWriter" && same(gi.scripts.map((x: Any) => x.key), ["message", "final"]) &&
    gc.line === "Read the photo · Gemini 3.8 Flash → Nano Banana 2 × n + 3 free steps" && gc.calls[0].system === null && gc.calls[0].response_format === "<from step reading>" &&
    gc.calls[0].parts === "<from step reading>" && same(gc.scripts.map((x: Any) => x.key), ["reading", "plan"]) &&
    gu.line === "BytePlus Video Upscaler + 1 free step" && gu.calls.length === 0 && gu.scripts.length === 0, [gi.line, gc.line, gu.line, gc.calls[0]]);
  const lr = sc(await h.call("list_workflows"));
  // SD1 (2026-10-15): five — + Video · Seedance 2.5 (its nine Gemini calls on one line, then Seedance)
  // AR2 (2026-10-24): six — + Image · Edit (the writer → the chosen edit model)
  check("R list_workflows on the real ones: six system workflows, each with its line", lr.builtins.length === 6 &&
    lr.builtins[0].line === "Who is who · Gemini 3.8 Flash → Wan 3.0 Prime + 7 free steps" && /^6 system workflows and 1 of the owner's/.test(lr.note) &&
    lr.builtins[4].name === "Video · Seedance 2.5" && /Seedance 2\.5/.test(lr.builtins[4].line) &&
    lr.builtins[5].name === "Image · Edit" && /^Write the prompt · Gemini 3\.8 Flash → Image edit/.test(lr.builtins[5].line), [lr.note, lr.builtins[4]?.line, lr.builtins[5]?.line]);
  check("R pure: wiredOrValue / callsLine / capStrings", wf.wiredOrValue("$inputs.notes") === "<from input notes>" && wf.wiredOrValue("$item.url") === "<the map's item>" &&
    wf.wiredOrValue({ $literal: "$steps.x" }) === "$steps.x" && wf.wiredOrValue("plain") === "plain" && wf.wiredOrValue(0.2) === 0.2 &&
    wf.callsLine({ name: "x", version: 1, inputs: [], outputs: [], steps: [
      { key: "a", kind: "llm", with: { model: "google/gemini-3.8-flash" } }, { key: "t", kind: "template", with: {} },
      { key: "b", kind: "llm", title: "Second", with: {} }, { key: "c", kind: "llm", title: "Third", with: { model: "$inputs.m" } },
    ] }, REAL_REG) === "Gemini 3.8 Flash × 2 → Third · $inputs.m + 1 free step" &&
    same(wf.capStrings({ a: "x".repeat(25), b: ["y"] }, { n: 0 }, 20), { a: `${"x".repeat(20)}… (+5 chars)`, b: ["y"] }));
  await h.close();

  // get_run / wait_for_run: an llm step's request / response, a script step's inputs
  reset();
  const h2 = await harness();
  const RUN = "d0000000-0000-4000-8000-0000000000a1";
  const request = {
    model: "google/gemini-3.8-flash",
    messages: [
      { role: "system", content: "You describe clips." },
      { role: "user", content: [{ type: "text", text: "Who is in the clip?" }, { type: "video_url", file: CLIP, bytes: 17204, mime: "video/mp4", seconds: 2 }] },
    ],
    temperature: 0.2,
    response_format: { type: "json_schema", json_schema: { name: "who", strict: true, schema: { type: "object" } } },
  };
  const long = "z".repeat(25_000);
  const response = { content: long, finish_reason: "stop", model: "google/gemini-3.8-flash", usage: { prompt_tokens: 1210, completion_tokens: 14, cost: 0.0042 } };
  const def: WorkflowDefinition = {
    name: "Raw", version: 1, inputs: [],
    steps: [
      { key: "who", kind: "llm", title: "Who is who", with: { model: "google/gemini-3.8-flash", user: "Who is in the clip?" } },
      { key: "check", kind: "script", title: "Check the answer", with: { code: "(i) => ({ ok: !!i.answer })", ports: { inputs: [{ key: "answer", type: "json" }], outputs: [{ key: "ok", type: "boolean" }] }, answer: "$steps.who.outputs.json" } },
      { key: "later", kind: "script", with: { code: "(i) => ({})", ports: { inputs: [], outputs: [] } } },
    ],
    outputs: [],
  };
  st.runs.set(RUN, runRow({ id: RUN, workflow_slug: null, definition: def, status: "done" }));
  st.steps.set(RUN, [
    stepRow(RUN, "who", "llm", { status: "done", attempt: 1, usd: 0.0042, inputs: { model: "google/gemini-3.8-flash", user: "Who is in the clip?" },
      outputs: { text: long, json: { who: "a woman" }, usd: 0.0042, model: "google/gemini-3.8-flash", tokens: { in: 1210, out: 14 }, request, response } }),
    stepRow(RUN, "check", "script", { status: "done", attempt: 1, inputs: { code: "(i) => ({ ok: !!i.answer })", ports: { inputs: [], outputs: [] }, answer: { who: "a woman" } }, outputs: { ok: true } }),
    stepRow(RUN, "later", "script", { status: "pending" }),
  ]);
  const gr = sc(await h2.call("get_run", { full: true, id: RUN }));
  const who = gr.steps.find((s: Any) => s.key === "who");
  const chk = gr.steps.find((s: Any) => s.key === "check");
  const later = gr.steps.find((s: Any) => s.key === "later");
  check("R get_run: an llm step carries request (the call as stored — the file as {file, bytes, mime, seconds}) and response, lifted out of its outputs",
    same(who.request, request) && who.response.finish_reason === "stop" && who.response.usage.cost === 0.0042 &&
    same(Object.keys(who.outputs).sort(), ["json", "model", "text", "tokens", "usd"]) && !("inputs" in who) && !JSON.stringify(who.request).includes("data:"), who);
  check("R …a string over 20 000 characters is cut with \"… (+N chars)\" (the answer's content and the text) and the step says so",
    who.response.content === `${"z".repeat(20_000)}… (+5000 chars)` && who.outputs.text === who.response.content && /^2 strings over 20 000 characters shortened here/.test(who.cut), who.cut);
  check("R …a script step carries its inputs (the row's, less code / ports) beside its outputs; a pending one inputs null; neither request nor response",
    same(chk.inputs, { answer: { who: "a woman" } }) && same(chk.outputs, { ok: true }) && !("request" in chk) && !("cut" in chk) &&
    later.inputs === null && later.outputs === null, [chk, later]);
  const wr = sc(await h2.call("wait_for_run", { full: true, id: RUN, timeout_seconds: 5 }));
  check("R wait_for_run answers the same steps (request / response / inputs)", same(wr.steps.find((s: Any) => s.key === "who").request, request) &&
    same(wr.steps.find((s: Any) => s.key === "check").inputs, { answer: { who: "a woman" } }) && wr.timed_out === false, wr.steps);
  const lruns = sc(await h2.call("list_runs", {}));
  check("R list_runs stays a summary (no steps — get_run has them)", lruns.count === 1 && !("steps" in lruns.runs[0]), lruns.runs[0]);
  await h2.close();

  // the system library
  reset();
  const h3 = await harness();
  const d0 = sc(await h3.call("delete_workflow", { id: "builtin:video" }));
  check("R delete_workflow on a system workflow without confirm: nothing hidden, the answer says what would happen",
    d0.hidden === false && d0.confirm_needed === true && d0.ref === "builtin:video" && /^Nothing was hidden\. delete_workflow \{id: "builtin:video", confirm: true\} hides Video/.test(d0.note) &&
    /nothing is deleted/.test(d0.note) && !calls.hide.length && !st.hidden.size, d0);
  const d1 = sc(await h3.call("delete_workflow", { id: "builtin:video", confirm: true }));
  check("R …with confirm: hideSystemWorkflow(slug, the system definition, the clock) → {ref, hidden: true, note}",
    d1.hidden === true && d1.ref === "builtin:video" && d1.name === "Video" && /restore_workflow/.test(d1.note) && /nothing is deleted/.test(d1.note) &&
    calls.hide.length === 1 && calls.hide[0].slug === "video" && same(calls.hide[0].def, VIDEO_DEF) && calls.hide[0].now === NOW0 && st.hidden.has("video"), { d1, hide: calls.hide });
  const l1 = sc(await h3.call("list_workflows"));
  const l2 = sc(await h3.call("list_workflows", { include_hidden: true }));
  check("R list_workflows leaves a hidden one out and counts it; include_hidden lists it marked hidden: true",
    same(l1.builtins.map((b: Any) => b.ref), ["builtin:upscale"]) && l1.hidden === 1 && /^1 system workflow \(\+ 1 hidden — include_hidden: true lists it/.test(l1.note) &&
    same(l2.builtins.map((b: Any) => b.ref), ["builtin:video", "builtin:upscale"]) && l2.builtins[0].hidden === true && !("hidden" in l2.builtins[1]) &&
    /^2 system workflows \(1 hidden\) and 1 of the owner's\./.test(l2.note), [l1.note, l2.note]);
  const gh = sc(await h3.call("get_workflow", { id: "builtin:video" }));
  check("R get_workflow on a hidden one: still answers (it still runs), hidden: true, the note says so", gh.hidden === true && /The owner hid it/.test(gh.note), gh.note);
  const d2 = sc(await h3.call("delete_workflow", { id: MINE_ID }));
  check("R delete_workflow on one of the owner's without confirm: nothing archived, the words", d2.archived === false && d2.confirm_needed === true &&
    /^Nothing was deleted\./.test(d2.note) && /runs stay/.test(d2.note) && !has(`archive:${MINE_ID}`) && st.workflows.get(MINE_ID)!.archived_at === null, d2);
  const d3 = sc(await h3.call("delete_workflow", { id: MINE_ID, confirm: true }));
  const l3 = sc(await h3.call("list_workflows"));
  check("R …with confirm: archiveWorkflow → {id, archived: true}; it leaves the list", d3.archived === true && d3.id === MINE_ID && has(`archive:${MINE_ID}`) &&
    l3.workflows.length === 0, { d3, l3: l3.workflows });
  const d4 = await h3.call("delete_workflow", { id: MINE_ID, confirm: true });
  const d5 = await h3.call("delete_workflow", { id: "builtin:nope", confirm: true });
  const d6 = await h3.call("delete_workflow", { id: "e0000000-0000-4000-8000-000000000003", confirm: true });
  check("R delete_workflow refusals: archived already / an unknown system ref / another account's → the contract's words, nothing written",
    d4.isError === true && text(d4) === T.WORKFLOW_WORDS.noSuchWorkflow(MINE_ID) && d5.isError === true && text(d5) === T.WORKFLOW_WORDS.noSuchWorkflow("builtin:nope") &&
    d6.isError === true && calls.hide.length === 1 && count("archive:") === 1, [text(d4), text(d5), text(d6)]);
  const r1 = sc(await h3.call("restore_workflow", { ref: "builtin:video" }));
  const r2 = sc(await h3.call("restore_workflow", { ref: "builtin:video" }));
  const r3 = await h3.call("restore_workflow", { ref: MINE_ID });
  const r4 = await h3.call("restore_workflow", { ref: "builtin:nope" });
  check("R restore_workflow: hidden → restored true (it lists again), again → false; not a system ref / unknown → words",
    r1.restored === true && r1.ref === "builtin:video" && r1.name === "Video" && !st.hidden.has("video") && r2.restored === false && /not hidden/.test(r2.note) &&
    r3.isError === true && /^Only a system workflow \(builtin:<slug>\) is restored/.test(text(r3)) && r4.isError === true && text(r4) === T.WORKFLOW_WORDS.noSuchWorkflow("builtin:nope") &&
    same(sc(await h3.call("list_workflows")).builtins.map((b: Any) => b.ref), ["builtin:video", "builtin:upscale"]), [r1, r2, text(r3), text(r4)]);
  check("R the system library touches no run, no guard, no network", nothingCreated(), log.filter((x) => /createRun|guard:|advance/.test(x)));
  await h3.close();
}

// ── G. the guard's second sum (the real createGuard on a fake DB) ──────────────────────────────────────────────
type Row = Obj;
function pick(row: Row, expr: string): unknown {
  const m = /^(\w+)((?:->>?\w+)*)$/.exec(expr.trim());
  if (!m) return row[expr.trim()];
  let v: unknown = row[m[1]];
  const steps = [...m[2].matchAll(/->(>?)(\w+)/g)];
  steps.forEach((s, i) => {
    v = isObj(v) ? v[s[2]] : undefined;
    if (i === steps.length - 1 && s[1] === ">" && v !== undefined && v !== null) v = typeof v === "object" ? JSON.stringify(v) : String(v);
  });
  return v === undefined ? null : v;
}
function project(row: Row, cols: string | undefined): Row {
  if (!cols || cols.trim() === "*") return row;
  const out: Row = {};
  for (const part of cols.split(",").map((s) => s.trim()).filter(Boolean)) {
    const m = /^(?:(\w+):)?(.+)$/.exec(part)!;
    out[m[1] ?? m[2].replace(/->.*/, "")] = pick(row, m[2]);
  }
  return out;
}
type Q = { table: string; cols?: string; head: boolean; filters: string[]; range?: [number, number] };
class GuardDb {
  tables: Record<string, Row[]> = { generations: [], workflow_steps: [] };
  queries: Q[] = [];
  failTable: string | null = null;
  from(table: string) { return new GuardQuery(this, table); }
}
class GuardQuery implements PromiseLike<{ data: unknown; error: unknown; count: number | null }> {
  private q: Q;
  private preds: ((r: Row) => boolean)[] = [];
  constructor(private db: GuardDb, table: string) { this.q = { table, head: false, filters: [] }; }
  select(cols: string, o?: { count?: string; head?: boolean }) { this.q.cols = cols; this.q.head = o?.head === true; return this; }
  eq(c: string, v: unknown) { this.q.filters.push(`eq ${c} ${String(v)}`); this.preds.push((r) => pick(r, c) === v); return this; }
  gte(c: string, v: unknown) { this.q.filters.push(`gte ${c} ${String(v)}`); this.preds.push((r) => String(pick(r, c)) >= String(v)); return this; }
  gt(c: string, v: number) { this.q.filters.push(`gt ${c} ${v}`); this.preds.push((r) => Number(pick(r, c)) > v); return this; }
  is(c: string, v: null) { this.q.filters.push(`is ${c} null`); this.preds.push((r) => (pick(r, c) ?? null) === v); return this; }
  not(c: string, op: string, v: null) { this.q.filters.push(`not ${c} ${op} null`); this.preds.push((r) => (pick(r, c) ?? null) !== v); return this; }
  in(c: string, vs: unknown[]) { this.q.filters.push(`in ${c}`); this.preds.push((r) => vs.includes(pick(r, c))); return this; }
  order() { return this; }
  range(a: number, b: number) { this.q.range = [a, b]; return this; }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown; count: number | null }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return Promise.resolve(this.run()).then(ok, no);
  }
  private run(): { data: unknown; error: unknown; count: number | null } {
    this.db.queries.push(this.q);
    if (this.db.failTable === this.q.table) return { data: null, error: { message: `relation "${this.q.table}" does not exist` }, count: null };
    const rows = (this.db.tables[this.q.table] ?? []).filter((r) => this.preds.every((p) => p(r)));
    if (this.q.head) return { data: null, error: null, count: rows.length };
    const [a, b] = this.q.range ?? [0, rows.length - 1];
    return { data: rows.slice(a, b + 1).map((r) => project(r, this.q.cols)), error: null, count: null };
  }
}
{
  const NOW = new Date("2026-10-07T15:00:00.000Z");
  const DAY = "2026-10-07T00:00:00.000Z";
  const TOK = "tok-golden";
  const tok = (o: Obj = {}) => ({ userId: UID, tokenId: TOK, tokenName: "golden", capUsd: 0.35, maxInFlight: null, paused: false, ...o }) as Any;
  const gen = (usd: number, token = TOK, created = "2026-10-07T09:00:00Z") =>
    ({ id: `g-${usd}-${token}`, user_id: UID, status: "completed", mode: "video", created_at: created, params: { wan: true, atlasUsd: usd, analysisUsd: 0.01, via: { token } } });
  const step = (usd: number, over: Row = {}) => ({ id: `s-${Math.random()}`, user_id: UID, via_token: TOK, generation_id: null, usd, created_at: "2026-10-07T10:00:00Z", ...over });
  const mk = (steps: Row[]) => {
    const db = new GuardDb();
    db.tables.generations.push(gen(0.3), gen(0.5, "tok-other"));
    db.tables.workflow_steps.push(...steps);
    return db;
  };
  const STEPS = [
    step(0.02), // counts
    step(0.05, { generation_id: "a0000000-0000-4000-8000-000000000001" }), // a paid step's row carries its money → not here
    step(0.04, { via_token: "tok-other" }), // another token's
    step(0.03, { created_at: "2026-10-06T23:59:59Z" }), // yesterday
    step(0.06, { user_id: OTHER }), // another user's
    step(0, { id: "s-zero" }), // a template step: 0
  ];
  const db = mk(STEPS);
  const g = guardLib.createGuard(db as Any, tok(), () => NOW);
  const b = await g.budget();
  check("G spent today = the generations rows (0.31) + this token's LLM-only workflow steps of today (0.02) — not a linked step's, another token's, yesterday's, another user's",
    Math.abs(b.spentTodayUsd - 0.33) < 1e-9, b);
  const hq = db.queries.find((q) => q.table === "workflow_steps" && q.head)!;
  check("G the steps query: a head count first — user, created_at ≥ 00:00 UTC, generation_id null, usd > 0, via_token = the token",
    !!hq && same([...hq.filters].sort(), [`eq user_id ${UID}`, `eq via_token ${TOK}`, `gt usd 0`, `gte created_at ${DAY}`, "is generation_id null"].sort()), hq);
  const dq = db.queries.find((q) => q.table === "workflow_steps" && !q.head)!;
  check("G then the rows (usd + the token), paged, the same filters", dq.cols === guardLib.WORKFLOW_SPEND_SELECT && same(dq.range, [0, 999]) && same([...dq.filters].sort(), [...hq.filters].sort()), dq);
  const gq = db.queries.findIndex((q) => q.table === "generations");
  check("G the generations read comes first (unchanged)", gq === 0 && db.queries[0].cols === guardLib.SPEND_SELECT, db.queries.map((q) => q.table));
  const over = await g.assertCanSpend(0.03, "workflow run").then(() => null, (e: unknown) => e);
  const without = await guardLib.createGuard(mk([]) as Any, tok(), () => NOW).assertCanSpend(0.03, "workflow run").then(() => null, (e: unknown) => e);
  check("G the step's 0.02 counts toward today's cap: 0.33 + 0.03 > 0.35 refused; without it 0.31 + 0.03 passes",
    over instanceof McpRefusal && /\$0\.330 is spent or committed/.test((over as Error).message) && /workflow run/.test((over as Error).message) && without === null, String(over));
  const linked = await guardLib.createGuard(mk([step(0.05, { generation_id: "a0000000-0000-4000-8000-000000000001" })]) as Any, tok(), () => NOW).budget();
  check("G a step with generation_id set does not count (its generations row carries the money)", Math.abs(linked.spentTodayUsd - 0.31) < 1e-9, linked);
  const quiet = mk([step(0, { id: "s-zero" })]);
  const bq = await guardLib.createGuard(quiet as Any, tok(), () => NOW).budget();
  check("G no step spent anything today → only the head count (no rows read)", Math.abs(bq.spentTodayUsd - 0.31) < 1e-9 &&
    quiet.queries.filter((q) => q.table === "workflow_steps").length === 1 && quiet.queries.find((q) => q.table === "workflow_steps")!.head, quiet.queries);
  const by = await guardLib.spendTodayByToken(mk(STEPS) as Any, UID, NOW);
  check("G spendTodayByToken (the Agent page): each token's steps on its own line", Math.abs((by.get(TOK) ?? 0) - 0.33) < 1e-9 && Math.abs((by.get("tok-other") ?? 0) - 0.55) < 1e-9 && by.size === 2,
    [...by]);
  const many = mk(Array.from({ length: 1001 }, () => step(0.001)));
  const bm = await guardLib.createGuard(many as Any, tok({ capUsd: 5 }), () => NOW).budget();
  check("G paging past 1,000 step rows: every row summed", Math.abs(bm.spentTodayUsd - (0.31 + 1.001)) < 1e-6 &&
    same(many.queries.filter((q) => q.table === "workflow_steps" && !q.head).map((q) => q.range), [[0, 999], [1000, 1999]]), bm.spentTodayUsd);
  const broken = mk(STEPS);
  broken.failTable = "workflow_steps";
  const origError = console.error;
  const errs: string[] = [];
  console.error = (...a: unknown[]) => { errs.push(a.map(String).join(" ")); };
  const bb = await guardLib.createGuard(broken as Any, tok(), () => NOW).budget();
  const bb2 = await guardLib.createGuard(broken as Any, tok(), () => NOW).budget();
  console.error = origError;
  check("G the steps read fails (the table before phase-ao) → counted 0, the generations still summed; logged once", Math.abs(bb.spentTodayUsd - 0.31) < 1e-9 &&
    Math.abs(bb2.spentTodayUsd - 0.31) < 1e-9 && errs.length <= 1, { bb, errs });
  const genDown = mk(STEPS);
  genDown.failTable = "generations";
  const e = await guardLib.createGuard(genDown as Any, tok(), () => NOW).assertCanSpend(0.01, "workflow run").then(() => null, (x: unknown) => x);
  check("G the generations read fails → still refused (fail closed)", e instanceof McpRefusal && /could not be read/.test((e as Error).message), String(e));
  const row = guardLib.workflowStepSpendRow({ usd: 0.02, token: TOK });
  check("G a step's spend as a SpendRow: only analysisUsd (the app's LLM money) — rowSpendUsd / sumSpend unchanged",
    guardLib.rowSpendUsd(row) === 0.02 && guardLib.sumSpend([row, row]) === 0.04 && guardLib.rowSpendUsd(guardLib.workflowStepSpendRow({ usd: "0.015" })) === 0.015 &&
    guardLib.rowSpendUsd(guardLib.workflowStepSpendRow({})) === 0);
  const noCap = mk(STEPS);
  await guardLib.createGuard(noCap as Any, tok({ capUsd: null }), () => NOW).assertCanSpend(9, "workflow run");
  check("G no cap → no read at all (unchanged)", noCap.queries.length === 0);
}

// ── L. E1 (2026-10-12, opus5-changes/2026-10-12-hairline/e1): concurrency 8, item labels, the children map, references,
//       cancel_run's sentence ─────────────────────────────────────────────────────────────────────────────────────────
{
  reset();
  const h = await harness();
  const tools = (await h.client.listTools()).tools as Any[];
  const rw = tools.find((t) => t.name === "run_workflow");
  const conc = rw?.inputSchema?.properties?.concurrency;
  const cr = tools.find((t) => t.name === "cancel_run");
  check("L run_workflow: concurrency says its default and its max in words (default 8, at most 8 — WORKFLOW_LIMITS)",
    T.WORKFLOW_LIMITS.defaultConcurrency === 8 && T.WORKFLOW_LIMITS.maxConcurrency >= 8 && /Default 8 \(8 at a time when you leave it out\), at most 8/.test(conc?.description ?? "") && conc?.maximum === 8,
    conc);
  check("L cancel_run: confirm's description says it is required to cancel, and how",
    /^Required to cancel: pass confirm: true\./.test(cr?.inputSchema?.properties?.confirm?.description ?? "") && /Pass confirm: true to cancel/.test(cr?.description ?? ""), cr?.inputSchema?.properties?.confirm);
  check("L run_workflow: items describe the per-item label", /label/.test(rw?.inputSchema?.properties?.items?.description ?? ""));

  const r = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: { character: ELENA }, items: [{ clip: CLIP, label: "  post 123 · beach " }, { clip: CLIP2, notes: "slow" }] });
  const c = calls.create[0];
  check("L items[i].label: not an input (no refusal), taken out of the values, handed to createRun as itemMeta with the keys the item gave",
    r.isError !== true && same(c?.itemMeta, [{ label: "post 123 · beach", keys: ["clip"] }, { label: null, keys: ["clip", "notes"] }]) &&
      c.items.every((it: Obj) => !("label" in it)), { meta: c?.itemMeta, items: c?.items, text: text(r).slice(0, 300) });
  const bad = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: { character: ELENA }, items: [{ clip: CLIP, label: 42 }], allow_repeat: true });
  check("L a label that is not a short text → refused with its path, nothing created", bad.isError === true && /items\[0\]\.label: a short text/.test(text(bad)) && calls.create.length === 1, text(bad));

  // the children map: item 0 done with its video (+ its still), item 1 failed before a job
  const parent = sc(r).id as string;
  const k0 = `${parent}#0`;
  const k1 = `${parent}#1`;
  const G0 = "b0000000-0000-4000-8000-000000000001";
  const VID = `${S}/characters/${UID}/${ELENA}/videos/${G0}/output_0.mp4`;
  const REFS = { face: { assetId: "a1000000-0000-4000-8000-000000000001", url: `${S}/characters/${UID}/${ELENA}/refs/face.jpg` } };
  st.runs.get(k0)!.status = "done";
  st.runs.get(k1)!.status = "failed";
  st.runs.get(k1)!.error = 'Step "who": Elena has no face picture yet.';
  st.steps.set(k0, [stepRow(k0, "video", "model", { status: "done", attempt: 1, generation_id: G0 })]);
  st.steps.set(k1, [stepRow(k1, "who", "character", { status: "failed", attempt: 1, error: "Elena has no face picture yet." })]);
  st.jobs.set(G0, { id: G0, status: "completed", url: VID, posterUrl: `${VID}.poster.jpg`, error: null, references: REFS });
  st.runs.get(parent)!.status = "failed";
  const g = sc(await h.call("get_run", { full: true, id: parent }));
  const ch = g.children ?? [];
  check("L get_run's children map: run_id, item_index, label, status, the item's own inputs, its outputs (generation_id, url, poster_url, status, error)",
    ch.length === 2 && ch[0].run_id === k0 && ch[0].id === k0 && ch[0].item_index === 0 && ch[0].label === "post 123 · beach" && ch[0].status === "done" &&
      same(ch[0].inputs, { clip: CLIP }) && same(ch[0].outputs, [{ generation_id: G0, url: VID, poster_url: `${VID}.poster.jpg`, status: "done", error: null }]) &&
      ch[1].label === null && same(ch[1].inputs, { clip: CLIP2, notes: "slow" }) && same(ch[1].outputs, []) && ch[1].status === "failed" && /no face picture/.test(ch[1].error ?? ""),
    ch);
  // R1 (2026-10-15): the compact default — the run's ids, workflow, status, cost, per item {id, run_id, label, status,
  // outputs [{url, poster, status, error, job_id}], cost_usd, error}; no steps, no inputs, no request / response
  const short = parent.replace(/-/g, "").slice(0, 4);
  const cp = sc(await h.call("get_run", { id: parent }));
  check("R1 get_run compact: id + short_id, workflow {ref, name}, status, cost, items with the app's output ids, no steps / inputs",
    cp.id === parent && cp.short_id === short && cp.workflow?.ref === "builtin:video" && cp.status === "failed" && !("steps" in cp) && !("inputs" in cp) && !("children" in cp) &&
      same(cp.items, [
        { id: `${short}/c-001`, run_id: k0, label: "post 123 · beach", status: "done", outputs: [{ job_id: G0, url: VID, poster: `${VID}.poster.jpg`, status: "done", error: null }], cost_usd: 0, error: null },
        { id: `${short}/c-002`, run_id: k1, label: null, status: "failed", outputs: [], cost_usd: 0, error: 'Step "who": Elena has no face picture yet.' },
      ]) && /full: true/.test(cp.full) && JSON.stringify(cp).length < JSON.stringify(g).length,
    cp.items);
  // R1: a short id goes through resolveRunId (scoped to the user); its words come back as the refusal
  const seen: string[] = [];
  const { IdError } = await import("@/lib/mcp/ids");
  const hs = await harness({ deps: engine({ resolveRunId: async (_a: unknown, uid: string, raw: string) => {
    seen.push(`${uid}:${raw}`);
    if (raw === short) return parent;
    if (raw === `${short}/c-001`) return k0;
    throw new IdError(`"${raw}" matches 2 of your runs (aaaa0000 · aaaa1111) — give more of the id.`);
  } }) });
  const bys = sc(await hs.call("get_run", { id: short }));
  const byItem = sc(await hs.call("wait_for_run", { id: `${short}/c-001`, timeout_seconds: 1 }));
  const amb = await hs.call("get_run", { id: "aaaa" });
  const ambC = await hs.call("cancel_run", { id: "aaaa", confirm: true });
  check("R1 short ids: get_run \"f000\" = the run; wait_for_run \"f000/c-001\" = item 1; two matches refused in words (get_run, cancel_run), scoped to the user",
    bys.id === parent && byItem.id === k0 && amb.isError === true && /matches 2 of your runs/.test(text(amb)) && ambC.isError === true &&
      seen.every((x) => x.startsWith(`${UID}:`)) && seen.length === 4, { seen, amb: text(amb), byItem: byItem.id });
  await hs.close();
  // a paid step's references (the row's params.references)
  st.steps.set(parent, []);
  const single = "d1000000-0000-4000-8000-000000000001";
  st.runs.set(single, runRow({ id: single, status: "done" }));
  st.steps.set(single, [stepRow(single, "video", "model", { status: "done", attempt: 1, generation_id: G0 }), stepRow(single, "who", "character", { status: "done", attempt: 1 })]);
  const one = sc(await h.call("get_run", { full: true, id: single }));
  const vs = (one.steps ?? []).find((x: Any) => x.key === "video");
  const ws = (one.steps ?? []).find((x: Any) => x.key === "who");
  check("L get_run: a paid step says the references its job was sent with; a step without a job says none", same(vs?.references, REFS) && !("references" in (ws ?? {})), one.steps);
  // a jobs read that fails: the run still answers (logged), the map just has no outputs
  const origError = console.error;
  const errs: string[] = [];
  console.error = (...a: unknown[]) => void errs.push(a.map(String).join(" "));
  const h2 = await harness({ deps: engine({ readJobBriefs: async () => { throw new Error("generations read: down"); } }) });
  const down = await h2.call("get_run", { full: true, id: parent });
  console.error = origError;
  check("L a jobs read that fails → the run still answers (outputs without url / status 'gone'), logged once",
    down.isError !== true && sc(down).children?.[0]?.outputs?.[0]?.status === "gone" && errs.length === 1, { errs, c: sc(down).children?.[0] });
  // cancel_run's sentence
  st.runs.get(parent)!.status = "running";
  const n = sc(await h.call("cancel_run", { full: true, id: parent }));
  check("L cancel_run without confirm: the exact call to make, with the run's id", n.confirm_needed === true &&
    n.note.startsWith(`Nothing was cancelled — pass confirm: true to cancel it: cancel_run {"id": "${parent}", "confirm": true}.`), n.note);
  await h2.close();
  await h.close();
}

// ── V1. run_workflow fills the one-call Video's body from the character's saved look (bodyLook.ts withSavedLooks) ──
{
  reset();
  const BODY_DEF: WorkflowDefinition = {
    ...VIDEO_DEF,
    inputs: [
      { key: "clip", type: "video", required: true, label: "Clip", widget: "clip", maxSeconds: 14 },
      { key: "characters", type: "list", item: "character", required: true, widget: "character" },
      { key: "notes", type: "text", default: "", widget: "notes", maxLength: 2000 },
      { key: "sizes", type: "select", options: ["use sizes", "picture only"], default: "picture only", widget: "cycle" },
      { key: "bust", type: "select", options: ["small", "medium", "big", "huge", "massive"], default: "medium", widget: "cells" },
      { key: "waist", type: "select", options: ["tiny", "thin", "average", "thick"], default: "average", widget: "cells" },
      { key: "hips", type: "select", options: ["narrow", "average", "wide"], default: "average", widget: "cells" },
      { key: "butt", type: "select", options: ["small", "medium", "big", "huge"], default: "medium", widget: "cells" },
      { key: "resolution", type: "select", options: ["480p", "720p"], default: "480p", widget: "cells" },
    ],
  };
  const reads: string[][] = [];
  const h = await harness({ deps: engine({
    savedLooks: async (_a: unknown, uid: string, ids: string[]) => {
      reads.push([uid, ...ids]);
      return new Map(ids.map((id) => [id, id === ELENA ? { sizes: "use sizes", bust: "massive", waist: "thin", hips: "wide", butt: "big", fitLine: true, naturalButt: true, clingyFabric: false, skinLine: true, handsLine: true } : null]));
    },
  }) });
  const one = sc(await h.call("run_workflow", { full: true, definition: BODY_DEF, inputs: { clip: CLIP }, items: [{ characters: [{ characterId: ELENA }] }, { characters: [{ characterId: ELENA }], sizes: "picture only" }], dry_run: true }));
  check("V1 run_workflow items: an item with no body gets its character's saved look; an item's own body stays; read once",
    one.dry_run === true && one.items?.[0]?.sizes === "use sizes" && one.items?.[0]?.bust === "massive" && one.items?.[1]?.sizes === "picture only" && one.items?.[1]?.bust === "medium" &&
    reads.length === 1 && reads[0][0] === UID, { items: one.items, reads, err: one.error ?? one });
  await h.close();
}

// ── K. PK1 (2026-10-30): a run's providers need the owner's own keys — refused before any row, named in a dry run ──
{
  reset();
  keysAsked.length = 0;
  missingNow = ["atlas", "openrouter", "runpod"]; // whatever the run bills is missing
  const h = await harness();
  const r = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD, character_id: ELENA });
  const asked = keysAsked[0] ?? [];
  check("K run_workflow with a key missing → refused with each provider's no-key words, nothing created, the guard never asked",
    r.isError === true && asked.length > 0 && asked.every((p) => text(r).includes(`no_${p === "atlas" ? "" : `${p}_`}key: `)) && /Nothing was run\.$/.test(text(r)) &&
    nothingCreated() && at("guard:") < 0, { t: text(r), asked });
  const dry = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD, character_id: ELENA, dry_run: true });
  check("K a dry run names what is missing (missing_keys) and says it is not ready", sc(dry).dry_run === true && same(sc(dry).missing_keys, keysAsked.at(-1)) && sc(dry).ready === false, sc(dry));
  missingNow = [];
  const ok = await h.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD, character_id: ELENA, dry_run: true });
  check("K nothing missing → no missing_keys", sc(ok).dry_run === true && !("missing_keys" in sc(ok)), sc(ok));
  await h.close();
}

// ── R. the recipes (RC3): list_recipes, run_recipe = run_workflow builtin:<recipe> ─────────────────────────────
{
  const h = await harness();
  const l = sc(await h.call("list_recipes", {}));
  check("R list_recipes: the six Studio recipes, each with its settings, its steps and inputs (the harness's definitions; no `one`)",
    l.count === 6 && same(l.recipes.map((r: Any) => r.recipe).sort(), ["carousel", "image", "image-edit", "seedance", "upscale", "video"]) &&
    l.recipes.every((r: Any) => r.ref === `builtin:${r.recipe}` && r.settings && Object.keys(r.settings).length > 0 && Array.isArray(r.steps) && Array.isArray(r.inputs)) &&
    l.recipes.find((r: Any) => r.recipe === "video").settings.videoModel === "alibaba/wan-3.0-prime/reference-to-video" &&
    l.recipes.find((r: Any) => r.recipe === "video").steps.length > 0, l);
  const viaRecipe = sc(await h.call("run_recipe", { full: true, recipe: "video", inputs: GOOD, character_id: ELENA, dry_run: true }));
  const viaWorkflow = sc(await h.call("run_workflow", { full: true, id: "builtin:video", inputs: GOOD, character_id: ELENA, dry_run: true }));
  check("R run_recipe video (dry run) = run_workflow builtin:video (dry run): the same answer", viaRecipe.dry_run === true && same(viaRecipe, viaWorkflow), { viaRecipe, viaWorkflow });
  const bad = await h.call("run_recipe", { recipe: "nope", inputs: GOOD });
  check("R run_recipe: an unknown recipe is refused", bad.isError === true, text(bad));
  await h.close();
}

// ── Z. no answer names a provider ─────────────────────────────────────────────────────────────────────────────
{
  // PK1 carve-out (decision 1 — "names quiet"): a missing key's refusal names whose key to add (its code + words), and a
  // dry run's missing_keys carries the provider ids; nothing else may
  const keyBits = (t: string) => t.replace(/no_(?:openrouter|runpod)_key: [^"\\]*/g, "").replace(/missing_keys[^\]]*\]/g, "");
  const named = answers.filter((a) => PROVIDER.test(keyBits(a.text)));
  check(`Z none of the ${answers.length} answers names a provider (/atlas|openrouter|runpod/i)`, answers.length > 80 && named.length === 0,
    named.map((a) => `${a.tool}: ${a.text.match(/.{50}(atlas|openrouter|runpod).{50}/i)?.[0]}`));
  check("Z no fetch anywhere", fetched.length === 0, fetched);
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  FAIL ${f}`);
  process.exit(1);
}
process.exit(0);

// Workflows UI routes golden (docs/WORKFLOWS.md §4 EF, opus5-changes/2026-10-07-workflows/ef) — offline, free, NO
// network (every fetch throws), no session, no database: the REAL route files under src/app/api/workflows/** are called
// with a NextRequest and their params, while the engine behind them (the session, the store, the runner, the tick,
// cancel / continue, validate, estimate, presets, the registry, the built-ins) is a set of fakes injected through
// setWorkflowRouteDeps (src/app/api/workflows/_lib/handlers.ts) over an in-memory state. The pure parts that shape an
// answer are the real ones: store.ts runView, exportImport.ts exportWorkflow / importWorkflow (its shape check, with
// the fake validator), the MCP's `clean`.
//   A  the route files: exactly their methods + the maxDuration where one is needed (run 300, runs/[id] 30, continue 30)
//   B  every route refuses without a session: 401 { error: "not signed in" }, nothing else touched
//   C  GET /api/workflows: the built-ins as builtin:<slug> (read-only), the user's live workflows, the presets; ?nodes=1;
//      (follow-up) a card's inputs as declared (the whole InputSpec), createdBy (system for a built-in), the steps' literal
//      model / worker / workflow ids (a reference or a $literal handled), runs + lastRunAt from the REAL readRunStats on a
//      fake query builder (paged, parents only, no-ref runs and other users' left out; stopped short → runs null / absent;
//      a failed read → no fields, still 200)
//   C' (slice AD) the adaptive kinds: ?nodes=1 flags them (adaptive + the sentence); &model= / &worker= answer their EXACT
//      ports (model, inputs drawn with kind / accept / options / default / label, outputs, problems last, words scrubbed);
//      every validation the routes do passes resolveShapes: true
//   D  POST /api/workflows: the shape, every problem with its path (nothing saved), saved as written, a taken slug → 409
//   E  GET / PATCH / DELETE /api/workflows/[id]: a built-in (encoded or not), by id, by slug, unknown → 404, a stored
//      definition that no longer validates, a new version, archive (a built-in's PATCH / DELETE: L)
//   L  (SL, 2026-10-07) the system library: DELETE builtin:<slug> = hidden (a marker row; twice = the same answer), the
//      library leaves it out (count.hiddenBuiltins) unless ?hidden=1 (hidden: true), GET → hidden + the note, POST
//      …/restore → restored (twice → false; not a system ref → 404), PATCH builtin:<slug> = copy-on-edit (checked first;
//      201, copiedFrom, the toast's words, saveWorkflow given copyOf; a second copy "-2"; the slug then reaches the copy)
//   F  POST /api/workflows/[id]/run: THE ORDER (resolve → validate → character → values → estimate → createRun →
//      advanceRun ≤ 120 s, source ui), a refusal from presetValuesFor creates nothing, dryRun creates nothing, the
//      budget within the route's time, an advance that throws, a batch, a preset, a sub-workflow, the body's shape,
//      a double send (id) → 409
//   G  GET /api/workflows/runs: the filters, a batch once, the summary
//   H  GET / DELETE /api/workflows/runs/[id] + continue: the nudge only while live, the view, cancel's words, 404 / 409
//   I  /api/workflows/presets (+ [id]): save (checked, only the keys given), list (filtered), delete
//   J  GET /api/workflows/export/[id]: the headers (application/json, attachment "<slug>.workflow.json"), the file
//   K  POST /api/workflows/import: a bad file → 400 with words and paths, too big → 413, a good one saved (twice: the
//      slug made free), multipart
//   M  (slice M1, 2026-10-16 — "Do manually"; moved to the Studio in ST1, 2026-10-17) the Studio's Prepare
//      (src/lib/studio/prepare.ts) through the REAL run route on the fake engine with the REAL Wan / Seedance built-ins:
//      stopAfter = the step before the model step (Wan `prompt`, Seedance `settings` — prepareStopOf), a dry run never spends
//      (no run row, no advance, no trim), the inputs it sends (the clip, the character entry with the slots' pictures — ids or
//      URLs —, the outfit, the note → extra, the voice), the page's own run id, a clip over the cap trimmed first, the paused
//      run → the model's inputs + the notes + the prepared block + the clip it measured, the wait → pending → the GET's
//      answer, a failed step's words, the body's refusals; then what the Studio's Run sends (studioView.runBodyOf) as the
//      run route's dry run: Wan takes promptOverride + analyze:false, Seedance promptOverride + the voice — nothing spent
//      ST4: an emptied slot ("No picture") rides as null in Run's and Prepare's bodies — accepted, kept as null
//   CA (slice ST2, 2026-10-17) the Studio's Carousel: Run's body (carouselView.carouselRunBodyOf) as the run route's dry run
//      on the REAL builtin:carousel and the REAL estimate — slides × $0.028 on the key + the read by the app (8 / 11 / 20) —,
//      no photo refused, and a slide's Retry body (ONE Nano Banana 2 model run, the edit step's fixed fields)
//   AR3 (2026-10-24) Trending's Recreate … with Qwen through the run route on the REAL builtin:image and the REAL
//      estimate: the price's dry run (ONE run on the stand-in photo — nothing created) folded × n by recreatePriceOf
//      (n × Qwen 2.1 + n × Gemini 3.8 Flash); the Run body = ONE run with `items` (one per post: its photo), the shared
//      inputs (her, her pictures, 80 / 1), concurrency 3 (2 for two posts), the note, no prompt → n children, each
//      { ...inputs, photo }; the route's 101-item refusal still stands above the 50-post cap
//   F′ PV1 (2026-10-30): POST /api/workflows/run-definition — an UNSAVED definition through THE ORDER (startRun): the dry run
//      writes nothing, the run's createRun gets id / slug null + the EXPANDED definition + params { source: playground,
//      model, provider } (the stamp; a provider not given = the one the steps bill), the card's id is the run's; every
//      refusal (the body, a preset, a bad stamp, a definition that does not validate, the values) writes nothing; a
//      missing key → 428 before createRun; the same definition saved and run by its id answers the same order / steps /
//      estimate (the run route's F above unchanged); the route file (POST + maxDuration 300), its 401, the reserved slug
//   Z  no answer of this golden names a provider or the GPU host (/atlas|openrouter|runpod/i)
//   npx tsx scripts/workflows-routes-golden.mts        exit 0 = all passed; otherwise the failures, exit 1

globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  throw new Error(`golden: no network (${url})`);
}) as typeof fetch;

const H = await import("@/app/api/workflows/_lib/handlers");
const { NextRequest } = await import("next/server");
const T = await import("@/lib/workflows/types");
const S0 = await import("@/lib/workflows/store");
const EI = await import("@/lib/workflows/exportImport");
const R = {
  library: await import("@/app/api/workflows/route"),
  one: await import("@/app/api/workflows/[id]/route"),
  restore: await import("@/app/api/workflows/[id]/restore/route"),
  run: await import("@/app/api/workflows/[id]/run/route"),
  runs: await import("@/app/api/workflows/runs/route"),
  runOne: await import("@/app/api/workflows/runs/[id]/route"),
  cont: await import("@/app/api/workflows/runs/[id]/continue/route"),
  presets: await import("@/app/api/workflows/presets/route"),
  presetOne: await import("@/app/api/workflows/presets/[id]/route"),
  exp: await import("@/app/api/workflows/export/[id]/route"),
  imp: await import("@/app/api/workflows/import/route"),
  // PV1
  runDef: await import("@/app/api/workflows/run-definition/route"),
};
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  NodeDef, NodeEstimate, NodeInput, NodeRegistry, NodeShape, RunEstimate, ValidationResult, WorkflowDefinition, WorkflowPresetRow,
  WorkflowRow, WorkflowRunRow, WorkflowStepRow,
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
/** any provider's name, any spelling (the video provider, the LLM provider, the GPU host) */
const PROVIDER = /atlas|openrouter|runpod/i;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

// ── the fixture ───────────────────────────────────────────────────────────────────────────────────────────────
const S = "https://storage.realstagram.ai";
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ELENA = "c0000000-0000-4000-8000-00000000000a";
const THEIRS = "c0000000-0000-4000-8000-000000000009";
const CLIP = `${S}/uploads/${UID}/clips/beach.mp4`;
const CLIP2 = `${S}/uploads/${UID}/clips/gym.mp4`;
const NOW0 = Date.parse("2026-10-07T12:00:30Z");

const F = (name: string, kind: NodeInput["kind"], required = false, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label: name, description: `The ${name}.`, kind, required, ...more });
const node = (kind: string, paid: boolean, inputs: NodeInput[], outputs: NodeDef["outputs"], est: (w: Obj) => NodeEstimate, more: Partial<NodeDef> = {}): NodeDef => ({
  kind, title: kind, paid, timeoutS: 120, maxTimeoutS: 3600, retryable: !paid, inputs, outputs, estimate: est,
  start: async () => ({ ok: true, outputs: {} }), ...more,
});
/** slice AD: an adaptive llm's stub shape — "see" reads pictures, "blind" does not, anything else is not a model */
const SHAPE_CALLS: Obj[] = [];
async function llmStubShape(w: Obj): Promise<NodeShape> {
  SHAPE_CALLS.push(w);
  const sel = F("model", "text", false, { default: "google/gemini-3.8-flash", options: [{ value: "see", label: "See 1 on OpenRouter" }, { value: "blind", label: "Blind 1" }] });
  if (w.model !== "see" && w.model !== "blind") return { inputs: [sel], outputs: [], model: null, problems: [`No LLM "${String(w.model)}" on OpenRouter.`] };
  const pics = F("images", "uploads", false, { accept: "image", maxItems: 10, default: "https://static.atlascloud.ai/sample.png" });
  return {
    inputs: [sel, F("prompt", "textarea", true), ...(w.model === "see" ? [pics] : []), F("secret", "text", false, { hidden: true })],
    outputs: [{ key: "text", type: "text" }],
    model: { id: String(w.model), name: w.model === "see" ? "See 1" : "Blind 1", vendor: "Acme" },
  };
}
const REG: NodeRegistry = {
  llm: node("llm", false, [F("prompt", "textarea", true), F("model", "text", false, { default: "google/gemini-3.8-flash" }), F("key_ref", "text", false, { hidden: true })],
    [{ key: "text", type: "text" }, { key: "usd", type: "number" }],
    () => ({ usd: 0.01, estimated: true, text: "≈ $0.01 · the app's key on OpenRouter", paidBy: "app" }),
    { title: "LLM", description: "Any LLM — served through OpenRouter; images and clips too.", shape: llmStubShape, shapeBy: ["model"] }),
  "core.wan": node("core.wan", true, [F("clip", "upload", true, { accept: "video" }), F("prompt", "textarea", true),
    F("resolution", "select", false, { options: [{ value: "480p", label: "480P" }, { value: "720p", label: "720P on Atlas Cloud" }] })],
    [{ key: "video", type: "video" }, { key: "usd", type: "number" }],
    (w) => ({ usd: w.resolution === "720p" ? 0.72 : 0.36, estimated: true, text: `Wan 3.0 · ${String(w.resolution ?? "480p")} on Atlas Cloud`, paidBy: "key" }),
    { title: "Wan 3.0", description: "The Studio's video core, billed to the Atlas key." }),
  "core.upscale": node("core.upscale", true, [F("source", "upload", true, { accept: "video" })], [{ key: "video", type: "video" }],
    () => ({ usd: 0.18, estimated: true, text: "≈ $0.18 · on RunPod GPUs", paidBy: "key" }), { title: "Upscale" }),
  gpu: node("gpu", true, [F("worker", "select", true, { options: [{ value: "qwen21-bfs", label: "Qwen 2.1 BFS swap" }] })], [{ key: "graded", type: "images" }],
    () => ({ usd: 0.064, estimated: true, text: "≈ $0.064 / image on RunPod", paidBy: "key" }), {
      title: "GPU worker", description: "A worker on our own GPUs, hosted on RunPod.", shapeBy: ["worker"],
      shape: (w) => ({ inputs: [F("worker", "select", true, { options: [{ value: "qwen21-bfs", label: "Qwen" }] }), F("canvas", "upload", true, { accept: "image" })], outputs: [{ key: "graded", type: "images" }], model: { id: String(w.worker), name: "Qwen 2.1 swap" } }),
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
    { key: "read", kind: "llm", title: "Read the notes", with: { prompt: "$inputs.notes" } },
    { key: "gen", kind: "core.wan", title: "Wan 3.0", with: { clip: "$inputs.clip", prompt: "$steps.read.outputs.text", resolution: "$inputs.resolution" } },
  ],
  outputs: [{ key: "video", from: "$steps.gen.outputs.video", type: "video" }],
};
const UPSCALE_DEF: WorkflowDefinition = {
  name: "Upscale", slug: "upscale", version: 1, description: "A sharper copy of a clip.",
  inputs: [{ key: "source", type: "video", required: true }],
  steps: [{ key: "up", kind: "core.upscale", with: { source: "$inputs.source", model: { $literal: "byteplus/video/upscaler" } } }],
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
  steps: [{ key: "write", kind: "llm", with: { prompt: "$inputs.topic", model: "google/gemini-3.8-flash" } }],
  outputs: [{ key: "caption", from: "$steps.write.outputs.text" }],
};
/** a GPU worker step (a literal worker) + an llm whose model is a reference (no id on the card) */
const GPU_DEF: WorkflowDefinition = {
  name: "Swap + caption", slug: "swap-caption", version: 1,
  inputs: [
    { key: "canvas", type: "image", required: true, widget: "photo" },
    { key: "people", type: "list", item: "character", minItems: 1, maxItems: 3, roles: ["face", "body"], widget: "character" },
    { key: "model", type: "text", default: "google/gemini-3.8-flash", advanced: true },
    { key: "steps", type: "number", min: 4, max: 200, step: 1, default: 80 },
  ],
  steps: [
    { key: "swap", kind: "gpu", title: "GPU · Qwen", with: { worker: "qwen21-bfs" } },
    { key: "cap", kind: "llm", with: { prompt: "a caption", model: "$inputs.model" } },
  ],
  outputs: [{ key: "graded", from: "$steps.swap.outputs.graded" }],
};
/** a definition whose step reads a step that does not exist */
const BROKEN_DEF = { ...LLM_ONLY, name: "Broken", steps: [{ key: "write", kind: "llm", with: { prompt: "$steps.nope.outputs.text" } }] };

// ── the fake engine ───────────────────────────────────────────────────────────────────────────────────────────
const pathStr = (p: readonly (string | number | symbol)[]) =>
  p.reduce<string>((s, x) => (typeof x === "number" ? `${s}[${x}]` : s ? `${s}.${String(x)}` : String(x)), "");
/** every validation's options (slice AD: the routes pass resolveShapes: true) */
const VALIDATE_OPTS: Any[] = [];
function fakeValidate(def: unknown, reg: NodeRegistry, opts?: Any): ValidationResult {
  VALIDATE_OPTS.push(opts);
  log.push(`validate${opts?.userId ? `:${opts.userId}` : ""}`);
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
        if (!p.data.steps.some((x) => x.key === target)) errors.push({ path: `steps[${i}].with.${k}`, message: `No step "${target}" — OpenRouter cannot read it.` });
      }
    }
    steps.push(s);
  });
  if (errors.length) return { ok: false, errors };
  return { ok: true, order: steps.map((s) => s.key), definition: { ...p.data, steps } };
}
function fakePresetValues(def: WorkflowDefinition, values: unknown, opts?: { mode?: string }): Any {
  log.push(`presetValues:${opts?.mode ?? "preset"}`);
  const given = isObj(values) ? values : {};
  const errors: { path: string; message: string }[] = [];
  const out: Obj = {};
  const missing: string[] = [];
  for (const k of Object.keys(given)) if (!def.inputs.some((i) => i.key === k)) errors.push({ path: `values.${k}`, message: `No input "${k}" in "${def.name}".` });
  for (const i of def.inputs) {
    const v = given[i.key];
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

type State = { workflows: Map<string, WorkflowRow>; runs: Map<string, WorkflowRunRow>; steps: Map<string, WorkflowStepRow[]>; presets: Map<string, WorkflowPresetRow> };
let st: State = { workflows: new Map(), runs: new Map(), steps: new Map(), presets: new Map() };
let clock = NOW0;
let freshN = 0;
const fresh = (p = "f") => `${p}0000000-0000-4000-8000-${String(++freshN).padStart(12, "0")}`;
const iso = (ms = clock) => new Date(ms).toISOString();
const zeroCounts = () => ({ steps: 0, done: 0, running: 0, failed: 0, skipped: 0, pending: 0 });
let user: { id: string } | null = { id: UID };
const calls = { create: [] as Any[], save: [] as Any[], savePreset: [] as Any[], listRuns: [] as Any[], listPresets: [] as Any[], advance: [] as Any[], tick: [] as Any[], hide: [] as Any[] };
/** a hidden system workflow's marker row (store.ts, SL) */
const isMarker = (w: WorkflowRow, uid: string) => w.user_id === uid && w.created_by === "system" && !!w.archived_at;
/** per test: what the fake runner does on an advance (default: the first step done, the second running with a job) */
let onAdvance: (run: WorkflowRunRow) => void;
/** per test: a hook inside createRun (e.g. the clock jumps: slow reads before it) */
let onCreate: () => void = () => {};

function runRow(over: Partial<WorkflowRunRow> & { id: string }): WorkflowRunRow {
  return {
    user_id: UID, workflow_id: null, workflow_slug: "builtin:video", workflow_version: 1, definition: VIDEO_DEF, preset_id: null, parent_run_id: null,
    item_index: null, inputs: {}, items: null, concurrency: 2, status: "queued", outputs: null, error: null,
    cost: { estimatedUsd: 0.37, llmUsd: 0, paidUsd: 0 }, counts: zeroCounts(), params: { source: "studio" }, stop_after: null,
    lease_until: null, lease_token: null, lease_by: null, next_wake_at: null, created_at: iso(), started_at: null, finished_at: null,
    updated_at: iso(), ...over,
  };
}
function stepRow(runId: string, key: string, kind: string, over: Partial<WorkflowStepRow> = {}): WorkflowStepRow {
  return {
    id: `${runId}-${key}`, run_id: runId, user_id: UID, key, kind, map_index: null, status: "pending", attempt: 0, inputs: null, outputs: null,
    generation_id: null, generation_ids: null, usd: 0, via_token: null, error: null, claimed_until: null, claimed_by: null, started_at: null,
    finished_at: null, created_at: iso(), updated_at: iso(), ...over,
  };
}
const GEN = "a0000000-0000-4000-8000-000000000001";
const defaultAdvance = (run: WorkflowRunRow) => {
  run.status = "running";
  run.started_at = iso();
  const steps = run.definition.steps.map((s, i) =>
    i === 0
      ? stepRow(run.id, s.key, s.kind, { status: "done", attempt: 1, usd: 0.01, outputs: { text: "she waves" }, finished_at: iso() })
      : i === 1
        ? stepRow(run.id, s.key, s.kind, { status: "running", attempt: 1, generation_id: GEN, started_at: iso() })
        : stepRow(run.id, s.key, s.kind),
  );
  st.steps.set(run.id, steps);
  if (steps.length === 1) run.status = "done";
};
const slugOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "workflow";

/** PK1: the providers the user has no key for (the fake missingKeys), and what each run asked about */
let missingNow: string[] = [];
const keysAsked: string[][] = [];
const engine: Partial<Any> = {
  requireUser: async () => {
    log.push("requireUser");
    return user;
  },
  admin: () => {
    log.push("admin");
    return {} as SupabaseClient;
  },
  registry: () => REG,
  builtins: () => BUILTINS,
  validateDefinition: fakeValidate,
  estimateRun: fakeEstimate,
  // QP1: the quote pass — by default no key to quote on (the estimate as it was)
  quoteRun: async (_a: unknown, _u: string, e: RunEstimate) => {
    log.push("quoteRun");
    return e;
  },
  // PK1: the pre-check — by default every key is there (the K block sets missingNow and reads keysAsked)
  missingKeys: async (_a: unknown, _u: string, providers: readonly string[]) => {
    keysAsked.push([...providers]);
    return missingNow.filter((p) => providers.includes(p));
  },
  presetValuesFor: fakePresetValues,
  exportWorkflow: (def: WorkflowDefinition) => {
    log.push("exportWorkflow");
    return EI.exportWorkflow(def, new Date(NOW0));
  },
  importWorkflow: (json: unknown, reg: NodeRegistry, _v: unknown, opts: Any) => {
    log.push("importWorkflow");
    return EI.importWorkflow(json, reg, fakeValidate, opts);
  },
  listWorkflows: async (_a: unknown, uid: string) => [...st.workflows.values()].filter((w) => w.user_id === uid && !w.archived_at),
  getWorkflow: async (_a: unknown, uid: string, ref: string) => {
    log.push(`getWorkflow:${ref}`);
    return [...st.workflows.values()].find((w) => w.user_id === uid && !w.archived_at && (w.id === ref || w.slug === ref)) ?? null;
  },
  saveWorkflow: async (_a: unknown, input: Any) => {
    log.push("saveWorkflow");
    calls.save.push(structuredClone(input));
    const def = input.definition as WorkflowDefinition;
    const mine = [...st.workflows.values()].filter((w) => w.user_id === input.userId && !w.archived_at);
    if (input.copyOf) {
      // copy-on-edit (store.ts): a NEW row, the system slug made free
      const base = String(input.copyOf).slice("builtin:".length);
      let slug = base;
      for (let n = 2; mine.some((w) => w.slug === slug); n++) slug = `${base}-${n}`;
      const row: WorkflowRow = {
        id: fresh("e"), user_id: input.userId, slug, name: def.name, version: 1, definition: { ...def, slug, version: 1 }, created_by: input.createdBy,
        created_at: iso(), updated_at: iso(), archived_at: null,
      };
      st.workflows.set(row.id, row);
      return structuredClone(row);
    }
    if (input.id) {
      const row = mine.find((w) => w.id === input.id);
      if (!row) throw new S0.WorkflowStoreError(T.WORKFLOW_WORDS.noSuchWorkflow(input.id), 404);
      const slug = def.slug ?? row.slug;
      Object.assign(row, { slug, name: def.name, version: row.version + 1, definition: { ...def, slug, version: row.version + 1 }, updated_at: iso() });
      return structuredClone(row);
    }
    let slug = def.slug ?? slugOf(def.name);
    if (def.slug && mine.some((w) => w.slug === slug)) throw new S0.WorkflowStoreError(`You have a workflow with the slug "${slug}" — pass its id to update it, or another slug.`, 409);
    for (let n = 2; mine.some((w) => w.slug === slug); n++) slug = `${slugOf(def.name)}-${n}`;
    const row: WorkflowRow = {
      id: fresh("e"), user_id: input.userId, slug, name: def.name, version: 1, definition: { ...def, slug, version: 1 }, created_by: input.createdBy,
      created_at: iso(), updated_at: iso(), archived_at: null,
    };
    st.workflows.set(row.id, row);
    return structuredClone(row);
  },
  archiveWorkflow: async (_a: unknown, uid: string, id: string) => {
    log.push(`archive:${id}`);
    const w = st.workflows.get(id);
    if (!w || w.user_id !== uid || w.archived_at) return false;
    w.archived_at = iso();
    return true;
  },
  // the system library (store.ts): a hidden system workflow = a MARKER row (created_by system, archived) in st.workflows
  hiddenSystemSlugs: async (_a: unknown, uid: string) => {
    log.push("hiddenSystemSlugs");
    const got = new Set([...st.workflows.values()].filter((w) => isMarker(w, uid)).map((w) => w.slug));
    return T.BUILTIN_SLUGS.filter((x) => got.has(x));
  },
  hideSystemWorkflow: async (_a: unknown, uid: string, slug: string, def: WorkflowDefinition, now?: () => number) => {
    log.push(`hide:${slug}`);
    calls.hide.push({ uid, slug, name: def.name, now: typeof now });
    if ([...st.workflows.values()].some((w) => isMarker(w, uid) && w.slug === slug)) return { hidden: true };
    const at = iso(now ? now() : clock);
    const id = fresh("c");
    st.workflows.set(id, { id, user_id: uid, slug, name: def.name, version: def.version, definition: def, created_by: "system", created_at: at, updated_at: at, archived_at: at });
    return { hidden: true };
  },
  restoreSystemWorkflow: async (_a: unknown, uid: string, slug: string) => {
    log.push(`restore:${slug}`);
    const gone = [...st.workflows.values()].filter((w) => isMarker(w, uid) && w.slug === slug);
    for (const w of gone) st.workflows.delete(w.id);
    return { restored: gone.length > 0 };
  },
  resolveWorkflowRef: async (_a: unknown, uid: string, ref: string, b: Record<string, WorkflowDefinition>) => {
    log.push(`resolve:${ref}`);
    if (ref.startsWith("builtin:")) {
      const def = b[ref.slice(8)];
      return def ? { id: null, slug: ref, name: def.name, version: def.version, definition: def } : null;
    }
    const w = [...st.workflows.values()].find((x) => x.user_id === uid && !x.archived_at && (x.id === ref || x.slug === ref));
    return w ? { id: w.id, slug: w.slug, name: w.name, version: w.version, definition: w.definition } : null;
  },
  loadWorkflowResolver: async (_a: unknown, uid: string, _def: unknown, b: Record<string, WorkflowDefinition>) => {
    log.push("loadResolver");
    return (ref: string) =>
      ref.startsWith("builtin:") ? (b[ref.slice(8)] ?? null) : ([...st.workflows.values()].find((x) => x.user_id === uid && (x.id === ref || x.slug === ref))?.definition ?? null);
  },
  createRun: async (_a: unknown, input: Any) => {
    log.push("createRun");
    calls.create.push(structuredClone(input));
    onCreate();
    const id = input.id ?? fresh("r");
    if (st.runs.has(id)) throw new S0.WorkflowStoreError("that run exists already", 409, "23505");
    const items = input.items && input.items.length ? input.items : null;
    const row = runRow({
      id, user_id: input.userId, workflow_id: input.workflow.id, workflow_slug: input.workflow.slug, workflow_version: input.workflow.version,
      definition: input.workflow.definition, preset_id: input.presetId ?? null, inputs: input.inputs, items, concurrency: input.concurrency ?? 2,
      params: { ...input.params, ...(input.characterId ? { characterId: input.characterId } : {}) }, stop_after: input.stopAfter ?? null,
      cost: { estimatedUsd: input.estimate.usd, llmUsd: 0, paidUsd: 0 }, next_wake_at: iso(),
      counts: items ? { ...zeroCounts(), items: items.length, itemsDone: 0, itemsRunning: 0, itemsFailed: 0, itemsQueued: items.length } : zeroCounts(),
    });
    st.runs.set(id, row);
    (items ?? []).forEach((it: Obj, i: number) =>
      st.runs.set(`${id.slice(0, -2)}${String(i).padStart(2, "0")}`, runRow({ id: `${id.slice(0, -2)}${String(i).padStart(2, "0")}`, parent_run_id: id, item_index: i, inputs: { ...input.inputs, ...it } })),
    );
    return structuredClone(row);
  },
  getRun: async (_a: unknown, uid: string, id: string) => {
    log.push(`getRun:${id}`);
    const r = st.runs.get(id);
    return r && r.user_id === uid ? structuredClone(r) : null;
  },
  listRuns: async (_a: unknown, uid: string, opts: Any) => {
    log.push("listRuns");
    calls.listRuns.push(opts);
    const want = opts.status === undefined ? null : Array.isArray(opts.status) ? opts.status : [opts.status];
    return [...st.runs.values()]
      .filter((r) => r.user_id === uid && (!opts.parentsOnly || !r.parent_run_id) && (!want || want.includes(r.status)))
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
      .slice(0, opts.limit)
      .map((r) => {
        const out: Obj = { ...r, name: r.definition.name, itemCount: typeof r.counts.items === "number" ? r.counts.items : null };
        for (const k of ["definition", "inputs", "items", "outputs", "user_id", "lease_until", "lease_token", "lease_by"]) delete out[k];
        return out;
      });
  },
  getSteps: async (_a: unknown, id: string) => structuredClone(st.steps.get(id) ?? []),
  listChildren: async (_a: unknown, id: string) =>
    [...st.runs.values()].filter((r) => r.parent_run_id === id).sort((a, b) => (a.item_index ?? 0) - (b.item_index ?? 0)).map((r) => structuredClone(r)),
  runView: S0.runView,
  savePreset: async (_a: unknown, input: Any) => {
    log.push("savePreset");
    calls.savePreset.push(structuredClone(input));
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name) throw new S0.WorkflowStoreError(`A preset's name is 1–${T.WORKFLOW_LIMITS.nameMax} characters.`, 400);
    const row: WorkflowPresetRow = {
      id: input.id ?? fresh("b"), user_id: input.userId, workflow_id: input.workflowId ?? null, workflow_slug: input.workflowSlug ?? null, name,
      values: input.values, character_id: input.characterId ?? null, created_at: iso(), updated_at: iso(),
    };
    if (input.id && !st.presets.has(input.id)) throw new S0.WorkflowStoreError(`No preset "${input.id}".`, 404);
    st.presets.set(row.id, row);
    return structuredClone(row);
  },
  getPreset: async (_a: unknown, uid: string, id: string) => {
    log.push(`getPreset:${id}`);
    const p = st.presets.get(id);
    return p && p.user_id === uid ? structuredClone(p) : null;
  },
  listPresets: async (_a: unknown, uid: string, opts: Any = {}) => {
    calls.listPresets.push(opts);
    return [...st.presets.values()].filter(
      (p) => p.user_id === uid && (!opts.workflowId || p.workflow_id === opts.workflowId) && (!opts.workflowSlug || p.workflow_slug === opts.workflowSlug),
    );
  },
  deletePreset: async (_a: unknown, uid: string, id: string) => {
    log.push(`deletePreset:${id}`);
    const p = st.presets.get(id);
    if (!p || p.user_id !== uid) return false;
    st.presets.delete(id);
    return true;
  },
  advanceRun: async (_a: unknown, id: string, opts: Any) => {
    log.push(`advanceRun:${opts.budgetMs}:${opts.source}`);
    calls.advance.push(opts);
    const run = st.runs.get(id)!;
    onAdvance(run);
    return { leased: true, status: run.status, started: 1, settled: 0 };
  },
  advanceDueRuns: async (_a: unknown, opts: Any) => {
    log.push(`tick:${opts.userId}:${opts.runId}:${opts.budgetMs}:${opts.source}`);
    calls.tick.push(opts);
    return { runs: 1, settled: 0, started: 0 };
  },
  cancelRun: async (_a: unknown, uid: string, id: string) => {
    log.push(`cancelRun:${id}`);
    const run = st.runs.get(id);
    if (!run || run.user_id !== uid) return { ok: false, status: 404, error: "No run with that id." };
    if (T.isTerminalRun(run.status)) return { ok: false, status: 409, error: `This run is already ${run.status} — there is nothing to cancel.` };
    const steps = st.steps.get(id) ?? [];
    const sent = steps.filter((s) => s.status === "running" && s.generation_id).length;
    for (const s of steps) if (s.status === "pending" || s.status === "ready") s.status = "cancelled";
    run.status = "cancelled";
    run.error = T.WORKFLOW_WORDS.cancelled(sent);
    return { ok: true, sent };
  },
  continueRun: async (_a: unknown, uid: string, id: string, opts: Any) => {
    log.push(`continueRun:${id}:${opts?.budgetMs}:${opts?.source}`);
    const run = st.runs.get(id);
    if (!run || run.user_id !== uid) return { ok: false, status: 404, error: "No run with that id." };
    if (run.status !== "paused") return { ok: false, status: 409, error: `This run is ${run.status}, not paused — there is nothing to continue.` };
    run.status = "running";
    run.stop_after = null;
    return { ok: true, status: "running", started: 1 };
  },
  ownsCharacter: async (_a: unknown, uid: string, id: string) => {
    log.push(`ownsCharacter:${id}`);
    return uid === UID && id === ELENA;
  },
  now: () => clock,
};
/** a supabase-js query on workflow_runs over st.runs: select / eq / is / order / range, awaited → { data, error }
 *  (what readRunStats asks for; anything else throws) */
const runsQueries: { table: string; select?: string; filters: [string, string, unknown][]; order?: [string, boolean]; range?: [number, number] }[] = [];
let statsOpts: { pageSize?: number; maxRows?: number } = { pageSize: 2 };
let statsFail = false;
const runsAdmin = {
  from(table: string) {
    const q: (typeof runsQueries)[number] = { table, filters: [] };
    runsQueries.push(q);
    const api: Any = {
      select: (c: string) => ((q.select = c), api),
      eq: (k: string, v: unknown) => (q.filters.push(["eq", k, v]), api),
      is: (k: string, v: unknown) => (q.filters.push(["is", k, v]), api),
      order: (k: string, o: { ascending: boolean }) => ((q.order = [k, o.ascending]), api),
      range: (a: number, b: number) => ((q.range = [a, b]), api),
      then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
        if (table !== "workflow_runs") return Promise.reject(new Error(`unexpected table ${table}`)).then(res, rej);
        if (statsFail) return Promise.resolve({ data: null, error: { message: "the read failed on Atlas Cloud" } }).then(res, rej);
        let rows = [...st.runs.values()] as unknown as Obj[];
        for (const [op, k, v] of q.filters) rows = rows.filter((r) => (op === "eq" ? r[k] === v : (r[k] ?? null) === v));
        if (q.order) rows.sort((a, b) => (String(a[q.order![0]]) < String(b[q.order![0]]) ? 1 : -1) * (q.order![1] ? -1 : 1));
        if (q.range) rows = rows.slice(q.range[0], q.range[1] + 1);
        const cols = (q.select ?? "").split(",").map((c) => c.trim());
        return Promise.resolve({ data: rows.map((r) => Object.fromEntries(cols.map((c) => [c, r[c]]))), error: null }).then(res, rej);
      },
    };
    return api;
  },
} as unknown as SupabaseClient;
engine.runStats = async (_a: unknown, uid: string) => {
  log.push("runStats");
  return H.readRunStats(runsAdmin, uid, statsOpts);
};
H.setWorkflowRouteDeps(engine);

/** a fresh state: two saved workflows (one archived), one preset */
const MINE_ID = "e0000000-0000-4000-8000-0000000000a1";
const LLM_ID = "e0000000-0000-4000-8000-0000000000a2";
const OLD_ID = "e0000000-0000-4000-8000-0000000000a3";
const BROKEN_ID = "e0000000-0000-4000-8000-0000000000a4";
const GPU_ID = "e0000000-0000-4000-8000-0000000000a5";
const PRESET_ID = "b0000000-0000-4000-8000-0000000000b1";
function reset(): void {
  st = { workflows: new Map(), runs: new Map(), steps: new Map(), presets: new Map() };
  const wrow = (id: string, def: WorkflowDefinition, over: Partial<WorkflowRow> = {}): WorkflowRow => ({
    id, user_id: UID, slug: def.slug ?? slugOf(def.name), name: def.name, version: def.version, definition: { ...def, slug: def.slug ?? slugOf(def.name) },
    created_by: "agent", created_at: iso(NOW0 - 86_400_000), updated_at: iso(NOW0 - 3_600_000), archived_at: null, ...over,
  });
  st.workflows.set(MINE_ID, wrow(MINE_ID, MINE_DEF));
  st.workflows.set(LLM_ID, wrow(LLM_ID, LLM_ONLY, { created_by: "user" }));
  st.workflows.set(OLD_ID, wrow(OLD_ID, { ...LLM_ONLY, name: "Old one", slug: "old-one" }, { archived_at: iso(NOW0 - 1000) }));
  st.workflows.set(BROKEN_ID, wrow(BROKEN_ID, BROKEN_DEF as WorkflowDefinition));
  st.workflows.set(GPU_ID, wrow(GPU_ID, GPU_DEF, { created_by: "user", updated_at: iso(NOW0 - 7_200_000) }));
  st.presets.set(PRESET_ID, {
    id: PRESET_ID, user_id: UID, workflow_id: null, workflow_slug: "builtin:video", name: "Elena 720p", values: { character: ELENA, resolution: "720p" },
    character_id: ELENA, created_at: iso(), updated_at: iso(),
  });
  for (const k of Object.keys(calls) as (keyof typeof calls)[]) calls[k] = [];
  log.length = 0;
  clock = NOW0;
  user = { id: UID };
  onAdvance = defaultAdvance;
  onCreate = () => {};
  statsOpts = { pageSize: 2 };
  statsFail = false;
  runsQueries.length = 0;
}

// ── calling the routes ────────────────────────────────────────────────────────────────────────────────────────
type Res = { status: number; body: Any; text: string; headers: Headers };
const bodies: string[] = [];
const ctxOf = (id: string) => ({ params: Promise.resolve({ id }) });
function req(path: string, method = "GET", body?: unknown, raw?: string): InstanceType<typeof NextRequest> {
  const init: Any = { method };
  if (raw !== undefined) {
    init.body = raw;
    init.headers = { "content-type": "application/json" };
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { "content-type": "application/json" };
  }
  return new NextRequest(`http://localhost${path}`, init);
}
async function read(p: Promise<Response>): Promise<Res> {
  const res = await p;
  const text = await res.text();
  bodies.push(text);
  let body: Any = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = null;
  }
  return { status: res.status, body, text, headers: res.headers };
}
const enc = encodeURIComponent;

// ── A the route files ─────────────────────────────────────────────────────────────────────────────────────────
{
  const want: Record<keyof typeof R, string[]> = {
    library: ["GET", "POST"],
    one: ["DELETE", "GET", "PATCH"],
    restore: ["POST"],
    run: ["POST", "maxDuration"],
    runs: ["GET"],
    runOne: ["DELETE", "GET", "maxDuration"],
    cont: ["POST", "maxDuration"],
    presets: ["GET", "POST"],
    presetOne: ["DELETE"],
    exp: ["GET"],
    imp: ["POST"],
    runDef: ["POST", "maxDuration"],
  };
  for (const [k, names] of Object.entries(want) as [keyof typeof R, string[]][]) {
    const got = Object.keys(R[k]).filter((x) => x !== "default").sort();
    check(`A ${k}: exports exactly ${names.join(", ")}`, same(got, names), got);
  }
  check("A run: maxDuration 300 = the handlers' RUN_MAX_DURATION_S", (R.run as Any).maxDuration === 300 && H.RUN_MAX_DURATION_S === 300);
  check("A runs/[id]: maxDuration 30 (the GET's 10 s nudge)", (R.runOne as Any).maxDuration === 30 && H.RUN_NUDGE_MS === 10_000);
  check("A continue: maxDuration 30 (continueRun's 20 s)", (R.cont as Any).maxDuration === 30 && H.CONTINUE_BUDGET_MS === 20_000);
  check("A the run's own advance: 120 s", H.RUN_ADVANCE_MS === 120_000);
  check("A run-definition (PV1): maxDuration 300, and its segment is a reserved slug (no saved workflow is named like it)",
    (R.runDef as Any).maxDuration === 300 && T.RESERVED_SLUGS.includes("run-definition"));
}

// ── B no session → 401, nothing else touched ──────────────────────────────────────────────────────────────────
{
  reset();
  const R0 = "r0000000-0000-4000-8000-000000000000".replace("r", "d");
  const cases: [string, () => Promise<Response>][] = [
    ["GET /api/workflows", () => R.library.GET(req("/api/workflows"))],
    ["POST /api/workflows", () => R.library.POST(req("/api/workflows", "POST", { definition: LLM_ONLY }))],
    ["GET /api/workflows/[id]", () => R.one.GET(req("/api/workflows/builtin:video"), ctxOf("builtin:video"))],
    ["PATCH /api/workflows/[id]", () => R.one.PATCH(req(`/api/workflows/${LLM_ID}`, "PATCH", { definition: LLM_ONLY }), ctxOf(LLM_ID))],
    ["DELETE /api/workflows/[id]", () => R.one.DELETE(req(`/api/workflows/${LLM_ID}`, "DELETE"), ctxOf(LLM_ID))],
    ["DELETE /api/workflows/builtin:video (hide)", () => R.one.DELETE(req("/api/workflows/builtin:video", "DELETE"), ctxOf("builtin:video"))],
    ["PATCH /api/workflows/builtin:video (copy)", () => R.one.PATCH(req("/api/workflows/builtin:video", "PATCH", { definition: VIDEO_DEF }), ctxOf("builtin:video"))],
    ["POST /api/workflows/[id]/restore", () => R.restore.POST(req("/api/workflows/builtin:video/restore", "POST"), ctxOf("builtin:video"))],
    ["POST /api/workflows/[id]/run", () => R.run.POST(req("/api/workflows/builtin:video/run", "POST", { inputs: { clip: CLIP, character: ELENA } }), ctxOf("builtin:video"))],
    ["GET /api/workflows/runs", () => R.runs.GET(req("/api/workflows/runs"))],
    ["GET /api/workflows/runs/[id]", () => R.runOne.GET(req(`/api/workflows/runs/${R0}`), ctxOf(R0))],
    ["DELETE /api/workflows/runs/[id]", () => R.runOne.DELETE(req(`/api/workflows/runs/${R0}`, "DELETE"), ctxOf(R0))],
    ["POST /api/workflows/runs/[id]/continue", () => R.cont.POST(req(`/api/workflows/runs/${R0}/continue`, "POST"), ctxOf(R0))],
    ["GET /api/workflows/presets", () => R.presets.GET(req("/api/workflows/presets"))],
    ["POST /api/workflows/presets", () => R.presets.POST(req("/api/workflows/presets", "POST", { workflow: "builtin:video", name: "x", values: {} }))],
    ["DELETE /api/workflows/presets/[id]", () => R.presetOne.DELETE(req(`/api/workflows/presets/${PRESET_ID}`, "DELETE"), ctxOf(PRESET_ID))],
    ["GET /api/workflows/export/[id]", () => R.exp.GET(req("/api/workflows/export/builtin:video"), ctxOf("builtin:video"))],
    ["POST /api/workflows/import", () => R.imp.POST(req("/api/workflows/import", "POST", undefined, JSON.stringify(EI.exportWorkflow(LLM_ONLY))))],
    ["POST /api/workflows/run-definition", () => R.runDef.POST(req("/api/workflows/run-definition", "POST", { definition: LLM_ONLY, inputs: { topic: "x" } }))],
  ];
  for (const [name, run] of cases) {
    reset();
    user = null;
    const r = await read(run());
    check(`B ${name}: 401 not signed in, nothing else touched`, r.status === 401 && r.body?.error === "not signed in" && same(log, ["requireUser"]), { status: r.status, body: r.body, log });
  }
}

// ── C the library ─────────────────────────────────────────────────────────────────────────────────────────────
{
  reset();
  const r = await read(R.library.GET(req("/api/workflows")));
  const b = r.body;
  check("C GET /api/workflows: 200, no-store", r.status === 200 && r.headers.get("cache-control") === "no-store", r.status);
  check("C the built-ins as builtin:<slug>, read-only, id null, not hidden", same(b.builtins.map((x: Any) => [x.ref, x.id, x.readOnly, x.slug, x.hidden]), [["builtin:video", null, true, "builtin:video", false], ["builtin:upscale", null, true, "builtin:upscale", false]]), b.builtins);
  check("C a built-in's card: inputs as declared, steps with paid, outputs", same(b.builtins[0].inputs[0], { key: "clip", type: "video", label: "Clip", required: true, widget: "clip", maxSeconds: 14 }) &&
    same(b.builtins[0].steps, [{ key: "read", kind: "llm", title: "Read the notes", paid: false }, { key: "gen", kind: "core.wan", title: "Wan 3.0", paid: true }]) && b.builtins[0].outputs[0].key === "video", b.builtins[0]);
  const refs = b.workflows.map((w: Any) => w.ref).sort();
  check("C the user's live workflows (the archived one left out), ref = id, not read-only", same(refs, [MINE_ID, LLM_ID, BROKEN_ID, GPU_ID].sort()) && b.workflows.every((w: Any) => w.readOnly === false && w.id === w.ref), refs);
  const mine = b.workflows.find((w: Any) => w.id === MINE_ID);
  check("C a saved card: slug, version, createdBy, updatedAt; a sub-workflow step has no paid flag", mine.slug === "trending-elena" && mine.version === 1 && mine.createdBy === "agent" && !!mine.updatedAt && !("paid" in mine.steps[0]), mine);
  check("C the presets: { id, name, workflow (ref), values, characterId }", b.presets.length === 1 && b.presets[0].workflow === "builtin:video" && b.presets[0].characterId === ELENA && same(b.presets[0].values, { character: ELENA, resolution: "720p" }), b.presets);
  check("C count (+ hiddenBuiltins) + no nodes without ?nodes=1", same(b.count, { builtins: 2, hiddenBuiltins: 0, workflows: 4, presets: 1 }) && !("nodes" in b), b.count);
  check("C a saved card has no `hidden` (the system cards only)", b.workflows.every((w: Any) => !("hidden" in w)), b.workflows.map((w: Any) => w.hidden));
  const n = await read(R.library.GET(req("/api/workflows?nodes=1")));
  const kinds = (n.body.nodes ?? []).map((x: Any) => x.kind);
  check("C ?nodes=1: every step kind", same(kinds, Object.keys(REG)), kinds);
  const llm = n.body.nodes.find((x: Any) => x.kind === "llm");
  check("C a node: its fields (the hidden one left out), outputs, paid", same(llm.inputs.map((f: Any) => f.name), ["prompt", "model"]) && llm.paid === false && llm.outputs.length === 2, llm);
  const gpu = n.body.nodes.find((x: Any) => x.kind === "gpu");
  const wan = n.body.nodes.find((x: Any) => x.kind === "core.wan");
  check("C node words lose the host's / provider's name", !PROVIDER.test(JSON.stringify(n.body.nodes)) && /GPU/.test(gpu.description) && wan.inputs[2].options[1].label.startsWith("720P"), { gpu: gpu.description, opt: wan.inputs[2].options });

  // C' — slice AD: the adaptive kinds
  check("C' ?nodes=1: the adaptive kinds flagged (adaptive + \"pass model=<id>\" / \"worker=<id>\"), their ports the base; the others not",
    llm.adaptive === true && /model=<id>/.test(llm.ports) && gpu.adaptive === true && /worker=<id>/.test(gpu.ports) && !("adaptive" in wan) && same(llm.inputs.map((f: Any) => f.name), ["prompt", "model"]), { llm, gpu: gpu.ports });
  SHAPE_CALLS.length = 0;
  const see = await read(R.library.GET(req("/api/workflows?nodes=1&model=see")));
  const sn = see.body.nodes ?? [];
  check("C' &model=see: only the kinds the model shapes (llm), its EXACT ports — the model, inputs drawn (kind / accept / options / default / label), the hidden left out, outputs",
    see.status === 200 && same(sn.map((x: Any) => x.kind), ["llm"]) && same(sn[0].model, { id: "see", name: "See 1", vendor: "Acme" }) &&
    same(sn[0].inputs.map((f: Any) => f.name), ["model", "prompt", "images"]) && sn[0].inputs[2].kind === "uploads" && sn[0].inputs[2].accept === "image" &&
    sn[0].inputs[2].label === "images" && sn[0].inputs[0].default === "google/gemini-3.8-flash" && sn[0].inputs[0].options.length === 2 &&
    same(sn[0].outputs, [{ key: "text", type: "text" }]) && sn[0].adaptive === true && same(SHAPE_CALLS, [{ model: "see" }]), sn);
  check("C' a default that links the provider is dropped; option labels scrubbed", !("default" in sn[0].inputs[2]) && sn[0].inputs[0].options[0].label === "See 1" && !PROVIDER.test(see.text), see.text.match(/.{30}(atlas|openrouter|runpod).{30}/i)?.[0]);
  const blind = (await read(R.library.GET(req("/api/workflows?nodes=1&model=blind")))).body.nodes[0];
  check("C' &model=blind: no images port (the model does not read pictures)", same(blind.inputs.map((f: Any) => f.name), ["model", "prompt"]) && blind.model.name === "Blind 1", blind);
  const both = await read(R.library.GET(req("/api/workflows?nodes=1&model=nope&worker=qwen21-bfs")));
  const bn = both.body.nodes ?? [];
  check("C' &model=nope&worker=qwen21-bfs: the gpu shaped first, the llm with its problem last (scrubbed), model null",
    same(bn.map((x: Any) => x.kind), ["gpu", "llm"]) && same(bn[0].inputs.map((f: Any) => f.name), ["worker", "canvas"]) && bn[0].model.name === "Qwen 2.1 swap" &&
    !("problems" in bn[0]) && bn[1].model === null && same(bn[1].inputs.map((f: Any) => f.name), ["model"]) && /^No LLM "nope"/.test(bn[1].problems[0]) && !PROVIDER.test(both.text), bn);
  const plain = await read(R.library.GET(req("/api/workflows?model=see")));
  check("C' a selector without ?nodes=1 lists no nodes", plain.status === 200 && !("nodes" in plain.body));
  VALIDATE_OPTS.length = 0;
  await read(R.library.POST(req("/api/workflows", "POST", { definition: { ...LLM_ONLY, name: "Shaped check" } })));
  check("C' a save validates with resolveShapes: true (the exact ports)", VALIDATE_OPTS.length === 1 && VALIDATE_OPTS[0]?.resolveShapes === true && VALIDATE_OPTS[0]?.userId === UID, VALIDATE_OPTS);
}

// ── C (follow-up) the cards: inputs as declared, createdBy, step ids, runs ───────────────────────────────────────
{
  reset();
  const at0 = (ms: number) => iso(NOW0 - ms);
  const B1 = "d0000000-0000-4000-8000-0000000000f0";
  st.runs.set("d0000000-0000-4000-8000-0000000000f1", runRow({ id: "d0000000-0000-4000-8000-0000000000f1", created_at: at0(5000) }));
  st.runs.set("d0000000-0000-4000-8000-0000000000f2", runRow({ id: "d0000000-0000-4000-8000-0000000000f2", created_at: at0(1000), status: "done" }));
  st.runs.set(B1, runRow({ id: B1, workflow_id: MINE_ID, workflow_slug: "trending-elena", items: [{}, {}], created_at: at0(3000) }));
  for (const i of [0, 1]) {
    const id = `d0000000-0000-4000-8000-0000000000f${3 + i}`;
    st.runs.set(id, runRow({ id, workflow_id: MINE_ID, workflow_slug: "trending-elena", parent_run_id: B1, item_index: i, created_at: at0(2900) }));
  }
  st.runs.set("d0000000-0000-4000-8000-0000000000f5", runRow({ id: "d0000000-0000-4000-8000-0000000000f5", workflow_id: null, workflow_slug: null, created_at: at0(2000) }));
  st.runs.set("d0000000-0000-4000-8000-0000000000f6", runRow({ id: "d0000000-0000-4000-8000-0000000000f6", user_id: OTHER, workflow_id: LLM_ID, workflow_slug: "captions", created_at: at0(10) }));
  let r = await read(R.library.GET(req("/api/workflows")));
  const card = (ref: string) => [...r.body.builtins, ...r.body.workflows].find((c: Any) => c.ref === ref);
  const vid = card("builtin:video");
  check("C+ inputs as declared: the whole InputSpec (default, options, maxLength, maxSeconds), required a boolean",
    same(vid.inputs, VIDEO_DEF.inputs.map((i) => ({ ...i, required: i.required === true }))) && vid.inputs[2].default === "" && same(vid.inputs[3].options, ["480p", "720p"]), vid.inputs);
  const gpu = card(GPU_ID);
  check("C+ … item, min / max / step, minItems / maxItems, roles, widget, advanced kept",
    same(gpu.inputs, GPU_DEF.inputs.map((i) => ({ ...i, required: i.required === true }))) && gpu.inputs[1].item === "character" && gpu.inputs[1].maxItems === 3 &&
    same(gpu.inputs[1].roles, ["face", "body"]) && gpu.inputs[2].advanced === true && gpu.inputs[3].max === 200, gpu.inputs);
  check("C+ createdBy: system for a built-in (no createdAt), the row's for a saved one",
    vid.createdBy === "system" && !("createdAt" in vid) && card(MINE_ID).createdBy === "agent" && card(LLM_ID).createdBy === "user" && !("agent" in card(MINE_ID)), [vid.createdBy, card(MINE_ID).createdBy]);
  check("C+ a step's literal ids: worker (gpu), model (an llm's literal), a reference → none",
    same(gpu.steps, [{ key: "swap", kind: "gpu", title: "GPU · Qwen", paid: true, worker: "qwen21-bfs" }, { key: "cap", kind: "llm", paid: false }]) &&
    card(LLM_ID).steps[0].model === "google/gemini-3.8-flash", gpu.steps);
  check("C+ a { $literal } model unwrapped; a sub-workflow step names its workflow; no `with` on any step",
    card("builtin:upscale").steps[0].model === "byteplus/video/upscaler" && card(MINE_ID).steps[0].workflow === "builtin:video" &&
    [...r.body.builtins, ...r.body.workflows].every((c: Any) => c.steps.every((x: Any) => !("with" in x))), [card("builtin:upscale").steps, card(MINE_ID).steps]);
  check("C+ runs + lastRunAt: a built-in's runs (2, the newest), a batch once (its children not counted)",
    vid.runs === 2 && vid.lastRunAt === at0(1000) && card(MINE_ID).runs === 1 && card(MINE_ID).lastRunAt === at0(3000), [vid.runs, vid.lastRunAt, card(MINE_ID).runs]);
  check("C+ never run → runs 0, lastRunAt null (another user's run and a definition run as is not counted)",
    card("builtin:upscale").runs === 0 && card("builtin:upscale").lastRunAt === null && card(LLM_ID).runs === 0 && card(LLM_ID).lastRunAt === null && card(GPU_ID).runs === 0, card(LLM_ID));
  const qs = runsQueries.filter((q) => q.table === "workflow_runs");
  check("C+ readRunStats: workflow_runs, three columns, this user, parents only, newest first, paged until a short page",
    qs.length === 3 && qs.every((q) => q.select === "workflow_id, workflow_slug, created_at" && same(q.filters, [["eq", "user_id", UID], ["is", "parent_run_id", null]]) && same(q.order, ["created_at", false])) &&
    same(qs.map((q) => q.range), [[0, 1], [2, 3], [4, 5]]) && at("runStats") >= 0, qs);

  reset();
  st.runs.set("d0000000-0000-4000-8000-0000000000f1", runRow({ id: "d0000000-0000-4000-8000-0000000000f1", created_at: at0(5000) }));
  st.runs.set("d0000000-0000-4000-8000-0000000000f2", runRow({ id: "d0000000-0000-4000-8000-0000000000f2", created_at: at0(1000) }));
  st.runs.set("d0000000-0000-4000-8000-0000000000f5", runRow({ id: "d0000000-0000-4000-8000-0000000000f5", workflow_id: null, workflow_slug: null, created_at: at0(2000) }));
  st.runs.set(B1, runRow({ id: B1, workflow_id: MINE_ID, workflow_slug: "trending-elena", created_at: at0(3000) }));
  statsOpts = { pageSize: 2, maxRows: 3 };
  r = await read(R.library.GET(req("/api/workflows")));
  check("C+ stopped at maxRows: a card seen → runs null (a floor), lastRunAt right; one not seen → neither field",
    card("builtin:video").runs === null && card("builtin:video").lastRunAt === at0(1000) && card(MINE_ID).runs === null && card(MINE_ID).lastRunAt === at0(3000) &&
    !("runs" in card("builtin:upscale")) && !("lastRunAt" in card(LLM_ID)) && same(runsQueries.map((q) => q.range), [[0, 1], [2, 2]]), [card("builtin:video"), runsQueries.map((q) => q.range)]);
  const direct = await H.readRunStats(runsAdmin, UID, { pageSize: 10 });
  check("C+ readRunStats direct: one short page → complete", direct.complete === true && direct.byRef.get("builtin:video")?.runs === 2 && direct.byRef.size === 2, [...direct.byRef]);

  reset();
  statsFail = true;
  r = await read(R.library.GET(req("/api/workflows")));
  check("C+ the stats read fails → still 200, no runs / lastRunAt on any card (the library counts its list)",
    r.status === 200 && [...r.body.builtins, ...r.body.workflows].every((c: Any) => !("runs" in c) && !("lastRunAt" in c)) && !PROVIDER.test(r.text), r.status);

  reset();
  const prev = engine.builtins;
  engine.builtins = () => ({ video: { ...VIDEO_DEF, inputs: [{ ...VIDEO_DEF.inputs[0], label: "Clip for Atlas Cloud", description: "Sent on Atlas Cloud.", note: "≈ $0.01 · OpenRouter" }] } });
  r = await read(R.library.GET(req("/api/workflows")));
  engine.builtins = prev;
  const i0 = r.body.builtins[0].inputs[0];
  check("C+ a built-in's input words lose the provider's names", i0.label === "Clip for" && i0.description === "Sent." && !PROVIDER.test(r.text), i0);
}

// ── D POST /api/workflows ─────────────────────────────────────────────────────────────────────────────────────
{
  reset();
  let r = await read(R.library.POST(req("/api/workflows", "POST", undefined, "{not json")));
  check("D a body that is not JSON → 400, nothing saved", r.status === 400 && /definition/.test(r.body.error) && calls.save.length === 0, r.body);
  r = await read(R.library.POST(req("/api/workflows", "POST", { name: "x" })));
  check("D no definition → 400", r.status === 400 && calls.save.length === 0, r.body);
  r = await read(R.library.POST(req("/api/workflows", "POST", { definition: BROKEN_DEF })));
  check("D an invalid definition → 400, the words (nothing was saved) + every problem with its path, not saved",
    r.status === 400 && r.body.error === "The workflow is not valid — 1 problem; nothing was saved." && same(r.body.errors.map((e: Any) => e.path), ["steps[0].with.prompt"]) && calls.save.length === 0 && !has("saveWorkflow"), r.body);
  check("D the problem's words lose the provider's name", !PROVIDER.test(r.text), r.text);
  r = await read(R.library.POST(req("/api/workflows", "POST", { definition: { ...MINE_DEF, slug: undefined, name: "Beach reels" } })));
  check("D a valid one → 200 { id, ref, slug, name, version 1, saved }", r.status === 200 && r.body.version === 1 && r.body.slug === "beach-reels" && r.body.ref === r.body.id && r.body.saved === "new workflow", r.body);
  check("D validated with the user and the sub-workflows read ahead (loadResolver before validate)", at("loadResolver") >= 0 && at("loadResolver") < at(`validate:${UID}`) && at(`validate:${UID}`) < at("saveWorkflow"), log);
  check("D saved AS WRITTEN (the sub-workflow stays a reference), createdBy user", calls.save[0].createdBy === "user" && calls.save[0].definition.steps[0].kind === "workflow" && calls.save[0].userId === UID, calls.save[0]);
  r = await read(R.library.POST(req("/api/workflows", "POST", { definition: MINE_DEF })));
  check("D a slug the user has → 409 with the store's words", r.status === 409 && /slug "trending-elena"/.test(r.body.error), r.body);
}

// ── E one workflow ────────────────────────────────────────────────────────────────────────────────────────────
{
  reset();
  let r = await read(R.one.GET(req("/api/workflows/builtin:video"), ctxOf("builtin:video")));
  check("E GET builtin:video → the definition, read-only, not hidden, the system note", r.status === 200 && r.body.ref === "builtin:video" && r.body.id === null && r.body.readOnly === true &&
    same(r.body.definition, VIDEO_DEF) && r.body.hidden === false && r.body.note === S0.SYSTEM_WORDS.readOnly && r.body.note === "A system workflow — your first edit saves a copy of your own.", r.body);
  check("E … the steps (paid), the order, the estimate with the defaults (clean words), no problems",
    same(r.body.order, ["read", "gen"]) && r.body.estimate?.usd === 0.37 && r.body.problems === null && r.body.steps[1].paid === true && !PROVIDER.test(r.text), r.body.estimate);
  check("E … the defaults priced in preset mode", has("presetValues:preset") && has("estimate:0"), log);
  r = await read(R.one.GET(req(`/api/workflows/${enc("builtin:video")}`), ctxOf(enc("builtin:video"))));
  check("E an encoded builtin%3Avideo resolves too", r.status === 200 && r.body.ref === "builtin:video", r.body);
  r = await read(R.one.GET(req(`/api/workflows/${MINE_ID}`), ctxOf(MINE_ID)));
  check("E GET by id: not read-only, createdBy, the definition as stored (the sub-workflow a reference), the expanded order",
    r.status === 200 && r.body.readOnly === false && r.body.createdBy === "agent" && r.body.definition.steps[0].kind === "workflow" && same(r.body.order, ["v__read", "v__gen"]) && !("note" in r.body) && !("hidden" in r.body), r.body);
  r = await read(R.one.GET(req("/api/workflows/trending-elena"), ctxOf("trending-elena")));
  check("E GET by slug", r.status === 200 && r.body.id === MINE_ID, r.body);
  r = await read(R.one.GET(req("/api/workflows/nope"), ctxOf("nope")));
  check("E GET unknown → 404 noSuchWorkflow", r.status === 404 && r.body.error === T.WORKFLOW_WORDS.noSuchWorkflow("nope"), r.body);
  r = await read(R.one.GET(req("/api/workflows/builtin:nope"), ctxOf("builtin:nope")));
  check("E GET builtin:nope → 404", r.status === 404, r.body);
  r = await read(R.one.GET(req(`/api/workflows/${BROKEN_ID}`), ctxOf(BROKEN_ID)));
  check("E a stored definition that no longer validates: 200, its problems, no estimate", r.status === 200 && r.body.estimate === null && r.body.problems?.[0]?.path === "steps[0].with.prompt" && !PROVIDER.test(r.text), r.body);

  reset();
  r = await read(R.one.PATCH(req(`/api/workflows/${LLM_ID}`, "PATCH", { definition: { ...LLM_ONLY, name: "Captions v2" } }), ctxOf(LLM_ID)));
  check("E PATCH → a new version (2), saved with its id", r.status === 200 && r.body.version === 2 && r.body.name === "Captions v2" && r.body.saved === "new version" && calls.save[0].id === LLM_ID && calls.save[0].createdBy === "user", r.body);
  r = await read(R.one.PATCH(req(`/api/workflows/${LLM_ID}`, "PATCH", { definition: BROKEN_DEF }), ctxOf(LLM_ID)));
  check("E PATCH invalid → 400 with paths, the version unchanged", r.status === 400 && r.body.errors?.[0]?.path === "steps[0].with.prompt" && calls.save.length === 1 && st.workflows.get(LLM_ID)!.version === 2, r.body);
  r = await read(R.one.PATCH(req(`/api/workflows/${LLM_ID}`, "PATCH", { name: "x" }), ctxOf(LLM_ID)));
  check("E PATCH without a definition → 400", r.status === 400, r.body);
  r = await read(R.one.PATCH(req(`/api/workflows/${fresh("e")}`, "PATCH", { definition: LLM_ONLY }), ctxOf("e0000000-0000-4000-8000-00000000ffff")));
  check("E PATCH unknown → 404", r.status === 404 && /No workflow/.test(r.body.error), r.body);
  r = await read(R.one.DELETE(req(`/api/workflows/${LLM_ID}`, "DELETE"), ctxOf(LLM_ID)));
  check("E DELETE → archived", r.status === 200 && same(r.body, { id: LLM_ID, archived: true }) && !!st.workflows.get(LLM_ID)!.archived_at, r.body);
  r = await read(R.one.GET(req(`/api/workflows/${LLM_ID}`), ctxOf(LLM_ID)));
  const again = await read(R.one.DELETE(req(`/api/workflows/${LLM_ID}`, "DELETE"), ctxOf(LLM_ID)));
  check("E an archived one: GET 404, DELETE again 404", r.status === 404 && again.status === 404, [r.status, again.status]);
}

// ── L the system library (SL, 2026-10-07): hide / restore / copy-on-edit ─────────────────────────────────────
{
  reset();
  const lib = async (q = "") => (await read(R.library.GET(req(`/api/workflows${q}`)))).body;
  const markers = () => [...st.workflows.values()].filter((w) => isMarker(w, UID));
  let r = await read(R.one.DELETE(req("/api/workflows/builtin:video", "DELETE"), ctxOf("builtin:video")));
  check("L DELETE builtin:video → 200 { ref, hidden: true, name, note } — hidden, nothing archived",
    r.status === 200 && same(r.body, { ref: "builtin:video", hidden: true, name: "Video", note: "Video is hidden — Show system workflows brings it back." }) &&
      r.body.note === S0.SYSTEM_WORDS.hidden("Video") && has("hide:video") && !has("archive:"), { body: r.body, log });
  check("L … hideSystemWorkflow given the slug, the system definition and the route's clock", same(calls.hide, [{ uid: UID, slug: "video", name: "Video", now: "function" }]), calls.hide);
  check("L … one marker row (created_by system, archived, the definition)", markers().length === 1 && markers()[0].slug === "video" && same(markers()[0].definition, VIDEO_DEF), markers());
  r = await read(R.one.DELETE(req(`/api/workflows/${enc("builtin:video")}`, "DELETE"), ctxOf(enc("builtin:video"))));
  check("L DELETE it again (encoded) → the same answer, still one marker", r.status === 200 && r.body.hidden === true && r.body.ref === "builtin:video" && markers().length === 1, r.body);
  r = await read(R.one.DELETE(req("/api/workflows/builtin:nope", "DELETE"), ctxOf("builtin:nope")));
  check("L DELETE builtin:nope → 404 noSuchWorkflow, nothing hidden", r.status === 404 && r.body.error === T.WORKFLOW_WORDS.noSuchWorkflow("builtin:nope") && calls.hide.length === 2, r.body);

  let b = await lib();
  check("L the library leaves the hidden one out; count.builtins = the shown, count.hiddenBuiltins = 1",
    same(b.builtins.map((x: Any) => [x.ref, x.hidden]), [["builtin:upscale", false]]) && same(b.count, { builtins: 1, hiddenBuiltins: 1, workflows: 4, presets: 1 }), b.count);
  check("L … the marker is never one of the user's workflows", b.workflows.every((w: Any) => w.createdBy !== "system" && w.slug !== "video"), b.workflows.map((w: Any) => w.slug));
  b = await lib("?hidden=1");
  check("L ?hidden=1 → every system card, the hidden one flagged; the counts the same idea (shown 2, hidden 1)",
    same(b.builtins.map((x: Any) => [x.ref, x.hidden, x.readOnly, x.createdBy]), [["builtin:video", true, true, "system"], ["builtin:upscale", false, true, "system"]]) &&
      same(b.count, { builtins: 2, hiddenBuiltins: 1, workflows: 4, presets: 1 }), b.builtins);
  r = await read(R.one.GET(req("/api/workflows/builtin:video"), ctxOf("builtin:video")));
  check("L GET a hidden system workflow → 200, hidden true, the system note (it still opens and runs)",
    r.status === 200 && r.body.hidden === true && r.body.note === S0.SYSTEM_WORDS.readOnly && r.body.readOnly === true, r.body);

  r = await read(R.restore.POST(req("/api/workflows/builtin:video/restore", "POST"), ctxOf("builtin:video")));
  check("L POST …/restore → 200 { ref, restored: true, name }, the marker gone", r.status === 200 && same(r.body, { ref: "builtin:video", restored: true, name: "Video" }) && markers().length === 0 && has("restore:video"), r.body);
  b = await lib();
  check("L … back in the library", same(b.builtins.map((x: Any) => [x.ref, x.hidden]), [["builtin:video", false], ["builtin:upscale", false]]) && b.count.hiddenBuiltins === 0, b.count);
  r = await read(R.restore.POST(req(`/api/workflows/${enc("builtin:video")}/restore`, "POST"), ctxOf(enc("builtin:video"))));
  check("L restore again (encoded) → restored false", r.status === 200 && r.body.restored === false, r.body);
  const n0 = log.filter((l) => l.startsWith("restore:")).length;
  r = await read(R.restore.POST(req(`/api/workflows/${LLM_ID}/restore`, "POST"), ctxOf(LLM_ID)));
  const nope = await read(R.restore.POST(req("/api/workflows/builtin:nope/restore", "POST"), ctxOf("builtin:nope")));
  check("L restore of a saved workflow's id / builtin:nope → 404 with words, nothing restored",
    r.status === 404 && /system workflow/.test(r.body.error) && nope.status === 404 && nope.body.error === T.WORKFLOW_WORDS.noSuchWorkflow("builtin:nope") &&
      log.filter((l) => l.startsWith("restore:")).length === n0, [r.body, nope.body]);

  // copy-on-edit
  reset();
  const edited: WorkflowDefinition = { ...VIDEO_DEF, steps: [VIDEO_DEF.steps[0], { ...VIDEO_DEF.steps[1], title: "Wan 3.0 · mine" }] };
  r = await read(R.one.PATCH(req("/api/workflows/builtin:video", "PATCH", { definition: edited }), ctxOf("builtin:video")));
  const c1 = calls.save[0];
  check("L PATCH builtin:video → 201 { id, ref = id, slug \"video\", name, version 1, saved: \"copy\", copiedFrom, note }",
    r.status === 201 && r.body.ref === r.body.id && r.body.slug === "video" && r.body.version === 1 && r.body.name === "Video" && r.body.saved === "copy" &&
      r.body.copiedFrom === "builtin:video" && r.body.note === "Saved as a copy — Video (yours)." && r.body.note === S0.SYSTEM_WORDS.copied("Video"), r.body);
  check("L … saveWorkflow given copyOf, createdBy user, NO id, the definition as sent",
    !!c1 && c1.copyOf === "builtin:video" && c1.createdBy === "user" && c1.userId === UID && !("id" in c1) && c1.definition.steps[1].title === "Wan 3.0 · mine", c1);
  check("L … checked first (the sub-workflows read ahead, the user's validation), then saved",
    at("loadResolver") >= 0 && at("loadResolver") < at(`validate:${UID}`) && at(`validate:${UID}`) < at("saveWorkflow") && VALIDATE_OPTS.at(-1)?.resolveShapes === true, log);
  const copy = st.workflows.get(r.body.id)!;
  check("L … the new row is the user's (created_by user, live), the system one untouched", copy.user_id === UID && copy.created_by === "user" && !copy.archived_at && BUILTINS.video === VIDEO_DEF && VIDEO_DEF.steps[1].title === "Wan 3.0", copy);
  const second = await read(R.one.PATCH(req(`/api/workflows/${enc("builtin:video")}`, "PATCH", { definition: VIDEO_DEF }), ctxOf(enc("builtin:video"))));
  check("L a second copy (encoded ref) → slug \"video-2\"", second.status === 201 && second.body.slug === "video-2" && second.body.copiedFrom === "builtin:video", second.body);
  r = await read(R.one.GET(req("/api/workflows/video"), ctxOf("video")));
  check("L the bare slug \"video\" now reaches the user's copy (not read-only, no system note)", r.status === 200 && r.body.id === copy.id && r.body.readOnly === false && !("note" in r.body), r.body);
  b = await lib();
  check("L the library: the system card + the two copies (yours)", b.builtins.length === 2 && b.workflows.filter((w: Any) => w.name === "Video").length === 2 && b.count.workflows === 6, b.count);
  const saves = calls.save.length;
  r = await read(R.one.PATCH(req("/api/workflows/builtin:video", "PATCH", { definition: BROKEN_DEF }), ctxOf("builtin:video")));
  check("L PATCH builtin:video with an invalid definition → 400 with paths, nothing saved", r.status === 400 && r.body.errors?.[0]?.path === "steps[0].with.prompt" && calls.save.length === saves, r.body);
  r = await read(R.one.PATCH(req("/api/workflows/builtin:video", "PATCH", { name: "x" }), ctxOf("builtin:video")));
  check("L PATCH builtin:video without a definition → 400, nothing saved", r.status === 400 && /definition/.test(r.body.error) && calls.save.length === saves, r.body);
  r = await read(R.one.PATCH(req("/api/workflows/builtin:nope", "PATCH", { definition: VIDEO_DEF }), ctxOf("builtin:nope")));
  check("L PATCH builtin:nope → 404 noSuchWorkflow, nothing saved", r.status === 404 && r.body.error === T.WORKFLOW_WORDS.noSuchWorkflow("builtin:nope") && calls.save.length === saves, r.body);
  user = { id: OTHER };
  r = await read(R.one.PATCH(req("/api/workflows/builtin:upscale", "PATCH", { definition: UPSCALE_DEF }), ctxOf("builtin:upscale")));
  check("L another account's copy → its own row, slug \"upscale\"", r.status === 201 && r.body.slug === "upscale" && st.workflows.get(r.body.id)?.user_id === OTHER, r.body);
  user = { id: UID };
}

// ── F run ─────────────────────────────────────────────────────────────────────────────────────────────────────
const runReq = (ref: string, body: unknown) => R.run.POST(req(`/api/workflows/${enc(ref)}/run`, "POST", body), ctxOf(enc(ref)));
{
  reset();
  let r = await read(runReq("builtin:video", { inputs: { character: ELENA } }));
  check("F a refusal from presetValuesFor (a required input) → 400 with the path inputs.clip; nothing created, nothing advanced",
    r.status === 400 && same(r.body.errors.map((e: Any) => e.path), ["inputs.clip"]) && /^Not run: inputs\.clip/.test(r.body.error) && calls.create.length === 0 && calls.advance.length === 0 && !has("estimate"), r.body);
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA, bogus: 1, resolution: "4k" } }));
  check("F every value problem at once (an unknown key, a bad option) → 400, nothing created", r.status === 400 && r.body.errors.length === 2 &&
    same(r.body.errors.map((e: Any) => e.path).sort(), ["inputs.bogus", "inputs.resolution"]) && /2 problems/.test(r.body.error) && calls.create.length === 0, r.body);

  reset();
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA.toUpperCase() }, dryRun: true }));
  check("F dryRun → 200 { dryRun, workflow, inputs (defaults filled), order, steps, estimate }; NOTHING created or advanced",
    r.status === 200 && r.body.dryRun === true && r.body.workflow.ref === "builtin:video" && r.body.inputs.character === ELENA && r.body.inputs.resolution === "480p" &&
    same(r.body.order, ["read", "gen"]) && r.body.estimate.usd === 0.37 && calls.create.length === 0 && calls.advance.length === 0 && !has("createRun"), r.body);
  check("F dryRun's estimate words lose the provider's names", !PROVIDER.test(r.text), r.body.estimate);

  reset();
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA }, characterId: ELENA.toUpperCase(), note: "  beach set  " }));
  const order = ["resolve:builtin:video", "loadResolver", `validate:${UID}`, `ownsCharacter:${ELENA}`, "presetValues:run", "estimate:0", "createRun", "advanceRun:"];
  const idx = order.map(at);
  check("F THE ORDER: resolve → validate → character → values (run mode) → estimate → createRun → advanceRun", idx.every((x, i) => x >= 0 && (i === 0 || x > idx[i - 1])), { idx, log });
  const c0 = calls.create[0];
  check("F createRun: the built-in (id null, slug builtin:video), the EXPANDED definition, the values, params { source: studio, note, characterId }",
    c0.workflow.id === null && c0.workflow.slug === "builtin:video" && same(c0.workflow.definition.steps.map((s: Any) => s.key), ["read", "gen"]) &&
    same(c0.inputs, { clip: CLIP, character: ELENA, notes: "", resolution: "480p" }) && same(c0.params, { source: "studio", note: "beach set", characterId: ELENA }) &&
    c0.characterId === ELENA && c0.presetId === null && c0.stopAfter === null && c0.estimate.usd === 0.37 && c0.userId === UID && !("items" in c0) && !("id" in c0), c0);
  check("F advanceRun bounded to 120 s, source ui (≥ 45 s: a paid step can start here)", calls.advance.length === 1 && calls.advance[0].budgetMs === 120_000 && calls.advance[0].source === "ui", calls.advance);
  check("F the answer { id, status, workflow, steps (the job linked), counts, estimate, advanced }", r.status === 200 && r.body.status === "running" && r.body.workflow.ref === "builtin:video" &&
    r.body.steps.length === 2 && r.body.steps[1].generationId === GEN && r.body.steps[0].status === "done" && r.body.counts.done === 1 && r.body.estimate.usd === 0.37 && r.body.advanced === true && st.runs.has(r.body.id), r.body);
  check("F the run's answer has no provider name", !PROVIDER.test(r.text), r.text);

  reset();
  onCreate = () => {
    clock += 200_000; // slow reads before the row: 80 s of the route's 280 left
  };
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA } }));
  check("F the budget stays inside the route's time (280 − 200 − 5 = 75 s)", r.status === 200 && calls.advance[0]?.budgetMs === 75_000, calls.advance);
  reset();
  onCreate = () => {
    clock += 279_000;
  };
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA } }));
  check("F no time left → no advance, the run exists (the tick takes it), advanced false", r.status === 200 && calls.advance.length === 0 && r.body.advanced === false && r.body.status === "queued", r.body);
  reset();
  onAdvance = () => {
    throw new Error("lease lost on Atlas Cloud");
  };
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA } }));
  check("F an advance that throws → still 200 (the run exists), advanced false", r.status === 200 && r.body.advanced === false && st.runs.size === 1, r.body);

  reset();
  r = await read(runReq("builtin:video", { inputs: { character: ELENA }, items: [{ clip: CLIP }, { clip: CLIP2, resolution: "720p" }], concurrency: 3 }));
  const cb = calls.create[0];
  check("F a batch: values per item (run mode ×2), the estimate over both, createRun items complete + concurrency",
    r.status === 200 && log.filter((l) => l === "presetValues:run").length === 2 && has("estimate:2") && cb.items.length === 2 && cb.items[1].resolution === "720p" &&
    cb.items[0].character === ELENA && cb.items[0].notes === "" && cb.concurrency === 3 && same(cb.inputs, { character: ELENA }) && r.body.children === 2 && r.body.estimate.items === 2, { cb, body: r.body });
  reset();
  r = await read(runReq("builtin:video", { inputs: { character: ELENA }, items: [{ clip: CLIP }, { resolution: "720p" }] }));
  check("F a batch item's problem → 400 with items[1].clip, nothing created", r.status === 400 && same(r.body.errors.map((e: Any) => e.path), ["items[1].clip"]) && calls.create.length === 0, r.body);
  log.length = 0;
  r = await read(runReq("builtin:video", { items: Array.from({ length: 101 }, () => ({ clip: CLIP })) }));
  check("F 101 items → 400 tooManyItems, nothing read", r.status === 400 && r.body.error === T.WORKFLOW_WORDS.tooManyItems && !has("resolve:") && calls.create.length === 0, r.body);

  reset();
  r = await read(runReq("builtin:video", { presetId: PRESET_ID, inputs: { clip: CLIP } }));
  const cp = calls.create[0];
  check("F a preset: its values under the body's, its character, its id on the run", r.status === 200 && at(`getPreset:${PRESET_ID}`) < at("resolve:") &&
    same(cp.inputs, { clip: CLIP, character: ELENA, notes: "", resolution: "720p" }) && cp.presetId === PRESET_ID && cp.characterId === ELENA && cp.params.characterId === ELENA && cp.estimate.usd === 0.73, cp);
  reset();
  r = await read(runReq("builtin:upscale", { presetId: PRESET_ID, inputs: { source: CLIP } }));
  check("F a preset of another workflow → 400, nothing created", r.status === 400 && /another workflow/.test(r.body.error) && calls.create.length === 0, r.body);
  r = await read(runReq("builtin:video", { presetId: "b0000000-0000-4000-8000-00000000ffff", inputs: { clip: CLIP } }));
  check("F an unknown preset → 404", r.status === 404 && /No preset/.test(r.body.error) && calls.create.length === 0, r.body);
  r = await read(runReq("builtin:nope", { inputs: {} }));
  check("F an unknown workflow → 404 noSuchWorkflow", r.status === 404 && r.body.error === T.WORKFLOW_WORDS.noSuchWorkflow("builtin:nope"), r.body);
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA }, characterId: THEIRS }));
  check("F a character not the user's → 404, nothing created", r.status === 404 && /No character/.test(r.body.error) && calls.create.length === 0, r.body);
  r = await read(runReq(BROKEN_ID, { inputs: { topic: "x" } }));
  check("F a saved workflow that no longer validates → 400 notValid + errors, nothing created", r.status === 400 && r.body.error === T.WORKFLOW_WORDS.notValid(1) && r.body.errors[0].path === "steps[0].with.prompt" && calls.create.length === 0, r.body);
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA }, stopAfter: "nope" }));
  check("F stopAfter not a step → 400 naming the steps", r.status === 400 && /no step "nope"/.test(r.body.error) && /read, gen/.test(r.body.error) && calls.create.length === 0, r.body);
  for (const [name, body] of [
    ["concurrency 0", { concurrency: 0 }],
    ["concurrency 9", { concurrency: 9 }],
    ["presetId not a UUID", { presetId: "abc" }],
    ["characterId not a UUID", { characterId: "abc" }],
    ["inputs a list", { inputs: [] }],
    ["items an object", { items: { clip: CLIP } }],
    ["an item not an object", { items: ["x"] }],
    ["a note too long", { note: "x".repeat(501) }],
    ["dryRun a string", { dryRun: "yes" }],
  ] as [string, Obj][]) {
    reset();
    const x = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA }, ...body }));
    check(`F the body's shape: ${name} → 400, nothing read`, x.status === 400 && !has("resolve:") && calls.create.length === 0, x.body);
  }
  reset();
  const bad = await read(R.run.POST(req("/api/workflows/builtin:video/run", "POST", undefined, "[1,2]"), ctxOf("builtin:video")));
  check("F a body that is not an object → 400 with the shape", bad.status === 400 && /inputs\?, items\?/.test(bad.body.error), bad.body);

  reset();
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA }, stopAfter: "read" }));
  check("F stopAfter a step → on the run", r.status === 200 && calls.create[0].stopAfter === "read", calls.create[0]);
  reset();
  const RID = "d0000000-0000-4000-8000-0000000000c1";
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA }, id: RID.toUpperCase() }));
  const twice = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA }, id: RID }));
  check("F the card's id → the run's id; sent twice → 409 (that run exists already), one run", r.status === 200 && r.body.id === RID && twice.status === 409 && /exists already/.test(twice.body.error) && st.runs.size === 1, twice.body);
  reset();
  r = await read(runReq(MINE_ID, { inputs: { clip: CLIP, character: ELENA } }));
  check("F a saved workflow with a sub-workflow: createRun gets its id + the EXPANDED steps", r.status === 200 && calls.create[0].workflow.id === MINE_ID &&
    calls.create[0].workflow.slug === "trending-elena" && same(calls.create[0].workflow.definition.steps.map((s: Any) => s.key), ["v__read", "v__gen"]) && r.body.workflow.ref === MINE_ID, calls.create[0]?.workflow);
  reset();
  r = await read(runReq("trending-elena", { inputs: { clip: CLIP, character: ELENA }, dryRun: true }));
  check("F a run by slug (dryRun)", r.status === 200 && r.body.workflow.ref === MINE_ID, r.body);
}

// ── G the runs ────────────────────────────────────────────────────────────────────────────────────────────────
{
  reset();
  const P = "d0000000-0000-4000-8000-0000000000d1";
  st.runs.set(P, runRow({ id: P, status: "running", items: [{ clip: CLIP }, { clip: CLIP2 }], counts: { ...zeroCounts(), items: 2, itemsRunning: 1, itemsQueued: 1 }, created_at: iso(NOW0 - 1000), params: { source: "studio", note: "batch" } }));
  st.runs.set(`${P.slice(0, -2)}00`, runRow({ id: `${P.slice(0, -2)}00`, parent_run_id: P, item_index: 0, status: "running" }));
  const D1 = "d0000000-0000-4000-8000-0000000000d2";
  st.runs.set(D1, runRow({ id: D1, status: "failed", error: "Step \"gen\": the Atlas Cloud key was refused.", created_at: iso(NOW0 - 2000), params: { source: "mcp", characterId: ELENA } }));
  st.runs.set("d0000000-0000-4000-8000-0000000000d3", runRow({ id: "d0000000-0000-4000-8000-0000000000d3", user_id: OTHER, status: "running" }));
  let r = await read(R.runs.GET(req("/api/workflows/runs")));
  check("G GET /runs: the user's, a batch once, newest first, default limit 20, parentsOnly", r.status === 200 && same(r.body.runs.map((x: Any) => x.id), [P, D1]) && r.body.count === 2 &&
    same(calls.listRuns[0], { limit: 20, parentsOnly: true }), { body: r.body, opts: calls.listRuns });
  const s0 = r.body.runs[0];
  check("G a summary: workflow { ref, name, version }, itemCount, note, source, counts, cost", s0.workflow.ref === "builtin:video" && s0.workflow.name === "Video" && s0.itemCount === 2 &&
    s0.note === "batch" && s0.source === "studio" && s0.counts.items === 2 && typeof s0.cost.estimatedUsd === "number", s0);
  check("G a summary's error in clean words, the character from params", !PROVIDER.test(JSON.stringify(r.body.runs[1].error)) && /key was refused/.test(r.body.runs[1].error) && r.body.runs[1].characterId === ELENA, r.body.runs[1]);
  r = await read(R.runs.GET(req("/api/workflows/runs?status=running,Queued&limit=500")));
  check("G ?status=running,queued &limit=500 → the statuses, limit 100", r.status === 200 && same(calls.listRuns[1], { limit: 100, status: ["running", "queued"], parentsOnly: true }) && same(r.body.runs.map((x: Any) => x.id), [P]), calls.listRuns[1]);
  r = await read(R.runs.GET(req("/api/workflows/runs?status=failed&limit=0")));
  check("G one status → a string, limit at least 1", same(calls.listRuns[2], { limit: 1, status: "failed", parentsOnly: true }), calls.listRuns[2]);
  r = await read(R.runs.GET(req("/api/workflows/runs?status=bogus")));
  check("G an unknown status → 400 naming the statuses", r.status === 400 && /queued, running, paused, done, failed, cancelled/.test(r.body.error) && calls.listRuns.length === 3, r.body);
  r = await read(R.runs.GET(req("/api/workflows/runs?limit=abc")));
  check("G a limit that is not a number → 400", r.status === 400, r.body);
}

// ── H one run: get / cancel / continue ────────────────────────────────────────────────────────────────────────
{
  reset();
  const L = "d0000000-0000-4000-8000-0000000000e1";
  st.runs.set(L, runRow({ id: L, status: "running", params: { source: "studio", note: "live one" } }));
  st.steps.set(L, [
    stepRow(L, "read", "llm", { status: "done", attempt: 1, usd: 0.01, outputs: { text: "she waves" } }),
    stepRow(L, "gen", "core.wan", { status: "running", attempt: 1, generation_id: GEN, error: null }),
  ]);
  let r = await read(R.runOne.GET(req(`/api/workflows/runs/${L}`), ctxOf(L)));
  check("H GET a live run: the nudge first (this run, this user, 10 s, ui), then the view", r.status === 200 && has(`tick:${UID}:${L}:10000:ui`) && at("tick:") < log.lastIndexOf(`getRun:${L}`), log);
  check("H the RunView: steps in the definition's order (the job linked), counts from the rows, the note", r.body.id === L && r.body.status === "running" &&
    same(r.body.steps.map((s: Any) => [s.key, s.status, s.title]), [["read", "done", "Read the notes"], ["gen", "running", "Wan 3.0"]]) && r.body.steps[1].generationId === GEN &&
    r.body.counts.done === 1 && r.body.counts.running === 1 && r.body.note === "live one" && r.body.workflow.name === "Video", r.body);
  const D = "d0000000-0000-4000-8000-0000000000e2";
  st.runs.set(D, runRow({ id: D, status: "failed", error: "Step \"gen\" failed: Atlas Cloud said the clip is too long." }));
  st.steps.set(D, [stepRow(D, "read", "llm", { status: "done" }), stepRow(D, "gen", "core.wan", { status: "failed", error: "Atlas Cloud said the clip is too long (OpenRouter fine)." })]);
  log.length = 0;
  r = await read(R.runOne.GET(req(`/api/workflows/runs/${D}`), ctxOf(D)));
  check("H GET a finished run: no nudge; the run's and the step's errors in clean words", r.status === 200 && !has("tick:") && /clip is too long/.test(r.body.error) && /clip is too long/.test(r.body.steps[1].error) && !PROVIDER.test(r.text), r.body);
  const Pz = "d0000000-0000-4000-8000-0000000000e3";
  st.runs.set(Pz, runRow({ id: Pz, status: "paused", stop_after: "read" }));
  log.length = 0;
  r = await read(R.runOne.GET(req(`/api/workflows/runs/${Pz}`), ctxOf(Pz)));
  check("H GET a paused run: no nudge, stopAfter in the view", r.status === 200 && !has("tick:") && r.body.stopAfter === "read" && r.body.status === "paused", r.body);
  const B = "d0000000-0000-4000-8000-0000000000e4";
  st.runs.set(B, runRow({ id: B, status: "running", items: [{ clip: CLIP }, { clip: CLIP2 }], counts: { ...zeroCounts(), items: 2 } }));
  st.runs.set(`${B.slice(0, -2)}01`, runRow({ id: `${B.slice(0, -2)}01`, parent_run_id: B, item_index: 1, status: "queued" }));
  st.runs.set(`${B.slice(0, -2)}00`, runRow({ id: `${B.slice(0, -2)}00`, parent_run_id: B, item_index: 0, status: "running", error: null }));
  r = await read(R.runOne.GET(req(`/api/workflows/runs/${B}`), ctxOf(B)));
  check("H GET a batch: its children in item order", r.status === 200 && same(r.body.children.map((c: Any) => [c.itemIndex, c.status]), [[0, "running"], [1, "queued"]]), r.body.children);
  log.length = 0;
  r = await read(R.runOne.GET(req("/api/workflows/runs/not-a-uuid"), ctxOf("not-a-uuid")));
  check("H GET a non-UUID → 404, nothing read", r.status === 404 && r.body.error === "No run with that id." && !has("getRun:"), r.body);
  const theirs = "d0000000-0000-4000-8000-0000000000e5";
  st.runs.set(theirs, runRow({ id: theirs, user_id: OTHER, status: "running" }));
  r = await read(R.runOne.GET(req(`/api/workflows/runs/${theirs}`), ctxOf(theirs)));
  check("H GET another user's run → 404, no nudge", r.status === 404 && !has("tick:"), r.body);
  reset();
  st.runs.set(L, runRow({ id: L, status: "running" }));
  engine.advanceDueRuns = async () => {
    log.push("tick:boom");
    throw new Error("the tick failed on RunPod");
  };
  r = await read(R.runOne.GET(req(`/api/workflows/runs/${L}`), ctxOf(L)));
  check("H a nudge that throws → still the view", r.status === 200 && r.body.id === L && has("tick:boom"), r.body);
  engine.advanceDueRuns = async (_a: unknown, opts: Any) => {
    log.push(`tick:${opts.userId}:${opts.runId}:${opts.budgetMs}:${opts.source}`);
    calls.tick.push(opts);
    return { runs: 1, settled: 0, started: 0 };
  };

  reset();
  st.runs.set(L, runRow({ id: L, status: "running" }));
  st.steps.set(L, [stepRow(L, "read", "llm", { status: "done" }), stepRow(L, "gen", "core.wan", { status: "running", generation_id: GEN })]);
  r = await read(R.runOne.DELETE(req(`/api/workflows/runs/${L}`, "DELETE"), ctxOf(L)));
  check("H DELETE a live run → cancelled, sent 1, the words, the run's view", r.status === 200 && r.body.cancelled === true && r.body.sent === 1 &&
    r.body.message === T.WORKFLOW_WORDS.cancelled(1) && r.body.run.status === "cancelled" && r.body.run.error === T.WORKFLOW_WORDS.cancelled(1), r.body);
  r = await read(R.runOne.DELETE(req(`/api/workflows/runs/${L}`, "DELETE"), ctxOf(L)));
  check("H DELETE again → 409 with cancelRun's words", r.status === 409 && /already cancelled/.test(r.body.error), r.body);
  r = await read(R.runOne.DELETE(req(`/api/workflows/runs/${D}`, "DELETE"), ctxOf(D)));
  check("H DELETE an unknown run → 404", r.status === 404, r.body);
  const N = "d0000000-0000-4000-8000-0000000000e6";
  st.runs.set(N, runRow({ id: N, status: "queued" }));
  r = await read(R.runOne.DELETE(req(`/api/workflows/runs/${N}`, "DELETE"), ctxOf(N)));
  check("H DELETE a queued run with nothing sent → \"Cancelled — nothing was sent.\"", r.status === 200 && r.body.sent === 0 && r.body.message === "Cancelled — nothing was sent.", r.body);

  reset();
  st.runs.set(Pz, runRow({ id: Pz, status: "paused", stop_after: "read" }));
  r = await read(R.cont.POST(req(`/api/workflows/runs/${Pz}/continue`, "POST"), ctxOf(Pz)));
  check("H continue a paused run → continueRun (20 s, ui), { id, status, started, run }", r.status === 200 && has(`continueRun:${Pz}:20000:ui`) && r.body.status === "running" && r.body.started === 1 && r.body.run.stopAfter === null, r.body);
  r = await read(R.cont.POST(req(`/api/workflows/runs/${Pz}/continue`, "POST"), ctxOf(Pz)));
  check("H continue a run that is not paused → 409 with the words", r.status === 409 && /not paused/.test(r.body.error), r.body);
  r = await read(R.cont.POST(req("/api/workflows/runs/xyz/continue", "POST"), ctxOf("xyz")));
  check("H continue a non-UUID → 404, nothing called", r.status === 404 && !has("continueRun:xyz"), r.body);
}

// ── I presets ─────────────────────────────────────────────────────────────────────────────────────────────────
{
  reset();
  let r = await read(R.presets.POST(req("/api/workflows/presets", "POST", { workflow: "builtin:video", name: "Elena beach", values: { character: ELENA.toUpperCase(), resolution: "720p" }, characterId: ELENA })));
  const sp = calls.savePreset[0];
  check("I POST a built-in's preset: checked (preset mode), only the keys given, ids lowercased, builtin:<slug>", r.status === 200 && has("presetValues:preset") &&
    sp.workflowId === null && sp.workflowSlug === "builtin:video" && same(sp.values, { character: ELENA, resolution: "720p" }) && sp.characterId === ELENA && sp.name === "Elena beach", sp);
  check("I … answers the preset itself (client.ts PresetCard) with the workflow's ref", r.body.workflow === "builtin:video" && r.body.id && r.body.name === "Elena beach" && r.body.characterId === ELENA && same(r.body.values, sp.values) && !("preset" in r.body), r.body);
  r = await read(R.presets.POST(req("/api/workflows/presets", "POST", { workflow: MINE_ID, name: "Mine", values: { clip: CLIP } })));
  check("I POST a saved workflow's preset → workflowId", r.status === 200 && calls.savePreset[1].workflowId === MINE_ID && calls.savePreset[1].workflowSlug === null && r.body.workflow === MINE_ID, calls.savePreset[1]);
  r = await read(R.presets.POST(req("/api/workflows/presets", "POST", { workflow: "builtin:video", name: "x", values: { bogus: 1 } })));
  check("I unknown keys → 400 with the path values.bogus, nothing saved", r.status === 400 && r.body.errors[0].path === "values.bogus" && /^Not saved/.test(r.body.error) && calls.savePreset.length === 2, r.body);
  r = await read(R.presets.POST(req("/api/workflows/presets", "POST", { workflow: "builtin:nope", name: "x", values: {} })));
  check("I an unknown workflow → 404", r.status === 404 && r.body.error === T.WORKFLOW_WORDS.noSuchWorkflow("builtin:nope"), r.body);
  r = await read(R.presets.POST(req("/api/workflows/presets", "POST", { workflow: "builtin:video", name: "x", values: {}, characterId: THEIRS })));
  check("I a character not the user's → 404, nothing saved", r.status === 404 && /No character/.test(r.body.error) && calls.savePreset.length === 2, r.body);
  r = await read(R.presets.POST(req("/api/workflows/presets", "POST", { workflow: "builtin:video", name: "  ", values: {} })));
  check("I no name → 400 with the store's words", r.status === 400 && /name is 1–80/.test(r.body.error), r.body);
  r = await read(R.presets.POST(req("/api/workflows/presets", "POST", { name: "x", values: {} })));
  check("I no workflow → 400", r.status === 400 && /which workflow/.test(r.body.error), r.body);
  r = await read(R.presets.POST(req("/api/workflows/presets", "POST", { workflow: "builtin:video", name: "x", values: [] })));
  check("I values not an object → 400", r.status === 400, r.body);
  r = await read(R.presets.POST(req("/api/workflows/presets", "POST", { workflow: "builtin:video", name: "Elena 1080", values: { resolution: "480p" }, id: PRESET_ID })));
  check("I POST with an id → that preset updated", r.status === 200 && r.body.id === PRESET_ID && calls.savePreset.at(-1).id === PRESET_ID && st.presets.get(PRESET_ID)!.name === "Elena 1080", r.body);

  r = await read(R.presets.GET(req("/api/workflows/presets")));
  check("I GET → every preset", r.status === 200 && r.body.count === st.presets.size && same(calls.listPresets.at(-1), {}), r.body);
  r = await read(R.presets.GET(req(`/api/workflows/presets?workflow=${enc("builtin:video")}`)));
  check("I GET ?workflow=builtin:video → filtered by slug", r.status === 200 && same(calls.listPresets.at(-1), { workflowSlug: "builtin:video" }) && r.body.presets.every((p: Any) => p.workflow === "builtin:video"), r.body);
  r = await read(R.presets.GET(req(`/api/workflows/presets?workflow=${MINE_ID}`)));
  check("I GET ?workflow=<id> → filtered by id", same(calls.listPresets.at(-1), { workflowId: MINE_ID }) && r.body.count === 1, r.body);
  r = await read(R.presets.GET(req("/api/workflows/presets?workflow=nope")));
  check("I GET ?workflow=unknown → 404", r.status === 404, r.body);
  r = await read(R.presetOne.DELETE(req(`/api/workflows/presets/${PRESET_ID}`, "DELETE"), ctxOf(PRESET_ID)));
  check("I DELETE → { id, deleted }", r.status === 200 && same(r.body, { id: PRESET_ID, deleted: true }) && !st.presets.has(PRESET_ID), r.body);
  r = await read(R.presetOne.DELETE(req(`/api/workflows/presets/${PRESET_ID}`, "DELETE"), ctxOf(PRESET_ID)));
  check("I DELETE again → 404", r.status === 404 && /No preset/.test(r.body.error), r.body);
}

// ── J export ──────────────────────────────────────────────────────────────────────────────────────────────────
{
  reset();
  let r = await read(R.exp.GET(req(`/api/workflows/export/${enc("builtin:video")}`), ctxOf(enc("builtin:video"))));
  check("J export a built-in: 200, application/json, attachment video.workflow.json, no-store",
    r.status === 200 && r.headers.get("content-type") === "application/json; charset=utf-8" && r.headers.get("content-disposition") === 'attachment; filename="video.workflow.json"' &&
    r.headers.get("cache-control") === "no-store", [...r.headers.entries()]);
  check("J … the file: { schema 1, app realstagram, exportedAt, definition } (exportWorkflow's)", r.body.schema === 1 && r.body.app === "realstagram" && r.body.exportedAt === iso(NOW0) &&
    r.body.definition.name === "Video" && same(r.body, EI.exportWorkflow(VIDEO_DEF, new Date(NOW0))), r.body);
  r = await read(R.exp.GET(req(`/api/workflows/export/${MINE_ID}`), ctxOf(MINE_ID)));
  check("J export a saved one → <slug>.workflow.json, no ids in the file", r.status === 200 && r.headers.get("content-disposition") === 'attachment; filename="trending-elena.workflow.json"' &&
    !r.text.includes(MINE_ID) && !r.text.includes(UID), r.headers.get("content-disposition"));
  r = await read(R.exp.GET(req("/api/workflows/export/nope"), ctxOf("nope")));
  check("J export unknown → 404 JSON", r.status === 404 && r.body.error === T.WORKFLOW_WORDS.noSuchWorkflow("nope"), r.body);
}

// ── K import ──────────────────────────────────────────────────────────────────────────────────────────────────
{
  reset();
  const imp = (raw: string) => R.imp.POST(req("/api/workflows/import", "POST", undefined, raw));
  let r = await read(imp("{ this is not json"));
  check("K a file that is not JSON → 400 with words, nothing saved", r.status === 400 && /not JSON/.test(r.body.error) && r.body.errors.length === 1 && calls.save.length === 0, r.body);
  r = await read(imp(JSON.stringify({ schema: 2, app: "comfyui", definition: LLM_ONLY })));
  check("K another app's / a newer file → 400, every problem with its path", r.status === 400 && same(r.body.errors.map((e: Any) => e.path), ["app", "schema"]) && /2 problems/.test(r.body.error) && calls.save.length === 0, r.body);
  r = await read(imp(JSON.stringify({ schema: 1, app: "realstagram", exportedAt: iso(), definition: BROKEN_DEF })));
  check("K a file whose definition is not valid → 400, the path in the file (definition.…)", r.status === 400 && r.body.errors[0].path === "definition.steps[0].with.prompt" && !PROVIDER.test(r.text) && calls.save.length === 0, r.body);
  r = await read(imp("   "));
  check("K an empty body → 400", r.status === 400 && /workflow file/.test(r.body.error), r.body);
  r = await read(imp(`"${"x".repeat(H.IMPORT_MAX_CHARS)}"`));
  check("K a file over 400 KB → 413", r.status === 413, r.body);
  const file = EI.exportWorkflow(st.workflows.get(MINE_ID)!.definition, new Date(NOW0));
  // a second account: the file imports there as is
  user = { id: OTHER };
  r = await read(imp(JSON.stringify(file)));
  check("K a good file → saved as the user's (its own definition: the sub-workflow a reference), createdBy user",
    r.status === 200 && r.body.imported === true && r.body.slug === "trending-elena" && calls.save[0].userId === OTHER && calls.save[0].definition.steps[0].kind === "workflow" && calls.save[0].createdBy === "user", { body: r.body, save: calls.save[0] });
  user = { id: UID };
  r = await read(imp(JSON.stringify(file)));
  check("K the same file where the slug is taken → saved under the name's free slug", r.status === 200 && r.body.slug === "trending-for-elena" && calls.save.length === 3 && calls.save[2].definition.slug === undefined, { body: r.body, n: calls.save.length });
  const form = new FormData();
  form.append("file", new Blob([JSON.stringify(EI.exportWorkflow(LLM_ONLY, new Date(NOW0)))], { type: "application/json" }), "captions.workflow.json");
  r = await read(R.imp.POST(new NextRequest("http://localhost/api/workflows/import", { method: "POST", body: form })));
  check("K a multipart upload (field file) → imported", r.status === 200 && r.body.imported === true && r.body.name === "Captions", r.body);
}

// ── V1 the one-call Video's body: the character's saved look fills a run that gives no body itself ──────────────
{
  const { BODY_DEFAULTS } = await import("@/lib/bodyLook");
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
      ...(["fitLine", "naturalButt", "clingyFabric", "skinLine", "handsLine"] as const).map((k) => ({ key: k, type: "boolean" as const, default: BODY_DEFAULTS[k], widget: "checkbox" as const })),
      { key: "resolution", type: "select", options: ["480p", "720p"], default: "480p", widget: "cells" },
    ],
  };
  const LOOK = { ...BODY_DEFAULTS, sizes: "use sizes" as const, bust: "massive", waist: "thin", hips: "wide", butt: "big" };
  const NOBODY = "99999999-9999-4999-8999-999999999999";
  const reads: string[][] = [];
  H.setWorkflowRouteDeps({
    ...engine,
    builtins: () => ({ ...BUILTINS, video: BODY_DEF }),
    savedLooks: async (_a: unknown, uid: string, ids: string[]) => {
      reads.push([uid, ...ids]);
      return new Map(ids.map((id) => [id, id === ELENA ? LOOK : null]));
    },
  } as Any);
  const people = (id: string) => [{ characterId: id }];
  reset();
  let r = await read(runReq("builtin:video", { inputs: { clip: CLIP, characters: people(ELENA) }, dryRun: true }));
  check("V1 a run with a character and no body → her saved look (sizes, the four sizes, the switches); read once, the user's",
    r.status === 200 && r.body.inputs.sizes === "use sizes" && r.body.inputs.bust === "massive" && r.body.inputs.butt === "big" && r.body.inputs.fitLine === true &&
    same(reads, [[UID, ELENA]]), { inputs: r.body.inputs, reads });
  reads.length = 0;
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, characters: people(NOBODY) }, dryRun: true }));
  check("V1 a character with no saved look → picture only (the rest the defaults)", r.status === 200 && r.body.inputs.sizes === "picture only" && r.body.inputs.bust === "medium", r.body.inputs);
  reads.length = 0;
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, characters: people(ELENA), sizes: "picture only" }, dryRun: true }));
  check("V1 the run's own body wins (no look read)", r.status === 200 && r.body.inputs.sizes === "picture only" && r.body.inputs.bust === "medium" && reads.length === 0, { inputs: r.body.inputs, reads });
  reads.length = 0;
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP }, items: [{ characters: people(ELENA) }, { characters: people(NOBODY) }, { characters: people(ELENA), bust: "big" }] }));
  const items = calls.create[0]?.items as Any[] | undefined;
  check("V1 a batch: per item — Elena's look, picture only, the item's own body kept as given; one read for both characters",
    r.status === 200 && items?.length === 3 && items[0].sizes === "use sizes" && items[0].bust === "massive" && items[1].sizes === "picture only" &&
    items[2].bust === "big" && items[2].sizes === "picture only" && reads.length === 1 && same([...reads[0]].slice(1).sort(), [ELENA, NOBODY].sort()), { items, reads });
  reads.length = 0;
  r = await read(runReq("builtin:upscale", { inputs: { source: CLIP }, dryRun: true }));
  check("V1 a workflow without the body inputs: untouched, nothing read", r.status === 200 && reads.length === 0 && !("sizes" in r.body.inputs), r.body.inputs);
  H.setWorkflowRouteDeps(engine as Any);
}

// ── M the Studio's Prepare + Run through the run route (slice M1 → ST1) ─────────────────────────────────────────
{
  const P = await import("@/lib/studio/prepare");
  const MV = await import("@/components/studio/prepareView");
  const SV = await import("@/components/studio/studioView");
  const { definition: WAN_DEF } = await import("@/lib/workflows/builtins/video");
  const { definition: SEED_DEF } = await import("@/lib/workflows/builtins/seedance");
  // the real built-ins' node kinds, as stubs (the fake validator checks the kinds exist; the fake estimate prices them)
  const free = () => ({ usd: 0, estimated: false, text: "", paidBy: "none" as const });
  const reg = REG as Record<string, NodeDef>;
  for (const k of ["measure", "character", "script"]) reg[k] = node(k, false, [], [], free);
  reg.model = node("model", true, [], [{ key: "video", type: "video" }], () => ({ usd: 0.86, estimated: true, text: "≈ $0.86 · your key", paidBy: "key" }));
  const looks: string[][] = [];
  H.setWorkflowRouteDeps({
    ...engine,
    builtins: () => ({ ...BUILTINS, video: WAN_DEF, seedance: SEED_DEF }),
    savedLooks: async (_a: unknown, _uid: string, ids: string[]) => {
      looks.push(ids);
      return new Map(ids.map((id) => [id, null]));
    },
  } as Any);
  const FACE = `${S}/characters/${UID}/${ELENA}/face-b.png`;
  const BODY = `${S}/characters/${UID}/${ELENA}/body.png`;
  const OUTFIT = "0f000000-0000-4000-8000-000000000001";
  const TRIM = `${S}/uploads/${UID}/trims/beach-0-14.mp4`;
  const trims: Any[] = [];
  let seconds = 11;
  let t = NOW0;
  const deps = {
    seconds: async () => seconds,
    trim: async (o: Any) => (trims.push(o), { url: TRIM }),
    sleep: async (ms: number) => void (t += ms),
    now: () => t,
  };
  const wanBody = (o: Obj = {}) => {
    const r = P.readPrepareBody({ workflow: "builtin:video", clip: CLIP, character_id: ELENA, outfit_id: OUTFIT, pictures: { face: FACE, body: BODY }, extra: "  slower turn ", ...o }, UID);
    if (!r.ok) throw new Error(r.error);
    return r;
  };
  check("M prepareStopOf on the real built-ins: Wan → prompt (its settings step waits on nothing but the clip's length), Seedance → settings", MV.prepareStopOf(WAN_DEF) === "prompt" && MV.prepareStopOf(SEED_DEF) === "settings");
  check("M … the stop step comes after every prompt step and before the model step (Wan: merge → prompt → video; Seedance: patches → check → settings → video)", (() => {
    const idx = (d: WorkflowDefinition, k: string) => d.steps.findIndex((x) => x.key === k);
    return idx(WAN_DEF, "prompt") > idx(WAN_DEF, "merge") && idx(WAN_DEF, "prompt") < idx(WAN_DEF, "video") && idx(SEED_DEF, "settings") > idx(SEED_DEF, "check") && idx(SEED_DEF, "settings") > idx(SEED_DEF, "patches") && idx(SEED_DEF, "settings") < idx(SEED_DEF, "video");
  })());

  // a dry run never spends
  reset();
  let b = wanBody({ dry_run: true });
  let r: Any = await P.prepareStudio(UID, b.body, b.m, deps);
  check("M a dry run: the run route's dry run — stopAfter prompt, nothing created, nothing advanced, no trim, no clip measured as a write", r.status === "dry_run" && r.stop_after === "prompt" && !has("createRun") && !has("advanceRun") && trims.length === 0, { r: { ...r, steps: undefined }, log: log.slice(0, 12) });
  check("M … the inputs it sends: the clip, ONE character entry (her id, the outfit, the slots' pictures as refAssets), the note → extra; her saved look read (picture only)", same(
    { clip: r.inputs.clip, characters: r.inputs.characters, extra: r.inputs.extra, sizes: r.inputs.sizes },
    { clip: CLIP, characters: [{ characterId: ELENA, outfitId: OUTFIT, refAssets: { face: FACE, body: BODY } }], extra: "slower turn", sizes: "picture only" },
  ) && looks.length === 1, r.inputs);
  reset();
  const sb = P.readPrepareBody({ workflow: "builtin:seedance", clip: CLIP, character_id: ELENA, outfit_id: null, pictures: { face: FACE }, voice: `${S}/uploads/${UID}/voice.mp3`, dry_run: true }, UID);
  r = sb.ok ? await P.prepareStudio(UID, sb.body, sb.m, deps) : sb;
  check("M Seedance's dry run: stopAfter settings; the voice sample rides as its `voice` input; no outfit = outfitId null", r.status === "dry_run" && r.stop_after === "settings" && r.inputs.voice === `${S}/uploads/${UID}/voice.mp3` && r.inputs.characters?.[0]?.outfitId === null && !has("createRun"), r);

  // the real path: a 21 s clip is trimmed first; the run pauses after the prompt; the answer is the form's
  reset();
  seconds = 21;
  t = NOW0;
  onAdvance = (run) => {
    run.status = "paused";
    run.cost = { estimatedUsd: 0.87, llmUsd: 0.0049, paidUsd: 0 };
    const done = (key: string, kind: string, outputs: Obj, usd = 0) => stepRow(run.id, key, kind, { status: "done", attempt: 1, usd, outputs, finished_at: iso() });
    st.steps.set(run.id, [
      done("measure", "measure", { seconds: 14.0, width: 720, height: 1280 }),
      done("who", "character", { references: { face: { url: FACE }, body: { url: BODY } } }),
      done("analysis", "llm", { json: {} }, 0.0049),
      done("prompt", "script", { promptWire: "Task: replace the woman in @Video1.", refers: [{ url: FACE, type: "image" }, { url: BODY, type: "image" }, { url: TRIM, type: "video" }] }),
      done("settings", "script", { settings: { resolution: "480p", duration: 14, ratio: "adaptive", audio: true, enable_thinking: false } }),
      stepRow(run.id, "video", "model"),
    ]);
  };
  b = wanBody();
  r = await P.prepareStudio(UID, b.body, b.m, deps);
  const made = calls.create[0];
  check("M a clip over the cap → its first 14 s (the copy-run's rule), then ONE run: stopAfter prompt, the note, her id, the trimmed clip", trims.length === 1 && trims[0].seconds === 14 && trims[0].start === 0 && calls.create.length === 1 && made.stopAfter === "prompt" &&
    made.params.note === P.PREPARE_NOTE && made.characterId === ELENA && made.inputs.clip === TRIM, { trims, made: made && { stopAfter: made.stopAfter, params: made.params, clip: made.inputs.clip } });
  check("M the paused run → the model's inputs (the prompt, the refers with the trimmed clip, the settings), the prepared block, the clip it measured (the trim is said in the Clip section, not as a note)", r.status === "paused" && r.inputs.prompt === "Task: replace the woman in @Video1." && r.inputs.refers.at(-1).url === TRIM &&
    r.inputs.resolution === "480p" && r.inputs.duration === 14 && same(r.notes, []) && r.prepared.cost_usd === 0.0049 && r.prepared.run_id === made.id && r.run_id === made.id && r.clip === TRIM, r);
  check("M the video step never started (its row pending; nothing paid)", (st.steps.get(made.id) ?? []).find((x) => x.key === "video")?.status === "pending" && st.runs.get(made.id)?.cost.paidUsd === 0);

  // still running at the page's wait → pending; the page's GET answers once it paused
  reset();
  seconds = 11;
  t = NOW0;
  onAdvance = (run) => {
    run.status = "running";
    st.steps.set(run.id, [stepRow(run.id, "measure", "measure", { status: "done", outputs: { seconds: 11 } })]);
  };
  b = wanBody();
  r = await P.prepareStudio(UID, b.body, b.m, deps);
  const pid = calls.create[0]?.id;
  check("M still running past the wait (≤ 120 s from the start) → pending with the run's id; no trim (11 s is under the cap)", r.status === "pending" && r.run_id === pid && t - NOW0 <= P.PREPARE_WAIT_MS && trims.length === 1, { r, waited: t - NOW0 });
  const run = st.runs.get(pid)!;
  onAdvance = () => {};
  run.status = "paused";
  st.steps.set(pid, [
    stepRow(pid, "measure", "measure", { status: "done", outputs: { seconds: 11 } }),
    stepRow(pid, "prompt", "script", { status: "done", outputs: { promptWire: "P", refers: [{ url: FACE, type: "image" }, { url: CLIP, type: "video" }] } }),
    stepRow(pid, "settings", "script", { status: "done", outputs: { settings: { resolution: "480p", duration: 11, ratio: "adaptive", audio: true, enable_thinking: false } } }),
  ]);
  r = await P.preparedOfRun(UID, pid, deps);
  check("M the page's GET ?run= once it paused → the answer (no trim note: the clip went as it was)", r.status === "paused" && r.inputs.prompt === "P" && same(r.notes, []), r);

  // a failed step → its words (the run kept for History)
  reset();
  onAdvance = (run) => {
    run.status = "failed";
    run.error = "Step analysis: the model declined";
    st.steps.set(run.id, [stepRow(run.id, "analysis", "llm", { status: "failed", attempt: 1, error: "Gemini declined to read this clip." })]);
  };
  b = wanBody();
  let err: Any = null;
  try {
    await P.prepareStudio(UID, b.body, b.m, deps);
  } catch (e) {
    err = e;
  }
  check("M a failed preparation → 422 with the step's title and words, and the run's id", err instanceof P.PrepareError && err.status === 422 && err.message === "Who is who: Gemini declined to read this clip." && err.more.run_id === calls.create[0]?.id, err && { status: err.status, message: err.message, more: err.more });

  // the body's refusals
  const bad = (o: Obj) => {
    const x = P.readPrepareBody({ workflow: "builtin:video", clip: CLIP, character_id: ELENA, outfit_id: null, pictures: {}, ...o }, UID);
    return x.ok ? "ok" : x.error;
  };
  check("M the body's refusals in words (a workflow other than the two, a clip not ours, no clip, a character id that is not one)", [
    bad({ workflow: "builtin:upscale" }), bad({ clip: "https://example.com/a.mp4" }), bad({ clip: "" }), bad({ character_id: "elena" }), bad({}),
  ].every((x, i) => (i === 4 ? x === "ok" : x !== "ok")), [bad({ workflow: "builtin:upscale" }), bad({ clip: "https://example.com/a.mp4" }), bad({ clip: "" }), bad({ character_id: "elena" }), bad({})]);
  const eq = (n: string, got: unknown, want: unknown) => check(n, same(got, want), { got, want });
  eq("M the body: an id that is not a UUID is refused; the page's id rides", [bad({ id: "x" }) !== "ok", bad({ id: "5e35aa00-0000-4000-8000-0000000000aa" })], [true, "ok"]);

  // OF1 (2026-11-05): the clip under the account's owner-id set (a clip moved into the team keeps its former account's id) — the
  // body's check AND the trim (prepareStudio's opts.ownerIds → the trim dep); the trimmed copy is the account's
  {
    reset();
    seconds = 20;
    t = NOW0;
    onAdvance = (run) => {
      run.status = "paused";
      st.steps.set(run.id, [stepRow(run.id, "prompt", "script", { status: "done", outputs: { promptWire: "P3", refers: [] } }), stepRow(run.id, "settings", "script", { status: "done", outputs: { settings: { resolution: "720p" } } })]);
    };
    const moved = `${S}/uploads/${OTHER}/clips/beach.mp4`;
    const body = { workflow: "builtin:video", clip: moved, character_id: ELENA, outfit_id: null, pictures: {} };
    const wide = P.readPrepareBody(body, [UID, OTHER]);
    const narrow = P.readPrepareBody(body, UID);
    const n0 = trims.length;
    if (wide.ok) r = await P.prepareStudio(UID, wide.body, wide.m, deps, { ownerIds: [UID, OTHER] });
    check("M OF1 the owner-id set: a clip under the former owner's id is read (with UID alone: the same words as ever); prepareStudio hands the set to the trim (the cut lands under the account)",
      wide.ok && !narrow.ok && narrow.error === "The clip must be one of your files on our storage (a copied reel, an upload)." && trims.length === n0 + 1 &&
        trims[n0].userId === UID && same(trims[n0].ownerIds, [UID, OTHER]) && trims[n0].url === moved && calls.create[0]?.inputs?.clip === TRIM,
      { wide: wide.ok, narrow, trim: trims[n0], clip: calls.create[0]?.inputs?.clip });
    onAdvance = () => {};
    seconds = 11;
  }

  // the page's own run id: the run row takes it (the page polls the steps meanwhile; a second send is a 409)
  reset();
  seconds = 11;
  t = NOW0;
  onAdvance = (run) => {
    run.status = "paused";
    st.steps.set(run.id, [stepRow(run.id, "prompt", "script", { status: "done", outputs: { promptWire: "P2", refers: [] } }), stepRow(run.id, "settings", "script", { status: "done", outputs: { settings: { resolution: "720p" } } })]);
  };
  const PAGE_ID = "5e35aa00-0000-4000-8000-0000000000bb";
  b = wanBody({ id: PAGE_ID });
  r = await P.prepareStudio(UID, b.body, b.m, deps);
  eq("M the steps read while Prepare waits: the run's steps; an unknown run (its row not written yet) → an empty list, never a 404", [
    (await P.prepareStepsOf(UID, PAGE_ID, deps)).steps.filter((x) => x.status === "done").map((x) => [x.key, x.status]), await P.prepareStepsOf(UID, "5e35aa00-0000-4000-8000-0000000000ff", deps), await P.prepareStepsOf(UID, "x", deps),
  ], [[["prompt", "done"], ["settings", "done"]], { steps: [] }, { steps: [] }]);
  eq("M the page's run id is the run's id; the run's note reads \"Prepared in the Studio\"", [calls.create[0]?.id, r.run_id, calls.create[0]?.params?.note], [PAGE_ID, PAGE_ID, "Prepared in the Studio"]);

  // what the Studio's Run sends, as the run route's dry run (nothing created, nothing advanced)
  const W = SV.STUDIO_MODELS[0];
  const SDM = SV.STUDIO_MODELS[1];
  const pick = (url: string, assetId: string | null) => ({ url, assetId, name: null, forUse: "any", star: true, rule: "default" as const });
  const src = {
    model: W, clip: CLIP, characterId: ELENA, picks: { face: pick(FACE, "a0000000-0000-4000-8000-0000000000f1"), body: pick(BODY, null) },
    outfit: { mode: "pick" as const, id: OUTFIT, url: null }, note: "  Same walk.  Swap the ball ", prompt: "Task: Reference @Video1. Keep the goal behind her in frame.",
    settings: { resolution: "720p", duration: "auto" as const, ratio: "9:16", audio: false, seed: "4242" }, voice: null,
  };
  const rb = SV.runBodyOf(src, "5e35aa00-0000-4000-8000-0000000000cc");
  reset();
  r = await read(runReq(rb.ref, { ...rb.body, dryRun: true }));
  eq("M Run (Wan): ONE run of builtin:video — the prompt exactly as on the page (promptOverride), analyze:false, the character entry (an asset id, a URL, the outfit id), the note as extra, the settings — accepted, nothing created", [
    rb.ref, r.status, r.body.inputs?.promptOverride, r.body.inputs?.analyze, r.body.inputs?.characters, r.body.inputs?.extra, [r.body.inputs?.resolution, r.body.inputs?.duration, r.body.inputs?.ratio, r.body.inputs?.audio, r.body.inputs?.seed], has("createRun"),
  ], [
    "builtin:video", 200, src.prompt, false, [{ characterId: ELENA, outfitId: OUTFIT, refAssets: { face: "a0000000-0000-4000-8000-0000000000f1", body: BODY } }], "Same walk. Swap the ball", ["720p", "auto", "9:16", false, 4242], false,
  ]);
  const own = SV.runBodyOf({ ...src, outfit: { mode: "own", id: null, url: null }, note: "", settings: { ...src.settings, seed: "" } }, "5e35aa00-0000-4000-8000-0000000000ee");
  eq("M Run: Own clothes / None → outfitId null; no note → no extra; no seed → none sent", [own.body.inputs.characters, "extra" in own.body.inputs, "seed" in own.body.inputs], [[{ characterId: ELENA, outfitId: null, refAssets: { face: "a0000000-0000-4000-8000-0000000000f1", body: BODY } }], false, false]);
  // ST4 (2026-10-17): "No picture" — an emptied slot rides as null (the character step leaves the role out), accepted by the
  // route and kept as null in the run's inputs; Prepare's body takes it too
  const nob = SV.runBodyOf({ ...src, picks: { face: src.picks.face, body: null }, prompt: "Create me a video same as @Video1 but replace the character with the character Elena (@Image1)." }, "5e35aa00-0000-4000-8000-0000000000e1");
  reset();
  r = await read(runReq(nob.ref, { ...nob.body, dryRun: true }));
  eq("M Run with Body emptied (ST4): refAssets.body null — accepted by the route, null kept in the inputs, nothing created", [r.status, r.body.inputs?.characters, has("createRun")], [
    200, [{ characterId: ELENA, outfitId: OUTFIT, refAssets: { face: "a0000000-0000-4000-8000-0000000000f1", body: null } }], false,
  ]);
  const npb = P.readPrepareBody({ workflow: "builtin:video", clip: CLIP, character_id: ELENA, outfit_id: null, pictures: { face: FACE, body: null, expressions: null }, dry_run: true }, UID);
  reset();
  r = npb.ok ? await P.prepareStudio(UID, npb.body, npb.m, deps) : npb;
  eq("M Prepare with Body / Expressions emptied (ST4): the dry run sends them as null (a null face is not taken)", [r.status, r.inputs?.characters?.[0]?.refAssets, P.readPrepareBody({ workflow: "builtin:video", clip: CLIP, character_id: ELENA, outfit_id: null, pictures: { face: null } }, UID)], [
    "dry_run", { face: FACE, body: null, expressions: null }, { ok: true, m: W, body: { workflow: "builtin:video", clip: CLIP, character_id: ELENA, outfit_id: null, pictures: {} } },
  ]);
  const sdb = SV.runBodyOf({ ...src, model: SDM, voice: `${S}/uploads/${UID}/voice.mp3`, settings: { ...src.settings, ratio: "adaptive" } }, "5e35aa00-0000-4000-8000-0000000000dd");
  reset();
  r = await read(runReq(sdb.ref, { ...sdb.body, dryRun: true }));
  eq("M Run (Seedance): builtin:seedance with promptOverride (it skips every LLM step on an override), no analyze input, ratio 9:16, the voice — accepted, nothing created", [
    sdb.ref, r.status, r.body.inputs?.promptOverride === src.prompt, "analyze" in (sdb.body.inputs as Obj), r.body.inputs?.ratio, r.body.inputs?.voice, has("createRun"),
  ], ["builtin:seedance", 200, true, false, "9:16", `${S}/uploads/${UID}/voice.mp3`, false]);
  H.setWorkflowRouteDeps(engine as Any);
  for (const k of ["measure", "character", "script", "model"]) delete reg[k];
}

// ── CA the Studio's Carousel through the run route (slice ST2) ─────────────────────────────────────────────────
{
  const CV = await import("@/components/studio/carouselView");
  const { definition: CAR_DEF } = await import("@/lib/workflows/builtins/carousel");
  const { estimateRun } = await import("@/lib/workflows/estimate");
  // the real built-in and the REAL estimate (its map × `expect` = the plan's slides); the node kinds as stubs priced at
  // the app's figures: the read ≈ $0.004 (app), one edit $0.028 (the key)
  const free = () => ({ usd: 0, estimated: false, text: "", paidBy: "none" as const });
  const carReg: NodeRegistry = {
    ...REG,
    character: node("character", false, [], [], free),
    script: node("script", false, [], [], free),
    llm: node("llm", false, [], [{ key: "json", type: "json" }, { key: "usd", type: "number" }], () => ({ usd: 0.004, estimated: true, text: "≈ $0.004 · app", paidBy: "app" })),
    model: node("model", true, [], [{ key: "image", type: "image" }], () => ({ usd: 0.028, estimated: true, text: "$0.028 · your key", paidBy: "key" })),
  };
  H.setWorkflowRouteDeps({ ...engine, registry: () => carReg, builtins: () => ({ ...BUILTINS, carousel: CAR_DEF }), estimateRun } as Any);
  const PHOTO = `${S}/uploads/${UID}/photos/car-selfie.jpg`;
  const FACE_ID = "a0000000-0000-4000-8000-0000000000f1";
  const RUN_ID = "8d2a0000-0000-4000-8000-0000000000e1";
  const price = async (plan: Obj | null) => {
    const rb = CV.carouselRunBodyOf({ photo: PHOTO, characterId: ELENA, faceAssetId: FACE_ID, plan: plan as Any }, RUN_ID);
    reset();
    const r = await read(runReq(rb.ref, { ...rb.body, dryRun: true }));
    return { rb, r };
  };
  const D = CV.DEFAULT_PLAN_STATE;
  const first = await price(CV.planOf(D));
  const rb = first.rb;
  let r = first.r;
  const edit = (r.body?.estimate?.steps ?? []).find((s: Any) => s.key === "edit");
  const readS = (r.body?.estimate?.steps ?? []).find((s: Any) => s.key === "read");
  check("CA Run's body as the run route's dry run: builtin:carousel, the four inputs accepted as sent, nothing created",
    rb.ref === "builtin:carousel" && r.status === 200 && r.body.dryRun === true && same(r.body.inputs, rb.body.inputs) && !has("createRun") && !has("advance"), r.body);
  check("CA the dry run prices the default plan: the edit = 8 × $0.028 = $0.224 on the key, the read ≈ $0.004 by the app, ≈ $0.228 in all",
    edit?.usd === 0.224 && edit?.paidBy === "key" && readS?.usd === 0.004 && readS?.paidBy === "app" && r.body.estimate.paidUsd === 0.224 && r.body.estimate.llmUsd === 0.004 && r.body.estimate.usd === 0.228, r.body.estimate);
  check("CA the page's rate from that answer = $0.028 a slide → Run ≈ $0.23 (the mock's total)", CV.slideRateFromEstimate(r.body.estimate, 8) === 0.028 && CV.carouselPriceOf({ n: 8, hasPhoto: true, rate: 0.028 }).runPrice === "≈ $0.23");
  const ex2 = [1, 1, 1].reduce((p, _, i) => CV.stepPlan(p, (["big", "moment", "pro"] as const)[i], 1), D);
  ({ r } = await price(CV.planOf(ex2)));
  check("CA 11 slides (now 2 · big 3 · moment 3 · pro 3): the edit = 11 × $0.028 = $0.308; the paid + the read = $0.312 (≈ $0.31)", r.body?.estimate?.paidUsd === 0.308 && r.body?.estimate?.usd === 0.312, r.body?.estimate);
  let ex3 = D;
  for (const s of ["big", "moment", "pro"] as const) for (let i = 0; i < 4; i++) ex3 = CV.stepPlan(ex3, s, 1);
  ({ r } = await price(CV.planOf(ex3)));
  check("CA 20 slides (the max): $0.56 on the key + the read = $0.564 (≈ $0.56)", r.body?.estimate?.paidUsd === 0.56 && r.body?.estimate?.usd === 0.564, r.body?.estimate);
  reset();
  r = await read(runReq("builtin:carousel", { inputs: { characterId: ELENA, plan: CV.planOf(D) }, characterId: ELENA, dryRun: true }));
  check("CA no photo → refused with the field's words (nothing created)", r.status === 400 && /photo/.test(r.body?.error ?? "") && !has("createRun"), r.body);
  // a slide's Retry: ONE model run of Nano Banana 2 (POST /api/models/run — the Playground's core), never the workflow again
  const ed = CAR_DEF.steps.find((s) => s.key === "edit")!;
  const fixed = Object.fromEntries(Object.entries(ed.with).filter(([k, v]) => !["model", "prompt", "images", "characterId", "analysisUsd"].includes(k) && !(typeof v === "string" && v.startsWith("$"))));
  const body = CV.retryBodyOf({ prompt: "A single photo … The change in this photo: Pulls a sleeve over her hand.", images: [PHOTO, `${S}/characters/${UID}/${ELENA}/face.png`], characterId: ELENA, runId: RUN_ID, label: "moment · 2" }, "a0000000-0000-4000-8000-0000000000aa");
  check("CA a retry body: { model: the edit step's model, inputs: the slide's prompt + pictures + the edit step's fixed fields, characterId, note, id } — the run route's shape ({ model, inputs, note?, characterId?, id? })", same(body, {
    model: ed.with.model, inputs: { prompt: "A single photo … The change in this photo: Pulls a sleeve over her hand.", images: [PHOTO, `${S}/characters/${UID}/${ELENA}/face.png`], ...fixed },
    characterId: ELENA, note: "Retry of moment · 2 · carousel run 8d2a (the Studio)", id: "a0000000-0000-4000-8000-0000000000aa",
  }) && Object.keys(fixed).sort().join() === "aspect_ratio,enable_web_search,resolution,seed,temperature,thinking_level,top_p", body);
  H.setWorkflowRouteDeps(engine as Any);
}

// ── IM the Studio's Image mode through the run route (slice ST3) + Video's props / background (its scope extension) ──
{
  const P = await import("@/lib/studio/prepare");
  const MV = await import("@/components/studio/prepareView");
  const SV = await import("@/components/studio/studioView");
  const IV = await import("@/components/studio/imageView");
  const { definition: IMG_DEF } = await import("@/lib/workflows/builtins/image");
  const { definition: WAN_DEF } = await import("@/lib/workflows/builtins/video");
  const free = () => ({ usd: 0, estimated: false, text: "", paidBy: "none" as const });
  const imgReg: NodeRegistry = {
    ...REG,
    character: node("character", false, [], [], free),
    script: node("script", false, [], [], free),
    measure: node("measure", false, [], [], free),
    llm: node("llm", false, [], [{ key: "text", type: "text" }, { key: "usd", type: "number" }], () => ({ usd: 0.004, estimated: true, text: "≈ $0.004 · app", paidBy: "app" })),
    gpu: node("gpu", true, [], [{ key: "graded", type: "images" }], (w) => ({ usd: 0.064 * (Number(w.batch) || 1), estimated: true, text: "Qwen 2.1 swap · app GPU", paidBy: "app" })),
    model: node("model", true, [], [{ key: "video", type: "video" }], () => ({ usd: 0.86, estimated: true, text: "≈ $0.86 · your key", paidBy: "key" })),
  };
  H.setWorkflowRouteDeps({ ...engine, registry: () => imgReg, builtins: () => ({ ...BUILTINS, image: IMG_DEF, video: WAN_DEF }), savedLooks: async (_a: unknown, _u: string, ids: string[]) => new Map(ids.map((id) => [id, null])) } as Any);
  const PHOTO = `${S}/uploads/${UID}/photos/car-selfie.jpg`;
  const FACE = `${S}/characters/${UID}/${ELENA}/face.png`;
  const OUTFIT = "0f000000-0000-4000-8000-000000000001";
  let t = NOW0;
  const deps = { sleep: async (ms: number) => void (t += ms), now: () => t };
  const body = (o: Obj = {}) => {
    const r = P.readImagePrepareBody({ workflow: "builtin:image", photo: PHOTO, character_id: ELENA, outfit_id: null, pictures: { face: FACE }, extras: [`${S}/uploads/${UID}/x.png`], task: " same pose ", ...o });
    if (!r.ok) throw new Error(r.error);
    return r.body;
  };
  check("IM prepareStopOf on the real built-in: `final` (the step every input of the gpu swap waits on)", MV.prepareStopOf(IMG_DEF) === "final" && IV.IMAGE_STOP === "final");

  // a dry run never spends
  reset();
  let r: Any = await P.prepareImage(UID, body({ dry_run: true }), deps);
  check("IM a dry run: the run route's dry run — stopAfter final, nothing created, nothing advanced; the inputs it sends (photo, her, refAssets, the extras, task; None's outfitId null dropped by the values check)", r.status === "dry_run" && r.stop_after === "final" && !has("createRun") && !has("advanceRun") &&
    same({ photo: r.inputs.photo, characterId: r.inputs.characterId, refAssets: r.inputs.refAssets, extras: r.inputs.extras, task: r.inputs.task }, { photo: PHOTO, characterId: ELENA, refAssets: { face: FACE }, extras: [`${S}/uploads/${UID}/x.png`], task: "same pose" }), r);

  // the real path: the run pauses after `final`; the swap never starts
  reset();
  t = NOW0;
  onAdvance = (run) => {
    run.status = "paused";
    run.cost = { estimatedUsd: 0.068, llmUsd: 0, paidUsd: 0 };
    const done = (key: string, kind: string, outputs: Obj, usd = 0) => stepRow(run.id, key, kind, { status: "done", attempt: 1, usd, outputs, finished_at: iso() });
    st.steps.set(run.id, [
      done("who", "character", { references: { face: { url: FACE } } }),
      done("message", "script", { needWriter: true, prefix: "head_swap: …" }),
      done("write", "llm", { text: "she sits…", usd: 0.0031 }),
      done("final", "script", { prompt: "maintain the realism … head_swap: … she sits…", writerUsd: 0.0031 }),
      stepRow(run.id, "swap", "gpu"),
    ]);
  };
  const PAGE = "9b1c0000-0000-4000-8000-0000000000b1";
  r = await P.prepareImage(UID, body({ id: PAGE, outfit_id: OUTFIT }), deps);
  const made = calls.create[0];
  check("IM ONE run of builtin:image: stopAfter final, the page's id, the note, her id, the outfit id (Pick…)", calls.create.length === 1 && made.stopAfter === "final" && made.id === PAGE && made.params.note === P.PREPARE_NOTE && made.characterId === ELENA && made.inputs.outfitId === OUTFIT, made && { stopAfter: made.stopAfter, id: made.id, params: made.params, inputs: made.inputs });
  check("IM the paused run → the `final` prompt, the prepared block (the writer's $0.0031), no notes", r.status === "paused" && r.inputs.prompt === "maintain the realism … head_swap: … she sits…" && r.prepared.cost_usd === 0.0031 && r.run_id === PAGE && same(r.notes, []) && r.workflow === "builtin:image", r);
  check("IM the swap never started (its row pending; nothing paid)", (st.steps.get(PAGE) ?? []).find((x) => x.key === "swap")?.status === "pending" && st.runs.get(PAGE)?.cost.paidUsd === 0);
  r = await P.preparedOfRun(UID, PAGE, deps);
  check("IM the page's GET ?run= reads an Image preparation too", r.status === "paused" && r.inputs.prompt.endsWith("she sits…"), r);

  // the body's refusals
  const bad = (o: Obj) => {
    const x = P.readImagePrepareBody({ workflow: "builtin:image", photo: PHOTO, character_id: ELENA, outfit_id: null, pictures: {}, extras: [], ...o });
    return x.ok ? "ok" : x.error;
  };
  const refused = [bad({ photo: "https://example.com/a.jpg" }), bad({ photo: "" }), bad({ character_id: "elena" }), bad({ extras: Array.from({ length: 6 }, (_, i) => `${S}/uploads/${UID}/${i}.png`) }), bad({ extras: ["https://example.com/x.png"] }), bad({ task: "x".repeat(2001) }), bad({ outfit_id: "red" })];
  check("IM the body's refusals in words (a photo not ours, no photo, a character id that is not one, a sixth extra, an extra not ours, the notes over 2000, an outfit that is not an id); a good one passes", refused.every((x) => x !== "ok") && bad({}) === "ok", refused);

  // AR1 (2026-10-24): the references are a choice — the body reads every role: an id / a URL, or null = not sent (a null
  // face dropped: Qwen 2.1 needs it); the run route's dry run carries the nulls through to refAssets
  // EX1 (2026-10-25): the three slots only (an old solo / full key is not read — her sheets are extras now: `extra_assets`
  // by id → the run's extraAssets, ≤ 5 with the extras)
  const XA = "a0000000-0000-4000-8000-00000000e001";
  const choice = P.readImagePrepareBody({ workflow: "builtin:image", photo: PHOTO, character_id: ELENA, outfit_id: null, pictures: { face: FACE, body: null, expressions: "e1", solo: `${S}/uploads/${UID}/solo.png`, full: null }, extra_assets: [XA], extras: [] });
  const noFace = P.readImagePrepareBody({ workflow: "builtin:image", photo: PHOTO, character_id: ELENA, outfit_id: null, pictures: { face: null, body: "b1" }, extras: [] });
  const tooMany = P.readImagePrepareBody({ workflow: "builtin:image", photo: PHOTO, character_id: ELENA, outfit_id: null, pictures: {}, extra_assets: [XA, XA.replace("e001", "e002")], extras: [1, 2, 3, 4].map((i) => `${S}/uploads/${UID}/${i}.png`) });
  const notId = P.readImagePrepareBody({ workflow: "builtin:image", photo: PHOTO, character_id: ELENA, outfit_id: null, pictures: {}, extra_assets: ["tattoo"], extras: [] });
  reset();
  const dryChoice: Any = choice.ok ? await P.prepareImage(UID, { ...choice.body, dry_run: true }, deps) : null;
  check("IM AR1 / EX1 Prepare's body: every slot a choice — null = not sent (the face's dropped), no solo / full key read; her extras by id → extraAssets; six extras in all or a non-id refused in words; the dry run carries them (nothing created)",
    choice.ok && same(choice.body.pictures, { face: FACE, body: null, expressions: "e1" }) && same(choice.body.extra_assets, [XA]) && noFace.ok && same(noFace.body.pictures, { body: "b1" }) &&
      !tooMany.ok && /at most 5 pictures \(hers and the others together\)/.test(tooMany.error) && !notId.ok && /extra_assets are ids/.test(notId.error) &&
      dryChoice?.status === "dry_run" && same(dryChoice.inputs.refAssets, { face: FACE, body: null, expressions: "e1" }) && same(dryChoice.inputs.extraAssets, [XA]) && !has("createRun"),
    { choice, refAssets: dryChoice?.inputs?.refAssets, extraAssets: dryChoice?.inputs?.extraAssets, tooMany, notId });

  // what the Image mode's Run sends, as the run route's dry run
  const picks = { face: { url: FACE, assetId: "a0000000-0000-4000-8000-0000000000f1", name: null, forUse: "any", star: true, rule: "default" as const } };
  const rb = IV.imageRunBodyOf({ photo: PHOTO, characterId: ELENA, picks, outfitId: null, extras: [{ url: `${S}/uploads/${UID}/x.png`, name: "x" }], task: "same pose", prompt: "head_swap: … typed", settings: { steps: 40, batch: 3, seed: "7", lut: 0.4, megapixels: 2 } }, PAGE);
  reset();
  r = await read(runReq(rb.ref, { ...rb.body, dryRun: true }));
  check("IM Run: ONE run of builtin:image — `prompt` as on the page, the image inputs, steps 40, batch 3, seed, LUT, Size — accepted by the route, nothing created; the swap priced 3 × $0.064 by the app", r.status === 200 && r.body.inputs?.prompt === "head_swap: … typed" && r.body.inputs?.steps === 40 && r.body.inputs?.batch === 3 &&
    r.body.inputs?.lutStrength === 0.4 && r.body.inputs?.megapixels === 2 && !has("createRun") && IV.imageRateFromEstimate(r.body.estimate, 3) === 0.064, { status: r.status, inputs: r.body.inputs, estimate: r.body.estimate });

  // Video (Wan) — the props and the background ride into Prepare's body and the run
  const wb = P.readPrepareBody({ workflow: "builtin:video", clip: CLIP, character_id: ELENA, outfit_id: null, pictures: { face: FACE }, props: [{ url: `${S}/wardrobe/${UID}/props/cup.png`, label: " the red cup " }], background_id: "0B000000-0000-4000-8000-000000000001", dry_run: true }, UID);
  check("IM Wan's Prepare body takes the props ({ url, label }) and the background's id", wb.ok && same(wb.body.props, [{ url: `${S}/wardrobe/${UID}/props/cup.png`, label: "the red cup" }]) && wb.body.background_id === "0b000000-0000-4000-8000-000000000001", wb);
  const wbad = (o: Obj) => {
    const x = P.readPrepareBody({ workflow: "builtin:video", clip: CLIP, character_id: ELENA, outfit_id: null, pictures: {}, ...o }, UID);
    return x.ok ? "ok" : x.error;
  };
  const wref = [wbad({ props: Array.from({ length: 7 }, (_, i) => ({ url: `${S}/uploads/${UID}/${i}.png`, label: "x" })) }), wbad({ props: [{ url: `${S}/uploads/${UID}/a.png`, label: "@Image5" }] }), wbad({ props: [{ url: "https://example.com/a.png", label: "cup" }] }), wbad({ background_id: "beach" })];
  check("IM … refused: a seventh prop, a label Wan cannot take (an @), a prop not ours, a background that is not an id", wref.every((x) => x !== "ok"), wref);
  const sdp = P.readPrepareBody({ workflow: "builtin:seedance", clip: CLIP, character_id: ELENA, outfit_id: null, pictures: {}, props: [{ url: `${S}/uploads/${UID}/a.png`, label: "cup" }], background_id: "0b000000-0000-4000-8000-000000000001" }, UID);
  check("IM … Seedance's body never carries them", sdp.ok && !("props" in sdp.body) && !("background_id" in sdp.body), sdp);
  reset();
  if (wb.ok) r = await P.prepareStudio(UID, wb.body, wb.m, { ...deps, seconds: async () => 11, trim: async () => ({ url: CLIP }) });
  check("IM Wan's Prepare dry run sends `props` and `backgroundId` to the run route (accepted, nothing created)", r.status === "dry_run" && same(r.inputs.props, [{ url: `${S}/wardrobe/${UID}/props/cup.png`, label: "the red cup" }]) && r.inputs.backgroundId === "0b000000-0000-4000-8000-000000000001" && !has("createRun"), r);
  const vrb = SV.runBodyOf({
    model: SV.STUDIO_MODELS[0], clip: CLIP, characterId: ELENA, picks, outfit: { mode: "own", id: null, url: null }, note: "", prompt: "P @Image3", settings: SV.DEFAULT_SETTINGS.wan, voice: null,
    props: [{ url: `${S}/wardrobe/${UID}/props/cup.png`, label: "the red cup", name: "cup.png" }], background: { id: "0b000000-0000-4000-8000-000000000001", url: "", name: "Beach" },
  }, "5e35aa00-0000-4000-8000-0000000000ef");
  reset();
  r = await read(runReq(vrb.ref, { ...vrb.body, dryRun: true }));
  check("IM Wan's Run with props + background: accepted by the route, nothing created", r.status === 200 && same(r.body.inputs?.props, [{ url: `${S}/wardrobe/${UID}/props/cup.png`, label: "the red cup" }]) && r.body.inputs?.backgroundId === "0b000000-0000-4000-8000-000000000001" && !has("createRun"), r.body);

  // EX2 (2026-10-25): her extras by id — Prepare's `extra_assets` → the character entry's `extras`; Run's entry the same
  const X1 = "e7000000-0000-4000-8000-0000000000e1";
  const X2 = "E7000000-0000-4000-8000-0000000000E2";
  const xb = P.readPrepareBody({ workflow: "builtin:video", clip: CLIP, character_id: ELENA, outfit_id: null, pictures: { face: X1 }, extra_assets: [X2, X2], props: [{ url: `${S}/wardrobe/${UID}/props/cup.png`, label: "cup" }], dry_run: true }, UID);
  check("EX2 Wan's Prepare body takes her extras (`extra_assets`, ids, once each, lower case) and any picture of hers in the Face slot", xb.ok && same(xb.body.extra_assets, [X2.toLowerCase()]) && xb.body.pictures.face === X1 && same(P.workflowInputsOf(xb.m, xb.body, CLIP).characters, [{ characterId: ELENA, outfitId: null, refAssets: { face: X1 }, extras: [X2.toLowerCase()] }]), xb);
  const xref = [
    wbad({ extra_assets: ["tattoo"] }), wbad({ extra_assets: "x" }),
    wbad({ extra_assets: [X1, X2], props: Array.from({ length: 5 }, (_, i) => ({ url: `${S}/uploads/${UID}/${i}.png`, label: "x" })) }),
    wbad({ extra_assets: Array.from({ length: 7 }, (_, i) => `e7000000-0000-4000-8000-00000000000${i}`) }),
  ];
  const sdx = (n: number) => P.readPrepareBody({ workflow: "builtin:seedance", clip: CLIP, character_id: ELENA, outfit_id: null, pictures: {}, extra_assets: Array.from({ length: n }, (_, i) => `e7000000-0000-4000-8000-0000000000${String(i).padStart(2, "0")}`) }, UID);
  const xgot = [xref, sdx(10).ok, (sdx(11) as { error?: string }).error];
  const xwant = [["extra_assets are ids of her extra pictures.", "extra_assets are ids of her extra pictures.", "Her extras and the props: at most 6 together (Wan reads each as a labelled picture).", "Her extras: at most 6 for Wan 3.0 Prime."], true, "Her extras: at most 10 for Seedance 2.5."];
  check("EX2 … refused in words: an extra that is not an id, not a list, Wan's 7th with the props (2 + 5) or alone; Seedance takes 10, not 11", same(xgot, xwant), { got: xgot, want: xwant });
  reset();
  if (xb.ok) r = await P.prepareStudio(UID, xb.body, xb.m, { ...deps, seconds: async () => 11, trim: async () => ({ url: CLIP }) });
  check("EX2 Wan's Prepare dry run sends the entry's `extras` to the run route (accepted, nothing created)", r.status === "dry_run" && same(r.inputs.characters?.[0]?.extras, [X2.toLowerCase()]) && !has("createRun"), r);
  const xrb = SV.runBodyOf({
    model: SV.STUDIO_MODELS[0], clip: CLIP, characterId: ELENA, picks, outfit: { mode: "own", id: null, url: null }, note: "", prompt: "P @Image2 @Image3", settings: SV.DEFAULT_SETTINGS.wan, voice: null,
    props: [{ url: `${S}/wardrobe/${UID}/props/cup.png`, label: "the red cup", name: "cup.png" }], herExtras: [{ assetId: X1, url: `${S}/characters/${UID}/${ELENA}/refs/x1.png`, label: "Tattoo" }],
  }, "5e35aa00-0000-4000-8000-0000000000e2");
  reset();
  r = await read(runReq(xrb.ref, { ...xrb.body, dryRun: true }));
  check("EX2 Wan's Run with her extra on the entry + a prop: accepted by the route (the entry's `extras` and the prop reach the inputs), nothing created", r.status === 200 && same(r.body.inputs?.characters?.[0]?.extras, [X1]) && r.body.inputs?.props?.length === 1 && !has("createRun"), r.body);
  H.setWorkflowRouteDeps(engine as Any);
}

// ── IM AR2 the Image mode's edit models through the run route (builtin:image-edit — slice AR2, 2026-10-24) ──────────
{
  const P = await import("@/lib/studio/prepare");
  const MV = await import("@/components/studio/prepareView");
  const IV = await import("@/components/studio/imageView");
  const { definition: EDIT_DEF } = await import("@/lib/workflows/builtins/imageEdit");
  const free = () => ({ usd: 0, estimated: false, text: "", paidBy: "none" as const });
  const editReg: NodeRegistry = {
    ...REG,
    character: node("character", false, [], [], free),
    script: node("script", false, [], [], free),
    llm: node("llm", false, [], [{ key: "text", type: "text" }, { key: "usd", type: "number" }], () => ({ usd: 0.004, estimated: true, text: "≈ $0.004 · app", paidBy: "app" })),
    model: node("model", true, [], [{ key: "image", type: "image" }], (w) => ({ usd: w.model === "openai/gpt-image-2-developer/edit" ? 0.02884 : 0.028, estimated: true, text: `${String(w.model)} · your key`, paidBy: "key" })),
  };
  H.setWorkflowRouteDeps({ ...engine, registry: () => editReg, builtins: () => ({ ...BUILTINS, "image-edit": EDIT_DEF }), savedLooks: async (_a: unknown, _u: string, ids: string[]) => new Map(ids.map((id) => [id, null])) } as Any);
  const PHOTO = `${S}/uploads/${UID}/photos/car-selfie.jpg`;
  const FACE = `${S}/characters/${UID}/${ELENA}/face.png`;
  const NANO = "google/nano-banana-2/edit-developer";
  let t = NOW0;
  const deps = { sleep: async (ms: number) => void (t += ms), now: () => t };
  const read2 = (o: Obj) => P.readImagePrepareBody({ workflow: "builtin:image-edit", photo: PHOTO, character_id: ELENA, outfit_id: null, pictures: { face: null, body: FACE }, extras: [], model: NANO, settings: { resolution: "2k", aspect_ratio: "nope", size: "x" }, ...o });
  const ok = read2({});
  check("IM AR2 Prepare's body for an edit model: builtin:image-edit, the model, its settings (only the model's own, an unknown value back to its default), the face left out (null)",
    ok.ok && ok.body.workflow === "builtin:image-edit" && ok.body.model === NANO && same(ok.body.settings, { resolution: "2k" }) && same(ok.body.pictures, { face: null, body: FACE }), ok);
  const refusedE = [read2({ model: "openai/dall-e" }), read2({ model: undefined }), read2({ settings: "big" })].map((x) => (x.ok ? "ok" : x.error));
  check("IM AR2 … refused in words: a model that is not one of the three, none, settings that are not an object", refusedE.every((x) => x !== "ok") && /^model is one of google\/nano-banana-2\/edit-developer, xai\/grok-imagine-image-2\.0\/edit, openai\/gpt-image-2-developer\/edit\.$/.test(refusedE[0]), refusedE);
  check("IM AR2 prepareStopOf on the real built-in: `final` (the edit's prompt)", MV.prepareStopOf(EDIT_DEF) === "final");
  reset();
  let r: Any = ok.ok ? await P.prepareImage(UID, { ...ok.body, dry_run: true }, deps) : null;
  check("IM AR2 a dry run: stopAfter final, nothing created; the inputs carry the model, its settings, the face null", r?.status === "dry_run" && r.workflow === "builtin:image-edit" && r.stop_after === "final" && !has("createRun") &&
    r.inputs.model === NANO && same(r.inputs.settings, { resolution: "2k" }) && same(r.inputs.refAssets, { face: null, body: FACE }), r);
  // the real path: the run pauses after `final`; the edit never starts
  reset();
  t = NOW0;
  onAdvance = (run) => {
    run.status = "paused";
    run.cost = { estimatedUsd: 0.046, llmUsd: 0, paidUsd: 0 };
    const done = (key: string, kind: string, outputs: Obj, usd = 0) => stepRow(run.id, key, kind, { status: "done", attempt: 1, usd, outputs, finished_at: iso() });
    st.steps.set(run.id, [
      done("who", "character", { references: { body: { url: FACE } } }),
      done("message", "script", { needWriter: true, roles: ["photo", "body"], images: [PHOTO, FACE], image_urls: null }),
      done("write", "llm", { text: "Replace the person in the first picture…", usd: 0.0041 }),
      done("final", "script", { prompt: "Replace the person in the first picture…" }),
      stepRow(run.id, "edit", "model"),
    ]);
  };
  const PAGE = "5e350000-0000-4000-8000-0000000000e2";
  r = ok.ok ? await P.prepareImage(UID, { ...ok.body, id: PAGE }, deps) : null;
  const made = calls.create[0];
  check("IM AR2 ONE run of builtin:image-edit: stopAfter final, the page's id, the model and its settings in its inputs", calls.create.length === 1 && made.stopAfter === "final" && made.id === PAGE && made.inputs.model === NANO && same(made.inputs.settings, { resolution: "2k" }),
    made && { stopAfter: made.stopAfter, id: made.id, inputs: made.inputs });
  check("IM AR2 the paused run → the `final` prompt (\"Prepared with Nano Banana 2 · run 5e35 · $0.0041\"), the workflow named; the edit never started", r?.status === "paused" && r.inputs.prompt === "Replace the person in the first picture…" && r.prepared.cost_usd === 0.0041 && r.workflow === "builtin:image-edit" &&
    (st.steps.get(PAGE) ?? []).find((x) => x.key === "edit")?.status === "pending" && st.runs.get(PAGE)?.cost.paidUsd === 0, r);
  r = await P.preparedOfRun(UID, PAGE, deps);
  check("IM AR2 the page's GET ?run= reads an edit preparation too", r.status === "paused" && r.workflow === "builtin:image-edit" && r.inputs.prompt.startsWith("Replace the person"), r);
  // what Run sends, as the run route's dry run
  const rb = IV.imageRunBodyOf({ photo: PHOTO, characterId: ELENA, picks: { face: null, body: { url: FACE, assetId: null, name: null, forUse: "any", star: false, rule: "picked" } } as never, outfitId: null, extras: [], task: "", prompt: "Replace … typed", settings: IV.DEFAULT_IMAGE_SETTINGS, model: "gpt", edit: { gpt: { quality: "high" } } }, PAGE);
  reset();
  r = await read(runReq(rb.ref, { ...rb.body, dryRun: true }));
  const q = IV.editQuoteFromEstimate(r.body.estimate);
  check("IM AR2 Run on GPT Image 2: ONE run of builtin:image-edit — the prompt as on the page, the model, its settings, the face null — accepted, nothing created; its model step priced on the key (the page's quote read)",
    rb.ref === "builtin:image-edit" && r.status === 200 && r.body.inputs?.prompt === "Replace … typed" && r.body.inputs?.model === "openai/gpt-image-2-developer/edit" && same(r.body.inputs?.settings, { size: "1024x1024", quality: "high" }) &&
      r.body.inputs?.refAssets?.face === null && !has("createRun") && q?.usd === 0.02884 && q?.quoted === false, { status: r.status, inputs: r.body.inputs, estimate: r.body.estimate, q });
  H.setWorkflowRouteDeps(engine as Any);
}

// ── AR3 Trending's Recreate … with Qwen through the run route (the REAL builtin:image + the REAL estimate) ────────
{
  const RC = await import("@/components/trending/recreateModel");
  const { definition: IMG_DEF } = await import("@/lib/workflows/builtins/image");
  const { estimateRun } = await import("@/lib/workflows/estimate");
  const free = () => ({ usd: 0, estimated: false, text: "", paidBy: "none" as const });
  const imgReg: NodeRegistry = {
    ...REG,
    character: node("character", false, [], [], free),
    script: node("script", false, [], [], free),
    llm: node("llm", false, [], [{ key: "text", type: "text" }, { key: "usd", type: "number" }], () => ({ usd: 0.004, estimated: true, text: "≈ $0.004 · app", paidBy: "app" })),
    gpu: node("gpu", true, [], [{ key: "graded", type: "images" }], (w) => ({ usd: 0.064 * (Number(w.batch) || 1), estimated: true, text: "Qwen 2.1 swap ≈ $0.064 · app GPU", paidBy: "app" })),
  };
  H.setWorkflowRouteDeps({ ...engine, registry: () => imgReg, builtins: () => ({ ...BUILTINS, image: IMG_DEF }), estimateRun, savedLooks: async (_a: unknown, _u: string, ids: string[]) => new Map(ids.map((id) => [id, null])) } as Any);
  const refs = { face: { id: "a0000000-0000-4000-8000-0000000000f1", url: `${S}/characters/${UID}/${ELENA}/face.png` }, body: null, expressions: { id: "a0000000-0000-4000-8000-0000000000e1", url: `${S}/characters/${UID}/${ELENA}/sheet.png` } };
  // the price: ONE run's dry run
  const pb = RC.recreatePriceBodyOf(ELENA);
  reset();
  let r = await read(runReq(pb.ref, pb.body));
  const est = r.body?.estimate;
  const swapS = (est?.steps ?? []).find((x: Any) => x.key === "swap");
  const writeS = (est?.steps ?? []).find((x: Any) => x.key === "write");
  check("AR3 the price's dry run: builtin:image, ONE run on the stand-in photo, Steps 80 / Batch 1 — accepted, nothing created, nothing advanced",
    pb.ref === "builtin:image" && r.status === 200 && r.body.dryRun === true && r.body.inputs?.photo === RC.STAND_IN_PHOTO && r.body.inputs?.steps === 80 && r.body.inputs?.batch === 1 && !has("createRun") && !has("advance"), r.body);
  check("AR3 … priced by the real estimate: the swap $0.064 and the writer $0.004, both the app's; one run", swapS?.usd === 0.064 && swapS?.paidBy === "app" && writeS?.usd === 0.004 && writeS?.paidBy === "app" && est?.items === 1, est);
  const p3 = RC.recreatePriceOf(est?.steps, 3);
  check("AR3 … folded for 3 posts: Qwen 2.1 · 3 × $0.064 $0.19 + Gemini 3.8 Flash · 3 × $0.004 $0.01 → ≈ $0.20 estimated", same([p3.lines.map((l) => `${l.label}=${l.amount}`), p3.words], [["Qwen 2.1 · 3 × $0.064=$0.19", "Gemini 3.8 Flash · 3 × $0.004=$0.01"], "≈ $0.20 estimated"]), [p3.lines, p3.words]);
  // the run: ONE run, one item per post
  const photos = ["P1", "P2", "P3"].map((x) => `${S}/trending/instagram/${x}/0.jpg`);
  const rb = RC.recreateRunBodyOf({ characterId: ELENA, refs, photos });
  reset();
  r = await read(runReq(rb.ref, rb.body));
  const made = calls.create[0];
  check("AR3 Run: ONE run of builtin:image created — 3 items (each its photo), concurrency 3, the note, her id; the shared inputs carry her pictures, 80 / 1, no prompt",
    r.status === 200 && calls.create.length === 1 && made?.workflow?.slug === "builtin:image" && same(made.items?.map((x: Any) => x.photo), photos) && made.concurrency === 3 && made.params?.note === RC.RECREATE_NOTE && made.characterId === ELENA &&
    same(made.inputs.refAssets, { face: refs.face.id, body: null, expressions: refs.expressions.id }) && made.inputs.steps === 80 && made.inputs.batch === 1 && !("prompt" in made.inputs) && made.items.every((x: Any) => !("prompt" in x)),
    made && { concurrency: made.concurrency, params: made.params, inputs: made.inputs, slug: made.workflow?.slug, characterId: made.characterId });
  const kids = [...st.runs.values()].filter((x) => x.parent_run_id === r.body.id).sort((a, b) => (a.item_index ?? 0) - (b.item_index ?? 0));
  check("AR3 … n children, each { ...the shared inputs, photo } in the posts' order; the answer counts them; the estimate counted 3 runs",
    kids.length === 3 && kids.every((k, i) => k.inputs.photo === photos[i] && k.inputs.characterId === ELENA) && r.body.children === 3 && calls.create[0].estimate?.items === 3 && calls.create[0].estimate?.usd === r6(3 * 0.068), { kids: kids.map((k) => k.inputs), answer: r.body, estimate: calls.create[0]?.estimate });
  const two = RC.recreateRunBodyOf({ characterId: ELENA, refs, photos: photos.slice(0, 2) });
  reset();
  r = await read(runReq(two.ref, two.body));
  check("AR3 two posts → concurrency 2 (never more than the set)", r.status === 200 && calls.create[0]?.concurrency === 2 && calls.create[0]?.items?.length === 2, calls.create[0]);
  check("AR3 the 50-post cap sits under the route's own (100 items)", RC.RECREATE_MAX < T.WORKFLOW_LIMITS.maxItems && RC.RECREATE_CONCURRENCY <= T.WORKFLOW_LIMITS.maxConcurrency);
  H.setWorkflowRouteDeps(engine as Any);
}

// ── Q the quote pass (QP1, 2026-10-21): after the estimate, before the answer / the run; its figure is the one answered
//      and stamped (cost.estimatedUsd) — the model step quoted on the user's key, the rest as estimated ──
{
  const quotedRun = (e: RunEstimate): RunEstimate => {
    const steps = e.steps.map((s) => (s.paidBy === "key" && s.usd > 0 ? { ...s, usd: 0.33, text: "480P · $0.0236 /s × 14 s · quoted on your key $0.33", quoted: true, discount: 0.9 } : s));
    const usd = Math.round(steps.reduce((n, s) => n + s.usd, 0) * 1e6) / 1e6;
    return { ...e, steps, usd, paidUsd: 0.33, quoted: true, text: `≈ $${usd} · quoted on your key $0.33` };
  };
  const seen: Any[] = [];
  H.setWorkflowRouteDeps({ ...engine, quoteRun: async (_a: unknown, uid: string, e: RunEstimate, ctx: Any) => { log.push("quoteRun"); seen.push({ uid, ctx }); return quotedRun(e); } } as Any);
  reset();
  let r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA }, dryRun: true }));
  const qs = (r.body.estimate?.steps ?? []).find((x: Any) => x.quoted);
  check("Q dryRun: the quote pass ran after the estimate on the user, with the definition and the values; its figure answered (quoted, discount, the words)",
    r.status === 200 && at("estimate:0") >= 0 && at("quoteRun") > at("estimate:0") && seen[0]?.uid === UID && seen[0]?.ctx?.def?.steps?.length === 2 && seen[0]?.ctx?.inputs?.clip === CLIP &&
    r.body.estimate.quoted === true && !!qs && qs.discount === 0.9 && qs.text.endsWith("quoted on your key $0.33") && /quoted on your key \$0\.33/.test(r.body.estimate.text) && !has("createRun"), r.body.estimate);
  reset();
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA } }));
  check("Q a run: createRun stamps the QUOTED estimate (cost.estimatedUsd = the quoted sum); the answer says the same",
    r.status === 200 && calls.create[0]?.estimate?.quoted === true && calls.create[0].estimate.paidUsd === 0.33 && r.body.estimate.quoted === true && at("quoteRun") < at("createRun"), calls.create[0]?.estimate);
  check("Q the quoted answers name no provider", !PROVIDER.test(r.text));
  H.setWorkflowRouteDeps(engine as Any);
}

// ── K PK1 (2026-10-30): every provider the run will bill needs the user's own key — 428 before any row exists ─────
{
  const { NO_KEYS_TEXT_RE: _r, noKeysText } = await import("@/lib/providers");
  void _r;
  H.setWorkflowRouteDeps(engine as Any);
  reset();
  keysAsked.length = 0;
  missingNow = [];
  let r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA } }));
  check("K the run asks about the providers its (expanded) steps bill, then runs", r.status === 200 && keysAsked.length === 1 && keysAsked[0].length > 0 && has("createRun"), keysAsked);
  reset();
  keysAsked.length = 0;
  missingNow = ["atlas", "openrouter", "runpod"]; // whatever the run bills is missing
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA } }));
  const asked = keysAsked[0] ?? [];
  check("K a missing key → 428 { error: the words, code, missing }, NOTHING created or advanced",
    r.status === 428 && same(r.body.missing, asked) && r.body.code === `no_${asked[0]}_key` && r.body.error === `${noKeysText(asked as Any)} Nothing was run.` &&
    !has("createRun") && !has("advanceRun"), r.body);
  reset();
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA }, dryRun: true }));
  check("K a dry run names what is missing (missing) and still answers 200, nothing created", r.status === 200 && r.body.dryRun === true && same(r.body.missing, keysAsked.at(-1)) && !has("createRun"), r.body);
  missingNow = [];
  reset();
  r = await read(runReq("builtin:video", { inputs: { clip: CLIP, character: ELENA }, dryRun: true }));
  check("K nothing missing → the dry run carries no `missing`", r.status === 200 && !("missing" in r.body), r.body);
  H.setWorkflowRouteDeps(engine as Any);
}

// ── F′ PV1 (2026-10-30): POST /api/workflows/run-definition — an unsaved definition through THE ORDER ─────────────────
{
  H.setWorkflowRouteDeps(engine as Any);
  const defReq = (body: unknown, raw?: string) => R.runDef.POST(req("/api/workflows/run-definition", "POST", raw === undefined ? body : undefined, raw));
  const STAMP = { model: "google/gemini-3.8-flash", provider: "openrouter" };
  missingNow = [];
  reset();
  let r = await read(defReq({ definition: LLM_ONLY, inputs: { topic: "a beach" }, dryRun: true, stamp: STAMP }));
  check("F′ dryRun → 200 { dryRun, workflow (ref null, the definition's name), inputs, order, steps, estimate }; NOTHING created or advanced",
    r.status === 200 && r.body.dryRun === true && r.body.workflow.ref === null && r.body.workflow.name === "Captions" && same(r.body.inputs, { topic: "a beach" }) &&
    same(r.body.order, ["write"]) && r.body.estimate.usd === 0.01 && !has("createRun") && !has("advanceRun") && calls.create.length === 0, r.body);
  const dryDef = r.body;
  reset();
  r = await read(runReq(LLM_ID, { inputs: { topic: "a beach" }, dryRun: true }));
  check("F′ the same definition saved and run by its id: the same inputs / order / steps / estimate (the run route unchanged), only the ref differs",
    r.status === 200 && r.body.workflow.ref === LLM_ID && same({ ...dryDef, workflow: null }, { ...r.body, workflow: null }), { def: dryDef, saved: r.body });

  reset();
  const RID = "d0000000-0000-4000-8000-0000000000f1";
  r = await read(defReq({ definition: LLM_ONLY, inputs: { topic: "a beach" }, id: RID.toUpperCase(), note: " try ", stamp: STAMP }));
  const cd = calls.create[0];
  check("F′ the run: THE ORDER (validate → values → estimate → keys → createRun → advanceRun), no workflow read by ref",
    r.status === 200 && at(`validate:${UID}`) < at("presetValues:run") && at("presetValues:run") < at("estimate:0") && at("estimate:0") < at("createRun") && at("createRun") < at("advanceRun:") &&
    !has("resolve:") && !has("getWorkflow"), log);
  check("F′ createRun: id / slug null, the definition's name + version, the EXPANDED definition, the card's id, params { source: playground, note, characterId, model, provider }",
    !!cd && cd.workflow.id === null && cd.workflow.slug === null && cd.workflow.name === "Captions" && cd.workflow.version === 1 && same(cd.workflow.definition.steps.map((s: Any) => s.key), ["write"]) &&
    cd.id === RID && same(cd.inputs, { topic: "a beach" }) && cd.presetId === null &&
    same(cd.params, { source: "playground", note: "try", characterId: null, model: "google/gemini-3.8-flash", provider: "openrouter" }), cd);
  check("F′ the answer { id (the card's), status, workflow (ref null), steps, counts, estimate, advanced }",
    r.body.id === RID && r.body.workflow.ref === null && r.body.workflow.name === "Captions" && Array.isArray(r.body.steps) && r.body.advanced === true && st.runs.has(RID), r.body);
  reset();
  r = await read(defReq({ definition: LLM_ONLY, inputs: { topic: "x" }, stamp: { model: "google/gemini-3.8-flash" } }));
  check("F′ a stamp without its provider → the one the steps bill (an llm step: openrouter)", r.status === 200 && calls.create[0]?.params.provider === "openrouter" && calls.create[0]?.params.model === "google/gemini-3.8-flash", calls.create[0]?.params);
  reset();
  r = await read(defReq({ definition: LLM_ONLY, inputs: { topic: "x" } }));
  check("F′ no stamp → params { source: playground, … } with the billed provider, no model", r.status === 200 && same(calls.create[0]?.params, { source: "playground", note: null, characterId: null, provider: "openrouter" }), calls.create[0]?.params);

  for (const [name, body, raw] of [
    ["a body that is not an object", undefined, "[1,2]"],
    ["no definition", { inputs: { topic: "x" } }, undefined],
    ["a definition that is not an object", { definition: "Captions" }, undefined],
    ["a preset", { definition: LLM_ONLY, presetId: PRESET_ID }, undefined],
    ["a stamp that is not an object", { definition: LLM_ONLY, stamp: "gemini" }, undefined],
    ["a stamp's provider that is not one", { definition: LLM_ONLY, stamp: { model: "x", provider: "nope" } }, undefined],
    ["a stamp's model over 200", { definition: LLM_ONLY, stamp: { model: "m".repeat(201) } }, undefined],
    ["the run's shape (inputs a list)", { definition: LLM_ONLY, inputs: [] }, undefined],
  ] as [string, Obj | undefined, string | undefined][]) {
    reset();
    const x = await read(defReq(body, raw));
    check(`F′ ${name} → 400, nothing read, nothing created`, x.status === 400 && !has("validate") && !has("createRun") && calls.create.length === 0, x.body);
  }
  reset();
  r = await read(defReq({ definition: BROKEN_DEF, inputs: { topic: "x" }, stamp: STAMP }));
  check("F′ a definition that does not validate → 400 notValid + the problems' paths, nothing created", r.status === 400 && r.body.error === T.WORKFLOW_WORDS.notValid(1) && r.body.errors[0].path === "steps[0].with.prompt" && calls.create.length === 0, r.body);
  reset();
  r = await read(defReq({ definition: LLM_ONLY, inputs: {}, stamp: STAMP }));
  check("F′ a value missing → 400 with the path, nothing created", r.status === 400 && same(r.body.errors.map((e: Any) => e.path), ["inputs.topic"]) && calls.create.length === 0, r.body);
  reset();
  r = await read(defReq({ definition: LLM_ONLY, inputs: { topic: "x" }, id: RID, stamp: STAMP }));
  const again = await read(defReq({ definition: LLM_ONLY, inputs: { topic: "x" }, id: RID, stamp: STAMP }));
  check("F′ the same card id sent twice → 409, one run", r.status === 200 && again.status === 409 && st.runs.size === 1, again.body);

  reset();
  keysAsked.length = 0;
  missingNow = ["openrouter"];
  r = await read(defReq({ definition: LLM_ONLY, inputs: { topic: "x" }, stamp: STAMP }));
  check("F′ the OpenRouter key missing → 428 { error, code no_openrouter_key, missing } BEFORE createRun, nothing advanced",
    r.status === 428 && r.body.code === "no_openrouter_key" && same(r.body.missing, ["openrouter"]) && same(keysAsked[0], ["openrouter"]) && !has("createRun") && !has("advanceRun"), r.body);
  reset();
  r = await read(defReq({ definition: LLM_ONLY, inputs: { topic: "x" }, stamp: STAMP, dryRun: true }));
  check("F′ … and its dry run names it (missing), 200, nothing created", r.status === 200 && same(r.body.missing, ["openrouter"]) && !has("createRun"), r.body);
  missingNow = [];
}

// ── TM (TM1, 2026-11-04 — docs/TEAM.md): the run route's actor and a member's daily cap ─────────────────────────────
{
  const MEMBER = "a0000000-0000-4000-8000-0000000000e1";
  const capAsked: { user: Any; est: number }[] = [];
  let capAnswer: Any = null;
  const actorAsked: Any[] = [];
  let actorAnswer: ((u: Any) => Any) | null = null;
  H.setWorkflowRouteDeps({
    ...engine,
    memberCap: async (_a: unknown, u: Any, est: number) => {
      log.push("memberCap");
      capAsked.push({ user: u, est });
      return capAnswer;
    },
    actorOf: async (u: Any) => {
      actorAsked.push(u);
      return actorAnswer ? actorAnswer(u) : u;
    },
  } as Any);
  const body = { inputs: { clip: CLIP, character: ELENA } };

  // a member over their cap → 402 in words with the code; nothing created, nothing advanced
  reset();
  user = { id: UID, actorId: MEMBER, role: "member", actorColumns: true } as Any;
  capAnswer = { status: 402, error: "Your daily cap of $25.00 is used up — ask the owner.", code: "member_cap" };
  let r = await read(runReq("builtin:video", body));
  check("TM a member over their cap → 402 { error (the words), code: member_cap }; NOTHING created or advanced",
    r.status === 402 && r.body.code === "member_cap" && r.body.error === "Your daily cap of $25.00 is used up — ask the owner." && calls.create.length === 0 && !has("createRun") && !has("advanceRun"), r.body);
  check("TM the cap is asked after the key check, with the run's estimate and the member as the actor",
    at("estimate:0") < at("memberCap") && capAsked.length === 1 && capAsked[0].est === 0.37 && capAsked[0].user.actorId === MEMBER && capAsked[0].user.role === "member", capAsked);

  // a dry run is never refused (the cap is not even asked)
  reset();
  capAsked.length = 0;
  r = await read(runReq("builtin:video", { ...body, dryRun: true }));
  check("TM a member's dry run → 200, the cap not asked, nothing created", r.status === 200 && r.body.dryRun === true && capAsked.length === 0 && !has("createRun"), r.body);

  // within the cap → the run, started_by = the person; the rows stay the ACCOUNT's
  reset();
  user = { id: UID, actorId: MEMBER, role: "member", actorColumns: true } as Any;
  capAnswer = null;
  r = await read(runReq("builtin:video", body));
  check("TM a member within the cap → 200; createRun gets userId = the ACCOUNT and startedBy = the person",
    r.status === 200 && calls.create.length === 1 && calls.create[0].userId === UID && calls.create[0].startedBy === MEMBER, calls.create[0]);

  // before phase-by (actorColumns false) nothing is stamped
  reset();
  user = { id: UID, actorId: UID, role: "owner", actorColumns: false } as Any;
  r = await read(runReq("builtin:video", body));
  check("TM before phase-by (actorColumns false): createRun gets NO startedBy (the column is not there)", r.status === 200 && calls.create.length === 1 && !("startedBy" in calls.create[0]), calls.create[0]);

  // a bare { id } (an in-process caller: the Studio's Prepare, a copy run) → actorOf answers the session's person
  reset();
  actorAsked.length = 0;
  user = { id: UID };
  actorAnswer = (u) => ({ ...u, actorId: MEMBER, role: "member", actorColumns: true });
  capAnswer = { status: 402, error: "Your daily cap of $5.00 is used up — ask the owner.", code: "member_cap" };
  r = await read(runReq("builtin:video", body));
  check("TM a bare { id } user: actorOf resolves the person (the session's) — the member's cap applies through the Studio's / a copy run's in-process call",
    r.status === 402 && actorAsked.length === 1 && actorAsked[0].actorId === undefined && !has("createRun"), { status: r.status, actorAsked });
  capAnswer = null;
  reset();
  user = { id: UID };
  r = await read(runReq("builtin:video", body));
  check("TM … and its run is signed by that person", r.status === 200 && calls.create[0].startedBy === MEMBER, calls.create[0]);
  actorAnswer = null;

  // run-definition goes through the same order (the Playground's Run)
  reset();
  missingNow = [];
  user = { id: UID, actorId: MEMBER, role: "member", actorColumns: true } as Any;
  capAnswer = { status: 402, error: "Your daily cap of $25.00 is used up — ask the owner.", code: "member_cap" };
  r = await read(R.runDef.POST(req("/api/workflows/run-definition", "POST", { definition: LLM_ONLY, inputs: { topic: "a beach" } })));
  check("TM run-definition: a member over their cap → the same 402, nothing created", r.status === 402 && r.body.code === "member_cap" && !has("createRun"), r.body);
  capAnswer = null;

  // the real defaults: an owner (no role) is never capped and never read
  reset();
  H.setWorkflowRouteDeps(engine as Any);
  user = { id: UID };
  r = await read(runReq("builtin:video", body));
  check("TM the real memberCap / actorOf with an owner's bare { id } (no session here): the run goes, no startedBy", r.status === 200 && calls.create.length === 1 && !("startedBy" in calls.create[0]), r.body);
  user = { id: UID };
}

// ── Z no provider's name in any answer ────────────────────────────────────────────────────────────────────────
{
  // PK1 carve-out (decision 1 — "names quiet"): a missing key's words name whose key to add, and `missing` / `code` carry
  // the provider ids; nothing else may
  const { NO_KEYS_TEXT_RE } = await import("@/lib/providers");
  const keyBits = (b: string) => b.replace(NO_KEYS_TEXT_RE, "").replace(/"(?:missing|code)":(?:\[[^\]]*\]|"[^"]*")/g, "");
  const named = bodies.filter((b) => PROVIDER.test(keyBits(b)));
  check(`Z no answer names a provider or the GPU host (${bodies.length} answers)`, named.length === 0, named.slice(0, 3));
}

H.setWorkflowRouteDeps(null);
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log(fails.map((f) => `  - ${f}`).join("\n"));
  process.exit(1);
}

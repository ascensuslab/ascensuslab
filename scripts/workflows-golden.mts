// Workflows golden (docs/WORKFLOWS.md §4 EB + EC, 2026-10-07 — "everything is a workflow") — offline, free: no
// network, no database (an in-memory fake with upscale-golden's builder), no provider, no money. The nodes are FAKES
// (the real registry is slice NN's): `fake.instant` / `fake.paid` / `fake.list` / `fake.llm` for the rules, and a
// mock of the mockups' kinds (measure · character · llm · template · core.wan · core.upscale · trending.copy) for the
// approved shapes: the Video built-in and the custom Trending workflow of the brief, display annotations stripped — in
// the RAW shape since SL (2026-10-07, docs/WORKFLOWS_RAW.md: the `llm` stub's fields are the request — system / user /
// parts / files / response_format / reasoning, no recipe — the `template` stub is text with {{blanks}}), written INLINE
// below (scripts/fixtures/workflows/core/ is S3's: the approved inputs the built-ins golden compares).
//   §A validateDefinition — one case per rule, the error paths asserted: the shape, unique keys + the inputs' sense,
//      kinds, `with` fields (required, the "*" field), references (inputs / steps / $item / $run / not-a-reference /
//      $literal / nested), map, when, the loop, the types, the bounds, the outputs, sampleInputs (+ files as the
//      user's own storage); §A13 (slice AD) resolveShapes on fake ADAPTIVE nodes: a Promise only when asked, the exact
//      ports (a missing port with the shape's own words, the shape's required fields, outputs, types, the sample check),
//      a selector that is a reference → the base + a note, an unknown model → the problem at the selector (no cascade),
//      a shape that throws / cannot read its model → the base + a note, a sub-workflow's steps shaped too
//   §B references + resolve + graph + expand: resolveValue / resolveWith / whenValue / refsIn / mapRefs / literalSafe;
//      stepDeps / topoOrder / readySteps / blockedSteps; the custom Trending workflow's `workflow` step expanded against
//      the Video definition (the keys, every rewritten reference, the defaults, the outputs) and validated; every
//      expand refusal (unknown field, missing required, no workflow, map on it, itself, depth, a long key, an
//      undeclared output, when + when) and the pure rules (when / onError carried, a literal read along a tail)
//   §C ids (fixed vectors — never change), estimateRun, store.ts on the fake database (createRun single + batch, the
//      reads, runView, saveWorkflow / getWorkflow / listWorkflows / archiveWorkflow / resolveWorkflowRef /
//      loadWorkflowResolver, presets, updated_at on every write, the migration's words); C7 (SL) the system library:
//      hideSystemWorkflow / restoreSystemWorkflow / hiddenSystemSlugs (the marker row; the fake's unique index is the
//      real one's — partial on live rows) and saveWorkflow({ copyOf }) (copy-on-edit)
//   §D–G slice EC (the runner, double calls, batches, the settle hook, the tick) — appended at the marker below
//   npm run workflows:golden        exit 0 = all passed; otherwise the failures, exit 1
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  NodeDef, NodeEstimate, NodeInput, NodeOutput, NodeRegistry, NodeShape, ValidationError, ValidationResult, WorkflowDefinition, WorkflowStepRow,
} from "@/lib/workflows/types";

// our storage, as the own-storage rule reads it (set before anything imports it)
process.env.CLOUDFLARE_R2_PUBLIC_URL = "https://storage.realstagram.ai";

const { validateDefinition, ANY_FIELD, pathString } = await import("@/lib/workflows/validate");
const { expandWorkflows, workflowRefsOf, INLINE_SEP, WORKFLOW_KIND } = await import("@/lib/workflows/expand");
const R = await import("@/lib/workflows/resolve");
const G = await import("@/lib/workflows/graph");
const ids = await import("@/lib/workflows/ids");
const { estimateRun, fmtUsd } = await import("@/lib/workflows/estimate");
const S = await import("@/lib/workflows/store");
const T = await import("@/lib/workflows/types");
const { NOT_OWN_FILE } = await import("@/lib/models/validate");

type Obj = Record<string, unknown>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

let pass = 0;
const fails: string[] = [];
function check(name: string, ok: boolean, detail: unknown = ""): void {
  if (ok) pass++;
  else fails.push(`${name}${detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${!ok && detail !== "" ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** deep-equal regardless of key order (zod and the column projection reorder keys) */
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v as Obj).sort().map((k) => [k, canon((v as Obj)[k])])) : v;
const deq = (a: unknown, b: unknown) => eq(canon(a), canon(b));
const clone = <X,>(x: X): X => JSON.parse(JSON.stringify(x)) as X;
const UID = "11111111-1111-4111-8111-111111111111";
const OTHER = "99999999-9999-4999-8999-999999999999";
const RUN = "7af6c2d1-2b1e-4f0e-9c5e-7d3a0b8e1f21";
const CHAR = "55555555-5555-4555-8555-555555555555";

// ── the fake registries ───────────────────────────────────────────────────────────────────────────────────────
const f = (name: string, kind: NodeInput["kind"], extra: Partial<NodeInput> = {}): NodeInput => ({ name, label: name, description: "", kind, required: false, ...extra });
const o = (key: string, type: NodeOutput["type"]): NodeOutput => ({ key, type });
const free = (): NodeEstimate => ({ usd: 0, estimated: false, text: "free", paidBy: "none" });
function node(kind: string, inputs: NodeInput[], outputs: NodeOutput[], extra: Partial<NodeDef> = {}): NodeDef {
  return {
    kind, title: kind, paid: false, timeoutS: 60, maxTimeoutS: 600, retryable: true, inputs, outputs, estimate: free,
    start: async () => ({ ok: true, outputs: {} }), ...extra,
  };
}
/** per second of `seconds` (a reference left as written → estimated at 5 s) */
const perSecond = (rate: number) => (w: Record<string, unknown>): NodeEstimate => {
  const s = typeof w.seconds === "number" ? w.seconds : null;
  return { usd: rate * (s ?? 5), estimated: s === null, text: `$${rate}/s × ${s ?? "≈5"} s`, paidBy: "key" };
};
const FAKE: NodeRegistry = {
  "fake.instant": node(
    "fake.instant",
    [
      f("text", "text", { required: true }),
      f("n", "integer", { min: 0, max: 10, default: 1 }),
      f("mode", "select", { options: [{ value: "a", label: "a" }, { value: "b", label: "b" }] }),
      f("flag", "boolean"),
      f("any", "json"),
    ],
    [o("text", "text"), o("json", "json"), o("n", "number")],
  ),
  "fake.paid": node(
    "fake.paid",
    [
      f("clip", "upload", { accept: "video", required: true }),
      f("photo", "upload", { accept: "image" }),
      f("refs", "uploads", { accept: "image", maxItems: 3 }),
      f("seconds", "number", { min: 1, max: 14 }),
    ],
    [o("video", "video"), o("poster", "image"), o("usd", "number")],
    { paid: true, timeoutS: 600, maxTimeoutS: 1200, retryable: false, estimate: perSecond(0.1) },
  ),
  "fake.list": node("fake.list", [f("count", "integer", { required: true, min: 1, max: 5 })], [o("images", "images"), o("items", "json"), o("first", "image")]),
  "fake.llm": node("fake.llm", [f("prompt", "textarea", { required: true }), f("model", "text", { default: "m" }), f(ANY_FIELD, "json")], [o("text", "text"), o("json", "json"), o("usd", "number")], {
    estimate: () => ({ usd: 0.01, estimated: true, text: "≈ $0.01 · app", paidBy: "app" }),
  }),
  "fake.each": node("fake.each", [f("pic", "upload", { accept: "image" }), f("any", "json")], [o("text", "text")], {
    estimate: (w) => ({ usd: 0.028, estimated: typeof w.pic === "string" && w.pic.startsWith("$"), text: "$0.028 / picture", paidBy: "key" }),
  }),
  "fake.throws": node("fake.throws", [], [o("text", "text")], {
    estimate: () => {
      throw new Error("no price");
    },
  }),
};
/** the mockups' kinds, with the fields the approved shapes use */
const MOCK: NodeRegistry = {
  "trending.copy": node("trending.copy", [f("item", "json", { required: true })], [o("clip", "video"), o("seconds", "number")]),
  measure: node("measure", [f("video", "upload", { accept: "video", required: true })], [o("seconds", "number"), o("width", "number"), o("height", "number"), o("fps", "number")]),
  character: node("character", [f("characters", "json", { required: true }), f("backgroundId", "text")], [o("job", "job"), o("refs", "images"), o("settings", "json")]),
  // RAW (docs/WORKFLOWS_RAW.md "The contract" → llm): the fields ARE the request — no recipe / schema / output / prompt
  llm: node(
    "llm",
    [
      f("model", "text"), f("system", "textarea"), f("user", "textarea"), f("parts", "json"),
      f("images", "uploads", { accept: "image", maxItems: 10 }), f("video", "upload", { accept: "video" }), f("audio", "upload", { accept: "audio" }),
      f("temperature", "number", { min: 0, max: 2 }), f("max_tokens", "integer", { min: 1, max: 32000 }), f("seed", "integer"), f("reasoning", "boolean"),
      f("response_format", "json"), f(ANY_FIELD, "json"),
    ],
    [o("text", "text"), o("json", "json"), o("usd", "number"), o("model", "text"), o("tokens", "json"), o("request", "json"), o("response", "json")],
    { estimate: () => ({ usd: 0.01, estimated: true, text: "≈ $0.01 · app", paidBy: "app" }) },
  ),
  // RAW: only the text renderer — `text` with {{blanks}} from the open fields
  template: node("template", [f("text", "textarea", { required: true }), f(ANY_FIELD, "json")], [o("text", "text")]),
  "core.wan": node(
    "core.wan",
    [
      f("clip", "upload", { accept: "video", required: true }), f("job", "json", { required: true }), f("prompt", "textarea"), f("refers", "json"),
      f("resolution", "select", { options: ["480p", "720p", "1080p"].map((v) => ({ value: v, label: v })) }),
      f("duration", "select", { options: ["auto", 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((v) => ({ value: v, label: String(v) })) }),
      f("ratio", "select", { options: ["adaptive", "9:16", "16:9", "1:1", "4:3", "3:4"].map((v) => ({ value: v, label: v })) }),
      f("audio", "boolean"), f("seed", "integer"), f("analysis", "json"), f("analysisUsd", "number"),
    ],
    [o("video", "video"), o("poster", "image"), o("usd", "number"), o("prompt", "text")],
    { paid: true, timeoutS: 1200, maxTimeoutS: 3600, retryable: false, estimate: () => ({ usd: 0.6, estimated: true, text: "≈ $0.60 on your key", paidBy: "key" }) },
  ),
  "core.upscale": node(
    "core.upscale",
    [f("source", "upload", { accept: "video", required: true }), f("resolution", "select", { options: ["720p", "1080p"].map((v) => ({ value: v, label: v })) })],
    [o("video", "video"), o("poster", "image"), o("usd", "number")],
    { paid: true, timeoutS: 1200, maxTimeoutS: 3600, retryable: false, estimate: () => ({ usd: 0.03, estimated: true, text: "≈ $0.03", paidBy: "key" }) },
  ),
};

const errorsOf = (r: ValidationResult): ValidationError[] => (r.ok ? [] : r.errors);
const paths = (r: ValidationResult) => errorsOf(r).map((e) => e.path);
/** the result has an error at `path` (whose message matches `re` when given) */
function hasErr(r: ValidationResult, path: string, re?: RegExp): boolean {
  return errorsOf(r).some((e) => e.path === path && (!re || re.test(e.message)));
}
function expectErr(name: string, def: unknown, path: string, re?: RegExp, opts?: Parameters<typeof validateDefinition>[2], reg: NodeRegistry = FAKE) {
  const r = validateDefinition(def, reg, opts);
  check(name, !r.ok && hasErr(r, path, re), r.ok ? "it validated" : errorsOf(r));
}

/** the §A base: valid; every case breaks one thing */
const base = (): Any => ({
  name: "Golden",
  version: 1,
  inputs: [
    { key: "text", type: "text", required: true },
    { key: "clip", type: "video" },
    { key: "photo", type: "image" },
    { key: "pics", type: "list", item: "image" },
    { key: "flag", type: "boolean", default: true },
    { key: "mode", type: "select", options: ["a", "b"], default: "a" },
    { key: "secs", type: "number", default: 4 },
    { key: "blob", type: "json" },
  ],
  steps: [
    { key: "a", kind: "fake.instant", with: { text: "$inputs.text", mode: "$inputs.mode" } },
    { key: "b", kind: "fake.paid", with: { clip: "$inputs.clip", refs: "$inputs.pics", seconds: "$inputs.secs" }, when: "$inputs.flag", timeoutS: 900 },
    { key: "c", kind: "fake.list", with: { count: 3 } },
    { key: "d", kind: "fake.instant", map: "$steps.c.outputs.images", with: { text: "$steps.a.outputs.text", any: "$item" }, concurrency: 2 },
  ],
  outputs: [
    { key: "video", from: "$steps.b.outputs.video" },
    { key: "text", from: "$steps.a.outputs.text" },
  ],
});

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// §A validateDefinition
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
console.log("\n§A validateDefinition");
{
  const r = validateDefinition(base(), FAKE);
  check("A0 the base validates", r.ok, errorsOf(r));
  check("A0 order = Kahn's, ties in list order", r.ok && eq(r.order, ["a", "b", "c", "d"]), r.ok ? r.order : "");
  check("A0 no workflow step → the definition as written (zod's copy)", r.ok && deq(r.definition, base()));
  check("A0 pathString", pathString(["steps", 2, "with", "clip"]) === "steps[2].with.clip" && pathString([]) === "" && pathString([0]) === "[0]");
}
// 1. the shape
{
  expectErr("A1 not an object → the root", "nope", "");
  const noName = base();
  delete noName.name;
  expectErr("A1 no name → name", noName, "name");
  expectErr("A1 no steps → steps", { ...base(), steps: [] }, "steps");
  const badKey = base();
  badKey.steps[0].key = "1bad";
  expectErr("A1 a bad step key → steps[0].key", badKey, "steps[0].key", /identifier/);
  expectErr("A1 an unknown top-level field (strict) → the root", { ...base(), colour: "red" }, "", /colour/);
  const strictStep = base();
  strictStep.steps[0].paid = true;
  expectErr("A1 a display annotation on a step (paid) → steps[0]", strictStep, "steps[0]", /paid/);
  const many = base();
  many.steps = Array.from({ length: T.WORKFLOW_LIMITS.maxSteps + 1 }, (_, i) => ({ key: `s${i}`, kind: "fake.list", with: { count: 1 } }));
  expectErr("A1 41 steps → steps", many, "steps");
  const longT = base();
  longT.steps[1].timeoutS = T.WORKFLOW_LIMITS.maxTimeoutS + 1;
  expectErr("A1 timeoutS above 3 h → steps[1].timeoutS", longT, "steps[1].timeoutS");
  const retry4 = base();
  retry4.steps[0].retry = { times: 4 };
  expectErr("A1 retry.times 4 → steps[0].retry.times", retry4, "steps[0].retry.times");
  const whenYes = base();
  whenYes.steps[1].when = "yes";
  expectErr("A1 when: \"yes\" → steps[1].when (7: a boolean or a reference)", whenYes, "steps[1].when");
  const badInput = base();
  badInput.inputs[0].type = "colour";
  expectErr("A1 an unknown input type → inputs[0].type", badInput, "inputs[0].type");
}
// 2. unique keys + the inputs' sense
{
  const di = base();
  di.inputs.push({ key: "text", type: "text" });
  expectErr("A2 a second input \"text\" → inputs[8].key", di, "inputs[8].key", /twice.*inputs\[0\]/);
  const ds = base();
  ds.steps[2].key = "a";
  expectErr("A2 a second step \"a\" → steps[2].key", ds, "steps[2].key", /twice/);
  const dout = base();
  dout.outputs[1].key = "video";
  expectErr("A2 a second output \"video\" → outputs[1].key", dout, "outputs[1].key");
  const shared = base();
  shared.outputs[0].key = "b";
  check("A2 an output may share a step's key (different namespaces)", validateDefinition(shared, FAKE).ok);
  const sel = base();
  delete sel.inputs[5].options;
  delete sel.inputs[5].default;
  expectErr("A2 a select without options → inputs[5].options", sel, "inputs[5].options");
  const seld = base();
  seld.inputs[5].default = "z";
  expectErr("A2 a select's default not an option → inputs[5].default", seld, "inputs[5].default", /one of/);
  const numd = base();
  numd.inputs[6] = { key: "secs", type: "number", min: 1, max: 3, default: 4 };
  expectErr("A2 a number default outside min–max → inputs[6].default", numd, "inputs[6].default");
  const minmax = base();
  minmax.inputs[6] = { key: "secs", type: "number", min: 5, max: 3 };
  expectErr("A2 min above max → inputs[6].min", minmax, "inputs[6].min");
  const boold = base();
  boold.inputs[4].default = "yes";
  expectErr("A2 a boolean default that is text → inputs[4].default", boold, "inputs[4].default");
}
// 3. kinds
{
  const k = base();
  k.steps[2].kind = "fake.nope";
  expectErr("A3 an unknown kind → steps[2].kind", k, "steps[2].kind", /unknown step kind "fake.nope"/);
}
// 4. the fields
{
  const unknown = base();
  unknown.steps[0].with.bogus = 1;
  expectErr("A4 a field the node does not have → steps[0].with.bogus", unknown, "steps[0].with.bogus", /not a field of fake\.instant/);
  const missing = base();
  delete missing.steps[0].with.text;
  expectErr("A4 a required field left out → steps[0].with.text", missing, "steps[0].with.text", /required/);
  const nul = base();
  nul.steps[0].with.text = null;
  expectErr("A4 a required field given null → steps[0].with.text", nul, "steps[0].with.text", /required/);
  const lit = base();
  lit.steps[0].with.text = "hello";
  check("A4 a required field given a literal", validateDefinition(lit, FAKE).ok);
  check("A4 a required field given a reference (the base)", validateDefinition(base(), FAKE).ok);
  const dflt = base();
  delete dflt.steps[0].with.n;
  check("A4 a field with a default may be left out", validateDefinition(dflt, FAKE).ok);
  const open = base();
  open.steps.push({ key: "e", kind: "fake.llm", with: { prompt: "Say {{angle}}", angle: "$inputs.text", tone: "dry" } });
  check("A4 the \"*\" field takes any other key (the llm's {{key}} values)", validateDefinition(open, FAKE).ok, errorsOf(validateDefinition(open, FAKE)));
}
// 5. references
{
  const ni = base();
  ni.steps[0].with.text = "$inputs.nope";
  expectErr("A5 $inputs.nope → steps[0].with.text", ni, "steps[0].with.text", /no input "nope"/);
  const self = base();
  self.steps[0].with.text = "$steps.a.outputs.text";
  expectErr("A5 a step reading itself → steps[0].with.text", self, "steps[0].with.text", /its own outputs/);
  const ns = base();
  ns.steps[0].with.text = "$steps.zz.outputs.text";
  expectErr("A5 $steps.zz → no step", ns, "steps[0].with.text", /no step "zz"/);
  const no = base();
  no.steps[3].with.text = "$steps.a.outputs.nope";
  expectErr("A5 an output the node does not declare → steps[3].with.text", no, "steps[3].with.text", /has no output "nope" — it has: text, json, n/);
  const form = base();
  form.steps[3].with.text = "$steps.a.text";
  expectErr("A5 $steps.a.text (no .outputs) → steps[3].with.text", form, "steps[3].with.text", /\$steps\.a\.outputs\.<name>/);
  const item = base();
  item.steps[0].with.any = "$item";
  expectErr("A5 $item outside a map step → steps[0].with.any", item, "steps[0].with.any", /only inside/);
  const itemWhen = base();
  itemWhen.steps[3].when = "$item.ok";
  expectErr("A5 $item in a map step's when → steps[3].when", itemWhen, "steps[3].when", /only inside the fields/);
  const run = base();
  run.steps[0].with.any = "$run.id";
  check("A5 $run.id", validateDefinition(run, FAKE).ok);
  const run2 = base();
  run2.steps[0].with.any = "$run.user";
  expectErr("A5 $run.user → $run.id only", run2, "steps[0].with.any", /\$run\.id only/);
  const notRef = base();
  notRef.steps[0].with.text = "$5 off";
  expectErr("A5 \"$5 off\" is not a reference → the $literal hint", notRef, "steps[0].with.text", /\$literal/);
  const literal = base();
  literal.steps[0].with.text = { $literal: "$5 off" };
  check("A5 { $literal: \"$5 off\" } is never read as one", validateDefinition(literal, FAKE).ok);
  const nested = base();
  nested.steps[0].with.any = [{ x: "$inputs.nope" }, { y: { z: "$steps.c.outputs.items" } }];
  expectErr("A5 a reference nested in a list / object → steps[0].with.any[0].x", nested, "steps[0].with.any[0].x", /no input/);
  check("A5 … and only that one", eq(paths(validateDefinition(nested, FAKE)), ["steps[0].with.any[0].x"]), paths(validateDefinition(nested, FAKE)));
  const whenMissing = base();
  whenMissing.steps[1].when = "$inputs.nope";
  expectErr("A5 when reads a missing input → steps[1].when", whenMissing, "steps[1].when");
  const later = base();
  later.steps[0].with.any = "$steps.c.outputs.items";
  check("A5 a step may read a step listed after it (the order is Kahn's)", (() => {
    const r = validateDefinition(later, FAKE);
    return r.ok && r.order.indexOf("c") < r.order.indexOf("a");
  })());
}
// 6. map
{
  const mi = base();
  mi.steps[3].map = "$inputs.text";
  expectErr("A6 map over a text input → steps[3].map", mi, "steps[3].map", /needs a list — "text" is a text input/);
  const mo = base();
  mo.steps[3].map = "$steps.a.outputs.text";
  expectErr("A6 map over a text output → steps[3].map", mo, "steps[3].map", /needs a list/);
  const ml = base();
  ml.steps[3].map = "$inputs.pics";
  check("A6 map over a list input", validateDefinition(ml, FAKE).ok);
  const mj = base();
  mj.steps[3].map = "$steps.c.outputs.items";
  check("A6 map over a json output", validateDefinition(mj, FAKE).ok);
  const mp = base();
  mp.steps[3].map = "$steps.a.outputs.json.list";
  check("A6 map over a path into a json output", validateDefinition(mp, FAKE).ok);
  const mr = base();
  mr.steps[3].map = "$run.id";
  expectErr("A6 map over $run.id → steps[3].map", mr, "steps[3].map");
}
// 8. the loop
{
  const loop = base();
  loop.steps[0].with.any = "$steps.d.outputs.text";
  expectErr("A8 a reads d, d reads a → \"a → d → a\" at steps", loop, "steps", /loop: a → d → a$/);
  const two: Any = { name: "two", version: 1, inputs: [], outputs: [], steps: [
    { key: "a", kind: "fake.instant", with: { text: "$steps.b.outputs.text" } },
    { key: "b", kind: "fake.instant", with: { text: "$steps.a.outputs.text" } },
  ] };
  expectErr("A8 a ↔ b → \"a → b → a\"", two, "steps", /loop: a → b → a$/);
  const three: Any = { name: "three", version: 1, inputs: [], outputs: [], steps: [
    { key: "a", kind: "fake.instant", with: { text: "$steps.c.outputs.text" } },
    { key: "b", kind: "fake.instant", with: { text: "$steps.a.outputs.text" } },
    { key: "c", kind: "fake.instant", with: { text: "$steps.b.outputs.text" } },
    { key: "z", kind: "fake.instant", with: { text: "$steps.c.outputs.text" } },
  ] };
  expectErr("A8 the data flow a → b → c → a (z downstream is not named)", three, "steps", /loop: a → b → c → a$/);
}
// 9. the types
{
  const t1 = base();
  t1.steps[1].with.clip = "$inputs.photo";
  expectErr("A9 an image input into a video upload → steps[1].with.clip", t1, "steps[1].with.clip", /is an image; "clip" of fake\.paid takes a video/);
  const t2 = base();
  t2.steps[1].with.refs = "$inputs.clip";
  expectErr("A9 one video into a list of images → steps[1].with.refs", t2, "steps[1].with.refs");
  const t3 = base();
  t3.steps[0].with.n = "$inputs.text";
  expectErr("A9 text into an integer → steps[0].with.n", t3, "steps[0].with.n", /takes a number/);
  const t4 = base();
  t4.steps[0].with.text = "$steps.c.outputs.images";
  expectErr("A9 a list of images into text → steps[0].with.text", t4, "steps[0].with.text");
  const t5 = base();
  t5.steps[3].with.flag = "$item";
  expectErr("A9 a map's item (an image) into a boolean → steps[3].with.flag", t5, "steps[3].with.flag", /\$item is an image/);
  const t6 = base();
  t6.steps[1].with.photo = "$steps.c.outputs.first";
  check("A9 an image output into an image upload", validateDefinition(t6, FAKE).ok);
  const t7 = base();
  t7.steps[0].with.n = "$inputs.blob";
  check("A9 a json input goes anywhere", validateDefinition(t7, FAKE).ok);
  const t8 = base();
  t8.steps[0].with.text = "$inputs.clip";
  check("A9 a video input into text (a URL is text)", validateDefinition(t8, FAKE).ok);
  const t9 = base();
  t9.steps[0].with.text = "$steps.c.outputs.items.0";
  t9.steps[0].with.text = "$steps.c.outputs.items[0].name";
  check("A9 a path into an output is not type-checked", validateDefinition(t9, FAKE).ok);
  // 9b (slice AD): a list written in a file-list field, entry by entry
  const l1 = base();
  l1.steps[1].with.refs = ["$inputs.photo", "$steps.c.outputs.first", "$inputs.clip"];
  expectErr("A9b a list in a file-list field: a video entry in an image list → its own path", l1, "steps[1].with.refs[2]", /\$inputs\.clip is a video; "refs" of fake\.paid takes a list of images/);
  const l2 = base();
  l2.steps[1].with.refs = ["$inputs.photo", "$steps.c.outputs.first", "$steps.c.outputs.items[0]", "https://x.example/a.png"];
  check("A9b … images, a path and a literal pass (a path is not judged)", validateDefinition(l2, FAKE).ok, errorsOf(validateDefinition(l2, FAKE)));
  const l3 = base();
  l3.steps[1].with.refs = ["$inputs.secs"];
  expectErr("A9b … a number entry → error", l3, "steps[1].with.refs[0]", /is a number/);
  const t10 = base();
  t10.steps[0].with.n = "$inputs.mode";
  expectErr("A9 a text select into an integer → steps[0].with.n", t10, "steps[0].with.n");
}
// 10. the bounds
{
  const b1 = base();
  b1.steps[1].timeoutS = 1300;
  expectErr("A10 timeoutS above the node's maxTimeoutS → steps[1].timeoutS", b1, "steps[1].timeoutS", /at most 1200 s/);
  const b2 = base();
  b2.steps[1].retry = { on: "transient", times: 2 };
  expectErr("A10 retry on a node that is never retried → steps[1].retry", b2, "steps[1].retry");
  const b3 = base();
  b3.steps[0].retry = { times: 2 };
  check("A10 retry on a retryable node", validateDefinition(b3, FAKE).ok);
  const b4 = base();
  b4.steps[0].concurrency = 2;
  expectErr("A10 concurrency without map → steps[0].concurrency", b4, "steps[0].concurrency");
}
// 11. the outputs
{
  const o1 = base();
  o1.outputs[0].from = "$steps.zz.outputs.video";
  expectErr("A11 an output from a missing step → outputs[0].from", o1, "outputs[0].from", /no step/);
  const o2 = base();
  o2.outputs[0].from = "$item";
  expectErr("A11 an output from $item → outputs[0].from", o2, "outputs[0].from");
  const o3 = base();
  o3.outputs[0].from = "$inputs.text";
  check("A11 an output may pass an input through", validateDefinition(o3, FAKE).ok);
  const o4 = base();
  o4.outputs[0].from = "$steps.b.outputs.nope";
  expectErr("A11 an output the step does not make → outputs[0].from", o4, "outputs[0].from", /no output "nope"/);
  const multi = base();
  multi.steps[0].with.bogus = 1;
  multi.steps[2].kind = "fake.nope";
  multi.outputs[0].from = "$steps.zz.outputs.x";
  const mr = validateDefinition(multi, FAKE);
  check("A every problem at once (3 rules, 3 paths)", ["steps[0].with.bogus", "steps[2].kind", "outputs[0].from"].every((p) => paths(mr).includes(p)), paths(mr));
}
// 12. sampleInputs
{
  expectErr("A12 an unknown sample key → sampleInputs.nope", base(), "sampleInputs.nope", /not an input/, { sampleInputs: { text: "hi", nope: 1 } });
  expectErr("A12 a required input missing → sampleInputs.text", base(), "sampleInputs.text", /required/, { sampleInputs: {} });
  expectErr("A12 a value the node's select refuses → steps[0].with.mode", base(), "steps[0].with.mode", /must be one of: "a", "b"/, { sampleInputs: { text: "hi", mode: "z" } });
  expectErr("A12 an empty required text → steps[0].with.text", base(), "steps[0].with.text", /empty/, { sampleInputs: { text: "  " } });
  expectErr("A12 a number above the field's max → steps[1].with.seconds", base(), "steps[1].with.seconds", /at most 14/, { sampleInputs: { text: "hi", secs: 99 } });
  check("A12 … not checked when the step's when reads false", validateDefinition(base(), FAKE, { sampleInputs: { text: "hi", secs: 99, flag: false } }).ok);
  check("A12 a good sample passes (files left out without a user)", validateDefinition(base(), FAKE, { sampleInputs: { text: "hi", clip: "https://elsewhere.example/x.mp4" } }).ok);
  const own = `https://storage.realstagram.ai/uploads/${UID}/clip.mp4`;
  const theirs = `https://storage.realstagram.ai/uploads/${OTHER}/clip.mp4`;
  check("A12 with a userId: the user's own clip passes", validateDefinition(base(), FAKE, { sampleInputs: { text: "hi", clip: own }, userId: UID }).ok, errorsOf(validateDefinition(base(), FAKE, { sampleInputs: { text: "hi", clip: own }, userId: UID })));
  expectErr("A12 with a userId: someone else's clip → steps[1].with.clip", base(), "steps[1].with.clip", new RegExp(NOT_OWN_FILE.slice(0, 20)), { sampleInputs: { text: "hi", clip: theirs }, userId: UID });
  // OF1 (2026-11-05): ownerIds = the account's owner-id set — threaded through the sample check (sampleErrors' own parameter)
  check("A12 OF1 with ownerIds [me, the former owner]: the former owner's clip passes",
    validateDefinition(base(), FAKE, { sampleInputs: { text: "hi", clip: theirs }, userId: UID, ownerIds: [UID, OTHER] }).ok,
    errorsOf(validateDefinition(base(), FAKE, { sampleInputs: { text: "hi", clip: theirs }, userId: UID, ownerIds: [UID, OTHER] })));
  expectErr("A12 OF1 … a set without that id still refuses it", base(), "steps[1].with.clip", new RegExp(NOT_OWN_FILE.slice(0, 20)), { sampleInputs: { text: "hi", clip: theirs }, userId: UID, ownerIds: [UID] });
  expectErr("A12 OF1 … an EMPTY set refuses even the user's own clip", base(), "steps[1].with.clip", new RegExp(NOT_OWN_FILE.slice(0, 20)), { sampleInputs: { text: "hi", clip: own }, userId: UID, ownerIds: [] });
  const picOnly = base();
  picOnly.steps[1].with.clip = "$inputs.photo";
  check("A12 the sample check runs only when the structure is sound", paths(validateDefinition(picOnly, FAKE, { sampleInputs: {} })).every((p) => !p.startsWith("sampleInputs")));
}

// 13. adaptive shapes (slice AD, 2026-10-08 — Daniel: "it can't even accept images if the model can't take images")
console.log("\n§A13 adaptive shapes (resolveShapes)");
{
  const shapeCalls: Obj[] = [];
  /** "see": prompt (required) + images + clip + n ≤ 3 → text / json; "blind": prompt only → text; "slow": like see,
   *  after a tick; "boom": throws; "cloud": the base + a note (its schema unreadable); anything else: a problem */
  const adaptiveShape = async (w: Obj): Promise<NodeShape> => {
    shapeCalls.push(w);
    const sel = f("model", "text", { required: true });
    if (w.model === "boom") throw new Error("the schema server is down");
    if (w.model === "slow") await new Promise((r) => setTimeout(r, 5));
    if (w.model === "cloud") return { inputs: [sel, f(ANY_FIELD, "json")], outputs: [o(ANY_FIELD, "any")], model: { id: "cloud", name: "Cloud" }, note: "Cloud's inputs could not be read right now." };
    if (w.model === "see" || w.model === "slow") {
      return {
        inputs: [sel, f("prompt", "textarea", { required: true }), f("images", "uploads", { accept: "image", maxItems: 3 }), f("clip", "upload", { accept: "video" }), f("n", "integer", { min: 0, max: 3 })],
        outputs: [o("text", "text"), o("json", "json")],
        model: { id: String(w.model), name: "See 1" },
      };
    }
    if (w.model === "blind") {
      const refused = Object.fromEntries(Object.keys(w).filter((k) => !["model", "prompt"].includes(k)).map((k) => [k, `Blind 1 does not take \`${k}\` — pick a model that does.`]));
      return { inputs: [sel, f("prompt", "textarea", { required: true })], outputs: [o("text", "text")], model: { id: "blind", name: "Blind 1" }, refused };
    }
    return { inputs: [sel], outputs: [], model: null, problems: [`No model "${String(w.model)}".`] };
  };
  const ADAPT: NodeRegistry = {
    ...FAKE,
    "fake.adaptive": node("fake.adaptive", [f("model", "text", { required: true }), f("prompt", "textarea"), f(ANY_FIELD, "json")], [o("text", "text"), o(ANY_FIELD, "any")], {
      shape: adaptiveShape,
      shapeBy: ["model"],
    }),
  };
  const def = (w: Obj, more: Obj[] = [], inputs: Obj[] = []): Any => ({
    name: "Adaptive",
    version: 1,
    inputs: [{ key: "topic", type: "text" }, { key: "photo", type: "image" }, { key: "m", type: "text" }, { key: "pics", type: "list", item: "image" }, ...inputs],
    steps: [{ key: "a", kind: "fake.adaptive", with: w }, ...more],
    outputs: [{ key: "text", from: "$steps.a.outputs.text" }],
  });
  const R = (d: unknown, opts: Obj = {}) => validateDefinition(d, ADAPT, { ...opts, resolveShapes: true });

  // a Promise only when asked; the static check unchanged
  const blindPics = def({ model: "blind", prompt: "$inputs.topic", images: "$inputs.pics" });
  const sync = validateDefinition(blindPics, ADAPT);
  const asked = validateDefinition(blindPics, ADAPT, { resolveShapes: true });
  check("A13 resolveShapes: a Promise only when asked; without it the static check, synchronous and unchanged (the base is open)",
    !(sync instanceof Promise) && sync.ok && asked instanceof Promise && shapeCalls.length === 1, sync);
  const rb = await asked;
  check("A13 a port the model does not have → the error at its path, in the shape's own words",
    !rb.ok && eq(paths(rb), ["steps[0].with.images"]) && hasErr(rb, "steps[0].with.images", /^Blind 1 does not take `images`/), errorsOf(rb));
  const rs = await R(def({ model: "see", prompt: "$inputs.topic", images: "$inputs.pics", n: 2 }));
  check("A13 the same field on a model that has the port → valid, no notes", rs.ok && !rs.notes, errorsOf(rs));
  const rslow = await R(def({ model: "slow", prompt: "x", clip: "$inputs.photo" }));
  check("A13 an async shape is awaited; the types are the shape's (an image into its video clip → error)", !rslow.ok && hasErr(rslow, "steps[0].with.clip", /\$inputs\.photo is an image; "clip" of fake\.adaptive · See 1 takes a video/), errorsOf(rslow));
  const rgen = await R(def({ model: "see", images: "$inputs.pics" }));
  check("A13 the shape's required fields (prompt) — the model named", !rgen.ok && hasErr(rgen, "steps[0].with.prompt", /"prompt" is required by fake\.adaptive · See 1/), errorsOf(rgen));
  const unknownKey = await R(def({ model: "see", prompt: "x", bogus: 1 }));
  check("A13 a key no shape names (and no refused words) → the generic words with the model and its ports",
    !unknownKey.ok && hasErr(unknownKey, "steps[0].with.bogus", /"bogus" is not a field of fake\.adaptive · See 1 — it takes: model, prompt, images, clip, n$/), errorsOf(unknownKey));
  const outs = await R(def({ model: "blind", prompt: "x" }, [{ key: "b", kind: "fake.instant", with: { text: "$steps.a.outputs.json" } }]));
  check("A13 an output the shape does not make → the reference's error (the base's \"*\" would have taken it)",
    !outs.ok && hasErr(outs, "steps[1].with.text", /step "a" \(fake\.adaptive · Blind 1\) has no output "json" — it has: text/) &&
    validateDefinition(def({ model: "blind", prompt: "x" }, [{ key: "b", kind: "fake.instant", with: { text: "$steps.a.outputs.json" } }]), ADAPT).ok, errorsOf(outs));
  const unk = await R(def({ model: "nope", prompt: "x", images: "$inputs.pics" }));
  check("A13 an unknown model → the shape's problem at the selector, no cascade over the other keys (the base checks them)",
    !unk.ok && eq(paths(unk), ["steps[0].with.model"]) && hasErr(unk, "steps[0].with.model", /^No model "nope"\.$/), errorsOf(unk));
  shapeCalls.length = 0;
  const byRef = await R(def({ model: "$inputs.m", prompt: "x", images: "$inputs.pics", whatever: 1 }));
  check("A13 a selector that is a reference → the base (open) + a note at the selector; shape() never called",
    byRef.ok && eq(byRef.notes?.map((n) => n.path), ["steps[0].with.model"]) && /reference/.test(byRef.notes?.[0].message ?? "") && shapeCalls.length === 0, byRef);
  const lit = await R(def({ model: { $literal: "see" }, prompt: "x" }));
  check("A13 a { $literal } selector is a literal (shaped)", lit.ok && !lit.notes, lit);
  const boom = await R(def({ model: "boom", prompt: "x", images: "$inputs.pics" }));
  check("A13 a shape that throws → the base + a note with its words (not an error)", boom.ok && boom.notes?.length === 1 && /could not be read \(the schema server is down\)/.test(boom.notes[0].message) && boom.notes[0].path === "steps[0].with", boom);
  const cloud = await R(def({ model: "cloud", anything: 1 }));
  check("A13 a shape with a note (the model's schema unreadable) → its open base used, the note handed on", cloud.ok && eq(cloud.notes, [{ path: "steps[0].with.model", message: "Cloud's inputs could not be read right now." }]), cloud);
  const bad = await R(def({ model: "blind", prompt: "x", images: "$inputs.pics" }, [{ key: "b", kind: "fake.nope", with: {} }]));
  check("A13 every problem at once (the shape's and the rest)", !bad.ok && ["steps[0].with.images", "steps[1].kind"].every((p) => paths(bad).includes(p)), errorsOf(bad));
  const sample = await R(def({ model: "see", prompt: "$inputs.topic", n: "$inputs.k" }, [], [{ key: "k", type: "number" }]), { sampleInputs: { topic: "hi", k: 5 } });
  check("A13 sampleInputs through the shape's fields (n ≤ 3)", !sample.ok && hasErr(sample, "steps[0].with.n", /at most 3/), errorsOf(sample));
  const sampleOk = await R(def({ model: "see", prompt: "$inputs.topic", n: "$inputs.k" }, [], [{ key: "k", type: "number" }]), { sampleInputs: { topic: "hi", k: 2 } });
  check("A13 … a good sample passes", sampleOk.ok, errorsOf(sampleOk));
  // a sub-workflow's steps are shaped too (the expanded keys)
  const SUB: Any = def({ model: "blind", prompt: "$inputs.topic", images: "$inputs.pics" });
  const parent: Any = { name: "Parent", version: 1, inputs: [{ key: "t", type: "text" }], steps: [{ key: "w", kind: "workflow", with: { workflow: "builtin:sub", topic: "$inputs.t" } }], outputs: [] };
  const viaSub = await R(parent, { resolveWorkflow: (ref: string) => (ref === "builtin:sub" ? SUB : null) });
  check("A13 a sub-workflow's adaptive step is shaped too — the error at the inlined step's origin", !viaSub.ok && errorsOf(viaSub).some((e) => /Blind 1 does not take `images`/.test(e.message)), errorsOf(viaSub));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// §B references · resolve · graph · expand
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
console.log("\n§B references · resolve · graph · expand");
{
  const scope = {
    inputs: { clip: "u", n: 2, obj: { a: [1, { b: "x" }] }, f: "false", empty: [] },
    steps: { gen: { outputs: { urls: ["u0", "u1"], json: { notes: "N" } } }, skip: { outputs: null } },
    item: { url: "iu" },
    run: { id: "R" },
  };
  check("B1 $steps.gen.outputs.urls[0]", R.resolveValue("$steps.gen.outputs.urls[0]", scope) === "u0");
  check("B1 $inputs.obj.a[1].b (a path through objects and lists)", R.resolveValue("$inputs.obj.a[1].b", scope) === "x");
  check("B1 $item.url / $item", R.resolveValue("$item.url", scope) === "iu" && eq(R.resolveValue("$item", scope), { url: "iu" }));
  check("B1 $run.id", R.resolveValue("$run.id", scope) === "R");
  check("B1 a skipped step's output → undefined", R.resolveValue("$steps.skip.outputs.x", scope) === undefined);
  check("B1 a missing input / step → undefined", R.resolveValue("$inputs.nope", scope) === undefined && R.resolveValue("$steps.nope.outputs.x", scope) === undefined);
  check("B1 $steps.gen.json (no .outputs) → undefined", R.resolveValue("$steps.gen.json", scope) === undefined);
  check("B1 an index into a non-list → undefined", R.resolveValue("$inputs.clip[0]", scope) === undefined);
  check("B1 { $literal } unwrapped, never walked", R.resolveValue({ $literal: "$inputs.clip" }, scope) === "$inputs.clip" && eq(R.resolveValue({ $literal: { a: "$inputs.n" } }, scope), { a: "$inputs.n" }));
  check(
    "B1 nested objects / lists walked; a missing key dropped, a missing list entry null",
    eq(R.resolveValue({ a: ["$inputs.n", { b: "$steps.gen.outputs.json.notes" }, "$inputs.nope"], c: "plain", d: "$inputs.nope" }, scope), { a: [2, { b: "N" }, null], c: "plain" }),
  );
  check("B1 text that is not a reference stays text", R.resolveValue("$5 off", scope) === "$5 off" && R.resolveValue("a $inputs.n", scope) === "a $inputs.n");
  const rw = R.resolveWith({ x: "$inputs.nope", y: "$inputs.nope", z: "$inputs.n", d: "$inputs.nope" }, scope, [
    { name: "x", required: true }, { name: "y", required: false }, { name: "z", required: true }, { name: "d", required: true, default: 3 },
  ]);
  check("B1 resolveWith: missing → null; a REQUIRED one (no default) listed in missing", eq(rw, { values: { x: null, y: null, z: 2, d: null }, missing: ["x"] }), rw);
  check("B1 resolveWith without fields: nothing is missing", eq(R.resolveWith({ x: "$inputs.nope" }, scope).missing, []));
  check(
    "B1 whenValue: none → true · false · 2 → true · a skipped step → false · \"false\" → false · [] → false",
    R.whenValue(undefined, scope) && !R.whenValue(false, scope) && R.whenValue("$inputs.n", scope) && !R.whenValue("$steps.skip.outputs.ok", scope) &&
      !R.whenValue("$inputs.f", scope) && !R.whenValue("$inputs.empty", scope),
  );
  check("B1 getPath / formatPath / formatRef", R.getPath({ a: [{ b: 1 }] }, ["a", 0, "b"]) === 1 && R.formatPath(["a", 0, "b"]) === ".a[0].b" && R.formatRef({ root: "steps", path: ["k", "outputs", "x", 2] }) === "$steps.k.outputs.x[2]");
  check(
    "B1 refsIn: every \"$…\" string with where it sits, $literal skipped",
    eq(R.refsIn({ a: "$inputs.x", b: [{ c: "$steps.k.outputs.y" }], d: { $literal: "$no" }, e: "$5" }, "with"), [
      { ref: "$inputs.x", at: "with.a" }, { ref: "$steps.k.outputs.y", at: "with.b[0].c" }, { ref: "$5", at: "with.e" },
    ]),
  );
  check("B1 mapRefs rewrites references in place, keeps $literal", eq(R.mapRefs({ a: "$inputs.x", b: [{ $literal: "$inputs.x" }], c: "t" }, (r) => r.toUpperCase()), { a: "$INPUTS.X", b: [{ $literal: "$inputs.x" }], c: "t" }));
  check("B1 literalSafe wraps only what would read as a reference", eq(R.literalSafe("auto"), "auto") && eq(R.literalSafe({ a: ["$x"] }), { $literal: { a: ["$x"] } }) && eq(R.literalSafe(3), 3));
  check("B1 withDefaults: the defaults under the values (undefined is not a value)", eq(R.withDefaults([{ key: "a", default: 1 }, { key: "b", default: 2 }, { key: "c" }], { b: 5, c: undefined, d: 0 }), { a: 1, b: 5, d: 0 }));
  check("B1 types.ts parseRef / refStepKey agree", T.refStepKey("$steps.video__compose.outputs.prompt") === "video__compose" && T.refStepKey("$inputs.x") === null);
}
// graph
{
  const def: Any = { steps: [
    { key: "a", with: {} },
    { key: "b", with: { x: "$steps.a.outputs.y" } },
    { key: "c", with: { x: ["$steps.a.outputs.y"] }, when: "$steps.a.outputs.ok" },
    { key: "d", with: { x: "$steps.b.outputs.y", z: { $literal: "$steps.c.outputs.y" } }, map: "$steps.c.outputs.list" },
    { key: "e", with: { x: "$steps.d.outputs.y", self: "$steps.e.outputs.y", ghost: "$steps.ghost.outputs.y" } },
  ] };
  const deps = G.stepDeps(def);
  check("B2 stepDeps from with / map / when ($literal, itself and unknown keys left out)",
    eq([...deps.entries()].map(([k, v]) => [k, [...v].sort()]), [["a", []], ["b", ["a"]], ["c", ["a"]], ["d", ["b", "c"]], ["e", ["d"]]]));
  const topo = G.topoOrder({ steps: [{ key: "x", with: { v: "$steps.y.outputs.o" } }, { key: "y", with: {} }, { key: "z", with: {} }] } as Any);
  check("B2 topoOrder: a step listed before its dep comes after it; ties keep the list order", topo.ok && eq(topo.order, ["y", "x", "z"]), topo);
  const row = (key: string, status: WorkflowStepRow["status"], map_index: number | null = null) => ({ key, status, map_index });
  check("B2 readySteps: no rows → the roots", eq(G.readySteps(def, []), ["a"]));
  check("B2 readySteps: a done → b, c", eq(G.readySteps(def, [row("a", "done"), row("b", "pending"), row("c", "pending")]), ["b", "c"]));
  check("B2 readySteps: a SKIPPED dep counts as done", eq(G.readySteps(def, [row("a", "done"), row("b", "skipped"), row("c", "done"), row("d", "pending")]), ["d"]));
  check("B2 readySteps: a step in status ready is still returned; running / done ones are not",
    eq(G.readySteps(def, [row("a", "done"), row("b", "ready"), row("c", "running")]), ["b"]));
  check("B2 readySteps: a map parent still running holds its readers (its children's rows do not count)",
    eq(G.readySteps(def, [row("a", "done"), row("b", "done"), row("c", "done"), row("d", "running"), row("d", "done", 0), row("d", "done", 1)]), []));
  check("B2 blockedSteps: a failed dep blocks its readers, transitively",
    eq(G.blockedSteps(def, [row("a", "done"), row("b", "failed"), row("c", "done")]), ["d", "e"]));
  check("B2 blockedSteps: a cancelled dep too; nothing blocked when all pass",
    eq(G.blockedSteps(def, [row("a", "cancelled")]), ["b", "c", "d", "e"]) && eq(G.blockedSteps(def, [row("a", "done")]), []));
}
// expand: the custom Trending workflow over the Video definition — both in the RAW shape (SL, 2026-10-07): the same
// steps, inputs and outputs as the mockups' fixtures, the `llm` steps written as the request (system / user / video /
// response_format; the open fields are the user text's blanks), the `template` steps as text with {{blanks}}
const VIDEO: WorkflowDefinition = {
  name: "Video · Wan 3.0",
  slug: "video",
  version: 1,
  description: "Today's Video bar: a clip, one to three characters, optional outfit / background / props, notes, the clip analyzed by Gemini, then Wan 3.0.",
  inputs: [
    { key: "clip", type: "video", widget: "clip", label: "Clip", required: true, maxSeconds: 14 },
    { key: "characters", type: "list", item: "character", widget: "character", label: "People", required: true, roles: ["face", "body", "expressions"],
      note: "each entry: characterId · outfitId? · the picked versions per role", minItems: 1, maxItems: 3 },
    { key: "backgroundId", type: "background", widget: "background", label: "Background", required: false, note: "empty = keep the clip's background" },
    { key: "props", type: "list", item: "image", widget: "misc", label: "Props", note: "labelled pictures; mentioned in the notes as @tokens", maxItems: 6 },
    { key: "notes", type: "text", widget: "notes", label: "Notes", maxLength: 2000 },
    { key: "extra", type: "text", widget: "extra", label: "Extra instruction", maxLength: 1000 },
    { key: "describe", type: "boolean", widget: "checkbox", label: "Describe the clip", default: true },
    { key: "analyze", type: "boolean", widget: "enhance", label: "Analyze the clip with Gemini", default: true, note: "≈ $0.01 · app" },
    { key: "resolution", type: "select", widget: "cells", label: "Resolution", options: ["480p", "720p", "1080p"], default: "720p" },
    { key: "duration", type: "select", widget: "seconds", label: "Length", options: ["auto", 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14], default: "auto",
      note: "auto = the clip's length, capped at 14 s" },
    { key: "ratio", type: "select", widget: "cycle", label: "Ratio", options: ["adaptive", "9:16", "16:9", "1:1", "4:3", "3:4"], default: "adaptive" },
    { key: "audio", type: "boolean", widget: "cycle", label: "Sound", default: true },
    { key: "seed", type: "number", widget: "seed", label: "Seed", required: false },
    { key: "promptOverride", type: "text", widget: "prompt", label: "Prompt", required: false, note: "the hand-edited prompt; empty = the composed one", maxLength: 20000 },
  ],
  steps: [
    { key: "measure", kind: "measure", title: "Measure", with: { video: "$inputs.clip" } },
    { key: "who", kind: "character", title: "Characters", with: { characters: "$inputs.characters", backgroundId: "$inputs.backgroundId" } },
    {
      key: "analysis", kind: "llm", title: "Analyze the clip",
      with: {
        model: "google/gemini-3.8-flash",
        system: "You read a short clip for a video model: who is in it, what they do, the camera.",
        user: "Notes: {{notes}}\nDescribe the clip: {{describe}}\nThe people: {{job}}",
        video: "$inputs.clip", notes: "$inputs.notes", describe: "$inputs.describe", job: "$steps.who.outputs.job",
        temperature: 0.2,
        response_format: { type: "json_schema", json_schema: { name: "analysis", strict: true, schema: { type: "object", properties: { notes: { type: "array", items: { type: "string" } } }, required: ["notes"], additionalProperties: false } } },
      },
      when: "$inputs.analyze",
    },
    { key: "merge", kind: "template", title: "Merge", with: { text: "{{job}}\n{{analysis}}", job: "$steps.who.outputs.job", analysis: "$steps.analysis.outputs.json" } },
    {
      key: "compose", kind: "template", title: "Compose the prompt",
      with: { text: "{{merged}}\n{{extra}}\n{{props}}\n{{override}}", merged: "$steps.merge.outputs.text", extra: "$inputs.extra", props: "$inputs.props", override: "$inputs.promptOverride" },
    },
    {
      key: "video", kind: "core.wan", title: "Wan 3.0",
      with: {
        clip: "$inputs.clip", job: "$steps.who.outputs.job", prompt: "$steps.compose.outputs.text", resolution: "$inputs.resolution", duration: "$inputs.duration",
        ratio: "$inputs.ratio", audio: "$inputs.audio", seed: "$inputs.seed", analysis: "$steps.analysis.outputs.json", analysisUsd: "$steps.analysis.outputs.usd",
      },
      timeoutS: 1200,
    },
  ],
  outputs: [
    { key: "video", from: "$steps.video.outputs.video" },
    { key: "prompt", from: "$steps.compose.outputs.text" },
    { key: "analysis", from: "$steps.analysis.outputs.json" },
  ],
};
const TRENDING: WorkflowDefinition = {
  name: "Trending → Wan → 1080p",
  slug: "trending-wan-1080p",
  version: 3,
  description: "Take a trending clip, let Gemini write the hook and the notes from an angle, run the Video built-in with those notes, upscale the result to 1080p.",
  inputs: [
    { key: "trend", type: "trending", widget: "trending", label: "Trending clip", required: true, note: "an item from the Trending page (its clip is copied to our storage first)" },
    { key: "characters", type: "list", item: "character", widget: "character", label: "People", required: true, roles: ["face", "body", "expressions"], minItems: 1, maxItems: 1 },
    { key: "angle", type: "text", widget: "text", label: "Angle", required: true, placeholder: "e.g. gym morning, confident, no talking", maxLength: 300 },
    { key: "resolution", type: "select", widget: "cells", label: "Resolution", options: ["480p", "720p"], default: "720p" },
  ],
  steps: [
    { key: "copy", kind: "trending.copy", title: "Copy the clip", with: { item: "$inputs.trend" } },
    {
      key: "hook", kind: "llm", title: "Write the hook",
      with: {
        system: "You write Instagram reel briefs for an AI character. Reply as JSON.",
        user: "Watch the clip. The creator's angle: {{angle}}. Return the hook (one line) and the notes (what the character does, in 3 sentences, no text on screen, no talking).",
        video: "$steps.copy.outputs.clip",
        angle: "$inputs.angle",
        response_format: { type: "json_schema", json_schema: { name: "hook", strict: true, schema: { type: "object", properties: { hook: { type: "string" }, notes: { type: "string" } }, required: ["hook", "notes"], additionalProperties: false } } },
        temperature: 0.7,
        max_tokens: 400,
        model: "google/gemini-3.8-flash",
      },
    },
    {
      key: "video", kind: "workflow", title: "Video · Wan 3.0",
      with: {
        clip: "$steps.copy.outputs.clip", characters: "$inputs.characters", notes: "$steps.hook.outputs.json.notes", analyze: true, resolution: "$inputs.resolution",
        duration: "auto", audio: false, workflow: "builtin:video",
      },
    },
    { key: "up", kind: "core.upscale", title: "Upscale", with: { source: "$steps.video.outputs.video", resolution: "1080p" } },
  ],
  outputs: [
    { key: "video", from: "$steps.up.outputs.video" },
    { key: "hook", from: "$steps.hook.outputs.json.hook" },
    { key: "prompt", from: "$steps.video.outputs.prompt" },
  ],
};
const builtins: Record<string, WorkflowDefinition> = { video: VIDEO };
const resolver = (ref: string) => (ref === "builtin:video" ? VIDEO : null);
{
  check("B3 the RAW Video validates against the mockups' kinds", validateDefinition(VIDEO, MOCK).ok, errorsOf(validateDefinition(VIDEO, MOCK)));
  check("B3 workflowRefsOf(Trending) = [builtin:video]", eq(workflowRefsOf(TRENDING), ["builtin:video"]));
  const before = clone(TRENDING);
  const x = expandWorkflows(TRENDING, resolver);
  check("B3 expandWorkflows(Trending) ok", x.ok, x.ok ? "" : x.errors);
  check("B3 the definition as written is never changed", eq(TRENDING, before));
  if (x.ok) {
    const d = x.definition;
    const by = new Map(d.steps.map((s) => [s.key, s]));
    check("B3 the keys: the Video's steps spliced in place as video__<key>",
      eq(d.steps.map((s) => s.key), ["copy", "hook", "video__measure", "video__who", "video__analysis", "video__merge", "video__compose", "video__video", "up"]), d.steps.map((s) => s.key));
    check("B3 INLINE_SEP is \"__\" (a dot cannot live in a key or a reference's step segment)", INLINE_SEP === "__" && !T.KEY_RE.test("video.measure"));
    check("B3 origins point into the definition as written",
      eq(x.origins, ["steps[0]", "steps[1]", "steps[2].workflow.steps[0]", "steps[2].workflow.steps[1]", "steps[2].workflow.steps[2]", "steps[2].workflow.steps[3]", "steps[2].workflow.steps[4]", "steps[2].workflow.steps[5]", "steps[3]"]), x.origins);
    check("B3 $inputs.clip → the step's clip (a reference)", by.get("video__measure")!.with.video === "$steps.copy.outputs.clip");
    check("B3 $inputs.characters → the parent's $inputs.characters", by.get("video__who")!.with.characters === "$inputs.characters");
    check("B3 an optional input with no value and no default → null", by.get("video__who")!.with.backgroundId === null && by.get("video__compose")!.with.extra === null && by.get("video__video")!.with.seed === null);
    check("B3 a reference with a tail stays a reference ($steps.hook.outputs.json.notes)", by.get("video__analysis")!.with.notes === "$steps.hook.outputs.json.notes");
    check("B3 a default applies (describe true · ratio adaptive)", by.get("video__analysis")!.with.describe === true && by.get("video__video")!.with.ratio === "adaptive");
    check("B3 a literal given wins over the default (duration auto · audio false)", by.get("video__video")!.with.duration === "auto" && by.get("video__video")!.with.audio === false);
    check("B3 the parent's input passes through ($inputs.resolution)", by.get("video__video")!.with.resolution === "$inputs.resolution");
    check("B3 when: $inputs.analyze given true → when true", by.get("video__analysis")!.when === true);
    check("B3 the sub's $steps.k → $steps.video__k",
      by.get("video__merge")!.with.analysis === "$steps.video__analysis.outputs.json" && by.get("video__video")!.with.prompt === "$steps.video__compose.outputs.text" &&
        by.get("video__video")!.with.analysisUsd === "$steps.video__analysis.outputs.usd" && by.get("video__compose")!.with.merged === "$steps.video__merge.outputs.text");
    check("B3 the parent's $steps.video.outputs.video → $steps.video__video.outputs.video", by.get("up")!.with.source === "$steps.video__video.outputs.video");
    check("B3 the outputs rewritten (prompt → video__compose's text)", eq(d.outputs, [
      { key: "video", from: "$steps.up.outputs.video" }, { key: "hook", from: "$steps.hook.outputs.json.hook" }, { key: "prompt", from: "$steps.video__compose.outputs.text" },
    ]), d.outputs);
    check("B3 an llm step's request fields ride along as written (system / user / response_format; a blank is an open field)",
      eq(by.get("video__analysis")!.with.response_format, VIDEO.steps[2].with.response_format) && by.get("video__analysis")!.with.user === VIDEO.steps[2].with.user &&
        by.get("video__analysis")!.with.video === "$steps.copy.outputs.clip" && by.get("video__analysis")!.with.job === "$steps.video__who.outputs.job");
    check("B3 titles: \"<step> · <sub-step>\"", by.get("video__compose")!.title === "Video · Wan 3.0 · Compose the prompt");
    check("B3 non-workflow steps unchanged", eq(by.get("hook"), TRENDING.steps[1]) && by.get("copy")!.with.item === "$inputs.trend");
    check("B3 timeoutS kept from the sub", by.get("video__video")!.timeoutS === 1200);
    check("B3 no `workflow` step remains", d.steps.every((s) => s.kind !== WORKFLOW_KIND));
  }
  const v = validateDefinition(TRENDING, MOCK, { resolveWorkflow: resolver });
  check("B3 validateDefinition(Trending, resolver) ok — its definition = the expanded one", v.ok && v.definition.steps.length === 9, errorsOf(v));
  check("B3 … order = Kahn's", v.ok && eq(v.order, ["copy", "hook", "video__measure", "video__who", "video__analysis", "video__merge", "video__compose", "video__video", "up"]), v.ok ? v.order : "");
  const sample = { trend: { id: "t1" }, characters: [{ characterId: CHAR }], angle: "gym morning" };
  check("B3 … with sample inputs (the sub's null optionals are not given)", validateDefinition(TRENDING, MOCK, { resolveWorkflow: resolver, sampleInputs: sample }).ok,
    errorsOf(validateDefinition(TRENDING, MOCK, { resolveWorkflow: resolver, sampleInputs: sample })));
  check("B3 validate re-run on the expanded definition = itself (a run's snapshot re-validates)", v.ok && (() => {
    const again = validateDefinition(v.definition, MOCK);
    return again.ok && eq(again.definition, v.definition);
  })());
  const noResolver = validateDefinition(TRENDING, MOCK);
  check("B3 no resolver → steps[2].with.workflow names the workflow", hasErr(noResolver, "steps[2].with.workflow", /No workflow "builtin:video"/), errorsOf(noResolver));
}
// expand: the refusals
{
  const tr = () => clone(TRENDING) as Any;
  const exp = (d: Any, res: (ref: string) => WorkflowDefinition | null = resolver) => {
    const r = expandWorkflows(d, res);
    return r.ok ? [] : r.errors;
  };
  const has = (errs: ValidationError[], path: string, re?: RegExp) => errs.some((e) => e.path === path && (!re || re.test(e.message)));
  const u = tr();
  u.steps[2].with.bogus = 1;
  check("B4 a field the sub-workflow does not take → steps[2].with.bogus", has(exp(u), "steps[2].with.bogus", /not an input of workflow "builtin:video" — it takes: clip, characters/), exp(u));
  const m = tr();
  delete m.steps[2].with.characters;
  check("B4 a required sub input missing → steps[2].with.characters", has(exp(m), "steps[2].with.characters", /required by workflow/), exp(m));
  const nw = tr();
  nw.steps[2].with.workflow = "builtin:nope";
  check("B4 no such workflow → steps[2].with.workflow (the words)", has(exp(nw), "steps[2].with.workflow", /^No workflow "builtin:nope"\. list_workflows/));
  const nr = tr();
  delete nr.steps[2].with.workflow;
  check("B4 no `workflow` field → steps[2].with.workflow", has(exp(nr), "steps[2].with.workflow", /names its workflow/));
  const mp = tr();
  mp.steps[2].map = "$inputs.characters";
  mp.steps[2].retry = { times: 1 };
  check("B4 map / retry on a workflow step → steps[2].map, steps[2].retry", has(exp(mp), "steps[2].map") && has(exp(mp), "steps[2].retry"));
  const selfDef: Any = { name: "loop", version: 1, inputs: [], outputs: [], steps: [{ key: "again", kind: "workflow", with: { workflow: "loop" } }] };
  const selfErr = exp(selfDef, (ref) => (ref === "loop" ? selfDef : null));
  check("B4 a workflow that reaches itself → \"uses itself\" (at the inner step that closes the loop)",
    selfErr.some((e) => e.path === "steps[0].workflow.steps[0].with.workflow" && /uses itself \(loop → loop\)/.test(e.message)), selfErr);
  const leaf: Any = { name: "leaf", version: 1, inputs: [{ key: "t", type: "text", required: true }], outputs: [{ key: "out", from: "$steps.say.outputs.text" }],
    steps: [{ key: "say", kind: "fake.instant", with: { text: "$inputs.t" } }] };
  const wrap = (name: string, inner: string): Any => ({ name, version: 1, inputs: [{ key: "t", type: "text" }], outputs: [{ key: "out", from: "$steps.w.outputs.out" }],
    steps: [{ key: "w", kind: "workflow", with: { workflow: inner, t: "$inputs.t" } }] });
  const lib: Record<string, Any> = { leaf, l1: wrap("l1", "leaf"), l2: wrap("l2", "l1"), l3: wrap("l3", "l2") };
  const res = (ref: string) => lib[ref] ?? null;
  const two = expandWorkflows({ name: "top", version: 1, inputs: [{ key: "t", type: "text" }], outputs: [{ key: "o", from: "$steps.x.outputs.out" }],
    steps: [{ key: "x", kind: "workflow", with: { workflow: "l1", t: "$inputs.t" } }] } as Any, res);
  check("B4 two deep is fine: x__w__say, the output followed through both", two.ok && eq(two.definition.steps.map((s) => s.key), ["x__w__say"]) && two.definition.outputs[0].from === "$steps.x__w__say.outputs.text" &&
    two.definition.steps[0].with.text === "$inputs.t", two.ok ? two.definition : two.errors);
  const three = exp({ name: "top", version: 1, inputs: [], outputs: [], steps: [{ key: "x", kind: "workflow", with: { workflow: "l2" } }] }, res);
  check("B4 three deep → the depth error at the innermost workflow step's path",
    has(three, "steps[0].workflow.steps[0].workflow.steps[0].with.workflow", /nest at most 2 deep/), three);
  const long = tr();
  long.steps[2].key = "a_very_long_step_key_that_is_near_forty";
  long.steps[3].with.source = "$steps.a_very_long_step_key_that_is_near_forty.outputs.video";
  check("B4 an inlined key over 40 characters → its path, naming the step to shorten",
    has(exp(long), "steps[2].workflow.steps[0].key", /longer than 40 characters — shorten "a_very_long/), exp(long));
  const undeclared = tr();
  undeclared.steps[3].with.source = "$steps.video.outputs.nope";
  check("B4 an output the sub-workflow does not declare → where it is read",
    has(exp(undeclared), "steps[3].with.source", /workflow step "video" has no output "nope" — it has: video, prompt, analysis/), exp(undeclared));
  const bare = tr();
  bare.outputs[0].from = "$steps.video.poster";
  check("B4 $steps.video.poster (no .outputs) → outputs[0].from", has(exp(bare), "outputs[0].from", /\.outputs\.<name>/));
  const innerBad: Any = { name: "bad", version: 1, inputs: [], outputs: [], steps: [{ key: "s", kind: "fake.instant", with: { text: "$inputs.ghost" } }] };
  const ib = exp({ name: "top", version: 1, inputs: [], outputs: [], steps: [{ key: "x", kind: "workflow", with: { workflow: "bad" } }] } as Any, () => innerBad);
  check("B4 a sub-workflow reading an input it does not declare → the inlined path", has(ib, "steps[0].workflow.steps[0].with.text", /an input it does not declare/), ib);
}
// expand: when / onError / literals along a tail
{
  const sub: Any = {
    name: "sub", version: 1,
    inputs: [{ key: "go", type: "boolean" }, { key: "cfg", type: "json", default: { size: 2, tag: "$keep" } }, { key: "src", type: "json" }],
    outputs: [{ key: "t", from: "$steps.s1.outputs.text" }, { key: "cfg", from: "$inputs.cfg" }, { key: "src", from: "$inputs.src" }],
    steps: [
      { key: "s1", kind: "fake.instant", with: { text: "x", n: "$inputs.cfg.size", any: "$inputs.cfg.tag" } },
      { key: "s2", kind: "fake.instant", with: { text: "$steps.s1.outputs.text", any: "$inputs.src.deep" }, when: "$inputs.go", onError: "fail" },
    ],
  };
  const top = (w: Obj, extra: Obj = {}): Any => ({ name: "top", version: 1, inputs: [{ key: "p", type: "boolean" }, { key: "q", type: "boolean" }], outputs: [],
    steps: [{ key: "x", kind: "workflow", with: { workflow: "sub", ...w }, ...extra }, { key: "y", kind: "fake.instant", with: { text: "$steps.x.outputs.t", any: "$steps.x.outputs.cfg.size" } }] });
  const res = () => sub;
  const a = expandWorkflows(top({ go: true }, { when: "$inputs.p", onError: "skip" }), res);
  check("B5 a workflow step's when gates every inlined step; its onError is their default",
    a.ok && a.definition.steps[0].when === "$inputs.p" && a.definition.steps[1].when === "$inputs.p" && a.definition.steps[0].onError === "skip" && a.definition.steps[1].onError === "fail",
    a.ok ? a.definition.steps : a.errors);
  const b = expandWorkflows(top({ go: "$inputs.q" }, { when: "$inputs.p" }), res);
  check("B5 when + an inlined step's own when (a reference) → steps[0].when", !b.ok && b.errors.some((e) => e.path === "steps[0].when" && /cannot be combined/.test(e.message)), b);
  const c = expandWorkflows(top({ go: true }, { when: false }), res);
  check("B5 when: false → every inlined step when false", c.ok && c.definition.steps.slice(0, 2).every((s) => s.when === false));
  const dd = expandWorkflows(top({}), res);
  check("B5 an optional boolean input left out → its when reads false", dd.ok && dd.definition.steps[1].when === false, dd.ok ? dd.definition.steps[1] : dd.errors);
  check("B5 a default read along a tail ($inputs.cfg.size → 2); a \"$\" string in it wrapped",
    dd.ok && dd.definition.steps[0].with.n === 2 && eq(dd.definition.steps[0].with.any, { $literal: "$keep" }), dd.ok ? dd.definition.steps[0].with : "");
  const e = expandWorkflows(top({ cfg: { size: 7, tag: "t" }, src: "$steps.y.outputs.json" }), res);
  check("B5 a literal object given → read along the tail; a reference given → the tail appended",
    e.ok && e.definition.steps[0].with.n === 7 && e.definition.steps[1].with.any === "$steps.y.outputs.json.deep", e.ok ? e.definition.steps : e.errors);
  check("B5 a sub output that passes a literal through: read by a step → the literal, along the tail",
    e.ok && e.definition.steps[2].with.any === 7 && e.definition.steps[2].with.text === "$steps.x__s1.outputs.text", e.ok ? e.definition.steps[2] : "");
  const lit = expandWorkflows({ ...top({ cfg: { size: 7 } }), outputs: [{ key: "o", from: "$steps.x.outputs.cfg" }] }, res);
  check("B5 … as the run's output → outputs[0].from (read it from the step that makes it)", !lit.ok && lit.errors.some((er) => er.path === "outputs[0].from" && /literal/.test(er.message)), lit);
  const wrapped = expandWorkflows(top({ cfg: { $literal: { size: "$9" } } }), res);
  check("B5 a { $literal } given, read along a tail → wrapped again", wrapped.ok && eq(wrapped.definition.steps[0].with.n, { $literal: "$9" }), wrapped.ok ? wrapped.definition.steps[0].with : "");
  const plain = base();
  const same = expandWorkflows(plain, null);
  check("B5 a definition with no workflow step comes back as the same object", same.ok && same.definition === plain);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
// §C ids · estimate · store
// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
console.log("\n§C ids · estimate · store");
{
  // the fixed vectors (computed once 2026-10-07 and cross-checked with an independent implementation — NEVER change)
  const V = {
    empty: "55cf1725-549d-8c93-a485-559583974233",
    step: "d0b6db70-0994-8e71-bbe1-f47721325559",
    stepMap3: "f8de96e9-a314-8da6-951c-dc1e7ed657d8",
    gen: "0ec6d0d5-8b8a-89f5-943c-4835d72a5137",
    gen2: "e3059241-4b4b-8f5f-b5c3-ed283f776e9f",
    child0: "514da324-7e03-8590-b18f-3213d4e072de",
    child11: "1a6f0987-d20f-8bf2-a7d5-613bafeaa781",
    unicode: "c6da528b-bf55-847b-9066-f5b07f7e32a5",
  };
  check("C1 uuidFrom() = sha256(\"wf\")", ids.uuidFrom() === V.empty);
  check("C1 stepId(run, \"measure\")", ids.stepId(RUN, "measure") === V.step);
  check("C1 stepId(run, \"slides\", 3)", ids.stepId(RUN, "slides", 3) === V.stepMap3);
  check("C1 generationIdFor(stepId(run, \"video\"), 1, 0)", ids.generationIdFor(ids.stepId(RUN, "video"), 1, 0) === V.gen && ids.generationIdFor(ids.stepId(RUN, "video"), 1) === V.gen);
  check("C1 generationIdFor(stepId(run, \"carousel\"), 2, 5)", ids.generationIdFor(ids.stepId(RUN, "carousel"), 2, 5) === V.gen2);
  check("C1 childRunId(run, 0) / (run, 11)", ids.childRunId(RUN, 0) === V.child0 && ids.childRunId(RUN, 11) === V.child11);
  check("C1 non-ASCII parts are UTF-8", ids.uuidFrom("wf-step", RUN, "zoë → ✓", "") === V.unicode);
  // the construction itself, recomputed here
  const manual = (...parts: (string | number)[]) => {
    const b = Buffer.from(createHash("sha256").update(["wf", ...parts.map(String)].join("\u0000")).digest().subarray(0, 16));
    b[6] = (b[6] & 0x0f) | 0x80;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = b.toString("hex");
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
  check("C2 = sha256(\"wf\" ␀ parts…), version 8, variant 10", ids.stepId(RUN, "k", 2) === manual("wf-step", RUN, "k", 2));
  const all = Object.values(V);
  check("C2 every id: version nibble 8, variant 10xx", all.every((u) => /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(u)) && S.isUuid(V.step));
  check("C2 a plain step ≠ its map child 0 ≠ child 1", new Set([ids.stepId(RUN, "k"), ids.stepId(RUN, "k", 0), ids.stepId(RUN, "k", 1)]).size === 3);
  check("C2 a number part = its decimal text (documented)", ids.uuidFrom("x", 1) === ids.uuidFrom("x", "1"));
  check("C2 parts are separated (\"ab\",\"c\" ≠ \"a\",\"bc\")", ids.uuidFrom("ab", "c") !== ids.uuidFrom("a", "bc"));
  check("C2 deterministic", ids.childRunId(RUN, 3) === ids.childRunId(RUN, 3));
}
// estimate
{
  const e1 = estimateRun(base() as WorkflowDefinition, { text: "hi" }, null, FAKE);
  const step = (e: typeof e1, k: string) => e.steps.find((s) => s.key === k)!;
  check("C3 a paid step priced from a resolved input (secs default 4 × $0.1)", Math.abs(step(e1, "b").usd - 0.4) < 1e-9 && step(e1, "b").paidBy === "key" && e1.paidUsd === 0.4, e1);
  check("C3 a map over a step's output → one estimate, marked estimated", e1.estimated && step(e1, "d").text === "free");
  check("C3 the text", e1.text === "≈ $0.40 · your key $0.40", e1.text);
  const e2 = estimateRun(base() as WorkflowDefinition, { text: "hi", flag: false }, [], FAKE);
  check("C3 when reading an input that is false → $0, \"skipped\"", step(e2, "b").usd === 0 && /skipped/.test(step(e2, "b").text) && e2.paidUsd === 0, e2.steps);
  const off = base();
  off.steps[1].when = false;
  check("C3 when: false (a literal) → $0", estimateRun(off, { text: "hi" }, null, FAKE).paidUsd === 0);
  const each: Any = { name: "each", version: 1, inputs: [{ key: "pics", type: "list", item: "image" }], outputs: [],
    steps: [{ key: "e", kind: "fake.each", map: "$inputs.pics", with: { pic: "$item" } }] };
  const e3 = estimateRun(each, { pics: ["p1", "p2", "p3"] }, null, FAKE);
  check("C3 a map over an input list → × its length, $item resolved (not estimated)", Math.abs(e3.usd - 0.084) < 1e-9 && !e3.estimated && step(e3, "e").text === "$0.028 / picture × 3", e3);
  const e4 = estimateRun(base() as WorkflowDefinition, { text: "hi" }, [{ secs: 2 }, { secs: 4 }, { secs: 6 }], FAKE);
  check("C3 items: each item's values over the inputs, summed (2 + 4 + 6 s × $0.1)", Math.abs(e4.paidUsd - 1.2) < 1e-9 && e4.items === 3 && /over 3 runs/.test(step(e4, "b").text), e4);
  check("C3 items text", e4.text === "≈ $1.20 · your key $1.20 · 3 runs", e4.text);
  const mixed: Any = { name: "mixed", version: 1, inputs: [], outputs: [], steps: [
    { key: "l", kind: "fake.llm", with: { prompt: "p" } },
    { key: "p", kind: "fake.paid", with: { clip: "u", seconds: 3 } },
    { key: "t", kind: "fake.throws", with: {} },
  ] };
  const e5 = estimateRun(mixed, {}, null, FAKE);
  check("C3 llmUsd = the app's part, paidUsd = the key's, usd = both", e5.llmUsd === 0.01 && Math.abs(e5.paidUsd - 0.3) < 1e-9 && Math.abs(e5.usd - 0.31) < 1e-9, e5);
  check("C3 a node whose estimate throws → $0, estimated, \"no estimate\"", step(e5, "t").usd === 0 && step(e5, "t").text === "no estimate" && e5.estimated);
  check("C3 the text names both parts", e5.text === "≈ $0.31 · your key $0.30 · app $0.01", e5.text);
  const freeDef: Any = { name: "free", version: 1, inputs: [], outputs: [], steps: [{ key: "a", kind: "fake.instant", with: { text: "x" } }] };
  check("C3 nothing to pay → \"free\"", estimateRun(freeDef, {}, null, FAKE).text === "free");
  check("C3 fmtUsd", fmtUsd(0.48) === "$0.48" && fmtUsd(0.047) === "$0.047" && fmtUsd(0) === "$0");
  const tv = validateDefinition(TRENDING, MOCK, { resolveWorkflow: resolver });
  const e6 = tv.ok ? estimateRun(tv.definition, { angle: "x" }, null, MOCK) : null;
  check("C3 the expanded Trending: hook + analysis on the app, wan + upscale on the key", !!e6 && Math.abs(e6.llmUsd - 0.02) < 1e-9 && Math.abs(e6.paidUsd - 0.63) < 1e-9, e6);
}

// estimate: a map over a STEP's output counts its `expect` (the raw Carousel: the reading's slides — 2026-10-07)
{
  const { DEFAULT_PLAN, CAROUSEL_USD_PER_SLIDE, CAROUSEL_READ_USD, slideCount } = await import("@/lib/carousel/types");
  const { expectCount } = await import("@/lib/workflows/estimate");
  const REG: NodeRegistry = {
    ...FAKE,
    "fake.read": node("fake.read", [f("photo", "upload", { accept: "image" }), f("plan", "json")], [o("json", "json"), o("usd", "number")], {
      estimate: () => ({ usd: CAROUSEL_READ_USD, estimated: true, text: "≈ $0.004 · app", paidBy: "app" }),
    }),
    "fake.tmpl": node("fake.tmpl", [f("style", "text"), f("n", "integer")], [o("slide", "json")]),
    "fake.slide": node("fake.slide", [f("prompt", "textarea")], [o("image", "image")], {
      paid: true,
      retryable: false,
      estimate: () => ({ usd: CAROUSEL_USD_PER_SLIDE, estimated: false, text: "$0.028 / slide", paidBy: "key" }),
    }),
  };
  /** expect: the value on both map steps; null = none */
  const carousel = (expect: unknown = "$inputs.plan"): Any => ({
    name: "carousel-shaped", version: 1,
    inputs: [
      { key: "photo", type: "image", required: true },
      { key: "plan", type: "json", widget: "plan", default: DEFAULT_PLAN },
      { key: "pics", type: "list", item: "image" },
      { key: "count", type: "number" },
      { key: "note", type: "text" },
    ],
    steps: [
      { key: "read", kind: "fake.read", with: { photo: "$inputs.photo", plan: "$inputs.plan" } },
      { key: "slides", kind: "fake.tmpl", map: "$steps.read.outputs.json.slides", with: { style: "$item.style", n: "$item.n" }, ...(expect === null ? {} : { expect }) },
      { key: "edit", kind: "fake.slide", map: "$steps.slides.outputs.slide", with: { prompt: "$item.prompt" }, ...(expect === null ? {} : { expect }), concurrency: 4 },
    ],
    outputs: [{ key: "slides", from: "$steps.edit.outputs.image" }],
  });
  const step = (e: ReturnType<typeof estimateRun>, k: string) => e.steps.find((s) => s.key === k)!;
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  check("C3b the carousel-shaped definition validates (expect on both map steps)", validateDefinition(carousel(), REG).ok, errorsOf(validateDefinition(carousel(), REG)));
  check("C3b DEFAULT_PLAN = 8 slides", slideCount(DEFAULT_PLAN) === 8);
  const e1 = estimateRun(carousel() as WorkflowDefinition, { photo: "p" }, null, REG);
  check("C3b expect \"$inputs.plan\" + DEFAULT_PLAN → 8 × $0.028 on the key, the reading on the app (≈ $0.228)",
    near(step(e1, "edit").usd, 8 * CAROUSEL_USD_PER_SLIDE) && near(e1.paidUsd, 0.224) && near(e1.llmUsd, 0.004) && near(e1.usd, 0.228) && step(e1, "edit").text === "$0.028 / slide × 8", e1);
  check("C3b … the map's count is known: only the nodes' own flags mark it estimated", (() => {
    const only: Any = { ...carousel(), steps: [{ key: "edit", kind: "fake.slide", map: "$steps.x.outputs.json", expect: "$inputs.plan", with: {} }, { key: "x", kind: "fake.instant", with: { text: "t" } }] };
    const e = estimateRun(only, {}, null, REG);
    return !e.estimated && near(e.usd, 0.224) && e.text === "$0.22 · your key $0.22";
  })());
  const e2 = estimateRun(carousel() as WorkflowDefinition, { photo: "p", plan: { styles: ["big", "pro"], perStyle: 3, counts: { pro: 1 } } }, null, REG);
  check("C3b a plan of its own: big × 3 + pro × 1 = 4 slides", near(step(e2, "edit").usd, 4 * CAROUSEL_USD_PER_SLIDE) && step(e2, "edit").text === "$0.028 / slide × 4", step(e2, "edit"));
  const e3 = estimateRun(carousel("$inputs.pics") as WorkflowDefinition, { photo: "p", pics: ["a", "b", "c", "d", "e"] }, null, REG);
  check("C3b expect a list input → its length (5)", near(step(e3, "edit").usd, 5 * CAROUSEL_USD_PER_SLIDE));
  const e4 = estimateRun(carousel("$inputs.count") as WorkflowDefinition, { photo: "p", count: 6 }, null, REG);
  check("C3b expect a number input → that number (6)", near(step(e4, "edit").usd, 6 * CAROUSEL_USD_PER_SLIDE));
  const e5 = estimateRun(carousel(3) as WorkflowDefinition, { photo: "p" }, null, REG);
  check("C3b expect a literal number (3)", near(step(e5, "edit").usd, 3 * CAROUSEL_USD_PER_SLIDE) && step(e5, "edit").text === "$0.028 / slide × 3");
  const unknown = (e: ReturnType<typeof estimateRun>) => near(step(e, "edit").usd, CAROUSEL_USD_PER_SLIDE) && e.estimated && step(e, "edit").text === "$0.028 / slide";
  /** the carousel without its (always estimated) reading: the slides map over a free, exact step instead */
  const noRead = (ex: unknown): Any => {
    const d = carousel(ex);
    d.steps[0] = { key: "read", kind: "fake.instant", with: { text: "t" } };
    d.steps[1].map = "$steps.read.outputs.json";
    return d;
  };
  check("C3b (the control: with a known count nothing is estimated)", !estimateRun(noRead("$inputs.plan"), { photo: "p" }, null, REG).estimated);
  check("C3b no expect → 1 item, estimated", unknown(estimateRun(noRead(null), { photo: "p" }, null, REG)));
  check("C3b expect a list input with no value → 1, estimated", unknown(estimateRun(noRead("$inputs.pics"), { photo: "p" }, null, REG)));
  check("C3b expect a plan that is not one → 1, estimated", unknown(estimateRun(noRead("$inputs.plan"), { photo: "p", plan: { styles: ["zzz"], perStyle: 2 } }, null, REG)));
  check("C3b expect 0 → nothing to pay, \"no items\"", (() => {
    const e = estimateRun(carousel(0) as WorkflowDefinition, { photo: "p" }, null, REG);
    return step(e, "edit").usd === 0 && step(e, "edit").text === "no items";
  })());
  const e6 = estimateRun(carousel() as WorkflowDefinition, {}, [{ photo: "a" }, { photo: "b", plan: { styles: ["moment"], perStyle: 2 } }], REG);
  check("C3b a batch: each item's own plan (8 + 2 slides)", near(step(e6, "edit").usd, 10 * CAROUSEL_USD_PER_SLIDE) && step(e6, "edit").text === "$0.028 / slide × 10", step(e6, "edit"));
  const overInput: Any = { ...carousel(), steps: [{ key: "edit", kind: "fake.slide", map: "$inputs.pics", expect: 9, with: { prompt: "$item" } }] };
  check("C3b a map over an INPUT list keeps its length (expect ignored)", near(estimateRun(overInput, { pics: ["a", "b"] }, null, REG).usd, 2 * CAROUSEL_USD_PER_SLIDE));
  check("C3b expectCount: plan / list / number / unknown / capped at 50",
    expectCount({ type: "json", widget: "plan" }, DEFAULT_PLAN) === 8 && expectCount({ type: "list" }, [1, 2]) === 2 && expectCount({ type: "number" }, 4.7) === 4 &&
      expectCount({ type: "text" }, "x") === null && expectCount(undefined, 3) === null && expectCount({ type: "number" }, 999) === T.WORKFLOW_LIMITS.maxMapItems);
  // validation
  const noMap = carousel();
  delete noMap.steps[2].map;
  expectErr("C3b expect without map → steps[2].expect", noMap, "steps[2].expect", /applies to a step with "map"/, undefined, REG);
  expectErr("C3b expect naming no input → steps[1].expect", carousel("$inputs.nope"), "steps[1].expect", /no input "nope"/, undefined, REG);
  expectErr("C3b expect on a text input → steps[1].expect", carousel("$inputs.note"), "steps[1].expect", /counts a list, a number or a plan input — "note" is a text input/, undefined, REG);
  expectErr("C3b expect \"yes\" → steps[1].expect (the shape)", carousel("yes"), "steps[1].expect", /number or "\$inputs/, undefined, REG);
  expectErr("C3b expect 51 → steps[1].expect (≤ maxMapItems)", carousel(51), "steps[1].expect", undefined, undefined, REG);
  expectErr("C3b expect \"$steps.read.outputs.json\" → steps[1].expect (inputs only)", carousel("$steps.read.outputs.json"), "steps[1].expect", undefined, undefined, REG);
  check("C3b expect never reaches the node's fields (a field check would refuse it)", validateDefinition(carousel(4), REG).ok);
  // expand: a sub-workflow's expect follows the substitution
  const sub = carousel() as WorkflowDefinition;
  const parent = (w: Obj): Any => ({ name: "top", version: 1, inputs: [{ key: "myplan", type: "json", widget: "plan" }, { key: "shot", type: "image" }], outputs: [],
    steps: [{ key: "c", kind: "workflow", with: { workflow: "sub", photo: "$inputs.shot", ...w } }] });
  const ex = (w: Obj) => {
    const r = expandWorkflows(parent(w), () => sub);
    return r.ok ? r.definition.steps.find((s) => s.key === "c__edit")?.expect : r.errors;
  };
  check("C3b expand: the parent's \"$inputs.myplan\" → expect \"$inputs.myplan\"", ex({ plan: "$inputs.myplan" }) === "$inputs.myplan");
  check("C3b expand: a literal plan given → its slide count", ex({ plan: { styles: ["big"], perStyle: 5 } }) === 5);
  check("C3b expand: nothing given → the sub's default plan, counted (8)", ex({}) === 8);
  check("C3b expand: a step's output given → the hint dropped (→ 1, estimated)", ex({ plan: "$steps.x.outputs.json" }) === undefined);
  const viaParent = expandWorkflows(parent({ plan: "$inputs.myplan" }), () => sub);
  check("C3b expand + estimate: the parent's plan counts the inlined slides",
    viaParent.ok && near(estimateRun(viaParent.definition, { shot: "p", myplan: { styles: ["now", "big"], perStyle: 2 } }, null, REG).paidUsd, 4 * CAROUSEL_USD_PER_SLIDE));
  check("C3b … and the expanded definition validates", viaParent.ok && validateDefinition(viaParent.definition, REG).ok);
}

// ── the fake database (upscale-golden's builder + projections, arrays, the unique indexes) ──────────────────────
type Row = Obj;
type Call = { table: string; op: string; cols: string | null; filters: string[]; payload?: unknown };
class FakeDb {
  tables: Record<string, Row[]> = { workflows: [], workflow_presets: [], workflow_runs: [], workflow_steps: [] };
  calls: Call[] = [];
  /** the next call to this table answers this error */
  failNext: { table: string; error: { code: string; message: string } } | null = null;
  from(table: string) {
    return new FakeQuery(this, table);
  }
}
/** "a, b:c->>d" → [[out, col, jsonKey?]] */
function parseCols(cols: string | null): [string, string, string | null][] | null {
  if (!cols || cols.trim() === "*") return null;
  return cols.split(",").map((c) => {
    const [alias, expr] = c.includes(":") ? c.split(":").map((x) => x.trim()) : [null, c.trim()];
    const m = /^(\w+)(?:->>?(\w+))?$/.exec(expr);
    if (!m) throw new Error(`fake: cannot read the select "${c}"`);
    return [alias ?? m[2] ?? m[1], m[1], m[2] ?? null];
  });
}
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  private op: "select" | "insert" | "update" | "delete" | "upsert" = "select";
  /** LB2: an upsert's options (onConflict, ignoreDuplicates) */
  private upsertOpts: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  private filters: ((r: Row) => boolean)[] = [];
  private said: string[] = [];
  private payload: Row | Row[] = {};
  private want: "many" | "single" | "maybe" = "many";
  private ords: { col: string; asc: boolean }[] = [];
  private lim = Infinity;
  private cols: string | null = null;
  constructor(private db: FakeDb, private table: string) {}
  select(cols?: string) { this.cols = cols ?? "*"; return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); this.said.push(`${c}=${String(v)}`); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); this.said.push(`${c} in ${vs.join("|")}`); return this; }
  is(c: string, v: unknown) { this.filters.push((r) => (r[c] ?? null) === v); this.said.push(`${c} is ${String(v)}`); return this; }
  not(c: string, op: string, v: unknown) {
    if (op !== "is") throw new Error(`fake: not(${c}, ${op}) is not faked`);
    this.filters.push((r) => (r[c] ?? null) !== v);
    this.said.push(`${c} not is ${String(v)}`);
    return this;
  }
  order(col: string, o?: { ascending?: boolean }) { this.ords.push({ col, asc: o?.ascending !== false }); return this; }
  limit(n: number) { this.lim = n; return this; }
  single() { this.want = "single"; return this; }
  maybeSingle() { this.want = "maybe"; return this; }
  insert(row: Row | Row[]) { this.op = "insert"; this.payload = row; return this; }
  update(patch: Row) { this.op = "update"; this.payload = patch; return this; }
  delete() { this.op = "delete"; return this; }
  /** LB2 (2026-11-04): wardrobe_uses' upsert (createRun → recordRunUses) — on the onConflict columns, ignored duplicates */
  upsert(rows: Row | Row[], opts: { onConflict?: string; ignoreDuplicates?: boolean } = {}) { this.op = "upsert"; this.payload = rows; this.upsertOpts = opts; return this; }
  then<A, B>(ok?: ((v: { data: unknown; error: unknown }) => A | PromiseLike<A>) | null, no?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return new Promise<{ data: unknown; error: unknown }>((res) => setImmediate(() => res(this.run()))).then(ok, no);
  }
  private project(r: Row): Row {
    const spec = parseCols(this.cols);
    if (!spec) return clone(r);
    const out: Row = {};
    for (const [as, col, key] of spec) out[as] = key ? ((r[col] as Obj | null)?.[key] ?? null) : clone(r[col] ?? null);
    return out;
  }
  private answer(rows: Row[]): { data: unknown; error: unknown } {
    const data = this.cols === null && this.op !== "select" ? null : rows.map((r) => this.project(r));
    if (data === null) return { data: null, error: null };
    if (this.want === "many") return { data, error: null };
    if (this.want === "single" && (data as Row[]).length !== 1) return { data: null, error: { code: "PGRST116", message: `${(data as Row[]).length} rows` } };
    return { data: (data as Row[])[0] ?? null, error: null };
  }
  private run(): { data: unknown; error: unknown } {
    this.db.calls.push({ table: this.table, op: this.op, cols: this.cols, filters: this.said, payload: this.op === "insert" || this.op === "update" || this.op === "upsert" ? clone(this.payload) : undefined });
    if (this.db.failNext && this.db.failNext.table === this.table) {
      const { error } = this.db.failNext;
      this.db.failNext = null;
      return { data: null, error };
    }
    const t = (this.db.tables[this.table] ??= []);
    if (this.op === "upsert") {
      const keys = (this.upsertOpts.onConflict ?? "id").split(",");
      const key = (r: Row) => keys.map((k) => String(r[k])).join("/");
      const have = new Set(t.map(key));
      for (const r of (Array.isArray(this.payload) ? this.payload : [this.payload]).map((x) => clone(x))) {
        if (have.has(key(r))) {
          if (this.upsertOpts.ignoreDuplicates) continue;
          return { data: null, error: { code: "21000", message: "fake: a merge upsert is not faked" } };
        }
        have.add(key(r));
        t.push(r);
      }
      return { data: null, error: null };
    }
    if (this.op === "insert") {
      const rows = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((r) => clone(r));
      const ids = new Set(t.map((r) => r.id));
      for (const r of rows) {
        if (ids.has(r.id)) return { data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } };
        ids.add(r.id);
      }
      if (this.table === "workflows") {
        // workflows_user_slug_live_idx is PARTIAL (`where archived_at is null` — supabase/phase-ao-workflows.sql): only a
        // live row takes a slug; an archived one (an old workflow, a hidden system workflow's marker) never collides
        for (const r of rows) {
          if ((r.archived_at ?? null) !== null) continue;
          if (t.some((x) => x.user_id === r.user_id && x.slug === r.slug && x.archived_at === null)) return { data: null, error: { code: "23505", message: "workflows_user_slug_live_idx" } };
        }
      }
      if (this.table === "workflow_runs") {
        const all = new Set([...t.map((r) => r.id), ...rows.map((r) => r.id)]);
        if (rows.some((r) => r.parent_run_id && !all.has(r.parent_run_id))) return { data: null, error: { code: "23503", message: "parent_run_id fkey" } };
      }
      t.push(...rows);
      return this.answer(rows);
    }
    const hit = t.filter((r) => this.filters.every((fn) => fn(r)));
    if (this.op === "update") {
      for (const r of hit) Object.assign(r, clone(this.payload));
      if (this.table === "workflows" && hit.length) {
        const live = t.filter((x) => x.archived_at === null);
        const seen = new Set<string>();
        for (const x of live) {
          const k = `${x.user_id}/${x.slug}`;
          if (seen.has(k)) return { data: null, error: { code: "23505", message: "workflows_user_slug_live_idx" } };
          seen.add(k);
        }
      }
      return this.answer(hit);
    }
    if (this.op === "delete") {
      this.db.tables[this.table] = t.filter((r) => !hit.includes(r));
      return this.answer(hit);
    }
    let rows = hit;
    for (const { col, asc } of [...this.ords].reverse()) {
      rows = [...rows].sort((a, b) => {
        const x = a[col] as string | number | null;
        const y = b[col] as string | number | null;
        return (x === y ? 0 : x === null ? -1 : y === null ? 1 : x < y ? -1 : 1) * (asc ? 1 : -1);
      });
    }
    return this.answer(rows.slice(0, this.lim));
  }
}
const asAdmin = (db: FakeDb) => db as unknown as SupabaseClient;
let clock = Date.parse("2026-10-07T10:00:00.000Z");
const now = () => (clock += 1000);
const iso = (ms: number) => new Date(ms).toISOString();
/** every insert / update this test made sets updated_at */
const writesStamped = (db: FakeDb) =>
  db.calls.filter((c) => c.op === "insert" || c.op === "update").every((c) => (Array.isArray(c.payload) ? c.payload : [c.payload]).every((p) => typeof (p as Obj).updated_at === "string"));
async function throwsStore(fn: () => Promise<unknown>, status: number, re?: RegExp): Promise<{ ok: boolean; got: unknown }> {
  try {
    await fn();
    return { ok: false, got: "no throw" };
  } catch (e) {
    const ok = S.isWorkflowStoreError(e) && e.status === status && (!re || re.test(e.message));
    return { ok, got: S.isWorkflowStoreError(e) ? { status: e.status, message: e.message } : String(e) };
  }
}

// store: runs
{
  const vdef = validateDefinition(base(), FAKE);
  const def = vdef.ok ? vdef.definition : (base() as WorkflowDefinition);
  const est = estimateRun(def, { text: "hi" }, null, FAKE);
  const db = new FakeDb();
  const run = await S.createRun(asAdmin(db), {
    id: RUN, userId: UID, workflow: { id: null, slug: "builtin:video", name: def.name, version: 1, definition: def },
    inputs: { text: "hi" }, params: { source: "mcp", note: "why" }, characterId: CHAR, estimate: est, now,
  });
  const rows = db.tables.workflow_runs;
  check("C4 createRun (one run): one row, queued, due now, the estimate on cost",
    rows.length === 1 && run.id === RUN && run.status === "queued" && run.next_wake_at === run.created_at && run.cost.estimatedUsd === est.usd && run.cost.llmUsd === 0, run);
  // E1 (2026-10-12): the default concurrency is 8 (WORKFLOW_LIMITS.defaultConcurrency — the agent's batches ran 2 at a time)
  check("C4 … the snapshot, the counts, the character in params, concurrency 8 (the default, E1), no steps made",
    eq(run.definition, def) && eq(run.counts, { steps: 4, done: 0, running: 0, failed: 0, skipped: 0, pending: 4 }) && S.runCharacterId(run) === CHAR &&
      run.params.note === "why" && run.concurrency === 8 && T.WORKFLOW_LIMITS.defaultConcurrency === 8 && db.tables.workflow_steps.length === 0 && run.items === null);
  check("C4 … the row written = the row answered", eq(rows[0], run));
  check("C4 … one insert, a narrow select (id)", db.calls.filter((c) => c.op === "insert").length === 1 && db.calls[0].cols === "id");
  const upper = await S.createRun(asAdmin(new FakeDb()), { id: RUN.toUpperCase(), userId: UID, workflow: { id: null, slug: null, name: "x", version: 1, definition: def },
    inputs: {}, items: [{}], params: {}, estimate: { ...est, usd: Number.NaN } });
  check("C4 … an upper-case id is stored lower-case (the children hash what the runner reads back); a NaN estimate → 0",
    upper.id === RUN && upper.cost.estimatedUsd === 0);

  const db2 = new FakeDb();
  const items = [{ text: "one" }, { text: "two", secs: 9 }, { text: "three" }];
  const parent = await S.createRun(asAdmin(db2), {
    id: RUN, userId: UID, workflow: { id: "22222222-2222-4222-8222-222222222222", slug: "mine", name: def.name, version: 3, definition: def },
    inputs: { text: "shared", secs: 2 }, items, concurrency: 99, params: { source: "studio" }, stopAfter: "a", estimate: { ...est, usd: 0.9 }, now,
  });
  const kids = db2.tables.workflow_runs.filter((r) => r.parent_run_id === RUN);
  check("C4 createRun (a batch): the parent + 3 children in ONE insert", db2.calls.filter((c) => c.op === "insert").length === 1 && db2.tables.workflow_runs.length === 4 && kids.length === 3);
  check("C4 … child ids = childRunId(parent, i), item_index i", kids.every((k, i) => k.id === ids.childRunId(RUN, i) && k.item_index === i));
  check("C4 … child inputs = { ...inputs, ...items[i] }", eq(kids[1].inputs, { text: "two", secs: 9 }) && eq(kids[0].inputs, { text: "one", secs: 2 }));
  check("C4 … the parent is due, the children wait for it (next_wake_at null)", parent.next_wake_at !== null && kids.every((k) => k.next_wake_at === null));
  check("C4 … concurrency clamped to 8; items on the parent only", parent.concurrency === 8 && eq(parent.items, items) && kids.every((k) => k.items === null && k.concurrency === 8));
  check("C4 … the parent's counts carry the items; a child its steps",
    eq(parent.counts, { steps: 0, done: 0, running: 0, failed: 0, skipped: 0, pending: 0, items: 3, itemsDone: 0, itemsRunning: 0, itemsFailed: 0, itemsQueued: 3 }) &&
      eq(kids[0].counts, { steps: 4, done: 0, running: 0, failed: 0, skipped: 0, pending: 4 }));
  check("C4 … the estimate: the parent's total, a child its share", parent.cost.estimatedUsd === 0.9 && kids.every((k) => (k.cost as Obj).estimatedUsd === 0.3));
  check("C4 … stop_after on every child", kids.every((k) => k.stop_after === "a") && parent.workflow_version === 3 && parent.workflow_slug === "mine");
  check("C4 every write set updated_at", writesStamped(db) && writesStamped(db2));
  // LB2 (2026-11-04): createRun links the Library pictures its rows' inputs use (src/lib/wardrobeUses.ts → wardrobe_uses)
  {
    const { storageBase } = await import("@/lib/brand");
    const PIC = `${storageBase()}/uploads/${UID}/1-ref.jpg`;
    const ITEM = "a0000000-0000-4000-8000-00000000000a";
    const db3 = new FakeDb();
    db3.tables.wardrobe_items = [{ id: ITEM, user_id: UID, url: PIC }, { id: "a0000000-0000-4000-8000-0000000000ff", user_id: OTHER, url: PIC }];
    await S.createRun(asAdmin(db3), { id: RUN, userId: UID, workflow: { id: null, slug: "builtin:video", name: def.name, version: 1, definition: def },
      inputs: { character: { refs: [{ url: PIC }] } }, items: [{ text: "one" }, { text: "two" }], params: {}, estimate: est, now });
    const after = db3.calls.slice(1).map((c) => ({ t: c.table, op: c.op, cols: c.cols, f: c.filters }));
    check("C4 LB2 createRun: after the ONE insert, the account's Library pictures read by url (id, url), then the uses upserted", eq(after, [
      { t: "wardrobe_items", op: "select", cols: "id, url", f: [`user_id=${UID}`, `url in ${PIC}`] },
      { t: "wardrobe_uses", op: "upsert", cols: null, f: [] },
    ]), after);
    check("C4 LB2 … one use per run that holds the picture (the parent + both children), the account's id; nothing for the other account's row",
      eq(db3.tables.wardrobe_uses, [RUN, ids.childRunId(RUN, 0), ids.childRunId(RUN, 1)].map((r) => ({ item_id: ITEM, run_id: r, user_id: UID }))), db3.tables.wardrobe_uses);
    const db4 = new FakeDb();
    db4.tables.wardrobe_items = [{ id: ITEM, user_id: UID, url: PIC }];
    const real = console.warn;
    const warned: string[] = [];
    console.warn = (...a: unknown[]) => void warned.push(a.map(String).join(" "));
    const missingUses = { ...db4, from: (t: string) => (t === "wardrobe_uses" ? { upsert: async () => ({ data: null, error: { code: "PGRST205", message: "Could not find the table 'public.wardrobe_uses'" } }) } : db4.from(t)) } as unknown as FakeDb;
    const made = await S.createRun(asAdmin(missingUses), { id: RUN, userId: UID, workflow: { id: null, slug: null, name: "x", version: 1, definition: def }, inputs: { photo: PIC }, params: {}, estimate: est });
    console.warn = real;
    check("C4 LB2 … the uses table missing → the run is made and answered all the same (a warning at most, never a throw)", made.id === RUN && db4.tables.workflow_runs.length === 1 && warned.length <= 1, warned);
  }

  const tooMany = await throwsStore(() => S.createRun(asAdmin(new FakeDb()), { userId: UID, workflow: { id: null, slug: null, name: "x", version: 1, definition: def }, inputs: {},
    items: Array.from({ length: 101 }, () => ({})), params: {}, estimate: est }), 400, /at most 100 items/);
  check("C4 101 items → 400 (WORKFLOW_WORDS.tooManyItems), nothing written", tooMany.ok, tooMany.got);
  const badStop = await throwsStore(() => S.createRun(asAdmin(new FakeDb()), { userId: UID, workflow: { id: null, slug: null, name: "x", version: 1, definition: def }, inputs: {},
    stopAfter: "zz", params: {}, estimate: est }), 400, /stop_after: no step "zz" — the steps: a, b, c, d/);
  check("C4 stop_after naming no step → 400", badStop.ok, badStop.got);
  const dupe = await throwsStore(() => S.createRun(asAdmin(db), { id: RUN, userId: UID, workflow: { id: null, slug: null, name: "x", version: 1, definition: def }, inputs: {},
    params: {}, estimate: est }), 409);
  check("C4 the same id again → 409 (a double start loses at the primary key)", dupe.ok && db.tables.workflow_runs.length === 1, dupe.got);
  const missing = new FakeDb();
  missing.failNext = { table: "workflow_runs", error: { code: "42P01", message: "relation \"public.workflow_runs\" does not exist" } };
  const mig = await throwsStore(() => S.createRun(asAdmin(missing), { userId: UID, workflow: { id: null, slug: null, name: "x", version: 1, definition: def }, inputs: {}, params: {}, estimate: est }), 500);
  check("C4 the tables missing → the migration's name", mig.ok && (mig.got as Obj).message === S.WORKFLOWS_MIGRATION, mig.got);

  // reads
  check("C4 getRun: own → the row; another user's → null; any owner (null) → the row; not a UUID → null",
    deq(await S.getRun(asAdmin(db2), UID, RUN), parent) && (await S.getRun(asAdmin(db2), OTHER, RUN)) === null && (await S.getRun(asAdmin(db2), null, RUN))?.id === RUN &&
      (await S.getRun(asAdmin(db2), UID, "nope")) === null);
  const list = await S.listRuns(asAdmin(db2), UID, { parentsOnly: true });
  const lastSelect = db2.calls.filter((c) => c.table === "workflow_runs" && c.op === "select").at(-1)!;
  check("C4 listRuns(parentsOnly): the parent only, as a summary (name from the definition, itemCount; no definition / inputs / items)",
    list.length === 1 && list[0].id === RUN && list[0].name === "Golden" && list[0].itemCount === 3 && !("definition" in list[0]) && !("inputs" in list[0]) && !("items" in list[0]) &&
      lastSelect.filters.includes("parent_run_id is null") && /name:definition->>name/.test(lastSelect.cols ?? ""), list);
  check("C4 listRuns: all four newest first; status / limit filters",
    (await S.listRuns(asAdmin(db2), UID)).length === 4 && (await S.listRuns(asAdmin(db2), UID, { status: ["done", "failed"] })).length === 0 &&
      (await S.listRuns(asAdmin(db2), UID, { status: "queued", limit: 2 })).length === 2 && (await S.listRuns(asAdmin(db2), OTHER)).length === 0);
  const children = await S.listChildren(asAdmin(db2), RUN);
  check("C4 listChildren: item order, narrow (no definition)", eq(children.map((c) => c.item_index), [0, 1, 2]) && !("definition" in children[0]) && children[0].id === ids.childRunId(RUN, 0));

  // steps + runView
  const stepRow = (key: string, status: WorkflowStepRow["status"], map_index: number | null, extra: Partial<WorkflowStepRow> = {}): WorkflowStepRow => ({
    id: ids.stepId(RUN, key, map_index), run_id: RUN, user_id: UID, key, kind: "fake.instant", map_index, status, attempt: status === "pending" ? 0 : 1, inputs: null, outputs: null,
    generation_id: null, generation_ids: null, usd: 0, via_token: null, error: null, claimed_until: null, claimed_by: null, started_at: null, finished_at: null,
    created_at: iso(clock), updated_at: iso(clock), ...extra,
  });
  db.tables.workflow_steps.push(
    stepRow("d", "running", null), stepRow("d", "done", 1, { outputs: { text: "1" } }), stepRow("d", "done", 0, { outputs: { text: "0" } }),
    stepRow("a", "done", null, { outputs: { text: "hi" }, usd: "0.012" as unknown as number }), stepRow("b", "skipped", null), stepRow("c", "done", null, { kind: "fake.list" }),
  );
  const steps = await S.getSteps(asAdmin(db), RUN);
  check("C4 getSteps: every row of the run (map children too), usd as a number", steps.length === 6 && steps.find((s) => s.key === "a")!.usd === 0.012);
  const view = S.runView(run, steps);
  check("C4 runView: the definition's order, a map parent then its children by index",
    eq(view.steps.map((s) => `${s.key}${s.mapIndex === null ? "" : `#${s.mapIndex}`}`), ["a", "b", "c", "d", "d#0", "d#1"]), view.steps.map((s) => [s.key, s.mapIndex]));
  check("C4 runView: counts from the rows (top-level only)", eq(view.counts, { steps: 4, done: 2, running: 1, failed: 0, skipped: 1, pending: 0 }), view.counts);
  check("C4 runView: workflow, note, cost, the title falls back to the key",
    eq(view.workflow, { id: null, slug: "builtin:video", name: "Golden", version: 1 }) && view.note === "why" && view.cost.estimatedUsd === est.usd && view.steps[0].title === "a" && view.children === undefined);
  const fresh = S.runView(run, []);
  check("C4 runView before the first advance: every step pending, the row's counts", fresh.steps.length === 4 && fresh.steps.every((s) => s.status === "pending" && s.attempt === 0) && eq(fresh.counts, run.counts));
  const pview = S.runView(parent, [], [...children].reverse());
  check("C4 runView of a batch parent: its children in item order", eq(pview.children?.map((c) => c.itemIndex), [0, 1, 2]) && pview.children?.[0].status === "queued" && pview.counts.items === 3);
}
// store: workflows
{
  const db = new FakeDb();
  const def = clone(TRENDING) as Any;
  delete def.slug;
  const w1 = await S.saveWorkflow(asAdmin(db), { userId: UID, definition: def, createdBy: "agent", now });
  check("C5 saveWorkflow (new): the slug from the name, version 1, the definition carries both",
    w1.slug === "trending-wan-1080p" && w1.version === 1 && w1.definition.slug === "trending-wan-1080p" && w1.definition.version === 1 && w1.created_by === "agent" && w1.archived_at === null, w1);
  check("C5 … the definition as written (its workflow step not expanded)", w1.definition.steps[2].kind === "workflow");
  const w2 = await S.saveWorkflow(asAdmin(db), { userId: UID, definition: def, createdBy: "user", now });
  check("C5 a derived slug taken → \"-2\"", w2.slug === "trending-wan-1080p-2" && w2.id !== w1.id);
  const explicit = await throwsStore(() => S.saveWorkflow(asAdmin(db), { userId: UID, definition: { ...def, slug: "trending-wan-1080p" }, createdBy: "user" }), 409, /slug "trending-wan-1080p"/);
  check("C5 an explicit slug taken → 409", explicit.ok, explicit.got);
  const otherUser = await S.saveWorkflow(asAdmin(db), { userId: OTHER, definition: { ...def, slug: "trending-wan-1080p" }, createdBy: "user", now });
  check("C5 slugs are unique per user (another user may use it)", otherUser.slug === "trending-wan-1080p");
  const up = await S.saveWorkflow(asAdmin(db), { userId: UID, id: w1.id, definition: { ...def, name: "Trending v2" }, createdBy: "agent", now });
  check("C5 update: version + 1, the name, the slug kept, updated_at moved", up.id === w1.id && up.version === 2 && up.name === "Trending v2" && up.slug === w1.slug && up.definition.version === 2 && up.updated_at > w1.updated_at, up);
  const upCall = db.calls.filter((c) => c.op === "update").at(-1)!;
  check("C5 … guarded on the version read (two saves racing: one wins)", upCall.filters.includes("version=1") && upCall.filters.includes(`user_id=${UID}`));
  const renamed = await throwsStore(() => S.saveWorkflow(asAdmin(db), { userId: UID, id: w1.id, definition: { ...def, slug: "trending-wan-1080p-2" }, createdBy: "user" }), 409);
  check("C5 update to a slug another live workflow has → 409", renamed.ok, renamed.got);
  const notMine = await throwsStore(() => S.saveWorkflow(asAdmin(db), { userId: OTHER, id: w1.id, definition: def, createdBy: "user" }), 404, /No workflow/);
  check("C5 update of another user's workflow → 404", notMine.ok, notMine.got);
  const invalid = await throwsStore(() => S.saveWorkflow(asAdmin(db), { userId: UID, definition: { name: "x" }, createdBy: "user" }), 400, /not valid/);
  check("C5 a definition that is not one → 400, nothing written", invalid.ok && db.tables.workflows.length === 3, invalid.got);
  check("C5 slugify", S.slugify("Trending → Wan → 1080p") === "trending-wan-1080p" && S.slugify("Zoë's Café!!") === "zoe-s-cafe" && S.slugify("→ →") === "workflow" &&
    S.slugify("x".repeat(90)).length === 60);

  check("C5 getWorkflow by id / by slug / another user's → null",
    (await S.getWorkflow(asAdmin(db), UID, w1.id))?.version === 2 && (await S.getWorkflow(asAdmin(db), UID, "trending-wan-1080p-2"))?.id === w2.id &&
      (await S.getWorkflow(asAdmin(db), OTHER, w1.id)) === null && (await S.getWorkflow(asAdmin(db), UID, "Not A Slug!")) === null);
  check("C5 listWorkflows: the live ones, last edited first", eq((await S.listWorkflows(asAdmin(db), UID)).map((w) => w.id), [w1.id, w2.id]));
  check("C5 archiveWorkflow: true once, then false", (await S.archiveWorkflow(asAdmin(db), UID, w2.id, now)) === true && (await S.archiveWorkflow(asAdmin(db), UID, w2.id, now)) === false);
  check("C5 … gone from the list and the slug lookup; by id with includeArchived",
    (await S.listWorkflows(asAdmin(db), UID)).length === 1 && (await S.getWorkflow(asAdmin(db), UID, "trending-wan-1080p-2")) === null &&
      (await S.getWorkflow(asAdmin(db), UID, w2.id, { includeArchived: true }))?.archived_at !== null);
  const again = await S.saveWorkflow(asAdmin(db), { userId: UID, definition: def, createdBy: "user", now });
  check("C5 … its slug is free again", again.slug === "trending-wan-1080p-2");

  const bv = await S.resolveWorkflowRef(asAdmin(db), UID, "builtin:video", builtins);
  check("C5 resolveWorkflowRef(builtin:video) → id null, slug builtin:video, the built-in",
    !!bv && bv.id === null && bv.slug === "builtin:video" && bv.name === VIDEO.name && bv.version === 1 && bv.definition === VIDEO);
  check("C5 resolveWorkflowRef: an unknown built-in / a bare built-in slug / nothing → null",
    (await S.resolveWorkflowRef(asAdmin(db), UID, "builtin:nope", builtins)) === null && (await S.resolveWorkflowRef(asAdmin(db), UID, "video", builtins)) === null &&
      (await S.resolveWorkflowRef(asAdmin(db), UID, "", builtins)) === null);
  const saved = await S.resolveWorkflowRef(asAdmin(db), UID, w1.slug, builtins);
  check("C5 resolveWorkflowRef(a saved slug) → its id, slug, version", !!saved && saved.id === w1.id && saved.slug === w1.slug && saved.version === 2);
  const resolveFor = await S.loadWorkflowResolver(asAdmin(db), UID, w1.definition, builtins);
  check("C5 loadWorkflowResolver: the sub-workflows loaded once, a sync resolver", resolveFor("builtin:video") === VIDEO && resolveFor("nope") === null);
  const viaStore = validateDefinition(w1.definition, MOCK, { resolveWorkflow: resolveFor });
  check("C5 … what validateDefinition takes (the saved Trending validates through it)", viaStore.ok, errorsOf(viaStore));
  const nest: Any = { name: "nest", version: 1, inputs: [], outputs: [], steps: [{ key: "n", kind: "workflow", with: { workflow: w1.slug, characters: [], angle: "x", trend: {} } }] };
  const reads = db.calls.length;
  const nestRes = await S.loadWorkflowResolver(asAdmin(db), UID, nest, builtins);
  check("C5 … two levels: the saved workflow and the built-in it uses", nestRes(w1.slug)?.name === "Trending v2" && nestRes("builtin:video") === VIDEO && db.calls.length - reads === 1);
  check("C5 every write set updated_at", writesStamped(db));
}
// store: the system library (SL, 2026-10-07 — Daniel: "Built-ins are templates … a system library of workflows; a user
// can delete them; you can save your own"): a hidden system workflow = a MARKER row; copy-on-edit = saveWorkflow({ copyOf })
{
  const db = new FakeDb();
  const A = asAdmin(db);
  const markers = (uid = UID) => db.tables.workflows.filter((r) => r.user_id === uid && r.created_by === "system" && r.archived_at !== null);
  check("C7 hiddenSystemSlugs: none at first", eq(await S.hiddenSystemSlugs(A, UID), []));
  // the user's own live workflow that carries the system slug "video" (a copy, or one of theirs named so)
  const own = await S.saveWorkflow(A, { userId: UID, definition: { ...clone(VIDEO), name: "My video" }, createdBy: "user", now });
  check("C7 (a live workflow of the user's with the slug \"video\")", own.slug === "video" && own.archived_at === null);
  const inserts0 = db.calls.filter((c) => c.op === "insert").length;
  const h1 = await S.hideSystemWorkflow(A, UID, "video", VIDEO, now);
  const m = markers();
  check("C7 hideSystemWorkflow → { hidden: true }", eq(h1, { hidden: true }), h1);
  check("C7 … the marker row: the user's, the system slug, the name + version, created_by system, archived at once",
    m.length === 1 && m[0].slug === "video" && m[0].name === VIDEO.name && m[0].version === VIDEO.version && m[0].created_by === "system" &&
      typeof m[0].archived_at === "string" && m[0].archived_at === m[0].created_at && m[0].updated_at === m[0].created_at, m);
  check("C7 … the definition = the system definition at hide time (a snapshot)", deq(m[0].definition, VIDEO) && m[0].definition !== VIDEO);
  check("C7 … beside the user's live \"video\" (the unique index is partial — live rows only)", db.tables.workflows.filter((r) => r.slug === "video").length === 2);
  check("C7 hiddenSystemSlugs → [video], a narrow read (slug; user, created_by system, archived)",
    eq(await S.hiddenSystemSlugs(A, UID), ["video"]) && (() => {
      const c = db.calls.filter((x) => x.op === "select" && x.cols === "slug").at(-1);
      return !!c && eq(c.filters, [`user_id=${UID}`, "created_by=system", "archived_at not is null"]);
    })());
  const h2 = await S.hideSystemWorkflow(A, UID, "video", VIDEO, now);
  const h3 = await S.hideSystemWorkflow(A, UID, "builtin:video", VIDEO, now);
  check("C7 hide twice (and as builtin:video) → the same answer, still ONE marker, one insert in all",
    eq(h2, { hidden: true }) && eq(h3, { hidden: true }) && markers().length === 1 && db.calls.filter((c) => c.op === "insert").length === inserts0 + 1);
  const unknown = await throwsStore(() => S.hideSystemWorkflow(A, UID, "nope", VIDEO, now), 404);
  check("C7 hide an unknown slug → 404 noSuchWorkflow(\"builtin:nope\"), nothing written",
    unknown.ok && (unknown.got as Obj).message === T.WORKFLOW_WORDS.noSuchWorkflow("builtin:nope") && markers().length === 1, unknown.got);
  check("C7 per user: another account has hidden nothing", eq(await S.hiddenSystemSlugs(A, OTHER), []));

  // a marker is never one of the user's workflows
  const mid = m[0].id as string;
  check("C7 getWorkflow(\"video\") → the user's live one, never the marker", (await S.getWorkflow(A, UID, "video"))?.id === own.id);
  check("C7 getWorkflow(the marker's id) → null — with includeArchived too",
    (await S.getWorkflow(A, UID, mid)) === null && (await S.getWorkflow(A, UID, mid, { includeArchived: true })) === null);
  check("C7 listWorkflows never lists a marker", eq((await S.listWorkflows(A, UID)).map((w) => w.id), [own.id]));
  check("C7 archiveWorkflow(the marker's id) → false (it is not live), the marker kept", (await S.archiveWorkflow(A, UID, mid, now)) === false && markers().length === 1);
  const upd = await throwsStore(() => S.saveWorkflow(A, { userId: UID, id: mid, definition: VIDEO, createdBy: "user" }), 404);
  check("C7 saveWorkflow(id = the marker's) → 404 (not a live workflow)", upd.ok, upd.got);
  const bv = await S.resolveWorkflowRef(A, UID, "builtin:video", { video: VIDEO });
  check("C7 resolveWorkflowRef(builtin:video) unchanged while hidden (a run / a preset still reaches it)", bv?.id === null && bv?.definition === VIDEO);
  await S.archiveWorkflow(A, UID, (await S.saveWorkflow(A, { userId: UID, definition: { ...clone(VIDEO), slug: "image", name: "Mine" }, createdBy: "user", now })).id, now);
  db.tables.workflows.push({ ...clone(m[0]), id: "44444444-4444-4444-8444-444444444444", slug: "legacy" });
  await S.hideSystemWorkflow(A, UID, "upscale", { ...VIDEO, name: "Upscale" }, now);
  check("C7 hiddenSystemSlugs: the library's order; an archived workflow of the user's and a marker of no system slug do not count",
    eq(await S.hiddenSystemSlugs(A, UID), ["video", "upscale"]));

  const r1 = await S.restoreSystemWorkflow(A, UID, "video");
  check("C7 restoreSystemWorkflow → { restored: true }, the marker deleted (the user's own \"video\" kept)",
    eq(r1, { restored: true }) && !markers().some((x) => x.slug === "video") && (await S.getWorkflow(A, UID, "video"))?.id === own.id && eq(await S.hiddenSystemSlugs(A, UID), ["upscale"]));
  check("C7 … a delete with the marker's filters", (() => {
    const c = db.calls.filter((x) => x.op === "delete").at(-1);
    return !!c && eq(c.filters, [`user_id=${UID}`, "created_by=system", "slug=video", "archived_at not is null"]);
  })());
  check("C7 restore again → false; restore a never-hidden one → false",
    eq(await S.restoreSystemWorkflow(A, UID, "video"), { restored: false }) && eq(await S.restoreSystemWorkflow(A, UID, "builtin:carousel"), { restored: false }));
  const rNope = await throwsStore(() => S.restoreSystemWorkflow(A, UID, "builtin:nope"), 404, /No workflow "builtin:nope"/);
  check("C7 restore an unknown slug → 404", rNope.ok, rNope.got);
  check("C7 another user's restore touches nothing of this one's", eq(await S.restoreSystemWorkflow(A, OTHER, "upscale"), { restored: false }) && eq(await S.hiddenSystemSlugs(A, UID), ["upscale"]));
  check("C7 every write set updated_at", writesStamped(db));
}
// store: copy-on-edit (SL) — saveWorkflow({ copyOf: "builtin:<slug>" })
{
  const db = new FakeDb();
  const A = asAdmin(db);
  await S.hideSystemWorkflow(A, UID, "video", VIDEO, now);
  const edited: Any = { ...clone(VIDEO), steps: VIDEO.steps.map((x) => (x.key === "video" ? { ...clone(x), title: "Wan 3.0 · mine" } : clone(x))) };
  const c1 = await S.saveWorkflow(A, { userId: UID, definition: edited, createdBy: "user", copyOf: "builtin:video", now });
  check("C8 a copy: an INSERT of the user's, the system slug (a hidden one's marker does not take it), version 1, the name as given",
    c1.slug === "video" && c1.version === 1 && c1.name === VIDEO.name && c1.user_id === UID && c1.created_by === "user" && c1.archived_at === null &&
      c1.definition.slug === "video" && c1.definition.version === 1 && c1.definition.steps[5].title === "Wan 3.0 · mine" && db.calls.every((c) => c.op !== "update"), c1);
  const c2 = await S.saveWorkflow(A, { userId: UID, definition: VIDEO, createdBy: "agent", copyOf: "builtin:video", now });
  check("C8 a second copy → \"video-2\"; created_by follows the input (agent)", c2.slug === "video-2" && c2.id !== c1.id && c2.created_by === "agent" && c2.version === 1, c2);
  const c3 = await S.saveWorkflow(A, { userId: UID, definition: { ...clone(VIDEO), slug: "my-own" }, createdBy: "user", copyOf: "builtin:video", now });
  check("C8 the definition's own slug is ignored for a copy → \"video-3\"", c3.slug === "video-3" && c3.definition.slug === "video-3", c3.slug);
  const other = await S.saveWorkflow(A, { userId: OTHER, definition: VIDEO, createdBy: "user", copyOf: "builtin:video", now });
  check("C8 another account's copy → its own \"video\"", other.slug === "video" && other.user_id === OTHER);
  const n = db.tables.workflows.length;
  const refusals = await Promise.all([
    throwsStore(() => S.saveWorkflow(A, { userId: UID, id: c1.id, definition: VIDEO, createdBy: "user", copyOf: "builtin:video" }), 400, /copyOf without an id/),
    throwsStore(() => S.saveWorkflow(A, { userId: UID, definition: VIDEO, createdBy: "user", copyOf: "builtin:nope" }), 404, /No workflow "builtin:nope"/),
    throwsStore(() => S.saveWorkflow(A, { userId: UID, definition: VIDEO, createdBy: "user", copyOf: "video" }), 404),
    throwsStore(() => S.saveWorkflow(A, { userId: UID, definition: { name: "x" }, createdBy: "user", copyOf: "builtin:video" }), 400, /not valid/),
    throwsStore(() => S.saveWorkflow(A, { userId: UID, definition: VIDEO, createdBy: "system", copyOf: "builtin:video" }), 400),
    throwsStore(() => S.saveWorkflow(A, { userId: UID, definition: { ...clone(VIDEO), slug: "sys" }, createdBy: "system" }), 400),
  ]);
  check("C8 refusals: copyOf + id 400 · an unknown / a bare system ref 404 · not a definition 400 · created_by system (the marker's word) 400 — nothing written",
    refusals.every((r) => r.ok) && db.tables.workflows.length === n, refusals.map((r) => r.got));
  check("C8 the copies are the user's workflows (listed, by slug); the marker is not",
    eq((await S.listWorkflows(A, UID)).map((w) => w.slug).sort(), ["video", "video-2", "video-3"]) && (await S.getWorkflow(A, UID, "video"))?.id === c1.id);
  // a save racing the copy for its slug (the insert answers 23505 once) → read again, take the next free one
  const racer = { ...db, from: (t: string) => db.from(t) } as FakeDb;
  let raced = false;
  const fromOrig = db.from.bind(db);
  racer.from = (t: string) => {
    const q = fromOrig(t);
    const insert = q.insert.bind(q);
    q.insert = (row: Row | Row[]) => {
      if (!raced && t === "workflows") {
        raced = true;
        // another tab's copy lands first with the slug this one read as free
        db.tables.workflows.push({ ...clone(c1), id: "66666666-6666-4666-8666-666666666666", slug: "video-4", created_at: iso(clock), updated_at: iso(clock) });
      }
      return insert(row);
    };
    return q;
  };
  const c5 = await S.saveWorkflow(racer as unknown as SupabaseClient, { userId: UID, definition: VIDEO, createdBy: "user", copyOf: "builtin:video", now });
  check("C8 a copy racing another save for its slug → read again, the next free one (\"video-5\")", raced && c5.slug === "video-5", c5.slug);
  check("C8 every write set updated_at", writesStamped(db));
}
// store: presets
{
  const db = new FakeDb();
  const p1 = await S.savePreset(asAdmin(db), { userId: UID, workflowSlug: "builtin:video", name: "  Elena gym  ", values: { resolution: "480p" }, characterId: CHAR, now });
  check("C6 savePreset (a built-in): workflow_slug set, workflow_id null, the name trimmed",
    p1.workflow_slug === "builtin:video" && p1.workflow_id === null && p1.name === "Elena gym" && p1.character_id === CHAR && eq(p1.values, { resolution: "480p" }), p1);
  const W = "33333333-3333-4333-8333-333333333333";
  const p2 = await S.savePreset(asAdmin(db), { userId: UID, workflowId: W, workflowSlug: "ignored", name: "Mine", values: {}, now });
  check("C6 savePreset (a saved workflow): workflow_id set, the slug null (the table's one-of-two)", p2.workflow_id === W && p2.workflow_slug === null && p2.character_id === null);
  const upd = await S.savePreset(asAdmin(db), { userId: UID, id: p1.id, workflowSlug: "builtin:video", name: "Elena gym 2", values: { resolution: "720p" }, now });
  check("C6 update: the same id, the new values, updated_at moved", upd.id === p1.id && upd.name === "Elena gym 2" && eq(upd.values, { resolution: "720p" }) && upd.updated_at > p1.updated_at);
  const refusals = await Promise.all([
    throwsStore(() => S.savePreset(asAdmin(db), { userId: UID, workflowSlug: "builtin:video", name: " ", values: {} }), 400),
    throwsStore(() => S.savePreset(asAdmin(db), { userId: UID, workflowSlug: "video", name: "x", values: {} }), 404),
    throwsStore(() => S.savePreset(asAdmin(db), { userId: UID, workflowSlug: "builtin:video", name: "x", values: [] as unknown as Obj }), 400),
    throwsStore(() => S.savePreset(asAdmin(db), { userId: OTHER, id: p1.id, workflowSlug: "builtin:video", name: "x", values: {} }), 404),
  ]);
  check("C6 refusals: an empty name 400 · a slug that is not builtin:<slug> 404 · values not an object 400 · another user's preset 404", refusals.every((r) => r.ok), refusals.map((r) => r.got));
  check("C6 getPreset own / another user's", (await S.getPreset(asAdmin(db), UID, p1.id))?.name === "Elena gym 2" && (await S.getPreset(asAdmin(db), OTHER, p1.id)) === null);
  check("C6 listPresets: newest edit first; narrowed to a workflow",
    eq((await S.listPresets(asAdmin(db), UID)).map((p) => p.id), [p1.id, p2.id]) && eq((await S.listPresets(asAdmin(db), UID, { workflowId: W })).map((p) => p.id), [p2.id]) &&
      eq((await S.listPresets(asAdmin(db), UID, { workflowSlug: "builtin:video" })).map((p) => p.id), [p1.id]));
  check("C6 deletePreset: another user's → false; own → true, then gone",
    (await S.deletePreset(asAdmin(db), OTHER, p1.id)) === false && (await S.deletePreset(asAdmin(db), UID, p1.id)) === true && (await S.getPreset(asAdmin(db), UID, p1.id)) === null);
  check("C6 every write set updated_at", writesStamped(db));
  const narrow = db.calls.filter((c) => c.op === "select").every((c) => c.cols !== "*" && c.cols !== null);
  check("C6 every read names its columns (no select *)", narrow);
}

// ── §D … (slice EC appends below) ────────────────────────────────────────────────────────────────────────────────
// EC: the runner (§D), double calls (§E), batches / cancel / stop_after (§F), the settle hook + the tick (§G) go between
// this marker and the summary; the helpers above (check, the fake registries, FakeDb, asAdmin, now, the fixtures) are
// yours to use.

// ── the summary (keep last) ───────────────────────────────────────────────────────────────────────────────────────
console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  console.log("\nFAILED:");
  for (const x of fails) console.log(`  ${x}`);
  process.exit(1);
}

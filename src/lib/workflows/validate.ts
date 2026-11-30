// Workflows — is this definition runnable? (docs/WORKFLOWS.md §4 EB, 2026-10-07 — Daniel: "agents through the MCP can
// access them and build them"). The agent writes definitions; this is what answers it, with every problem at once and
// a path to each ("steps[2].with.clip"). SERVER: the sample check reuses the models layer's validateInputs, which
// brings upscaleStart's own-storage rule with it (the UI validates through the routes / the MCP, never in the page).
//
// validateDefinition(def, registry, { sampleInputs?, resolveWorkflow?, userId?, ownerIds? }), in order:
//    1. the zod shape (types.ts WorkflowDefinitionSchema; strict) — a broken shape stops here;
//    2. unique keys within inputs, within steps, within outputs (an output may share a step's key: they live in
//       different namespaces — $steps.video vs the run's outputs.video); the inputs' own sense (a select has options,
//       a default fits its type / options / range, min ≤ max);
//    3. `workflow` steps inlined (expand.ts; a problem there stops here), then every `kind` in the registry;
//    4. `with` keys ⊆ the node's fields (a field named "*" — ANY_FIELD — takes any other key: the llm's {{key}}
//       template values, a model's own fields) and every REQUIRED field present (no default, not forced; a reference
//       counts as present, a literal null does not);
//    5. every string starting with "$" is a reference whose target exists: $inputs.x an input · $steps.k.outputs.y a
//       step k ≠ this one whose node declares y (or "*") · $item only inside a step with `map` (not in its map / when)
//       · $run.id; `{ "$literal": … }` is never read as one;
//    6. `map` reads a list: a list / json input, or an images / videos / files / json / any output (or a path into one);
//       a map step's `expect` (the estimate's item count) reads a list, a number or a `plan` input — and needs `map`;
//    7. `when` is true / false or a reference (the shape; its target checked in 5);
//    8. Kahn's order — a loop is named ("a → b → a");
//    9. the types: a field given exactly one reference is checked against what it reads (an input's type, a node's
//       output type, a map's item) — video → an upload that takes video, image → image, a list of images → uploads,
//       a character / outfit / background id → text / select / json, json and `any` → everything (the table is
//       `takes` below); a LIST written in a file-list field (slice AD) is checked entry by entry — each single
//       reference (or the url of an { url, type } item) a file the slot takes ("$steps.who.outputs.image1" into an
//       image list; a video there is an error);
//   10. bounds: timeoutS ≤ the node's maxTimeoutS, `retry` only on a retryable node, `concurrency` only with `map`;
//   11. the outputs' `from` (as 5, no $item);
//   12. sampleInputs (only when 1–11 passed): unknown keys and missing required inputs (`sampleInputs.x`), then per
//       step its fields that resolve from the inputs alone through validateInputs (the node's fields as the model's;
//       file fields only with a userId — they must be the user's own storage) — a step whose `when` reads false is
//       not checked.
//   13. the PICTURE PRE-FLIGHT (Hairline E3, 2026-10-12 — docs/HAIRLINE_2026-10.md §5.5 (10); resolveShapes + a userId +
//       sampleInputs, only when 1–12 passed): every picture a PAID step would be sent (its image upload fields, resolved
//       from the inputs / literals as in 12) is read from our storage (src/lib/picturePreflight.ts: the header, ≤ 2 MB)
//       — a format other than JPEG / PNG / WebP or a side under 240 px is an error ON THAT STEP's field, so it is
//       answered before any LLM step runs or anything is paid. A picture that could not be read is a note.
// The answer's `definition` is the EXPANDED one (what a run snapshots); `order` is Kahn's.
//
// ADAPTIVE SHAPES (slice AD, 2026-10-08 — Daniel: "the node should be adaptable, so it can't even accept images if the
// model can't take images"): with `resolveShapes: true` (the MCP and the routes pass it; the answer is then a Promise)
// a step whose node declares `shape` (llm · model · gpu — types.ts NodeShape) and whose selector fields (`shapeBy`) are
// literals is checked against its EXACT ports instead of the kind's base: rule 4 (unknown keys get the shape's own
// words — "Claude Sonnet 5.5 does not take `audio` …", "`<model>` has no field `foo` …" — and the shape's required
// fields), rules 5 / 6 / 9 (the shape's outputs and field kinds), rule 12 (the shape's fields through validateInputs);
// the shape's `problems` (an unknown model / worker, a script that does not compile) are errors at the selector. A selector written as a
// reference → the base (open), said in `notes`; so is a model whose schema cannot be read right now. Without
// `resolveShapes` everything is static and synchronous, as before (the built-ins' load-time check, the goldens).

import type { CatalogModel, FieldSpec } from "@/lib/models/types";
import { validateInputs } from "@/lib/models/validate";
import {
  RESERVED_SLUGS, WorkflowDefinitionSchema, isLiteralWrapper, isRef, looksLikeRef, parseRef,
  type InputSpec, type InputType, type NodeDef, type NodeInput, type NodeOutput, type NodeRegistry, type NodeShape, type OutputType,
  type StepSpec, type ValidationError, type ValidationResult, type WorkflowDefinition,
} from "./types";
import { WORKFLOW_KIND, expandWorkflows, type WorkflowResolver } from "./expand";
import { topoOrder } from "./graph";
import { refsIn, resolveValue, whenValue, withDefaults, type ResolveScope } from "./resolve";
import { pictureProblem, probePicture, type PictureFacts } from "@/lib/picturePreflight";

/** a node field with this name takes every `with` key the node does not declare (its kind / accept apply to them) */
export const ANY_FIELD = "*";
/** the run id the sample check resolves `$run.id` to */
const SAMPLE_RUN_ID = "00000000-0000-4000-8000-000000000000";

export type ValidateOptions = {
  /** values for the workflow's inputs: checked against the inputs and, through the steps, the nodes' fields */
  sampleInputs?: Record<string, unknown>;
  /** sub-workflows (`kind: "workflow"`): a ref → its definition (store.ts loadWorkflowResolver builds one) */
  resolveWorkflow?: WorkflowResolver | null;
  /** the caller: file values in sampleInputs are checked as this user's own storage (left out without it) */
  userId?: string;
  /** OF1 (2026-11-05): with userId — the account's owner-id set the sample file values are checked against
   *  (storageOwners.ts: a moved file keeps its former account's id in its key); absent = userId alone */
  ownerIds?: readonly string[];
  /** slice AD: true = an adaptive node's step is checked against its exact ports (NodeDef.shape — the model node reads
   *  the model's schema, so the answer is a Promise); absent / false = the kinds' static base, synchronous (as before) */
  resolveShapes?: boolean;
};
/** validateDefinition's answer: a Promise exactly when `resolveShapes: true` */
export type ValidateAnswer<O> = O extends { resolveShapes: true } ? Promise<ValidationResult> : ValidationResult;

/** a step's resolved shape (its fields by name), or why it has none (a note) */
type StepShape = { shape: NodeShape; fields: Map<string, NodeInput> } | { note: ValidationError };
type StepShapes = Map<string, StepShape>;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const quote = (xs: readonly (string | number)[]) => xs.map((x) => (typeof x === "string" ? `"${x}"` : String(x))).join(", ");

/** zod's path → "steps[2].with.clip" */
export function pathString(path: readonly (string | number | symbol)[]): string {
  let s = "";
  for (const p of path) {
    if (typeof p === "number") s += `[${p}]`;
    else s += s ? `.${String(p)}` : String(p);
  }
  return s;
}

// ── the type table (rule 9) ────────────────────────────────────────────────────────────────────────────────────
/** what a reference carries, as far as a field cares */
type Shape =
  | { t: "any" | "text" | "number" | "boolean" | "job" | "list" }
  | { t: "entity"; name: string }
  | { t: "select"; nums: boolean; strs: boolean }
  | { t: "media"; media: "image" | "video" | "audio" | "file" }
  | { t: "mediaList"; media: "image" | "video" | "audio" | "file" };

const MEDIA_INPUT: Partial<Record<InputType, "image" | "video" | "audio" | "file">> = { image: "image", video: "video", audio: "audio", file: "file" };
const ENTITY_INPUT: readonly InputType[] = ["character", "outfit", "background", "asset", "trending"];

function inputShape(type: InputType, item?: InputType, options?: readonly (string | number)[]): Shape {
  if (MEDIA_INPUT[type]) return { t: "media", media: MEDIA_INPUT[type]! };
  if (ENTITY_INPUT.includes(type)) return { t: "entity", name: type };
  switch (type) {
    case "text":
      return { t: "text" };
    case "number":
      return { t: "number" };
    case "boolean":
      return { t: "boolean" };
    case "select":
      return { t: "select", nums: (options ?? []).some((o) => typeof o === "number"), strs: (options ?? []).some((o) => typeof o === "string") };
    case "list":
      return item && MEDIA_INPUT[item] ? { t: "mediaList", media: MEDIA_INPUT[item]! } : { t: "list" };
    default:
      return { t: "any" }; // json
  }
}
function outputShape(type: OutputType): Shape {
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
      return { t: "any" }; // json · any
  }
}
/** a list's item, as a single value */
function itemShape(list: Shape): Shape {
  if (list.t === "mediaList") return { t: "media", media: list.media };
  return { t: "any" };
}
const accepts = (accept: FieldSpec["accept"], media: "image" | "video" | "audio" | "file") =>
  !accept || accept === "any" || media === "file" || accept === media;

/** whether a field takes what a reference carries (rule 9) */
function takes(f: NodeInput, s: Shape): boolean {
  if (s.t === "any" || f.kind === "json") return true;
  switch (f.kind) {
    case "upload":
      return s.t === "media" && accepts(f.accept, s.media);
    case "uploads":
      return (s.t === "mediaList" && accepts(f.accept, s.media)) || s.t === "list";
    case "text":
    case "textarea":
      return s.t === "text" || s.t === "media" || s.t === "entity" || (s.t === "select" && !s.nums);
    case "select":
      return s.t === "text" || s.t === "number" || s.t === "entity" || s.t === "select";
    case "integer":
    case "number":
    case "slider":
      return s.t === "number" || (s.t === "select" && s.nums && !s.strs);
    case "boolean":
      return s.t === "boolean";
    default:
      return true;
  }
}
function shapeWords(s: Shape): string {
  switch (s.t) {
    case "media":
      return s.media === "image" ? "an image" : s.media === "audio" ? "audio" : `a ${s.media}`;
    case "mediaList":
      return `a list of ${s.media}s`;
    case "entity":
      return `a ${s.name}`;
    case "select":
      return s.nums && !s.strs ? "a number (a select)" : "a choice (a select)";
    case "boolean":
      return "true / false";
    case "number":
      return "a number";
    case "job":
      return "a job";
    case "list":
      return "a list";
    default:
      return s.t;
  }
}
function fieldWords(f: NodeInput): string {
  switch (f.kind) {
    case "upload":
      return !f.accept || f.accept === "any" ? "a file" : f.accept === "image" ? "an image" : f.accept === "audio" ? "audio" : `a ${f.accept}`;
    case "uploads":
      return !f.accept || f.accept === "any" ? "a list of files" : `a list of ${f.accept}s`;
    case "text":
    case "textarea":
      return "text";
    case "integer":
    case "number":
    case "slider":
      return "a number";
    case "boolean":
      return "true / false";
    case "select":
      return "one of its options";
    default:
      return f.kind;
  }
}

// ── the inputs' own sense (rule 2) ───────────────────────────────────────────────────────────────────────────
function inputSpecErrors(spec: InputSpec, at: string): ValidationError[] {
  const out: ValidationError[] = [];
  if (spec.type === "select" && !(spec.options && spec.options.length)) out.push({ path: `${at}.options`, message: "a select needs its options" });
  if (spec.min !== undefined && spec.max !== undefined && spec.min > spec.max) out.push({ path: `${at}.min`, message: `min ${spec.min} is above max ${spec.max}` });
  if (spec.minItems !== undefined && spec.maxItems !== undefined && spec.minItems > spec.maxItems)
    out.push({ path: `${at}.minItems`, message: `minItems ${spec.minItems} is above maxItems ${spec.maxItems}` });
  const d = spec.default;
  if (d === undefined || d === null) return out;
  const bad = (why: string) => out.push({ path: `${at}.default`, message: why });
  switch (spec.type) {
    case "text":
      if (typeof d !== "string") bad("the default of a text input is text");
      else if (spec.maxLength !== undefined && d.length > spec.maxLength) bad(`the default is longer than maxLength ${spec.maxLength}`);
      break;
    case "number":
      if (typeof d !== "number" || !Number.isFinite(d)) bad("the default of a number input is a number");
      else if ((spec.min !== undefined && d < spec.min) || (spec.max !== undefined && d > spec.max)) bad(`the default ${d} is outside ${spec.min ?? "…"}–${spec.max ?? "…"}`);
      break;
    case "boolean":
      if (typeof d !== "boolean") bad("the default of a boolean input is true or false");
      break;
    case "select":
      if (spec.options && !spec.options.some((o) => o === d)) bad(`the default must be one of: ${quote(spec.options)}`);
      break;
    case "list":
      if (!Array.isArray(d)) bad("the default of a list input is a list");
      break;
  }
  return out;
}

// ── the validator ──────────────────────────────────────────────────────────────────────────────────────────────
export function validateDefinition<O extends ValidateOptions = ValidateOptions>(def: unknown, registry: NodeRegistry, opts?: O): ValidateAnswer<O> {
  const o: ValidateOptions = opts ?? {};
  const answer = o.resolveShapes === true ? validateShaped(def, registry, o) : check(def, registry, o, null);
  return answer as unknown as ValidateAnswer<O>;
}

/** resolveShapes: the expanded steps' shapes (in parallel — the model node's schema reads are cached), then the check */
async function validateShaped(def: unknown, registry: NodeRegistry, opts: ValidateOptions): Promise<ValidationResult> {
  const parsed = WorkflowDefinitionSchema.safeParse(def);
  if (!parsed.success) return check(def, registry, opts, null);
  const expanded = expandWorkflows(parsed.data, opts.resolveWorkflow ?? null);
  if (!expanded.ok) return check(def, registry, opts, null);
  const shapes: StepShapes = new Map();
  await Promise.all(
    expanded.definition.steps.map(async (s, k) => {
      const node = s.kind === WORKFLOW_KIND ? undefined : registry[s.kind];
      if (!node?.shape) return;
      const w = s.with ?? {};
      const at = expanded.origins[k];
      const byRef = (node.shapeBy ?? []).find((name) => looksLikeRef(w[name]));
      if (byRef !== undefined) {
        shapes.set(s.key, {
          note: {
            path: `${at}.with.${byRef}`,
            message: `"${byRef}" is a reference — this ${node.kind} step is checked against the node's base ports (any other field taken); its exact ports are known when the run reaches it.`,
          },
        });
        return;
      }
      try {
        // a selector written { "$literal": … } is that literal (the run unwraps it the same way)
        const given: Record<string, unknown> = { ...w };
        for (const name of node.shapeBy ?? []) if (isLiteralWrapper(given[name])) given[name] = (given[name] as { $literal: unknown }).$literal;
        const shape = await node.shape(given);
        shapes.set(s.key, { shape, fields: new Map(shape.inputs.map((f) => [f.name, f])) });
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        shapes.set(s.key, { note: { path: `${at}.with`, message: `This ${node.kind} step's ports could not be read (${why}) — checked against the node's base ports.` } });
      }
    }),
  );
  const res = check(def, registry, opts, shapes);
  if (!res.ok || opts.sampleInputs === undefined || !opts.userId || !isObj(opts.sampleInputs)) return res;
  // 13. the picture pre-flight
  const pre = await picturePreflight(res.definition, expanded.origins, registry, shapes, opts.sampleInputs);
  if (pre.errors.length) return { ok: false, errors: pre.errors, ...(res.notes || pre.notes.length ? { notes: [...(res.notes ?? []), ...pre.notes] } : {}) };
  return pre.notes.length ? { ...res, notes: [...(res.notes ?? []), ...pre.notes] } : res;
}

/** at most this many pictures are read per validation (a batch's sample is one item) */
const PREFLIGHT_MAX_PICTURES = 24;

/** rule 13: the pictures paid steps would be sent, read and judged (errors on the step's field; unreadable → a note). */
async function picturePreflight(
  d: WorkflowDefinition,
  origins: string[],
  registry: NodeRegistry,
  shapes: StepShapes,
  sample: Record<string, unknown>,
): Promise<{ errors: ValidationError[]; notes: ValidationError[] }> {
  const scope: ResolveScope = { inputs: withDefaults(d.inputs, sample), steps: {}, run: { id: SAMPLE_RUN_ID } };
  const asks: { path: string; url: string }[] = [];
  d.steps.forEach((s, k) => {
    const node = registry[s.kind];
    if (!node?.paid) return;
    if (s.when !== undefined && (typeof s.when === "boolean" || parseRef(s.when)?.root === "inputs") && !whenValue(s.when, scope)) return;
    const sh = shapes.get(s.key);
    const fields: NodeInput[] = sh && "fields" in sh ? [...sh.fields.values()] : node.inputs;
    const w = s.with ?? {};
    for (const f of fields) {
      if ((f.kind !== "upload" && f.kind !== "uploads") || f.accept !== "image" || !hasOwn(w, f.name)) continue;
      // only what resolves before the run (the inputs, literals): a step's output is not there yet
      if (refsIn(w[f.name]).some(({ ref }) => parseRef(ref)?.root !== "inputs")) continue;
      const v = resolveValue(w[f.name], scope);
      const urls = (Array.isArray(v) ? v : [v]).flatMap((x) =>
        typeof x === "string" ? [x] : isObj(x) && typeof x.url === "string" ? [x.url] : [],
      );
      for (const url of urls) asks.push({ path: `${origins[k]}.with.${f.name}`, url });
    }
  });
  const errors: ValidationError[] = [];
  const notes: ValidationError[] = [];
  const seen = new Map<string, Promise<PictureFacts | null>>();
  await Promise.all(
    asks.slice(0, PREFLIGHT_MAX_PICTURES).map(async ({ path, url }) => {
      if (!seen.has(url)) seen.set(url, probePicture(url));
      try {
        const facts = await seen.get(url)!;
        if (facts === null) return; // not on our storage: rule 12 already said so where it matters
        const no = pictureProblem(facts, "This picture");
        if (no) errors.push({ path, message: `${no} (${url.slice(url.lastIndexOf("/") + 1)})` });
      } catch (e) {
        notes.push({ path, message: `The picture ${url.slice(url.lastIndexOf("/") + 1)} could not be read (${e instanceof Error ? e.message : String(e)}), so its size and format were not checked.` });
      }
    }),
  );
  return { errors, notes };
}

function check(def: unknown, registry: NodeRegistry, opts: ValidateOptions, shapes: StepShapes | null): ValidationResult {
  // 1. the shape
  const parsed = WorkflowDefinitionSchema.safeParse(def);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => ({ path: pathString(i.path), message: i.message })),
    };
  }
  const written = parsed.data;
  const errors: ValidationError[] = [];
  // a slug that is a route segment under /api/workflows can never be reached by slug (the UI routes, 2026-10-07 glue)
  if (written.slug && RESERVED_SLUGS.includes(written.slug)) {
    errors.push({ path: "slug", message: `"${written.slug}" is reserved — pick another slug (not ${RESERVED_SLUGS.join(", ")})` });
  }

  // 2. unique keys + the inputs' own sense
  const dupes = (list: readonly { key: string }[], name: "inputs" | "steps" | "outputs") => {
    const first = new Map<string, number>();
    list.forEach((x, i) => {
      if (first.has(x.key)) errors.push({ path: `${name}[${i}].key`, message: `"${x.key}" is used twice (also ${name}[${first.get(x.key)}])` });
      else first.set(x.key, i);
    });
  };
  dupes(written.inputs, "inputs");
  dupes(written.steps, "steps");
  dupes(written.outputs, "outputs");
  written.inputs.forEach((spec, i) => errors.push(...inputSpecErrors(spec, `inputs[${i}]`)));

  // 3. sub-workflows inlined, then the kinds
  const expanded = expandWorkflows(written, opts.resolveWorkflow ?? null);
  if (!expanded.ok) return { ok: false, errors: [...errors, ...expanded.errors] };
  const d: WorkflowDefinition = expanded.definition;
  const origins = expanded.origins;
  if (d !== written) {
    const seen = new Map<string, string>();
    d.steps.forEach((s, k) => {
      if (seen.has(s.key)) errors.push({ path: `${origins[k]}.key`, message: `the inlined step "${s.key}" clashes with ${seen.get(s.key)}` });
      else seen.set(s.key, origins[k]);
    });
  }
  const kinds = Object.keys(registry);
  const nodeOf = new Map<string, NodeDef>();
  d.steps.forEach((s, k) => {
    const node = registry[s.kind];
    if (node && s.kind !== WORKFLOW_KIND) nodeOf.set(s.key, node);
    else errors.push({ path: `${origins[k]}.kind`, message: `unknown step kind "${s.kind}" — the kinds: ${[...kinds, WORKFLOW_KIND].join(", ")}` });
  });

  const inputs = new Map(d.inputs.map((x) => [x.key, x]));
  const stepByKey = new Map(d.steps.map((s) => [s.key, s]));
  const fieldMaps = new Map<NodeDef, Map<string, NodeInput>>();
  const fieldsOf = (node: NodeDef): Map<string, NodeInput> => {
    let m = fieldMaps.get(node);
    if (!m) fieldMaps.set(node, (m = new Map(node.inputs.map((f) => [f.name, f]))));
    return m;
  };
  /** a step's resolved shape (AD) — null without one, or when the shape names a problem (the base is used then) */
  const shapedOf = (stepKey: string): { shape: NodeShape; fields: Map<string, NodeInput> } | null => {
    const x = shapes?.get(stepKey);
    return x && "shape" in x && !x.shape.problems?.length ? x : null;
  };
  /** the fields a step takes: its shape's, else its kind's */
  const stepFields = (stepKey: string, node: NodeDef): Map<string, NodeInput> => shapedOf(stepKey)?.fields ?? fieldsOf(node);
  const stepInputs = (stepKey: string, node: NodeDef): NodeInput[] => shapedOf(stepKey)?.shape.inputs ?? node.inputs;
  /** the outputs a step makes: its shape's, else its kind's */
  const stepOutputs = (stepKey: string): NodeOutput[] => shapedOf(stepKey)?.shape.outputs ?? nodeOf.get(stepKey)?.outputs ?? [];
  /** "llm · Claude Sonnet 5.5" when the step's shape names its model, else the kind */
  const whoIs = (stepKey: string, node: NodeDef): string => {
    const m = shapedOf(stepKey)?.shape.model;
    return m ? `${node.kind} · ${m.name}` : node.kind;
  };
  const fieldFor = (stepKey: string, node: NodeDef, key: string): NodeInput | undefined => {
    const m = stepFields(stepKey, node);
    return m.get(key) ?? m.get(ANY_FIELD);
  };
  const notes: ValidationError[] = [];

  /** rule 5: one reference; `mapped` = inside a map step's `with` */
  const checkRef = (ref: string, at: string, ctx: { self: string | null; mapped: boolean; where: "with" | "map" | "when" | "output" }): void => {
    if (!isRef(ref)) {
      errors.push({ path: at, message: `${ref} is not a reference ($inputs.x · $steps.k.outputs.y · $item · $run.id) — write { "$literal": "…" } for text that starts with $` });
      return;
    }
    const r = parseRef(ref)!;
    const [head, seg, name] = r.path;
    switch (r.root) {
      case "inputs":
        if (typeof head !== "string" || !inputs.has(head))
          errors.push({ path: at, message: `${ref}: no input ${typeof head === "string" ? `"${head}"` : "there"} — the inputs: ${[...inputs.keys()].join(", ") || "none"}` });
        return;
      case "run":
        if (r.path.length !== 1 || head !== "id") errors.push({ path: at, message: `${ref}: a run offers $run.id only` });
        return;
      case "item":
        if (ctx.where !== "with" || !ctx.mapped) errors.push({ path: at, message: `${ref}: $item exists only inside the fields of a step with "map"` });
        return;
      case "steps": {
        if (typeof head !== "string" || !stepByKey.has(head)) {
          errors.push({ path: at, message: `${ref}: no step ${typeof head === "string" ? `"${head}"` : "there"}` });
          return;
        }
        if (head === ctx.self) {
          errors.push({ path: at, message: `${ref}: a step cannot read its own outputs` });
          return;
        }
        if (seg !== "outputs" || typeof name !== "string") {
          errors.push({ path: at, message: `${ref}: read a step as $steps.${head}.outputs.<name>` });
          return;
        }
        const node = nodeOf.get(head);
        if (!node) return; // its kind is unknown — said already
        const outs = stepOutputs(head);
        if (!outs.some((o) => o.key === name || o.key === ANY_FIELD))
          errors.push({ path: at, message: `${ref}: step "${head}" (${whoIs(head, node)}) has no output "${name}" — it has: ${outs.map((o) => o.key).join(", ") || "none"}` });
        return;
      }
    }
  };
  /** what a reference carries (null = cannot tell: a path into it, an unknown target) */
  const shapeOf = (ref: string, step: StepSpec | null): Shape | null => {
    const r = parseRef(ref);
    if (!r) return null;
    if (r.root === "inputs" && r.path.length === 1) {
      const spec = inputs.get(String(r.path[0]));
      return spec ? inputShape(spec.type, spec.item, spec.options) : null;
    }
    if (r.root === "steps" && r.path.length === 3 && r.path[1] === "outputs") {
      const out = stepOutputs(String(r.path[0])).find((o) => o.key === r.path[2]);
      return out ? outputShape(out.type) : null;
    }
    if (r.root === "item" && r.path.length === 0 && step?.map) {
      const list = shapeOf(step.map, null);
      return list ? itemShape(list) : null;
    }
    return null;
  };

  d.steps.forEach((s, k) => {
    const at = origins[k];
    const node = nodeOf.get(s.key);
    const w = s.with ?? {};
    const mapped = s.map !== undefined;

    // 4. the fields (the step's exact ports when its shape is resolved — AD; else the kind's)
    if (node) {
      const sx = shapes?.get(s.key);
      if (sx && "note" in sx) notes.push(sx.note);
      if (sx && "shape" in sx) {
        const selectorAt = `${at}.with.${sx.shape.problemAt ?? node.shapeBy?.[0] ?? "model"}`;
        if (sx.shape.note) notes.push({ path: selectorAt, message: sx.shape.note });
        for (const p of sx.shape.problems ?? []) errors.push({ path: selectorAt, message: p });
      }
      const shaped = shapedOf(s.key);
      const fields = stepFields(s.key, node);
      const list = stepInputs(s.key, node);
      const who = whoIs(s.key, node);
      const open = fields.has(ANY_FIELD);
      for (const key of Object.keys(w)) {
        if (!fields.has(key) && !open)
          errors.push({
            path: `${at}.with.${key}`,
            message: shaped?.shape.refused?.[key] ?? `"${key}" is not a field of ${who} — it takes: ${list.filter((f) => !f.hidden || !shaped).map((f) => f.name).join(", ") || "nothing"}`,
          });
      }
      for (const f of list) {
        if (f.name === ANY_FIELD || !f.required || f.default !== undefined || f.forced !== undefined) continue;
        if (!hasOwn(w, f.name) || w[f.name] === undefined || w[f.name] === null)
          errors.push({ path: `${at}.with.${f.name}`, message: `"${f.name}"${f.label && f.label.startsWith("{{") ? ` (${f.label} in the prompt)` : ""} is required by ${who}` });
      }
      // 4b. the node's own word on its literal fields (NodeDef.fieldProblems — RAW, 2026-10-07): one error per field,
      // and never a second one at a path the shape or the rules above already named
      if (node.fieldProblems) {
        const named = new Set(errors.map((e) => e.path));
        for (const p of node.fieldProblems(w)) {
          const path = `${at}.with.${p.field}`;
          if (named.has(path)) continue;
          named.add(path);
          errors.push({ path, message: p.message });
        }
      }
    }

    // 5. the references
    for (const { ref, at: where } of refsIn(w, `${at}.with`)) checkRef(ref, where, { self: s.key, mapped, where: "with" });
    if (s.map !== undefined) checkRef(s.map, `${at}.map`, { self: s.key, mapped, where: "map" });
    if (typeof s.when === "string") checkRef(s.when, `${at}.when`, { self: s.key, mapped, where: "when" });

    // 6. map reads a list
    if (s.map !== undefined && isRef(s.map)) {
      const r = parseRef(s.map)!;
      if (r.root === "inputs" && r.path.length === 1) {
        const spec = inputs.get(String(r.path[0]));
        if (spec && spec.type !== "list" && spec.type !== "json")
          errors.push({ path: `${at}.map`, message: `map needs a list — "${spec.key}" is a ${spec.type} input` });
      } else if (r.root === "steps" && r.path.length === 3 && r.path[1] === "outputs") {
        const out = stepOutputs(String(r.path[0])).find((o) => o.key === r.path[2]);
        if (out && !["images", "videos", "files", "json", "any"].includes(out.type))
          errors.push({ path: `${at}.map`, message: `map needs a list — ${s.map} is ${shapeWords(outputShape(out.type))}` });
      } else if (r.root === "item" || r.root === "run") {
        errors.push({ path: `${at}.map`, message: `map needs a list from an input or a step — not ${s.map}` });
      }
    }
    // 6b. expect (the estimate's item count for a map over a step's output): only on a map step; "$inputs.<key>" of a
    // list, a number or a plan input (the shape — a number ≤ maxMapItems or "$inputs.<key>" — is zod's)
    if (s.expect !== undefined) {
      if (!mapped) errors.push({ path: `${at}.expect`, message: `"expect" applies to a step with "map"` });
      else if (typeof s.expect === "string") {
        const key = s.expect.slice("$inputs.".length);
        const spec = inputs.get(key);
        if (!spec) errors.push({ path: `${at}.expect`, message: `${s.expect}: no input "${key}" — the inputs: ${[...inputs.keys()].join(", ") || "none"}` });
        else if (spec.widget !== "plan" && spec.type !== "list" && spec.type !== "number")
          errors.push({ path: `${at}.expect`, message: `"expect" counts a list, a number or a plan input — "${key}" is a ${spec.type} input` });
      }
    }

    if (!node) return;
    // 9. the types
    for (const [key, v] of Object.entries(w)) {
      // 9b (slice AD): a LIST written in a file-list field — each entry that is one reference (or an { url: ref } item of
      // a slot of objects, Wan's refers) is a file of the slot's kind: an image into an image list, not a video, a number…
      if (Array.isArray(v)) {
        const f = fieldFor(s.key, node, key);
        if (f?.kind !== "uploads") continue;
        v.forEach((item, i) => {
          const urlKey = f.itemObject?.urlKey;
          const ref = typeof item === "string" ? item : urlKey && isObj(item) && typeof item[urlKey] === "string" ? (item[urlKey] as string) : null;
          if (!ref || !isRef(ref)) return;
          const at2 = `${at}.with.${key}[${i}]${typeof item === "string" ? "" : `.${urlKey}`}`;
          const sh = shapeOf(ref, s);
          const bad = !!sh && ((sh.t === "media" && !accepts(f.accept, sh.media)) || sh.t === "number" || sh.t === "boolean" || sh.t === "job");
          if (bad) errors.push({ path: at2, message: `${ref} is ${shapeWords(sh!)}; "${key}" of ${whoIs(s.key, node)} takes ${fieldWords(f)}` });
        });
        continue;
      }
      if (typeof v !== "string" || !isRef(v)) continue;
      const f = fieldFor(s.key, node, key);
      const shape = f ? shapeOf(v, s) : null;
      if (f && shape && !takes(f, shape))
        errors.push({ path: `${at}.with.${key}`, message: `${v} is ${shapeWords(shape)}; "${key}" of ${whoIs(s.key, node)} takes ${fieldWords(f)}` });
    }
    // 10. the bounds
    if (s.timeoutS !== undefined && s.timeoutS > node.maxTimeoutS)
      errors.push({ path: `${at}.timeoutS`, message: `a ${node.kind} step may take at most ${node.maxTimeoutS} s` });
    if (s.retry !== undefined && !node.retryable) errors.push({ path: `${at}.retry`, message: `a ${node.kind} step is never retried by the engine` });
    if (s.concurrency !== undefined && !mapped) errors.push({ path: `${at}.concurrency`, message: `"concurrency" applies to a step with "map"` });
  });

  // 8. the order
  const topo = topoOrder(d);
  if (!topo.ok) errors.push({ path: "steps", message: `the steps wait for each other in a loop: ${topo.cycle.join(" → ")}` });

  // 11. the outputs
  d.outputs.forEach((o, i) => checkRef(o.from, `outputs[${i}].from`, { self: null, mapped: false, where: "output" }));

  const withNotes = notes.length ? { notes } : {};
  if (errors.length || !topo.ok) return { ok: false, errors, ...withNotes };

  // 12. the sample inputs (a step's shape's fields when resolved)
  if (opts.sampleInputs !== undefined) {
    const inputsOf = (stepKey: string, node: NodeDef) => stepInputs(stepKey, node);
    errors.push(...sampleErrors(d, origins, registry, opts.sampleInputs, opts.userId, opts.ownerIds, inputsOf));
  }
  if (errors.length) return { ok: false, errors, ...withNotes };
  return { ok: true, order: topo.order, definition: d, ...withNotes };
}

/** rule 12 */
function sampleErrors(
  d: WorkflowDefinition,
  origins: string[],
  registry: NodeRegistry,
  sample: unknown,
  userId: string | undefined,
  ownerIds: readonly string[] | undefined,
  inputsOf: (stepKey: string, node: NodeDef) => NodeInput[] = (_k, node) => node.inputs,
): ValidationError[] {
  const errors: ValidationError[] = [];
  if (!isObj(sample)) return [{ path: "sampleInputs", message: "sampleInputs is an object: { <input key>: value, … }" }];
  const keys = new Set(d.inputs.map((x) => x.key));
  for (const k of Object.keys(sample)) if (!keys.has(k)) errors.push({ path: `sampleInputs.${k}`, message: `"${k}" is not an input of this workflow` });
  const values = withDefaults(d.inputs, sample);
  for (const x of d.inputs) {
    if (x.required && (values[x.key] === undefined || values[x.key] === null)) errors.push({ path: `sampleInputs.${x.key}`, message: `"${x.key}" is required` });
  }
  if (errors.length) return errors;
  const scope: ResolveScope = { inputs: values, steps: {}, run: { id: SAMPLE_RUN_ID } };
  d.steps.forEach((s, k) => {
    const node = registry[s.kind];
    if (!node) return;
    // a `when` that reads only the inputs and says false: the step will not run
    if (s.when !== undefined && (typeof s.when === "boolean" || parseRef(s.when)?.root === "inputs") && !whenValue(s.when, scope)) return;
    const w = s.with ?? {};
    const fields: FieldSpec[] = [];
    const given: Record<string, unknown> = {};
    for (const f of inputsOf(s.key, node)) {
      if (f.name === ANY_FIELD || f.hidden) continue;
      const file = f.kind === "upload" || f.kind === "uploads";
      if (!hasOwn(w, f.name)) {
        if (!(file && !userId)) fields.push(f);
        continue;
      }
      // a field that reads a step, an item (or a file without a user) cannot be checked before the run
      const unknown = refsIn(w[f.name]).some(({ ref }) => {
        const root = parseRef(ref)?.root;
        return root !== "inputs" && root !== "run";
      });
      if (unknown || (file && !userId)) continue;
      const v = resolveValue(w[f.name], scope);
      fields.push(f);
      // null = an optional input left empty (or a sub-workflow's unset input): not given, the node's default applies
      if (v !== undefined && v !== null) given[f.name] = v;
    }
    // FM1-test (temporary): the model's id, so validateInputs' Wan 2.7 image-edit pixel-size allowance applies here too
    const model = { ...(typeof w.model === "string" ? { id: w.model } : {}), fields } as unknown as CatalogModel;
    const res = validateInputs(model, given, { userId: userId ?? "", ...(userId && ownerIds ? { ownerIds } : {}) });
    if (res.ok) return;
    for (const msg of res.errors) {
      const m = /^"([^"]+)"/.exec(msg);
      errors.push({ path: m ? `${origins[k]}.with.${m[1]}` : `${origins[k]}.with`, message: msg });
    }
  });
  return errors;
}

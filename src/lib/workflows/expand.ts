// Workflows — a workflow used as a step, inlined (docs/WORKFLOWS.md §4 EB, 2026-10-07 — Daniel: "our current setups
// can just be turned into workflows … save them and reuse them"; the custom Trending workflow of the brief runs the
// Video built-in as one of its steps). Pure and client-safe. validateDefinition expands BEFORE it checks kinds, and a
// run snapshots the EXPANDED definition (a later edit of the sub-workflow never changes a run).
//
// A step `{ key: "video", kind: "workflow", with: { workflow: "builtin:video", clip: "$steps.copy.outputs.clip", … } }`
// becomes the sub-workflow's steps, spliced in its place:
//   - keys: "<step>__<subKey>" (video__measure, video__compose …). The doc wrote "<step>.<subKey>"; a dot cannot live
//     in a key (types.ts KEY_RE) nor in a reference's step segment (REF_RE — "$steps.video.measure.outputs.x" would
//     read as the step "video"), so the separator is "__" (INLINE_SEP); an inlined key longer than 40 characters is an
//     error that names the step to shorten;
//   - the sub's `$inputs.x…` → the step's `with.x` (a reference keeps its tail: `$inputs.job.a` over
//     "$steps.k.outputs.j" → "$steps.k.outputs.j.a"; a literal is read along the tail), else the input's `default`
//     (wrapped in `{ $literal }` when it holds a "$" string), else null — a REQUIRED input with no default and no value
//     is an error at `steps[i].with.x`; a `with` key that is not one of the sub's inputs is an error;
//   - the sub's `$steps.k…` → `$steps.<step>__k…`; `$item` / `$run.id` stay;
//   - the parent's `$steps.<step>.outputs.<o><tail>` → the sub's output `o`'s own reference + the tail (an output the
//     sub does not declare is an error where it is read);
//   - the step's `when` gates every inlined step (an inlined step's own `when` that is still a reference after the
//     substitution cannot be combined — an error); its `onError` is the default of the inlined steps; `map`, `retry`,
//     `timeoutS`, `concurrency` on a workflow step are errors (they belong to the sub's own steps);
//   - titles read "<step title> · <sub-step title>";
//   - a map step's `expect` (the estimate's item count): the parent's "$inputs.<key>" stays, a literal becomes its count
//     (estimate.ts expectCount), anything else drops the hint.
// Depth: a workflow step inside a sub-workflow is inlined too, at most WORKFLOW_LIMITS.maxWorkflowDepth (2) deep; a
// workflow that reaches itself is an error. Error paths point into the parent: `steps[2].with.characters`, and for a
// problem inside the inlined steps `steps[2].workflow.steps[4].with.clip` (`origins` maps every expanded step to it).

import {
  KEY_RE, WORKFLOW_LIMITS, WORKFLOW_WORDS, WorkflowDefinitionSchema, isLiteralWrapper, isRef, parseRef,
  type StepSpec, type ValidationError, type WorkflowDefinition,
} from "./types";
import { expectCount } from "./estimate";
import { formatPath, formatRef, getPath, literalSafe, mapRefs } from "./resolve";

export const WORKFLOW_KIND = "workflow";
/** the separator of an inlined step's key: "<step>__<subKey>" */
export const INLINE_SEP = "__";

/** a workflow ref (`builtin:<slug>`, a saved workflow's id or slug) → its definition, or null. Sync: the caller loads
 *  the refs first (store.ts loadWorkflowResolver) */
export type WorkflowResolver = (ref: string) => WorkflowDefinition | null;

export type ExpandResult =
  | {
      ok: true;
      definition: WorkflowDefinition;
      /** per expanded step, where it came from in the definition as written: "steps[3]" · "steps[2].workflow.steps[4]" */
      origins: string[];
    }
  | { ok: false; errors: ValidationError[] };

const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** the refs of the definition's own `workflow` steps (not their subs') — what a resolver must know */
export function workflowRefsOf(def: Pick<WorkflowDefinition, "steps">): string[] {
  const out: string[] = [];
  for (const s of def.steps) {
    const ref = s.kind === WORKFLOW_KIND ? (s.with ?? {}).workflow : undefined;
    if (typeof ref === "string" && ref && !out.includes(ref)) out.push(ref);
  }
  return out;
}

type Flat = {
  steps: StepSpec[];
  origins: string[];
  /** the definition's outputs, their `from` already flat (a reference, or a literal a sub passed through) */
  outputs: { key: string; from: unknown; type?: string; label?: string }[];
};

/** Inline every `workflow` step (see the header). Pure; a definition with none comes back as is. */
export function expandWorkflows(def: WorkflowDefinition, resolveWorkflow: WorkflowResolver | null | undefined, depth = 0): ExpandResult {
  if (!def.steps.some((s) => s.kind === WORKFLOW_KIND)) {
    return { ok: true, definition: def, origins: def.steps.map((_, i) => `steps[${i}]`) };
  }
  const errors: ValidationError[] = [];
  const flat = inline(def, resolveWorkflow ?? null, depth, [], errors);
  const outputs: WorkflowDefinition["outputs"] = [];
  flat.outputs.forEach((o, i) => {
    if (typeof o.from === "string" && isRef(o.from)) outputs.push({ ...o, from: o.from });
    else errors.push({ path: `outputs[${i}].from`, message: `"${o.key}" would pass a literal value through a workflow step — read it from the step that makes it` });
  });
  if (errors.length) return { ok: false, errors };
  return { ok: true, definition: { ...def, steps: flat.steps, outputs }, origins: flat.origins };
}

function inline(def: WorkflowDefinition, resolve: WorkflowResolver | null, depth: number, chain: string[], errors: ValidationError[]): Flat {
  const steps: StepSpec[] = [];
  const origins: string[] = [];
  /** a workflow step's key → its outputs (name → a flat reference, or a literal passed through) */
  const wfOut = new Map<string, Map<string, unknown>>();

  def.steps.forEach((step, i) => {
    const at = `steps[${i}]`;
    if (step.kind !== WORKFLOW_KIND) {
      steps.push({ ...step });
      origins.push(at);
      return;
    }
    const w = step.with ?? {};
    const ref = w.workflow;
    if (typeof ref !== "string" || !ref) {
      errors.push({ path: `${at}.with.workflow`, message: "a workflow step names its workflow: builtin:<slug>, or a saved workflow's id or slug" });
      return;
    }
    let bad = false;
    for (const f of ["map", "retry", "timeoutS", "concurrency"] as const) {
      if (step[f] !== undefined) {
        errors.push({ path: `${at}.${f}`, message: `"${f}" does not apply to a workflow step — set it on the sub-workflow's own steps` });
        bad = true;
      }
    }
    if (depth + 1 > WORKFLOW_LIMITS.maxWorkflowDepth) {
      errors.push({ path: `${at}.with.workflow`, message: `sub-workflows nest at most ${WORKFLOW_LIMITS.maxWorkflowDepth} deep` });
      return;
    }
    if (chain.includes(ref)) {
      errors.push({ path: `${at}.with.workflow`, message: `workflow "${ref}" uses itself (${[...chain, ref].join(" → ")})` });
      return;
    }
    const raw = resolve ? resolve(ref) : null;
    if (!raw) {
      errors.push({ path: `${at}.with.workflow`, message: WORKFLOW_WORDS.noSuchWorkflow(ref) });
      return;
    }
    const parsed = WorkflowDefinitionSchema.safeParse(raw);
    if (!parsed.success) {
      errors.push({ path: `${at}.with.workflow`, message: `workflow "${ref}" is not a valid definition` });
      return;
    }
    const sub = parsed.data;

    // the step's fields = the sub's inputs
    const subInputs = new Map(sub.inputs.map((x) => [x.key, x]));
    const given = (k: string) => hasOwn(w, k) && w[k] !== undefined && w[k] !== null;
    for (const k of Object.keys(w)) {
      if (k === "workflow" || subInputs.has(k)) continue;
      errors.push({ path: `${at}.with.${k}`, message: `"${k}" is not an input of workflow "${ref}" — it takes: ${[...subInputs.keys()].join(", ") || "nothing"}` });
      bad = true;
    }
    for (const x of sub.inputs) {
      if (x.required && x.default === undefined && !given(x.key)) {
        errors.push({ path: `${at}.with.${x.key}`, message: `"${x.key}" is required by workflow "${ref}"` });
        bad = true;
      }
    }

    const innerErrors: ValidationError[] = [];
    const inner = inline(sub, resolve, depth + 1, [...chain, ref], innerErrors);
    for (const e of innerErrors) errors.push({ path: `${at}.workflow.${e.path}`, message: e.message });
    if (bad || innerErrors.length) return;

    const prefix = (k: string) => `${step.key}${INLINE_SEP}${k}`;
    /** the sub's `$inputs.x<tail>` → the step's value for x (see the header) */
    const input = (x: string, tail: (string | number)[]): unknown => {
      const spec = subInputs.get(x);
      if (!spec) return undefined; // the sub reads an input it does not declare: reported by the caller
      if (given(x)) {
        const v = w[x];
        if (typeof v === "string" && isRef(v)) return v + formatPath(tail);
        if (isLiteralWrapper(v)) return literalSafe(getPath(v.$literal, tail) ?? null);
        if (!tail.length) return v;
        const got = getPath(v, tail);
        return got === undefined ? null : got;
      }
      if (spec.default !== undefined) return literalSafe(getPath(spec.default, tail) ?? null);
      return null;
    };
    /** one reference inside the sub, rewritten into the parent */
    const rewrite = (r: string, where: string): unknown => {
      const p = parseRef(r);
      if (!p) return r;
      if (p.root === "inputs") {
        const [x, ...tail] = p.path;
        const v = typeof x === "string" ? input(x, tail) : undefined;
        if (v === undefined) {
          errors.push({ path: where, message: `workflow "${ref}" reads ${r}, an input it does not declare` });
          return null;
        }
        return v;
      }
      if (p.root === "steps") {
        const [k, ...tail] = p.path;
        return typeof k === "string" ? formatRef({ root: "steps", path: [prefix(k), ...tail] }) : r;
      }
      return r; // $item · $run.id
    };

    inner.steps.forEach((s, j) => {
      const from = `${at}.workflow.${inner.origins[j]}`;
      const key = prefix(s.key);
      if (!KEY_RE.test(key)) {
        errors.push({ path: `${from}.key`, message: `the inlined step key "${key}" is longer than ${WORKFLOW_LIMITS.keyMax} characters — shorten "${step.key}"` });
        return;
      }
      const next: StepSpec = { ...s, key, with: mapRefs(s.with ?? {}, (r, where) => rewrite(r, where), `${from}.with`) as StepSpec["with"] };
      next.title = `${step.title ?? step.key} · ${s.title ?? s.key}`.slice(0, 80);
      if (s.map !== undefined) {
        const m = rewrite(s.map, `${from}.map`);
        if (typeof m === "string" && isRef(m)) next.map = m;
        else {
          errors.push({ path: `${from}.map`, message: `this step maps over ${s.map} — give the workflow step a reference for it, not a literal` });
          delete next.map;
        }
      }
      // expect (the estimate's item count): the parent's "$inputs.<key>" stays; a literal (given or the default) becomes
      // its count; a step's output or anything uncountable drops the hint (→ 1 item, estimated)
      if (typeof s.expect === "string") {
        const x = parseRef(s.expect)?.path[0];
        const v = rewrite(s.expect, `${from}.expect`);
        const ref = typeof v === "string" && isRef(v) ? parseRef(v) : null;
        if (ref) {
          if (ref.root === "inputs" && ref.path.length === 1) next.expect = v as string;
          else delete next.expect;
        } else {
          const n = expectCount(typeof x === "string" ? subInputs.get(x) : undefined, isLiteralWrapper(v) ? v.$literal : v);
          if (n === null) delete next.expect;
          else next.expect = n;
        }
      }
      // when: the inlined step's own (substituted), then the workflow step's on top
      let own: string | boolean | undefined = s.when;
      if (typeof s.when === "string") {
        const v = rewrite(s.when, `${from}.when`);
        const u = isLiteralWrapper(v) ? v.$literal : v;
        if (typeof u === "string" && isRef(u)) own = u;
        else if (typeof u === "boolean") own = u;
        else if (u === null || u === undefined) own = false;
        else {
          errors.push({ path: `${from}.when`, message: `"when" reads ${s.when}, which is neither true / false nor a reference here` });
          own = undefined;
        }
      }
      const outer = step.when;
      let when: string | boolean | undefined = own;
      if (outer === false) when = false;
      else if (typeof outer === "string") {
        if (own === undefined || own === true) when = outer;
        else if (own === false) when = false;
        else {
          errors.push({ path: `${at}.when`, message: `"when" on a workflow step cannot be combined with the inlined step "${s.key}"'s own "when" (${own})` });
        }
      }
      if (when === undefined) delete next.when;
      else next.when = when;
      if (next.onError === undefined && step.onError !== undefined) next.onError = step.onError;
      steps.push(next);
      origins.push(from);
    });

    const outs = new Map<string, unknown>();
    for (const o of inner.outputs) {
      outs.set(o.key, typeof o.from === "string" && isRef(o.from) ? rewrite(o.from, `${at}.with.workflow`) : o.from);
    }
    wfOut.set(step.key, outs);
  });

  // the parent's reads of a workflow step's outputs → the sub's own references
  const toOutputs = (r: string, where: string): unknown => {
    const p = parseRef(r);
    if (!p || p.root !== "steps" || typeof p.path[0] !== "string" || !wfOut.has(p.path[0])) return r;
    const key = p.path[0];
    const outs = wfOut.get(key)!;
    const [, seg, name, ...tail] = p.path;
    if (seg !== "outputs" || typeof name !== "string") {
      errors.push({ path: where, message: `${r}: a workflow step is read as $steps.${key}.outputs.<name>` });
      return r;
    }
    if (!outs.has(name)) {
      errors.push({ path: where, message: `workflow step "${key}" has no output "${name}" — it has: ${[...outs.keys()].join(", ") || "none"}` });
      return r;
    }
    const v = outs.get(name);
    if (typeof v === "string" && isRef(v)) return v + formatPath(tail);
    const lit = isLiteralWrapper(v) ? v.$literal : v;
    return literalSafe(getPath(lit, tail) ?? null);
  };
  if (wfOut.size) {
    steps.forEach((s, k) => {
      const o = origins[k];
      s.with = mapRefs(s.with ?? {}, toOutputs, `${o}.with`) as StepSpec["with"];
      if (s.map !== undefined) {
        const m = toOutputs(s.map, `${o}.map`);
        if (typeof m === "string" && isRef(m)) s.map = m;
        else errors.push({ path: `${o}.map`, message: `${s.map} is a literal value here — map needs a list from a step or an input` });
      }
      if (typeof s.when === "string") {
        const v = toOutputs(s.when, `${o}.when`);
        const u = isLiteralWrapper(v) ? v.$literal : v;
        if ((typeof u === "string" && isRef(u)) || typeof u === "boolean") s.when = u;
        else if (u === null) s.when = false;
        else errors.push({ path: `${o}.when`, message: `${s.when} is neither true / false nor a reference here` });
      }
    });
  }
  const outputs = def.outputs.map((o, i) => ({ ...o, from: wfOut.size ? toOutputs(o.from, `outputs[${i}].from`) : o.from }));
  return { steps, origins, outputs };
}

// Workflows — what a run is expected to cost, before anything is sent (docs/WORKFLOWS.md §4 EB, 2026-10-07). Pure.
// The MCP's run_workflow answers a dry_run with it, checks the daily cap against it and stamps it on the run
// (`cost.estimatedUsd`); the runner shows it beside the Run button.
//
// estimateRun(def, inputs, items, registry) — def = the VALIDATED (expanded) definition. Per run (one per item of a
// batch: the item's values over `inputs`, the declared defaults under both) and per step: node.estimate(the fields
// with the inputs and $run.id resolved — a step's output or an unknown $item stays as written, so the node marks its
// figure estimated; `{ $literal }` unwrapped):
//   - `when: false`, or a `when` reading an input that is false → $0 (the step will not run);
//   - a `map` over an input that holds a list → one estimate per item ($item resolved), at most maxMapItems; over a
//     step's output (the list is not known yet) → one estimate × the step's `expect`: a number, or "$inputs.<key>" of a
//     list input (its length), a number input (its value), a `plan`-widget input (slideCount — the raw Carousel's
//     `slides` / `edit` maps over the reading's slides, 2026-10-07: without it 8 slides estimated as one, ≈ $0.032 for
//     ≈ $0.228, and the MCP's daily-cap check under-counted); no `expect`, or a value it cannot count → 1, estimated;
//   - a node whose estimate throws → $0, estimated.
// usd = Σ; llmUsd = what the app pays (paidBy "app" — the LLM calls), paidUsd = what the user's key pays ("key");
// `items` = the runs counted (max(1, items.length)); per step, the sums over every run and map item.
// estimateAppWorstUsd (H2, 2026-10-24) — the same walk, the app-paid steps at their worst case (NodeEstimate.worstUsd): the
// figure the run route and the MCP hold against the app's daily cap (src/lib/appSpend.ts). estimateRun's answer is unchanged.

import { readPlan, slideCount } from "@/lib/carousel/types";
import {
  WORKFLOW_LIMITS, isLiteralWrapper, isRef, parseRef,
  type InputSpec, type NodeEstimate, type NodeRegistry, type PaidBy, type RunEstimate, type StepSpec, type WorkflowDefinition,
} from "./types";
import { resolveRef, whenValue, withDefaults, type ResolveScope } from "./resolve";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const round6 = (n: number) => Math.round(n * 1e6) / 1e6;
/** $0.48 · $0.047 · $0.0049 (models/validate.ts's fmtUsd — copied: that module is server-only) */
export const fmtUsd = (n: number): string => (n === 0 ? "$0" : n >= 0.1 ? `$${n.toFixed(2)}` : `$${Number(n.toPrecision(2))}`);

/** the fields as the estimate sees them: inputs / $run.id / a known $item resolved, the rest as written (exported for the
 *  dry run's quote pass, src/lib/workflows/quote.ts — the same body the estimate priced) */
export function partialFields(v: unknown, scope: ResolveScope, itemKnown: boolean): unknown {
  return partial(v, scope, itemKnown);
}
function partial(v: unknown, scope: ResolveScope, itemKnown: boolean): unknown {
  if (typeof v === "string") {
    if (!isRef(v)) return v;
    const root = parseRef(v)!.root;
    if (root === "inputs" || root === "run" || (root === "item" && itemKnown)) {
      const x = resolveRef(v, scope);
      return x === undefined ? null : x;
    }
    return v;
  }
  if (isLiteralWrapper(v)) return v.$literal;
  if (Array.isArray(v)) return v.map((x) => partial(x, scope, itemKnown));
  if (isObj(v)) {
    const out: Obj = {};
    for (const [k, x] of Object.entries(v)) out[k] = partial(x, scope, itemKnown);
    return out;
  }
  return v;
}

/** how many items an input's value counts for a map's `expect` (a plan → its slides, a list → its length, a number →
 *  itself; at most maxMapItems); null = cannot tell. expand.ts uses it for a literal given to a sub-workflow. */
export function expectCount(spec: Pick<InputSpec, "type" | "widget"> | undefined, value: unknown): number | null {
  if (!spec) return null;
  let n: number | null = null;
  if (spec.widget === "plan") {
    const plan = readPlan(value);
    n = plan ? slideCount(plan) : null;
  } else if (spec.type === "list") n = Array.isArray(value) ? value.length : null;
  else if (spec.type === "number") n = typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
  return n === null ? null : Math.min(n, WORKFLOW_LIMITS.maxMapItems);
}

/** a map step's `expect`, counted from the run's input values; null = unknown */
function expected(step: Pick<StepSpec, "expect">, inputs: readonly InputSpec[], values: Record<string, unknown>): number | null {
  if (typeof step.expect === "number") return Math.min(step.expect, WORKFLOW_LIMITS.maxMapItems);
  if (typeof step.expect !== "string") return null;
  const r = parseRef(step.expect);
  const key = r && r.root === "inputs" && r.path.length === 1 ? String(r.path[0]) : null;
  return key ? expectCount(inputs.find((x) => x.key === key), values[key]) : null;
}

type Acc = { key: string; kind: string; usd: number; paidBy: PaidBy; texts: string[]; calls: number; skipped: number };

export function estimateRun(
  def: WorkflowDefinition,
  inputs: Record<string, unknown> | null | undefined,
  items: readonly Record<string, unknown>[] | null | undefined,
  registry: NodeRegistry,
): RunEstimate {
  return estimateRunWith(def, inputs, items, registry).estimate;
}

/** H2 (2026-10-24, the app's daily cap — src/lib/appSpend.ts): the most this run can cost the APP (its paidBy "app"
 *  steps — the LLM calls, the GPU worker — at their `worstUsd`, else their usd), over every run and map item; a map over
 *  a step's output whose count is not known counts maxMapItems here (the shown estimate counts 1). What the run route
 *  and the MCP check against what is left today before a run is made. Pure. */
export function estimateAppWorstUsd(
  def: WorkflowDefinition,
  inputs: Record<string, unknown> | null | undefined,
  items: readonly Record<string, unknown>[] | null | undefined,
  registry: NodeRegistry,
): number {
  return estimateRunWith(def, inputs, items, registry).appWorstUsd;
}

function estimateRunWith(
  def: WorkflowDefinition,
  inputs: Record<string, unknown> | null | undefined,
  items: readonly Record<string, unknown>[] | null | undefined,
  registry: NodeRegistry,
): { estimate: RunEstimate; appWorstUsd: number } {
  const runs: (Record<string, unknown> | null)[] = items && items.length ? [...items] : [null];
  const acc = new Map<string, Acc>(
    def.steps.map((s) => {
      const node = registry[s.kind];
      return [s.key, { key: s.key, kind: s.kind, usd: 0, paidBy: node ? (node.paid ? "key" : "none") : "none", texts: [], calls: 0, skipped: 0 }];
    }),
  );
  let estimated = false;
  /** H2: the app-paid worst case (estimateAppWorstUsd) */
  let appWorst = 0;

  /** one node estimate, counted `times` times (a map over a step's output: its expected items); `worstTimes` = the count
   *  the worst case takes (an unknown map: maxMapItems) */
  const call = (a: Acc, run: () => NodeEstimate, times = 1, worstTimes = times) => {
    let e: NodeEstimate;
    try {
      e = run();
    } catch {
      e = { usd: 0, estimated: true, text: "no estimate", paidBy: a.paidBy };
    }
    const usd = Number.isFinite(e.usd) && e.usd > 0 ? e.usd : 0;
    if (e.paidBy === "app") {
      const worst = typeof e.worstUsd === "number" && Number.isFinite(e.worstUsd) && e.worstUsd > usd ? e.worstUsd : usd;
      appWorst += worst * worstTimes;
    }
    a.usd += usd * times;
    a.paidBy = e.paidBy;
    a.texts.push(e.text);
    a.calls += times;
    if (e.estimated) estimated = true;
  };

  for (const item of runs) {
    const values = withDefaults(def.inputs, { ...(inputs ?? {}), ...(item ?? {}) });
    const scope: ResolveScope = { inputs: values, steps: {}, run: { id: "" } };
    /** the steps this item will not run (a false `when`) — a step whose `when` reads one of THEM is skipped too
     *  (RAW, 2026-10-07: the Video's "Body sizes" reads the body-message script's `any`, and that script is gated by
     *  the analyze switch — off, neither runs; a step's answer that is not known stays counted as if it runs) */
    const skippedKeys = new Set<string>();
    for (const s of def.steps) {
      const a = acc.get(s.key)!;
      const node = registry[s.kind];
      if (!node) {
        a.texts.push("no estimate");
        a.calls++;
        estimated = true;
        continue;
      }
      if (s.when === false) {
        a.skipped++;
        skippedKeys.add(s.key);
        continue;
      }
      if (typeof s.when === "string") {
        const ref = parseRef(s.when);
        const root = ref?.root;
        if ((root === "inputs" || root === "run") && !whenValue(s.when, scope)) {
          a.skipped++;
          skippedKeys.add(s.key);
          continue;
        }
        if (root === "steps" && typeof ref?.path[0] === "string" && skippedKeys.has(ref.path[0])) {
          a.skipped++;
          skippedKeys.add(s.key);
          continue;
        }
        // a step's answer decides: counted as if it runs
      }
      const w = s.with ?? {};
      if (s.map !== undefined) {
        const r = parseRef(s.map);
        const list = r && r.root === "inputs" ? resolveRef(r, scope) : undefined;
        if (Array.isArray(list)) {
          for (const x of list.slice(0, WORKFLOW_LIMITS.maxMapItems)) {
            const sc = { ...scope, item: x };
            call(a, () => node.estimate(partial(w, sc, true) as Obj));
          }
        } else {
          const n = expected(s, def.inputs, values);
          if (n === null) estimated = true;
          call(a, () => node.estimate(partial(w, scope, false) as Obj), n ?? 1, n ?? WORKFLOW_LIMITS.maxMapItems);
        }
        continue;
      }
      call(a, () => node.estimate(partial(w, scope, false) as Obj));
    }
  }

  const steps = [...acc.values()].map((a) => {
    const usd = round6(a.usd);
    const same = a.texts.length > 0 && a.texts.every((t) => t === a.texts[0]);
    const text =
      a.calls === 0
        ? a.skipped
          ? "skipped (its `when` is false)"
          : "no items"
        : same
          ? `${a.texts[0]}${a.calls > 1 ? ` × ${a.calls}` : ""}`
          : `${fmtUsd(usd)} over ${a.calls} runs`;
    return { key: a.key, kind: a.kind, usd, paidBy: a.paidBy, text };
  });
  const sum = (by?: PaidBy) => round6(steps.filter((s) => !by || s.paidBy === by).reduce((n, s) => n + s.usd, 0));
  const usd = sum();
  const llmUsd = sum("app");
  const paidUsd = sum("key");
  const count = Math.max(1, items?.length ?? 0);
  return {
    estimate: { usd, llmUsd, paidUsd, estimated, items: count, steps, text: runEstimateText({ usd, llmUsd, paidUsd, estimated, items: count }) },
    appWorstUsd: round6(appWorst),
  };
}

/** the run's one line: "≈ $0.87 · your key $0.86 · app $0.01" — QP1 (2026-10-21): "quoted on your key $1.76" when every
 *  paid model step was quoted on the user's key (src/lib/workflows/quote.ts) */
export function runEstimateText(e: { usd: number; llmUsd: number; paidUsd: number; estimated: boolean; items: number; quoted?: boolean }): string {
  const parts = [
    e.usd === 0 && !e.estimated ? "free" : `${e.estimated ? "≈ " : ""}${fmtUsd(e.usd)}`,
    ...(e.paidUsd > 0 ? [`${e.quoted ? "quoted on your key" : "your key"} ${fmtUsd(e.paidUsd)}`] : []),
    ...(e.llmUsd > 0 ? [`app ${fmtUsd(e.llmUsd)}`] : []),
    ...(e.items > 1 ? [`${e.items} runs`] : []),
  ];
  return parts.join(" · ");
}

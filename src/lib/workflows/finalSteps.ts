// FG1 (2026-12-03 — the owner: "all the depth maps and all the cutouts … I don't wanna see these; I just wanna see the
// final generation in the end", "only real gen show"): which steps of a run make its FINAL outputs.
//
// A row-making step (model · gpu — the nodes that write a `generations` row; CM1: the media split) is final when it makes what the run is for:
//   - a recipe names its final steps (Recipe.finals — its steps are wired in code, so the outline carries no references);
//   - any other run reads its definition: a row-making step whose result reaches the run's outputs, and that no other
//     row-making step reads (directly or through scripts / media ops), is final.
// A depth map, a SAM 3 mask, a cut-out a video is made from are steps on the way. A run the Studio's Cut-out / Depth tool
// started on its own (params.studio.page "helper") is a tool's try, never a generation.
//
// The runner stamps the answer on every row a step makes (params.workflow.final — rows.ts ctxFor, recipes/runtime.ts);
// the Feed shows no row stamped `final: false`. Pure.

import type { WorkflowDefinition } from "./types";

/** the node kinds that write a generations row (nodes/model.ts, nodes/runpod.ts) */
export const ROW_KINDS: readonly string[] = ["model", "gpu"];
/** CM1 (2026-12-12): the media ops that write rows too — the Carousel's split writes one $0 row per cut slide
 *  (nodes/media.ts), so a grid it cuts is a step on the way and the cut slides are the outputs */
export const ROW_MEDIA_OPS: readonly string[] = ["split"];
/** a step that writes generations rows: a row kind, or a media op that does. Pure. */
export const makesRows = (s: { kind: string; with?: unknown }): boolean =>
  ROW_KINDS.includes(s.kind) ||
  (s.kind === "media" && !!s.with && typeof s.with === "object" && ROW_MEDIA_OPS.includes(String((s.with as { op?: unknown }).op)));

const STEP_REF = /\$steps\.([A-Za-z_][\w-]*)/g;
/** the step keys a value references ($steps.<key>…), anywhere inside it */
function refsOf(v: unknown): Set<string> {
  const out = new Set<string>();
  const text = typeof v === "string" ? v : JSON.stringify(v ?? null);
  for (const m of text.matchAll(STEP_REF)) out.add(m[1]);
  return out;
}

type DefShape = Pick<WorkflowDefinition, "steps" | "outputs">;

/** The row-making steps of a definition whose rows are its final outputs (see the header). */
export function finalStepKeys(def: DefShape): Set<string> {
  const steps = Array.isArray(def.steps) ? def.steps : [];
  const kind = new Map(steps.map((s) => [s.key, s.kind] as const));
  const rowMakers = new Set(steps.filter(makesRows).map((s) => s.key));
  const makes = (k: string) => rowMakers.has(k);
  const reads = new Map(steps.map((s) => [s.key, refsOf({ with: s.with, map: s.map, when: s.when })] as const));
  /** the row-making steps reached from these refs through steps that make no row */
  const makersBehind = (refs: Iterable<string>): Set<string> => {
    const found = new Set<string>();
    const seen = new Set<string>();
    const walk = (k: string) => {
      if (seen.has(k) || !kind.has(k)) return;
      seen.add(k);
      if (makes(k)) found.add(k);
      else for (const r of reads.get(k) ?? []) walk(r);
    };
    for (const r of refs) walk(r);
    return found;
  };
  // what another row-making step is made from is on the way
  const onTheWay = new Set<string>();
  for (const s of steps) if (makes(s.key)) for (const k of makersBehind(reads.get(s.key) ?? [])) if (k !== s.key) onTheWay.add(k);
  const outs = Array.isArray(def.outputs) ? def.outputs : [];
  const reached = outs.length ? makersBehind(outs.flatMap((o) => [...refsOf(o.from)])) : new Set(steps.filter((s) => makes(s.key)).map((s) => s.key));
  return new Set([...reached].filter((k) => !onTheWay.has(k)));
}

/** a run the Studio's Cut-out / Depth tool started on its own (helperTools.ts ToolStamp) */
export function isToolRun(params: unknown): boolean {
  const studio = params && typeof params === "object" ? (params as { studio?: unknown }).studio : null;
  return !!studio && typeof studio === "object" && (studio as { page?: unknown }).page === "helper";
}

/** Whether the rows step `key` of this run makes are final generations (the stamp's `final`); `finals` = the recipe's
 *  own list (absent = read from the definition). */
export function isFinalStep(run: { definition: DefShape; params?: unknown }, key: string, finals?: readonly string[]): boolean {
  if (isToolRun(run.params)) return false;
  return finals ? finals.includes(key) : finalStepKeys(run.definition).has(key);
}

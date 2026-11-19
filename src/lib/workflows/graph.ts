// Workflows — the graph of a definition (validate.ts checks it). Pure and client-safe. A definition is a list of steps;
// the edges are its references: a step depends on every step its `with` / `map` / `when` reads (`$steps.<key>…`), and
// a reference waits for the WHOLE step (a map step's join). The list order is only the display order — Kahn's sort
// gives the order (ties keep the list order, so it is stable for the golden and the UI).
//   stepDeps(def)            key → the keys it reads
//   topoOrder(def)           { order } or { cycle: the keys of one cycle, in order, the first repeated at the end }

import { refStepKey, type WorkflowDefinition } from "./types";
import { refsIn } from "./resolve";

type StepLike = Pick<WorkflowDefinition["steps"][number], "key" | "with" | "map" | "when">;

/** the step keys one step reads (itself excluded; unknown keys excluded — validation names those) */
export function depsOf(step: StepLike, keys: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  const add = (ref: string) => {
    const k = refStepKey(ref);
    if (k && k !== step.key && keys.has(k)) out.add(k);
  };
  for (const { ref } of refsIn(step.with ?? {})) add(ref);
  if (typeof step.map === "string") add(step.map);
  if (typeof step.when === "string") add(step.when);
  return out;
}

export function stepDeps(def: { steps: readonly StepLike[] }): Map<string, Set<string>> {
  const keys = new Set(def.steps.map((s) => s.key));
  const deps = new Map<string, Set<string>>();
  for (const s of def.steps) deps.set(s.key, depsOf(s, keys));
  return deps;
}

export type TopoResult = { ok: true; order: string[] } | { ok: false; cycle: string[] };

/** Kahn's sort, ties in list order; a cycle → one of its loops, named (a → b → a) */
export function topoOrder(def: { steps: readonly StepLike[] }): TopoResult {
  const deps = stepDeps(def);
  const listed = def.steps.map((s) => s.key);
  const indeg = new Map(listed.map((k) => [k, deps.get(k)!.size]));
  const users = new Map<string, string[]>(listed.map((k) => [k, []]));
  for (const k of listed) for (const d of deps.get(k)!) users.get(d)!.push(k);
  const order: string[] = [];
  const done = new Set<string>();
  // the list order breaks ties: each round takes the first listed step whose deps are all placed
  while (order.length < listed.length) {
    const next = listed.find((k) => !done.has(k) && indeg.get(k) === 0);
    if (next === undefined) break;
    order.push(next);
    done.add(next);
    for (const u of users.get(next)!) indeg.set(u, indeg.get(u)! - 1);
  }
  if (order.length === listed.length) return { ok: true, order };
  // a cycle: walk deps from a leftover step until a key repeats
  const left = new Set(listed.filter((k) => !done.has(k)));
  const start = listed.find((k) => left.has(k))!;
  const path: string[] = [];
  const seen = new Map<string, number>();
  let cur: string | undefined = start;
  while (cur !== undefined && !seen.has(cur)) {
    seen.set(cur, path.length);
    path.push(cur);
    cur = listed.find((k) => left.has(k) && deps.get(cur!)!.has(k));
  }
  const loop = cur === undefined ? path : [...path.slice(seen.get(cur)!), cur];
  // the walk followed "reads from"; reversed, the loop reads the way data flows: "a → b → c → a" = b reads a, c reads b …
  return { ok: false, cycle: loop.slice().reverse() };
}

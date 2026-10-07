// Workflows — references → values (docs/WORKFLOWS.md §4 EB, 2026-10-07). Pure and client-safe. A step's fields
// (`with`) are literals, references or `{ "$literal": … }`; the runner resolves them at the claim against a scope:
//   { inputs: the run's inputs, steps: { <key>: { outputs } } (a skipped step: outputs null), item: the map child's
//     item, run: { id } }
// A reference IS a whole string ($inputs.clip · $steps.read.outputs.plan · $steps.gen.outputs.urls[0] · $item.url ·
// $run.id) — never embedded in text (an llm prompt's {{key}} is the node's own renderer, not this). Nested objects and
// arrays are walked (a list of { characterId: "$inputs.who" } resolves inside); `{ $literal }` is unwrapped and NOT
// walked (a literal that starts with "$" stays text). A path that does not exist resolves to `undefined`:
// resolveWith reports it for a REQUIRED field (`missing`) and writes null otherwise (the doc's rule — a skipped step's
// outputs read as missing, so an optional field downstream gets null and the run goes on).

import { isLiteralWrapper, isRef, parseRef, type InputSpec, type ParsedRef } from "./types";

export type ResolveScope = {
  inputs: Record<string, unknown>;
  steps: Record<string, { outputs: Record<string, unknown> | null } | undefined>;
  item?: unknown;
  run: { id: string };
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/** a value at a path through objects / arrays; anything missing = undefined */
export function getPath(value: unknown, path: readonly (string | number)[]): unknown {
  let cur: unknown = value;
  for (const seg of path) {
    if (cur === null || cur === undefined) return undefined;
    if (typeof seg === "number") {
      if (!Array.isArray(cur)) return undefined;
      cur = cur[seg];
    } else {
      if (!isObj(cur) || !Object.prototype.hasOwnProperty.call(cur, seg)) return undefined;
      cur = cur[seg];
    }
  }
  return cur;
}

/** a path back into a reference's text: ["a", 0, "b"] → ".a[0].b" */
export const formatPath = (path: readonly (string | number)[]): string =>
  path.map((s) => (typeof s === "number" ? `[${s}]` : `.${s}`)).join("");

/** a parsed reference back into its text */
export const formatRef = (r: { root: ParsedRef["root"]; path: readonly (string | number)[] }): string => `$${r.root}${formatPath(r.path)}`;

/** one reference's value in the scope (undefined = the path does not exist) */
export function resolveRef(ref: ParsedRef | string, scope: ResolveScope): unknown {
  const r = typeof ref === "string" ? parseRef(ref) : ref;
  if (!r) return undefined;
  switch (r.root) {
    case "inputs":
      return getPath(scope.inputs, r.path);
    case "item":
      return getPath(scope.item, r.path);
    case "run":
      return getPath(scope.run, r.path);
    case "steps": {
      const [key, outputs, ...rest] = r.path;
      if (typeof key !== "string" || outputs !== "outputs") return undefined;
      const step = scope.steps[key];
      if (!step || !step.outputs) return undefined;
      return getPath(step.outputs, rest);
    }
  }
}

/** a field's value with every reference replaced (see the header); `{ $literal }` unwrapped, never walked */
export function resolveValue(v: unknown, scope: ResolveScope): unknown {
  if (typeof v === "string") return isRef(v) ? resolveRef(v, scope) : v;
  if (isLiteralWrapper(v)) return v.$literal;
  if (Array.isArray(v)) return v.map((x) => {
    const r = resolveValue(x, scope);
    return r === undefined ? null : r;
  });
  if (isObj(v)) {
    const out: Obj = {};
    for (const [k, x] of Object.entries(v)) {
      const r = resolveValue(x, scope);
      if (r !== undefined) out[k] = r;
    }
    return out;
  }
  return v;
}

/** what a field needs to know about itself here (a NodeInput / FieldSpec fits) */
export type FieldReq = { name: string; required?: boolean; default?: unknown; forced?: unknown };

export type ResolvedWith = {
  /** every key of `with`, resolved; a missing path → null */
  values: Record<string, unknown>;
  /** the REQUIRED fields (no default, not forced) whose reference resolved to nothing — the step cannot start */
  missing: string[];
};

/** a step's `with`, resolved; pass the node's fields to learn which required ones came out missing */
export function resolveWith(withObj: Record<string, unknown> | undefined, scope: ResolveScope, fields?: readonly FieldReq[]): ResolvedWith {
  const values: Record<string, unknown> = {};
  const missing: string[] = [];
  const req = new Map((fields ?? []).map((f) => [f.name, f.required === true && f.default === undefined && f.forced === undefined]));
  for (const [k, v] of Object.entries(withObj ?? {})) {
    const r = resolveValue(v, scope);
    if (r === undefined && req.get(k)) missing.push(k);
    values[k] = r === undefined ? null : r;
  }
  return { values, missing };
}

/** whether a step runs: no `when` → true; a literal → itself; a reference → its value (true · a non-empty string other
 *  than "false" · a non-zero number · a non-empty list · an object); missing / null / false → false */
export function whenValue(when: string | boolean | undefined, scope: ResolveScope): boolean {
  if (when === undefined) return true;
  if (typeof when === "boolean") return when;
  const v = isRef(when) ? resolveRef(when, scope) : undefined;
  if (v === undefined || v === null) return false;
  if (typeof v === "boolean") return v;
  if (typeof v === "string") return v.trim() !== "" && v.trim().toLowerCase() !== "false";
  if (typeof v === "number") return v !== 0 && !Number.isNaN(v);
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

/** every reference string inside a value (walks objects / arrays, skips `{ $literal }`), with where it sits */
export function refsIn(v: unknown, at: string = ""): { ref: string; at: string }[] {
  const out: { ref: string; at: string }[] = [];
  const walk = (x: unknown, p: string) => {
    if (typeof x === "string") {
      if (x.startsWith("$")) out.push({ ref: x, at: p });
    } else if (isLiteralWrapper(x)) {
      return;
    } else if (Array.isArray(x)) {
      x.forEach((y, i) => walk(y, `${p}[${i}]`));
    } else if (isObj(x)) {
      for (const [k, y] of Object.entries(x)) walk(y, p ? `${p}.${k}` : k);
    }
  };
  walk(v, at);
  return out;
}

/** a copy of a value with every string reference passed through `fn` (objects / arrays walked, `$literal` kept);
 *  `at` = where the value sits ("steps[2].with"), extended per key / index for `fn` */
export function mapRefs(v: unknown, fn: (ref: string, at: string) => unknown, at: string = ""): unknown {
  if (typeof v === "string") return isRef(v) ? fn(v, at) : v;
  if (isLiteralWrapper(v)) return v;
  if (Array.isArray(v)) return v.map((x, i) => mapRefs(x, fn, `${at}[${i}]`));
  if (isObj(v)) {
    const out: Obj = {};
    for (const [k, x] of Object.entries(v)) out[k] = mapRefs(x, fn, at ? `${at}.${k}` : k);
    return out;
  }
  return v;
}

/** a literal value made safe to sit in a field: wrapped in `{ $literal }` when it holds anything a resolver would
 *  read as a reference (a string starting with "$", a `$literal` wrapper) — otherwise as is */
export function literalSafe(v: unknown): unknown {
  const risky = (x: unknown): boolean =>
    typeof x === "string"
      ? x.startsWith("$")
      : isLiteralWrapper(x)
        ? true
        : Array.isArray(x)
          ? x.some(risky)
          : isObj(x)
            ? Object.values(x).some(risky)
            : false;
  return risky(v) ? { $literal: v } : v;
}

/** a run's input values with the declared defaults under them (an undefined value is not a value) */
export function withDefaults(inputs: readonly Pick<InputSpec, "key" | "default">[], values: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const x of inputs) if (x.default !== undefined) out[x.key] = x.default;
  for (const [k, v] of Object.entries(values ?? {})) if (v !== undefined) out[k] = v;
  return out;
}

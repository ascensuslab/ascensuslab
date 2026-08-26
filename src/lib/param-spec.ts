// Shared engine for generated worker-parameter surfaces (Phase N).
// The specs are GENERATED from each worker's node_schema.json (comfyui-test-bench:
// `list_params <pkg> --json`, slimmed) — enums and ranges are literally what
// ComfyUI accepts, so a bad value fails here in milliseconds instead of on a
// paid worker. Faceswap and the wan/scail video surfaces all run through this.

export type ParamSpec = {
  param: string;
  type: "COMBO" | "FLOAT" | "INT" | "BOOLEAN" | "STRING";
  options: string[] | null;
  dynamic: boolean;
  min: number | null;
  max: number | null;
  default: unknown;
  note: string | null;
};

/** Validate one override against its spec entry. Returns an error string or null. */
export function checkParamValue(p: ParamSpec, value: unknown): string | null {
  switch (p.type) {
    case "BOOLEAN":
      return typeof value === "boolean" ? null : `${p.param}: expected true/false`;
    case "INT":
    case "FLOAT": {
      const n = Number(value);
      if (!Number.isFinite(n)) return `${p.param}: expected a number`;
      if (p.type === "INT" && !Number.isInteger(n)) return `${p.param}: expected an integer`;
      if (p.min != null && n < p.min) return `${p.param}: ${n} is below the minimum ${p.min}`;
      if (p.max != null && n > p.max) return `${p.param}: ${n} is above the maximum ${p.max}`;
      return null;
    }
    case "COMBO":
      if (typeof value !== "string") return `${p.param}: expected a string`;
      if (!p.dynamic && p.options && !p.options.includes(value)) {
        return `${p.param}: "${value}" is not one of ${p.options.slice(0, 8).join(", ")}${p.options.length > 8 ? ", …" : ""}`;
      }
      return null;
    default:
      return typeof value === "string" ? null : `${p.param}: expected a string`;
  }
}

/**
 * Validate a flat {dotted param -> value} override map and nest it into the
 * worker's params shape ({sampler: {denoise: …}, …, prompt}). Unknown or
 * blocked keys are hard errors — nothing unvetted reaches a worker.
 */
export function buildNestedParams(
  spec: ParamSpec[],
  blocked: Set<string>,
  overrides: Record<string, unknown>,
): { ok: true; params: Record<string, unknown> } | { ok: false; error: string } {
  const byName = new Map(spec.map((p) => [p.param, p]));
  const nested: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined || value === null || value === "") continue;
    if (blocked.has(key)) return { ok: false, error: `${key} is not adjustable here` };
    const p = byName.get(key);
    if (!p) return { ok: false, error: `unknown parameter: ${key}` };
    const err = checkParamValue(p, value);
    if (err) return { ok: false, error: err };
    if (key.includes(".")) {
      const [group, leaf] = key.split(".", 2);
      const g = (nested[group] ??= {}) as Record<string, unknown>;
      g[leaf] = value;
    } else {
      nested[key] = value;
    }
  }
  return { ok: true, params: nested };
}

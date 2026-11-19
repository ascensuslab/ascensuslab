// Workflows — a script step's ports: what the step takes and gives, declared on its `with.ports` in the outline
// ({ "inputs": [{ key, type, label?, optional? }], "outputs": [{ key, type, label? }] }). The recipe runtime's code()
// passes only the declared inputs in and keeps only the declared outputs (src/lib/recipes/runtime.ts); the script node
// reads them for the step's exact shape (nodes/script.ts). Pure.

import { KEY_RE, OUTPUT_TYPES, type OutputType } from "@/lib/workflows/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

export const SCRIPT_PORT_LIMIT = 20;
/** the script's own fields — never an input's key */
export const SCRIPT_OWN_KEYS: readonly string[] = ["code", "ports"];
export type ScriptPort = { key: string; type: OutputType; label?: string; optional?: boolean };
const LABEL_MAX = 80;
const TYPES = OUTPUT_TYPES as readonly string[];

/** `ports` read and checked (the contract's rules); every problem at once, joined. Pure. */
export function readPorts(v: unknown): { ok: true; inputs: ScriptPort[]; outputs: ScriptPort[] } | { ok: false; error: string } {
  const shapeWords = '`ports` is an object: { "inputs": [{ "key", "type", "label"?, "optional"? }…], "outputs": [{ "key", "type", "label"? }…] }';
  if (!isObj(v)) return { ok: false, error: shapeWords };
  const problems: string[] = [];
  for (const k of Object.keys(v)) if (k !== "inputs" && k !== "outputs") problems.push(`\`ports\` takes "inputs" and "outputs" only — not "${k}"`);
  const read = (side: "inputs" | "outputs"): ScriptPort[] => {
    const list = v[side] ?? [];
    const at = `ports.${side}`;
    const fields = side === "inputs" ? ["key", "type", "label", "optional"] : ["key", "type", "label"];
    if (!Array.isArray(list)) {
      problems.push(`\`${at}\` is a list of { ${fields.join(", ")} }`);
      return [];
    }
    if (list.length > SCRIPT_PORT_LIMIT) problems.push(`\`${at}\` declares ${list.length} ports — at most ${SCRIPT_PORT_LIMIT}`);
    const out: ScriptPort[] = [];
    const seen = new Set<string>();
    list.forEach((p, i) => {
      const here = `${at}[${i}]`;
      if (!isObj(p)) {
        problems.push(`\`${here}\` is { ${fields.join(", ")} }`);
        return;
      }
      const extra = Object.keys(p).filter((k) => !fields.includes(k));
      if (extra.length) problems.push(`\`${here}\` takes ${fields.join(", ")} — not ${extra.map((k) => `"${k}"`).join(", ")}`);
      let good = true;
      const key = p.key;
      if (typeof key !== "string" || !KEY_RE.test(key) || key === "__proto__") {
        problems.push(`\`${here}.key\` ${typeof key === "string" ? `"${key}" ` : ""}is not a key — a letter or _ first, then letters, digits, _ or -, at most 40 characters`);
        good = false;
      } else if (side === "inputs" && SCRIPT_OWN_KEYS.includes(key)) {
        problems.push(`\`${here}.key\` "${key}" is the script's own field — name the input otherwise`);
        good = false;
      } else if (seen.has(key)) {
        problems.push(`\`${here}.key\` "${key}" is declared twice`);
        good = false;
      } else seen.add(key);
      if (typeof p.type !== "string" || !TYPES.includes(p.type)) {
        problems.push(`\`${here}.type\` ${typeof p.type === "string" ? `"${p.type}" ` : ""}is not a type — one of ${OUTPUT_TYPES.join(", ")}`);
        good = false;
      }
      if (p.label !== undefined && (typeof p.label !== "string" || p.label.length > LABEL_MAX)) {
        problems.push(`\`${here}.label\` is text of at most ${LABEL_MAX} characters`);
        good = false;
      }
      if (side === "inputs" && p.optional !== undefined && typeof p.optional !== "boolean") {
        problems.push(`\`${here}.optional\` is true or false`);
        good = false;
      }
      if (!good || extra.length) return;
      out.push({
        key: key as string,
        type: p.type as OutputType,
        ...(typeof p.label === "string" && p.label.trim() ? { label: p.label } : {}),
        ...(side === "inputs" && p.optional === true ? { optional: true } : {}),
      });
    });
    return out;
  };
  const inputs = read("inputs");
  const outputs = read("outputs");
  return problems.length ? { ok: false, error: problems.join("; ") } : { ok: true, inputs, outputs };
}


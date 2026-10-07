// Workflows node `script` (docs/WORKFLOWS_RAW.md "The contract" §script, S1 2026-10-07 — Daniel: "there's a script that
// is also working with the Gemini prompt, so a node would also need to accept some sort of script"; "the agent can
// also change the script — we can build workflows from scratch"). PURE, free, instant: every piece of logic around a
// call (building a message, checking an answer, merging, assembling the next prompt) is a script whose code is in the
// open — nothing a workflow does lives in code behind a name. SERVER ONLY (the sandbox is node:vm).
// `with`:
//   code         the source of ONE synchronous JavaScript function expression — `(inputs) => { … return { … } }` or
//                `function (inputs) { … }` — evaluated as `(<code>)`; it gets ONE argument, the declared inputs by
//                key, and returns a plain object; each declared output = result[key] (undefined → null, undeclared
//                keys dropped). A syntax error, a throw, a promise, a non-object = the step FAILS with the words
//                (`Script: <message>` + the line when known) — never retried (a script is deterministic).
//   ports        { "inputs": [{ key, type, label?, optional? }], "outputs": [{ key, type, label? }] } — key = KEY_RE,
//                type ∈ OUTPUT_TYPES, ≤ 20 each, keys unique, no input named `code` / `ports` (readPorts).
//   <input key>  every declared input: a reference or a literal (required unless `optional: true`).
// The node is OPEN ("*" in and out — validate.ts ANY_FIELD); its EXACT ports are the declared ones (`shape`,
// `shapeBy: ["ports"]`): the validator (resolveShapes) checks the wired keys, the required ones and the types against
// the declaration and `$steps.<k>.outputs.<o>` against the declared outputs; `shape` also compiles a literal `code`
// (checkScript) and reports a syntax error at `code` with its line. The run: src/lib/workflows/sandbox.ts (a fresh
// locked context, JSON in and out, 5 s, 16 MiB) — no network, no clock, no timers: the only way to the outside world
// is an llm, a model or a gpu node.

import { checkScript, runScript, SCRIPT_LIMITS } from "@/lib/workflows/sandbox";
import {
  KEY_RE, OUTPUT_TYPES, isLiteralWrapper,
  type NodeDef, type NodeInput, type NodeOutput, type NodeShape, type NodeStartResult, type OutputType, type Widget,
} from "@/lib/workflows/types";
import { ANY_FIELD } from "@/lib/workflows/validate";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const F = (name: string, kind: NodeInput["kind"], label: string, description: string, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label, description, kind, required: false, ...more });
/** a field's value as written: `{ $literal }` unwrapped */
const plain = (v: unknown): unknown => (isLiteralWrapper(v) ? v.$literal : v);
const isRefText = (v: unknown): v is string => typeof v === "string" && v.startsWith("$");

// ── the ports ────────────────────────────────────────────────────────────────────────────────────────────────────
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

/** a declared input as the field the validator, the form and the canvas read (kind / accept / widget by its type) */
const PORT_FIELD: Record<OutputType, { kind: NodeInput["kind"]; widget: Widget; accept?: NodeInput["accept"] }> = {
  text: { kind: "textarea", widget: "textarea" },
  number: { kind: "number", widget: "number" },
  boolean: { kind: "boolean", widget: "checkbox" },
  image: { kind: "upload", widget: "upload", accept: "image" },
  video: { kind: "upload", widget: "upload", accept: "video" },
  audio: { kind: "upload", widget: "upload", accept: "audio" },
  file: { kind: "upload", widget: "upload", accept: "any" },
  images: { kind: "uploads", widget: "uploads", accept: "image" },
  videos: { kind: "uploads", widget: "uploads", accept: "video" },
  files: { kind: "uploads", widget: "uploads", accept: "any" },
  json: { kind: "json", widget: "json" },
  job: { kind: "json", widget: "json" },
  any: { kind: "json", widget: "json" },
};
function portField(p: ScriptPort): NodeInput {
  const f = PORT_FIELD[p.type];
  return F(p.key, f.kind, p.label ?? p.key, `A declared input of the script (${p.type}${p.optional ? ", optional" : ""}).`, {
    required: !p.optional,
    ...(p.optional ? { nullable: true } : {}),
    ...(f.accept ? { accept: f.accept } : {}),
    widget: f.widget,
  });
}

// ── the base (types.ts NodeDef.inputs / outputs) ────────────────────────────────────────────────────────────────
// the code field has no widget of its own yet: WIDGETS holds no "code" (NOTES §Glue — Fable adds it)
const CODE_FIELD = F("code", "textarea", "Code",
  "One synchronous JavaScript function, (inputs) => { … return { … } }: it gets the declared inputs by key and returns an "
  + "object holding the declared outputs. Runs on the server in a sandbox — no network, no clock, no timers, at most 5 s.",
  { required: true, widget: "code" }); // the widget: types.ts WIDGETS "code" (Fable glue, 2026-10-07)
const PORTS_FIELD = F("ports", "json", "Ports",
  `What the script takes and gives: { "inputs": [{ "key", "type", "label"?, "optional"? }], "outputs": [{ "key", "type", "label"? }] } `
  + `— the types: ${OUTPUT_TYPES.join(", ")}; at most ${SCRIPT_PORT_LIMIT} each.`,
  { required: true, widget: "json" });
const SCRIPT_INPUTS: NodeInput[] = [
  CODE_FIELD,
  PORTS_FIELD,
  // the open field (validate.ts ANY_FIELD): every other key is one of the declared inputs
  F(ANY_FIELD, "json", "A declared input", "One of the inputs `ports` declares, by its key (a reference or a value).", { hidden: true }),
];
const SCRIPT_OUTPUTS: NodeOutput[] = [{ key: ANY_FIELD, type: "any", description: "the declared outputs (ports.outputs)" }];

// ── the shape ────────────────────────────────────────────────────────────────────────────────────────────────────
export const SCRIPT_SELECTORS = ["ports"] as const;

/** The script's EXACT ports for its fields (types.ts NodeShape): `code`, `ports`, then the declared inputs (kind by
 *  type, required unless optional); the outputs = the declared ones. `ports` unreadable → the problem at `ports`;
 *  a literal `code` checkScript refuses → the problem at `code` with its line; `ports` a reference → the base with a
 *  note (the validator says the same before asking); `code` a reference → the exact ports with a note (it is compiled
 *  when the run reaches the step). Pure, synchronous. */
export function scriptShapeFor(w: Record<string, unknown>): NodeShape {
  const portsV = plain(w.ports);
  const codeV = plain(w.code);
  if (isRefText(portsV)) {
    return {
      inputs: SCRIPT_INPUTS,
      outputs: SCRIPT_OUTPUTS,
      model: null,
      problemAt: "ports",
      note: "`ports` is a reference — the script's ports are known when the run reaches it; checked against the node's base (any field taken).",
    };
  }
  // no ports yet: the base (the validator's own check says `ports` is required)
  if (portsV === undefined || portsV === null) return { inputs: SCRIPT_INPUTS, outputs: SCRIPT_OUTPUTS, model: null };
  const ports = readPorts(portsV);
  if (!ports.ok) return { inputs: [CODE_FIELD, PORTS_FIELD], outputs: [], model: null, problemAt: "ports", problems: [ports.error] };
  const inputs: NodeInput[] = [CODE_FIELD, PORTS_FIELD, ...ports.inputs.map(portField)];
  const outputs: NodeOutput[] = ports.outputs.map((o) => ({ key: o.key, type: o.type, ...(o.label ? { description: o.label } : {}) }));
  const names = new Set(inputs.map((f) => f.name));
  const declared = ports.inputs.map((p) => p.key).join(", ") || "none";
  const refused: Record<string, string> = {};
  for (const k of Object.keys(w)) {
    if (!names.has(k)) refused[k] = `"${k}" is not an input of this script — its inputs: ${declared} (declare it in \`ports\`).`;
  }
  const withRefused = Object.keys(refused).length ? { refused } : {};
  if (isRefText(codeV)) {
    return { inputs, outputs, model: null, ...withRefused, problemAt: "code", note: "`code` is a reference — it is compiled when the run reaches this step." };
  }
  if (codeV !== undefined && codeV !== null) {
    const problem =
      typeof codeV !== "string"
        ? "`code` is text: one JavaScript function, (inputs) => { … return { … } }."
        : (() => {
            const c = checkScript(codeV);
            return c.ok ? null : `Script: ${c.error}${c.line ? ` (line ${c.line})` : ""}`;
          })();
    if (problem) return { inputs, outputs, model: null, ...withRefused, problemAt: "code", problems: [problem] };
  }
  return { inputs, outputs, model: null, ...withRefused };
}

// ── the node ─────────────────────────────────────────────────────────────────────────────────────────────────────
/** a step's time for its script: the contract's 5 s, less when the caller's deadline is closer (½ s kept for the save) */
const runBudgetMs = (deadlineMs: number, now: number) => Math.max(1, Math.min(SCRIPT_LIMITS.timeoutMs, Math.floor(deadlineMs - now - 500)));

export const scriptNode: NodeDef = {
  kind: "script",
  title: "Script",
  description: "A JavaScript function, (inputs) => outputs, written in the open: it takes the inputs its ports declare and "
    + "returns the outputs they name — building a message, checking an answer, merging, assembling the next prompt. It runs "
    + "on the server in a sandbox with no network, no clock and no timers, at most 5 s: the only way to the outside world "
    + "is an LLM, a model or a GPU node. Free.",
  paid: false,
  timeoutS: 30,
  maxTimeoutS: 120,
  retryable: false,
  minStartLeftMs: 5_000,
  inputs: SCRIPT_INPUTS,
  outputs: SCRIPT_OUTPUTS,
  shape: (w) => scriptShapeFor(w),
  shapeBy: [...SCRIPT_SELECTORS],
  estimate: () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" }),
  start: async (ctx, w): Promise<NodeStartResult> => {
    try {
      const ports = readPorts(w.ports);
      if (!ports.ok) return { ok: false, status: 400, error: ports.error };
      if (typeof w.code !== "string" || !w.code.trim()) {
        return { ok: false, status: 400, error: "The script needs `code`: one JavaScript function, (inputs) => { … return { … } }." };
      }
      // the declared inputs only, by key (a missing optional one → null); defineProperty keeps any key an own field
      const inputs: Obj = {};
      for (const p of ports.inputs) {
        const v = hasOwn(w, p.key) ? w[p.key] : undefined;
        if ((v === undefined || v === null) && !p.optional) {
          return { ok: false, status: 400, error: `"${p.key}" is missing — the script's ports declare it as a required input.` };
        }
        Object.defineProperty(inputs, p.key, { value: v ?? null, enumerable: true, writable: true, configurable: true });
      }
      const r = runScript({ code: w.code, inputs, timeoutMs: runBudgetMs(ctx.deadlineMs, ctx.now()) });
      // the code's own fault (it does not compile, or gives no object) is a 422; a throw, the time or the size a 500
      if (!r.ok) return { ok: false, status: r.kind === "syntax" || r.kind === "shape" ? 422 : 500, error: r.error };
      const outputs: Obj = {};
      for (const o of ports.outputs) {
        const v = hasOwn(r.outputs, o.key) ? r.outputs[o.key] : null;
        Object.defineProperty(outputs, o.key, { value: v ?? null, enumerable: true, writable: true, configurable: true });
      }
      return { ok: true, outputs, usd: 0 };
    } catch (e) {
      return { ok: false, status: 500, error: e instanceof Error ? e.message : String(e) };
    }
  },
};

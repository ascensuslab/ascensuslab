// Workflows node `script`: a step of a recipe's outline whose logic runs inside the recipe, in-process (the recipe's
// code() step — src/lib/recipes/runtime.ts — with the function from src/lib/workflows/builtins/scripts/). The outline
// keeps the code in the open (History shows it) and declares the step's ports. `with`:
//   code         the source of the step's one synchronous JavaScript function, `(inputs) => { … return { … } }`.
//   ports        { "inputs": [{ key, type, label?, optional? }], "outputs": [{ key, type, label? }] } — key = KEY_RE,
//                type ∈ OUTPUT_TYPES, ≤ 20 each, keys unique, no input named `code` / `ports` (ports.ts readPorts).
//   <input key>  every declared input: a reference or a literal (required unless `optional: true`).
// The node is OPEN ("*" in and out — validate.ts ANY_FIELD); its EXACT ports are the declared ones (`shape`,
// `shapeBy: ["ports"]`): the validator (resolveShapes) checks the wired keys, the required ones and the types against
// the declaration and `$steps.<k>.outputs.<o>` against the declared outputs. A script step is never started as a node:
// only its recipe runs it.

import { readPorts, SCRIPT_PORT_LIMIT, type ScriptPort } from "@/lib/workflows/ports";
import {
  OUTPUT_TYPES, isLiteralWrapper,
  type NodeDef, type NodeInput, type NodeOutput, type NodeShape, type OutputType, type Widget,
} from "@/lib/workflows/types";
import { ANY_FIELD } from "@/lib/workflows/validate";

const F = (name: string, kind: NodeInput["kind"], label: string, description: string, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label, description, kind, required: false, ...more });
/** a field's value as written: `{ $literal }` unwrapped */
const plain = (v: unknown): unknown => (isLiteralWrapper(v) ? v.$literal : v);
const isRefText = (v: unknown): v is string => typeof v === "string" && v.startsWith("$");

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
const CODE_FIELD = F("code", "textarea", "Code",
  "One synchronous JavaScript function, (inputs) => { … return { … } }: it gets the declared inputs by key and returns an "
  + "object holding the declared outputs. Its recipe runs it.",
  { required: true, widget: "code" });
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
 *  `code` not text → the problem at `code`; `ports` a reference → the base with a note (the validator says the same
 *  before asking); `code` a reference → the exact ports with a note. Pure, synchronous. */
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
    return { inputs, outputs, model: null, ...withRefused, problemAt: "code", note: "`code` is a reference — the outline shows it as written." };
  }
  if (codeV !== undefined && codeV !== null && typeof codeV !== "string") {
    return { inputs, outputs, model: null, ...withRefused, problemAt: "code", problems: ["`code` is text: one JavaScript function, (inputs) => { … return { … } }."] };
  }
  return { inputs, outputs, model: null, ...withRefused };
}

// ── the node ─────────────────────────────────────────────────────────────────────────────────────────────────────
export const SCRIPT_NOT_A_NODE = "A script step runs inside its recipe, never on its own.";

export const scriptNode: NodeDef = {
  kind: "script",
  title: "Script",
  description: "A JavaScript function, (inputs) => outputs, written in the open: it takes the inputs its ports declare and "
    + "returns the outputs they name — building a message, checking an answer, merging, assembling the next prompt. Its "
    + "recipe runs it on the server, in-process. Free.",
  paid: false,
  timeoutS: 30,
  maxTimeoutS: 120,
  retryable: false,
  inputs: SCRIPT_INPUTS,
  outputs: SCRIPT_OUTPUTS,
  shape: (w) => scriptShapeFor(w),
  shapeBy: [...SCRIPT_SELECTORS],
  estimate: () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" }),
  start: async () => ({ ok: false, status: 400, error: SCRIPT_NOT_A_NODE }),
};

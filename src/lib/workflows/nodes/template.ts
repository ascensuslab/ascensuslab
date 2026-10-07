// Workflows node `template` (docs/WORKFLOWS.md §4 NN, 2026-10-07; RAW, docs/WORKFLOWS_RAW.md, 2026-10-07 S2 — Daniel:
// "everything needs to be raw … we have to see every call exactly how it is") — PURE, free, instant: plain text with
// `{{key}}` blanks in, the filled text out. That is all it does now: the named renderers (wan.merge_analysis /
// wan.compose / wan.settings, carousel.pose / carousel.slide_prompt, swap.system_prompt / swap.final_prompt) are GONE
// from the node — every piece of logic around a call is a script node whose code is in the open (the system workflows
// carry it as scripts; the functions themselves stay in src/lib/wan/**, src/lib/carousel/**, src/lib/swapPrompt.ts for
// the old bars until Daniel retires them). Anything with repetition or rules is a script; a template is the simple case.
//   text      the template; `{{key}}` / `{{ key.path.0 }}` → the value of with[key] (or with.vars[key]) — strings as they
//             are, null / missing → "", anything else as JSON; a key the step has no value for is an error (a typo
//             would otherwise reach the model as "{{angle}}"). A tiny renderer of its own — NOT wan/render.ts (that one
//             is the Wan templates' grammar). The llm node renders its `system` / `user` with the same function.
//   renderer  optional, "text" (the only one; kept so a definition written with `renderer: "text"` stays valid —
//             anything else is refused in words: the named renderers are gone).

import type { NodeDef, NodeInput, NodeStartResult } from "@/lib/workflows/types";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const F = (name: string, kind: NodeInput["kind"], label: string, description: string, more: Partial<NodeInput> = {}): NodeInput =>
  ({ name, label, description, kind, required: false, ...more });

// ── the `{{key}}` renderer (shared with the llm node) ────────────────────────────────────────────────────────
/** `{{ key }}` or `{{ key.path.0 }}` — an identifier, then dotted object keys / list indexes */
const TOKEN_RE = /\{\{\s*([A-Za-z_][\w-]*(?:\.[\w-]+)*)\s*\}\}/g;

function lookup(scope: Obj, path: string): { found: boolean; value: unknown } {
  const [head, ...rest] = path.split(".");
  const vars = isObj(scope.vars) ? scope.vars : {};
  let value: unknown;
  if (Object.prototype.hasOwnProperty.call(scope, head)) value = scope[head];
  else if (Object.prototype.hasOwnProperty.call(vars, head)) value = vars[head];
  else return { found: false, value: undefined };
  for (const seg of rest) {
    if (Array.isArray(value) && /^\d+$/.test(seg)) value = value[Number(seg)];
    else if (isObj(value) && Object.prototype.hasOwnProperty.call(value, seg)) value = value[seg];
    else return { found: true, value: undefined };
  }
  return { found: true, value };
}
/** a value as it lands in the text: strings as they are, null / missing → "", anything else as JSON */
const asText = (v: unknown): string => (typeof v === "string" ? v : v === null || v === undefined ? "" : JSON.stringify(v));

/** `text` with every `{{key}}` replaced by the value of scope[key] (else scope.vars[key]); a key the scope does not
 *  have is an error (a typo would otherwise reach the model as "{{angle}}"). Pure. */
export function renderTemplate(text: string, scope: Obj): { ok: true; text: string } | { ok: false; error: string } {
  const missing: string[] = [];
  const out = text.replace(TOKEN_RE, (_m, path: string) => {
    const hit = lookup(scope, path);
    if (!hit.found) {
      missing.push(path);
      return "";
    }
    return asText(hit.value);
  });
  if (missing.length) {
    const list = [...new Set(missing)].map((k) => `{{${k}}}`).join(", ");
    return { ok: false, error: `The text uses ${list}, which this step has no value for — add ${missing.length > 1 ? "them" : "it"} to the step's fields.` };
  }
  return { ok: true, text: out };
}

// ── the one renderer ──────────────────────────────────────────────────────────────────────────────────────────
export const TEMPLATE_RENDERERS = ["text"] as const;
export type TemplateRenderer = (typeof TEMPLATE_RENDERERS)[number];

type Out = { ok: true; outputs: Obj } | { ok: false; error: string };
const bad = (error: string): Out => ({ ok: false, error });

/** The words for a renderer that is not "text" (the named renderers went on 2026-10-07 — RAW). */
export const gonerRendererWords = (renderer: unknown) =>
  `No renderer "${String(renderer)}" — a template only fills text now ("text"); the named renderers are gone: logic around a call is a script step whose code is in the open.`;

/** The template on the resolved fields → { text }, or the refusal in words. Pure. */
export function renderWith(w: Obj): Out {
  const renderer = w.renderer === undefined || w.renderer === null || w.renderer === "" ? "text" : w.renderer;
  if (renderer !== "text") return bad(gonerRendererWords(renderer));
  if (typeof w.text !== "string") return bad("The template needs `text`.");
  const r = renderTemplate(w.text, w);
  return r.ok ? { ok: true, outputs: { text: r.text } } : bad(r.error);
}

export const templateNode: NodeDef = {
  kind: "template",
  title: "Template",
  description: "Fills plain text: {{key}} takes the value of the step's field `key` (or vars.key). Anything with repetition or rules is a script step. Free.",
  paid: false,
  timeoutS: 10,
  maxTimeoutS: 60,
  retryable: false,
  inputs: [
    F("renderer", "select", "Renderer", "Always \"text\" (the only one; may be left out).", {
      default: "text",
      options: TEMPLATE_RENDERERS.map((r) => ({ value: r, label: r })),
      widget: "select",
      advanced: true,
    }),
    F("text", "textarea", "Text", "The template; {{key}} takes the value of the step's field `key` (or vars.key).", { required: true, widget: "textarea", maxLength: 100_000 }),
    F("vars", "json", "Values", "Values for {{key}} besides the step's own fields.", { widget: "json" }),
  ],
  outputs: [{ key: "text", type: "text", description: "the filled text" }],
  estimate: () => ({ usd: 0, estimated: false, text: "free", paidBy: "none" }),
  start: async (_ctx, inputs): Promise<NodeStartResult> => {
    try {
      const r = renderWith(inputs);
      return r.ok ? { ok: true, outputs: r.outputs } : { ok: false, status: 400, error: r.error };
    } catch (e) {
      return { ok: false, status: 500, error: e instanceof Error ? e.message : String(e) };
    }
  },
};

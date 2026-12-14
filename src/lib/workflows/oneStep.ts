// Workflows — the ONE-STEP definitions (PV1, 2026-10-30 — Daniel: "everything needs to be reproducible with workflows …
// we input the images, we describe them with an OpenRouter LLM, and then we generate with Atlas"; docs/MODELS.md
// "Providers (PV1)"). "A model is a one-step workflow": its fields become the workflow's inputs and one step runs it. The
// Playground's Run sends exactly this definition (POST /api/workflows/run-definition), and "Use in a workflow" opens the
// same one in the editor (/workflows/new?model=<id> · ?llm=<id>), so what ran is what can be saved.
//   inputFromField(f)            a model field → the input the Run sheet asks for (moved from the editor's
//                                useEditorState.ts). A list of objects (Wan's refers [{ url, type }] — `itemObject`) and a
//                                sound slot (the app sends a sound as a data: URI, ≤ 3 MB — the run core stores it) are
//                                `json`: a file input takes a URL on our storage only (presets.ts), so either would be
//                                refused before the run.
//   modelDefinition(m, { advanced? })   the media model's one step (`model`): its visible fields as inputs (the
//                                schema's advanced ones too with `advanced` — the Playground's form shows them; the
//                                editor's "New from a model" keeps them off), one Model step, its kind as the output
//   llmDefinition(m, fields)     a chat model's one step (`llm`): the page's fields as inputs (llmPageView.llmPageFields —
//                                the node's own ports for that model), one LLM step, the answer as `text` + `json`
// Pure and client-safe (types only): the Playground, the editor and the goldens import it.

import type { CatalogModel, FieldSpec, LlmEntry } from "@/lib/models/types";
import type { InputSpec, StepSpec, WorkflowDefinition } from "@/lib/workflows/types";

const fileType = (accept: FieldSpec["accept"]): "image" | "video" | "audio" | "file" =>
  accept === "video" ? "video" : accept === "audio" ? "audio" : accept === "image" ? "image" : "file";

/** OW1 (2026-12-14): a select's default only when it is one of its options — a default the field cannot hold (GPT Image
 *  2.6 Flare Edit's size "1024x1024", left out of its own list) made the definition invalid, so every run was refused */
const offered = (f: FieldSpec, def: unknown): boolean => def !== undefined && (f.options ?? []).some((o) => o.value === def);

/** a model field → the input the Run sheet asks for (a one-step workflow from a model); null = none */
export function inputFromField(f: FieldSpec): InputSpec | null {
  const base = {
    key: f.name,
    label: (f.label || f.name).slice(0, 80),
    ...(f.required ? { required: true } : {}),
    ...(f.description ? { description: f.description.slice(0, 300) } : {}),
    ...(f.advanced ? { advanced: true } : {}),
  };
  const def = f.default;
  switch (f.kind) {
    case "upload":
      // PV1: a sound rides as a data: URI in the app (no upload route takes audio) — a file input would refuse it
      if (f.accept === "audio") return { ...base, type: "json" };
      return { ...base, type: fileType(f.accept) };
    case "uploads":
      // PV1: a list of objects (Wan's refers [{ url, type }]) or of sounds — json (a list of files takes URLs only)
      if (f.itemObject || f.accept === "audio") return { ...base, type: "json" };
      return { ...base, type: "list", item: fileType(f.accept), ...(f.maxItems ? { maxItems: f.maxItems } : {}) };
    case "text":
    case "textarea":
      return { ...base, type: "text", ...(f.maxLength ? { maxLength: f.maxLength } : {}), ...(typeof def === "string" && def ? { default: def } : {}) };
    case "integer":
    case "number":
    case "slider":
      if (f.options?.length) return { ...base, type: "select", options: f.options.map((o) => o.value), ...(offered(f, def) ? { default: def } : {}) };
      return { ...base, type: "number", ...(f.min !== undefined ? { min: f.min } : {}), ...(f.max !== undefined ? { max: f.max } : {}), ...(typeof def === "number" ? { default: def } : {}) };
    case "boolean":
      return { ...base, type: "boolean", ...(typeof def === "boolean" ? { default: def } : {}) };
    case "select":
      return { ...base, type: "select", options: (f.options ?? []).map((o) => o.value), ...(offered(f, def) ? { default: def } : {}) };
    default:
      return { ...base, type: "json" };
  }
}

const inputsOfFields = (fields: readonly FieldSpec[]): InputSpec[] => fields.map(inputFromField).filter((x): x is InputSpec => !!x);
const refsOf = (inputs: readonly InputSpec[]) => Object.fromEntries(inputs.map((i) => [i.key, `$inputs.${i.key}`]));

/** "a model is a one-step workflow": its visible fields as inputs (the advanced ones too with `advanced` — the
 *  Playground's form), one Model step, its kind as the output */
export function modelDefinition(m: Pick<CatalogModel, "id" | "name" | "kind" | "fields">, opts: { advanced?: boolean } = {}): WorkflowDefinition {
  const fields = m.fields.filter((f) => !f.hidden && (opts.advanced === true || !f.advanced));
  const inputs = inputsOfFields(fields);
  const step: StepSpec = { key: "run", kind: "model", title: `Model · ${m.name}`, with: { model: m.id, ...refsOf(inputs) } };
  return { name: m.name.slice(0, 80), version: 1, inputs, steps: [step], outputs: [{ key: m.kind, from: `$steps.run.outputs.${m.kind}` }] };
}

/** A chat model as a one-step workflow: `fields` = the page's (llmPageView.llmPageFields — the llm node's own ports for
 *  this model, less model / parts / vars / usdOnRow) as inputs, one LLM step on the model, the answer as text + json. */
export function llmDefinition(m: Pick<LlmEntry, "modelId" | "name">, fields: readonly FieldSpec[]): WorkflowDefinition {
  const inputs = inputsOfFields(fields.filter((f) => !f.hidden));
  const step: StepSpec = { key: "run", kind: "llm", title: `LLM · ${m.name}`, with: { model: m.modelId, ...refsOf(inputs) } };
  return {
    name: m.name.slice(0, 80),
    version: 1,
    inputs,
    steps: [step],
    outputs: [
      { key: "text", from: "$steps.run.outputs.text" },
      { key: "json", from: "$steps.run.outputs.json" },
    ],
  };
}

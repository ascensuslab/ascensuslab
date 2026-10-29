// Workflows — export and import (docs/WORKFLOWS.md §4 "PP", 2026-10-07 — decided: "a workflow exports without
// values"). An export is the DEFINITION only, wrapped as `WorkflowExport` { schema: 1, app: <the brand's slug>,
// exportedAt, definition } — built-ins export too (their slug kept). Pure and client-safe (the editor's Export /
// Import, the MCP's export_workflow / import_workflow).
//   • exportWorkflow(def, now?) — the definition's own keys only (whatever else rode along — a row's id, user_id,
//     a preset's values — stays behind, at every level: the definition, each input, step and output), and no
//     picture default on an input (a picture is the user's: an asset id or a file of theirs means nothing in
//     another account — presets.ts's pictureKind decides which inputs hold pictures). Everything else is kept as
//     written: the steps' fields (a pinned model id, an LLM's texts, a script's code) are the workflow's logic.
//   • importWorkflow(json, registry, validate = validateDefinition, opts?) — a file (its text or the parsed object):
//     the shape first (an object · `app` the brand's slug or "realstagram" · `schema` 1 · a `definition` object; every
//     problem at once, in words), then `validate(definition, registry, opts)` — whose error paths come back prefixed
//     "definition." so every path in the answer is the file's. Nothing is saved here (the caller saves an `ok`
//     answer's definition — the expanded, validated one).

import { BRAND, isOwnExportApp } from "@/lib/brand";
import { pictureKind } from "./presets";
import {
  EXPORT_SCHEMA,
  InputSpecSchema,
  OutputSpecSchema,
  StepSpecSchema,
  type NodeRegistry,
  type ValidationError,
  type ValidationResult,
  type WorkflowDefinition,
  type WorkflowExport,
} from "./types";
import { validateDefinition } from "./validate";

/** the `app` an export names (BR1: the brand's slug — Realstagram: "realstagram"); an import takes it and the legacy
 *  "realstagram" (brand.ts isOwnExportApp — a file made before a copy) */
export const EXPORT_APP: string = BRAND.slug;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
/** `o` with only `keys` (the schema's own) */
const only = (o: unknown, keys: readonly string[]): Obj => {
  const src = isObj(o) ? o : {};
  const out: Obj = {};
  for (const k of keys) if (src[k] !== undefined) out[k] = src[k];
  return out;
};
const DEFINITION_KEYS = ["name", "slug", "version", "description", "inputs", "steps", "outputs"] as const;
const INPUT_KEYS = Object.keys(InputSpecSchema.shape);
const STEP_KEYS = Object.keys(StepSpecSchema.shape);
const OUTPUT_KEYS = Object.keys(OutputSpecSchema.shape);

/** The file for `def` (see the header). `now` = the export's time (a test pins it). */
export function exportWorkflow(def: WorkflowDefinition, now: Date = new Date()): WorkflowExport {
  const d = only(clone(def), DEFINITION_KEYS);
  const inputs = (Array.isArray(d.inputs) ? d.inputs : []).map((raw) => {
    const input = only(raw, INPUT_KEYS);
    if (pictureKind(input as Pick<WorkflowDefinition["inputs"][number], "type" | "widget" | "item">)) delete input.default;
    return input;
  });
  const steps = (Array.isArray(d.steps) ? d.steps : []).map((s) => only(s, STEP_KEYS));
  const outputs = (Array.isArray(d.outputs) ? d.outputs : []).map((o) => only(o, OUTPUT_KEYS));
  const definition = { ...d, inputs, steps, outputs } as WorkflowDefinition;
  return { schema: EXPORT_SCHEMA, app: EXPORT_APP, exportedAt: now.toISOString(), definition };
}

export type ValidateOpts = Parameters<typeof validateDefinition>[2];
export type ValidateFn = (def: unknown, registry: NodeRegistry, opts?: ValidateOpts) => ValidationResult;

/** A workflow file → the validated definition, or every problem with its path in the file (see the header). */
export function importWorkflow(
  json: unknown,
  registry: NodeRegistry,
  validate: ValidateFn = validateDefinition,
  opts?: ValidateOpts,
): ValidationResult {
  let file: unknown = json;
  if (typeof file === "string") {
    try {
      file = JSON.parse(file);
    } catch {
      return refuse([{ path: "", message: `The file is not JSON — import a file made by Export in ${BRAND.name}.` }]);
    }
  }
  if (!isObj(file)) {
    return refuse([{ path: "", message: "The file is not a workflow export — it holds schema, app and definition." }]);
  }
  const errors: ValidationError[] = [];
  if (!isOwnExportApp(file.app)) {
    errors.push({
      path: "app",
      message:
        typeof file.app === "string" && file.app
          ? `This file comes from "${file.app.slice(0, 40)}", not ${BRAND.name} — only a ${BRAND.name} workflow export can be imported.`
          : `This file is not a ${BRAND.name} workflow export (it names no app).`,
    });
  }
  if (file.schema !== EXPORT_SCHEMA) {
    errors.push({
      path: "schema",
      message:
        typeof file.schema === "number" && file.schema > EXPORT_SCHEMA
          ? `This export is schema ${file.schema}, from a newer ${BRAND.name} — this one reads schema ${EXPORT_SCHEMA}.`
          : `The export's schema is missing or unknown — this app reads schema ${EXPORT_SCHEMA}.`,
    });
  }
  if (!isObj(file.definition)) errors.push({ path: "definition", message: "The file holds no workflow definition." });
  if (errors.length) return refuse(errors);
  const r = validate(file.definition, registry, opts);
  if (r.ok) return r;
  return refuse(r.errors.map((e) => ({ path: e.path ? `definition.${e.path}` : "definition", message: e.message })));
}

const refuse = (errors: ValidationError[]): ValidationResult => ({ ok: false, errors });

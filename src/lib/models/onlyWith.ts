// OW1 (2026-12-14, Bartolic: "remove it then when gif is not selected") — a setting that does something only while another
// setting holds one value (FieldSpec.onlyWith, set by lib/models/schema.ts ONLY_WITH: GPT Image 2.6's frame_count /
// frame_duration_ms only with output_format "gif"). While the other setting holds anything else, the setting is not
// shown (playground/modelPageView panelOf), not sent by the forms (models/modelsView inputsOf) and left out of the
// provider's body (lib/models/validate validateInputs — so neither a workflow's filled default nor the price reads it).
// Pure and client-safe.

import type { FieldSpec } from "./types";

type Field = Pick<FieldSpec, "name" | "default" | "onlyWith">;

const blank = (v: unknown) => v === undefined || v === null || v === "";

/** true when `f` only matters with another setting's value and that setting (its value, else its default) holds
 *  another one; `fields` = the model's (for the other's default), `values` = what is set */
export function offByOther(f: Pick<FieldSpec, "onlyWith">, fields: readonly Field[], values: Readonly<Record<string, unknown>>): boolean {
  const rule = f.onlyWith;
  if (!rule) return false;
  const given = values[rule.field];
  const cur = blank(given) ? fields.find((x) => x.name === rule.field)?.default : given;
  return blank(cur) || String(cur) !== String(rule.value);
}

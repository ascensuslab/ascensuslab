"use client";

// A model's form, generated from its inputs (2026-10-07, docs/MODELS.md §5 "As built — F"; CHANGES.md "Models ›
// SchemaForm"): the fields in the server's order (the schema's x-order-properties), hidden ones never rendered, one
// FieldRow each; the schema's x-advanced fields fold under "Advanced N" (closed by default) — the fold sits where the
// first of them sits (the prototype's place), they stay in their own order under it. Presentational.

import type { ReactNode } from "react";
import type { CatalogModel, FieldSpec } from "@/lib/models/types";
import FieldRow from "@/components/models/FieldRow";
import { visibleFields, type FieldValue, type FormValues } from "@/components/models/modelsView";

export function AdvancedFold({ n, open, onToggle }: { n: number; open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={`md-fold${open ? " open" : ""}`} aria-expanded={open} onClick={onToggle}>
      Advanced <span className="n num">{n}</span>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}

export default function SchemaForm({
  model,
  values,
  onChange,
  onFiles,
  uploading,
  bad,
  advOpen,
  onAdvToggle,
}: {
  model: Pick<CatalogModel, "fields">;
  values: FormValues;
  onChange: (f: FieldSpec, v: FieldValue) => void;
  onFiles?: (f: FieldSpec, files: File[]) => void;
  /** uploads still going, by field name */
  uploading?: Record<string, number>;
  /** a local word per field whose value cannot be read */
  bad?: Record<string, string>;
  advOpen: boolean;
  onAdvToggle: () => void;
}) {
  const fields = visibleFields(model.fields);
  const nAdv = fields.filter((f) => f.advanced).length;
  const out: ReactNode[] = [];
  let folded = false;
  for (const f of fields) {
    if (f.advanced && !folded) {
      folded = true;
      out.push(<AdvancedFold key="__advanced" n={nAdv} open={advOpen} onToggle={onAdvToggle} />);
    }
    if (f.advanced && !advOpen) continue;
    out.push(
      <FieldRow
        key={f.name}
        f={f}
        value={values[f.name] ?? null}
        onChange={(v) => onChange(f, v)}
        onFiles={onFiles ? (files) => onFiles(f, files) : undefined}
        uploading={uploading?.[f.name] ?? 0}
        bad={bad?.[f.name]}
      />,
    );
  }
  return <div className="md-fields">{out}</div>;
}

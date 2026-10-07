// The editor's meta — what it holds beside the definition (slice S4a, 2026-10-07 — RAW; Daniel: "built-ins are templates:
// workflows I found working; a system library of workflows … you can save your own"). PURE and client-safe:
// useEditorState, Editor and scripts/editor-ui-golden.mts read it. A SYSTEM workflow (`builtin:<slug>`) is editable like
// any other: no lock, no "duplicate to edit"; its first save PATCHes the system ref and the route answers 201 with the
// user's COPY ({ id, ref, slug, name, version: 1, saved: "copy", copiedFrom, note }) — the toast says the note, the
// address moves to the copy. The header's status: "system · your first edit saves a copy of your own"
// (WORKFLOW_WORDS.builtinReadOnly's own sentence) · "Saved · 09:14 · v3" · "Not saved". `readOnly` stays for a workflow
// the user cannot edit for another reason (none today).

import { BUILTIN_PREFIX, WORKFLOW_WORDS, builtinSlugOf, type BuiltinSlug, type RunEstimate } from "@/lib/workflows/types";

/** `system`: the system workflow's slug while the editor holds one (its first save makes the user's copy) */
export type Meta = { ref: string | null; id: string | null; readOnly: boolean; system: BuiltinSlug | null; version: number | null; savedAt: string | null; estimate: RunEstimate | null };
export const EMPTY_META: Meta = { ref: null, id: null, readOnly: false, system: null, version: null, savedAt: null, estimate: null };

/** the editor's meta for a GET /api/workflows/<id> answer: a system workflow is editable (its first save makes a copy) */
export function metaOf(a: { ref: string; id: string | null; readOnly: boolean; version: number; updatedAt?: string; estimate?: RunEstimate | null }): Meta {
  const system = a.id ? null : builtinSlugOf(a.ref);
  return { ref: a.ref, id: a.id, readOnly: a.readOnly && !system, system, version: a.version, savedAt: a.updatedAt ?? null, estimate: a.estimate ?? null };
}

/** a save's answer as the editor reads it — a system workflow's is the user's COPY (typed here: the client's type is S4b's) */
export type SaveOut = { id: string; ref: string; slug: string; name: string; version: number } & { copiedFrom?: string; saved?: string; note?: string };
/** where a save goes: a system workflow → its ref (PATCH = the copy); a saved one → its id; a new one → POST */
export const saveTargetOf = (m: Pick<Meta, "id" | "system">): string | undefined => (m.system ? `${BUILTIN_PREFIX}${m.system}` : (m.id ?? undefined));
/** the answer is the user's copy of a system workflow */
export const isCopy = (m: Pick<Meta, "system">, out: Pick<SaveOut, "saved" | "copiedFrom">): boolean => !!m.system || out.saved === "copy" || !!out.copiedFrom;
/** the toast after a system workflow's first save (the route's own `note`, else the same words) */
export const copiedWords = (out: Pick<SaveOut, "name" | "note">): string => out.note || `Saved as a copy — ${out.name} (yours).`;
/** the meta once saved (a copy: the user's own workflow from now on) */
export const savedMeta = (m: Meta, out: Pick<SaveOut, "id" | "version">, at: string): Meta => ({ ...m, ref: out.id, id: out.id, readOnly: false, system: null, version: out.version, savedAt: at });

/** where a changed workflow's draft is kept (this browser): a saved one by its id, a system one by its ref; a new one none */
export const draftKeyOf = (m: Pick<Meta, "id" | "system">): string | null => m.id ?? (m.system ? `${BUILTIN_PREFIX}${m.system}` : null);

const hhmm = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
/** "system · your first edit saves a copy of your own" (the contract's sentence, from types.ts) */
export const SYSTEM_STATUS = `system · ${WORKFLOW_WORDS.builtinReadOnly.split(" — ").slice(1).join(" — ").replace(/\.$/, "") || "your first edit saves a copy of your own"}`;
/** the header's status line */
export const statusWords = (m: Pick<Meta, "readOnly" | "id" | "version" | "savedAt"> & { system?: string | null }, dirty: boolean): string =>
  m.system
    ? dirty
      ? "Not saved · saves as a copy of your own"
      : SYSTEM_STATUS
    : m.readOnly
      ? "read only"
      : dirty || !m.id
        ? "Not saved"
        : `Saved${m.savedAt ? ` · ${hhmm(m.savedAt)}` : ""}${m.version ? ` · v${m.version}` : ""}`;

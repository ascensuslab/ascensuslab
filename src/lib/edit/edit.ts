// The old Edit page's runs, read back (the page — /edit: a picture, marks, a prompt, Seedream 5.5 Edit — was removed by
// DT1 on 2026-12-01; drawing is the Image Studio's Draw tool now, lib/studio/marks.ts). Its runs stay in the Feed and
// History: their note is "Edit · <model>" and their params.studio is the Studio's stamp shape with page "edit" and the
// original picture, so the Studio still opens them (studio/fromRow.ts) and a try still knows what it started from.
// Pure: no fetch, no React, no DOM.

export const EDIT_NOTE_HEAD = "Edit · ";
export const isEditNote = (note: unknown): boolean => typeof note === "string" && note.startsWith(EDIT_NOTE_HEAD);

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** the original an Edit try started from (its params.studio); null = none */
export function originalOfStamp(stamp: unknown): string | null {
  if (!isObj(stamp) || stamp.page !== "edit" || !isObj(stamp.edit) || !isObj(stamp.edit.original)) return null;
  const u = stamp.edit.original.url;
  return typeof u === "string" && /^https?:\/\//.test(u) ? u : null;
}

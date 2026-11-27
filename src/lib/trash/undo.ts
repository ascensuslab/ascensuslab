// Undo after a delete (docs/TRASH.md "Undo") — CLIENT-SAFE, no imports. Every delete route answers the Trash rows it wrote as
// `trash`; the client's delete helpers hand the answer to `offerUndo`, which tells the shell's UndoHost
// (components/trash/UndoHost.tsx). Outside a browser it does nothing.

export const UNDO_EVENT = "rs-trash-undo";

/** a DELETE's answer: when it wrote Trash rows (`trash: [id]`), offer Undo for them */
export function offerUndo(answer: unknown): void {
  const ids = answer && typeof answer === "object" ? (answer as { trash?: unknown }).trash : null;
  if (typeof window === "undefined" || !Array.isArray(ids)) return;
  const fresh = ids.filter((x): x is string => typeof x === "string" && !!x);
  if (fresh.length) window.dispatchEvent(new CustomEvent<string[]>(UNDO_EVENT, { detail: fresh }));
}

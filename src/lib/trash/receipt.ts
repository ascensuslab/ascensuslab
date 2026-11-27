// The Trash receipt (docs/TRASH.md "Undo"). SERVER-ONLY. A delete route runs its work inside `withTrashReceipt`; every Trash
// row the work writes (store.trashDelete / keepInTrash) is noted on the receipt, and the route answers those ids as `trash`
// so the browser can offer Undo (POST /api/trash/restore with them). Outside a receipt nothing is noted (the MCP, the jobs).

import { AsyncLocalStorage } from "node:async_hooks";

const current = new AsyncLocalStorage<string[]>();

/** run `work` with a receipt → its value and the ids of the Trash rows it wrote, in order */
export async function withTrashReceipt<T>(work: () => Promise<T>): Promise<{ value: T; trash: string[] }> {
  const ids: string[] = [];
  const value = await current.run(ids, work);
  return { value, trash: ids };
}

/** a receipt is open (the store reads a new row's id back only then) */
export const receiptOpen = (): boolean => current.getStore() !== undefined;

/** note a Trash row written in this request (no receipt open → nothing) */
export function noteTrash(id: string | null | undefined): void {
  if (id) current.getStore()?.push(id);
}

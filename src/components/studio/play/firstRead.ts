// OP9 A2: useTries' first round — what the Studio's open read brought (openPrimed), and the ids it did not bring read at
// once by `read` (never left for the next poll).

import type { TryView } from "@/components/blueprints/triesView";
import { takeViews } from "./openPrimed";

export async function firstRead(ids: readonly string[], read: (ids: readonly string[]) => Promise<Record<string, TryView>>): Promise<Record<string, TryView>> {
  const pre = takeViews(ids);
  return pre.rest.length ? { ...pre.byId, ...(await read(pre.rest)) } : pre.byId;
}

/** OP9 (vi): the states after a fresh open answer replaced a kept one — over each id the fresh read covered, its state, or
 *  none (no row yet: the kept one never stays); every other id as it was. Pure. */
export function freshOver(prev: Record<string, TryView>, covered: readonly string[], fresh: Record<string, TryView>): Record<string, TryView> {
  const next = { ...prev };
  for (const id of covered) {
    if (fresh[id]) next[id] = fresh[id];
    else delete next[id];
  }
  return next;
}

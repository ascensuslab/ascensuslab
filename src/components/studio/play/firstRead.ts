// OP9 A2: useTries' first round — what the Studio's open read brought (openPrimed), and the ids it did not bring read at
// once by `read` (never left for the next poll).

import type { TryView } from "@/components/blueprints/triesView";
import { takeViews } from "./openPrimed";

export async function firstRead(ids: readonly string[], read: (ids: readonly string[]) => Promise<Record<string, TryView>>): Promise<Record<string, TryView>> {
  const pre = takeViews(ids);
  return pre.rest.length ? { ...pre.byId, ...(await read(pre.rest)) } : pre.byId;
}

// Saved · a followed profile's multiplier put on its entries (SV2): the store's answers and, under Most viewed / Most
// liked, the tiles already on screen (SV3). PURE and CLIENT-SAFE.

import { withLibraryViral } from "@/lib/trending/libraryViral";
import type { SavedEntry } from "@/lib/saved/model";

/** the entries with their multiplier; one the mirror sent is kept (libraryViral.withLibraryViral), an entry left as it was
 *  stays the same object */
export const entriesWithViral = (entries: readonly SavedEntry[], mult: ReadonlyMap<string, number | null>): SavedEntry[] => {
  const items = withLibraryViral(entries.map((e) => e.item), mult);
  return entries.map((e, i) => (items[i] === e.item ? e : { ...e, item: items[i] }));
};

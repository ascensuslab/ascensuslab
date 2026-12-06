// RD1l (2026-12-06, Adam: a raw and its extracted outfit are LINKED and found at any time): the server's short per-account
// cache of the outfit index (wardrobeExtractedFrom.ts buildOutfitIndex — every raw ↔ outfit pair of the account, no bound,
// plus the pictures that lost their last model link). SERVER memory, no imports (wardrobeLinks.ts drops it on every link
// write without pulling the index's code in).
//   · one entry per account, kept OUTFIT_INDEX_TTL_MS; two reads at once share one build (the promise is kept);
//   · dropped on Save to Library, an assign and an unlink (every wardrobe_character_items write goes through
//     wardrobeLinks.ts writeCharacterLinks → dropOutfitIndex), and after Save to Library writes made_from;
//   · a build that started BEFORE a drop is answered to its callers but never kept (the account's version moved).
// Per server instance: another instance's copy lives at most the TTL after a write it did not see.

export const OUTFIT_INDEX_TTL_MS = 60_000;

type Entry = { at: number; version: number; value: Promise<unknown> };
const entries = new Map<string, Entry>();
const versions = new Map<string, number>();
const keyOf = (accountId: string) => accountId.toLowerCase();

/** The account's index from the cache, else built once (`build`) and kept. A failed build is not kept. */
export function cachedOutfitIndex<T>(accountId: string, build: () => Promise<T>, now: () => number = Date.now): Promise<T> {
  const k = keyOf(accountId);
  const version = versions.get(k) ?? 0;
  const hit = entries.get(k);
  if (hit && hit.version === version && now() - hit.at < OUTFIT_INDEX_TTL_MS) return hit.value as Promise<T>;
  const value = build();
  const entry: Entry = { at: now(), version, value };
  entries.set(k, entry);
  value.then(
    () => {
      // a drop came while it was building: answered, not kept
      if ((versions.get(k) ?? 0) !== version && entries.get(k) === entry) entries.delete(k);
    },
    () => {
      if (entries.get(k) === entry) entries.delete(k);
    },
  );
  return value;
}

/** Drops the account's index (a link written, an outfit saved): the next read builds it again. */
export function dropOutfitIndex(accountId: string): void {
  const k = keyOf(accountId);
  versions.set(k, (versions.get(k) ?? 0) + 1);
  entries.delete(k);
}

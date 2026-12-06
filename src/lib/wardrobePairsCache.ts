// RD1l (2026-12-06, Adam: a raw and its extracted outfit are LINKED and found at any time): the server's short per-account
// cache of the outfit index (wardrobeExtractedFrom.ts buildOutfitIndex — every raw ↔ outfit pair of the account, no bound).
// SERVER memory, no imports (the Trash's store and the picture delete drop it without pulling the index's code in).
// RD1p (2026-12-06, the audit): the index holds the PAIRS only, and pairs change only when a Studio copy is made or
// deleted — so a link write (an assign, an unlink, raw → Done) never drops it (statuses and `unlinked` are read fresh by
// their readers):
//   · one entry per account, kept OUTFIT_INDEX_TTL_MS; two reads at once share one build (the promise is kept);
//   · Save to Library ADDS its new pairs to the entry (patchOutfitIndex — no rebuild); it drops it only when it could not
//     tell its copies' raws;
//   · dropped when a picture or a character goes to the Trash, when anything comes back from it (trash/store.ts), and on
//     a picture deleted without the Trash (wardrobeServer.ts);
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

/** RD1p: the account's cached index changed in place (Save to Library's new pairs) — the next reads answer the patched
 *  value; nothing cached → nothing (the next read builds it, new pairs included). A failing patch drops the entry. */
export function patchOutfitIndex<T>(accountId: string, patch: (v: T) => T): void {
  const k = keyOf(accountId);
  const hit = entries.get(k);
  if (!hit || hit.version !== (versions.get(k) ?? 0)) return;
  const value = (hit.value as Promise<T>).then(patch);
  hit.value = value;
  value.catch(() => {
    if (entries.get(k) === hit) entries.delete(k);
  });
}

/** Drops the account's index (a copy deleted or put back, a save whose raws are unknown): the next read builds it again. */
export function dropOutfitIndex(accountId: string): void {
  const k = keyOf(accountId);
  versions.set(k, (versions.get(k) ?? 0) + 1);
  entries.delete(k);
}

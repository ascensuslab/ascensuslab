// Atlas keys as a browser may see them (2026-09-26, several named keys per account — docs/ATLAS_KEYS.md): the shapes the
// key route answers and the app shell shares (useKeyMeta), plus the attribution of a Wan video to the key it ran on.
// Client-safe: no key ever appears here, only names and last four characters.
// PK1 (2026-10-30 — docs/PROVIDER_KEYS.md): the shapes moved to src/lib/providerKeys.ts (one set for every provider);
// this file re-exports them under the same names so its importers do not change, and keeps the Atlas-only attribution
// (rowAtlasKey: params.atlasKey / generations.atlas_key_id).

import type { KeyRef, KeyState } from "@/lib/providerKeys";

export {
  KEY_NOT_RECORDED,
  NO_KEYS,
  keyRefText,
  readKeyBalances,
  readKeyState,
  sameKeyState,
} from "@/lib/providerKeys";
export type { DeletedKey, KeyBalance, KeyInfo, KeyRef, KeyState, KeySummary } from "@/lib/providerKeys";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Which key a generations row ran on: params.atlasKey (the submit's snapshot) → its id, else
 *  the row's atlas_key_id. The live key list names it (a rename shows; "deleted" when it is in
 *  the deleted list); a key the lists do not know falls back to the snapshot's name + last4.
 *  null = not recorded (Wan rows from before 2026-09-26) — never guessed from the account's
 *  current key. */
export function rowAtlasKey(
  row: { params?: unknown; atlas_key_id?: string | null },
  known: Pick<KeyState, "keys" | "deleted"> | null,
): KeyRef | null {
  const snap = obj(obj(row.params).atlasKey);
  const id = str(snap.id) || str(row.atlas_key_id) || null;
  if (!id && !str(snap.last4)) return null;
  const live = id ? known?.keys.find((k) => k.id === id) : undefined;
  if (live) return { id, name: live.name, last4: live.last4, deleted: false };
  const dead = id ? known?.deleted.find((k) => k.id === id) : undefined;
  if (dead) return { id, name: dead.name, last4: dead.last4, deleted: true };
  if (!str(snap.last4)) return null; // an id alone that no list knows: nothing to show
  return { id, name: str(snap.name) || "API key", last4: str(snap.last4), deleted: false };
}

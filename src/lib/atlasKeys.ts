// Atlas keys as a browser may see them (2026-09-26, several named keys per account — docs/
// ATLAS_KEYS.md): the shapes the key route answers and the app shell shares (useKeyMeta), plus
// the attribution of a Wan video to the key it ran on. Client-safe: no key ever appears here,
// only names and last four characters. The server store (atlasKeyStore.ts) builds these shapes.

/** A key as attribution names it. */
export type KeySummary = { id: string; name: string; last4: string };
/** A live (undeleted) key, as Costs › Keys lists it. */
export type KeyInfo = KeySummary & { active: boolean; createdAt: string };
/** A soft-deleted key: name + last4 kept so old videos can still say which key made them. */
export type DeletedKey = KeySummary & { deletedAt: string };

/** GET /api/account/atlas-key (and every write's answer); the (app) layout seeds the shell with
 *  the same shape. `set` / `last4` are the pre-2026-09-26 fields, derived from `active` — the
 *  Studio / Bulk gating reads them unchanged. */
export type KeyState = {
  active: KeySummary | null;
  /** live keys: the active one first, then oldest → newest */
  keys: KeyInfo[];
  /** soft-deleted keys, newest deletion first (attribution only) */
  deleted: DeletedKey[];
  set: boolean;
  last4: string | null;
};

export const NO_KEYS: KeyState = { active: null, keys: [], deleted: [], set: false, last4: null };

/** The key a Wan video ran on, as it should be named now. */
export type KeyRef = { id: string | null; name: string; last4: string; deleted: boolean };

export const KEY_NOT_RECORDED = "key not recorded";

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
  return { id, name: str(snap.name) || "Atlas key", last4: str(snap.last4), deleted: false };
}

/** "Work key ····99ee" · "Work key ····99ee (deleted)" · "key not recorded" */
export function keyRefText(ref: KeyRef | null): string {
  if (!ref) return KEY_NOT_RECORDED;
  return `${ref.name} ····${ref.last4}${ref.deleted ? " (deleted)" : ""}`;
}

/** Read an unknown JSON answer (the route, a focus re-read) into a KeyState; junk → null. */
export function readKeyState(b: unknown): KeyState | null {
  const o = obj(b);
  if (!Array.isArray(o.keys)) return null;
  const sum = (v: unknown): KeySummary | null => {
    const x = obj(v);
    return str(x.id) ? { id: str(x.id), name: str(x.name) || "Atlas key", last4: str(x.last4) || "????" } : null;
  };
  const keys = (o.keys as unknown[])
    .map((k) => {
      const s = sum(k);
      return s ? { ...s, active: obj(k).active === true, createdAt: str(obj(k).createdAt) } : null;
    })
    .filter((k): k is KeyInfo => k !== null);
  const deleted = (Array.isArray(o.deleted) ? (o.deleted as unknown[]) : [])
    .map((k) => {
      const s = sum(k);
      return s ? { ...s, deletedAt: str(obj(k).deletedAt) } : null;
    })
    .filter((k): k is DeletedKey => k !== null);
  const active = sum(o.active);
  return { active, keys, deleted, set: active !== null, last4: active?.last4 ?? null };
}

/** Same content → true (a focus re-read that changed nothing keeps the old object). */
export function sameKeyState(a: KeyState, b: KeyState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ── a key's remaining balance (Costs › Keys, 2026-09-26 — Daniel: "just convenient") ──
// GET /api/account/atlas-balance answers one of these per live key (Atlas's /public/v1/balance
// read on the server). Money is USD on Atlas today; `currency` is kept so a non-USD answer is not
// mislabelled with a "$".

/** One key's balance: `balance` = Atlas's `available` (what it can still spend); `bonus` =
 *  promotional money (bonus + subscription_bonus); `frozen` = held for running jobs. */
export type KeyBalance =
  | { id: string; ok: true; balance: number; cash?: number; bonus?: number; frozen?: number; currency?: string }
  | { id: string; ok: false; error: string };

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

/** The balance route's answer → its rows; junk rows are dropped. */
export function readKeyBalances(b: unknown): KeyBalance[] {
  const list = obj(b).balances;
  if (!Array.isArray(list)) return [];
  const out: KeyBalance[] = [];
  for (const v of list as unknown[]) {
    const x = obj(v);
    const id = str(x.id);
    if (!id) continue;
    const balance = num(x.balance);
    if (x.ok === true && balance !== undefined) {
      out.push({ id, ok: true, balance, cash: num(x.cash), bonus: num(x.bonus), frozen: num(x.frozen), currency: str(x.currency) || undefined });
    } else {
      out.push({ id, ok: false, error: str(x.error) || "balance unavailable" });
    }
  }
  return out;
}

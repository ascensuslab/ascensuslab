// Provider keys as a browser may see them (PK1, 2026-10-30 — docs/PROVIDER_KEYS.md; the shapes of the Atlas-only
// src/lib/atlasKeys.ts of 2026-09-26, now per provider): what the key routes answer and the app shell shares, plus the
// attribution words of a row's key. Client-safe: no key ever appears here, only names, last four characters and what a
// key carries besides itself (`extra` — RunPod's endpoint ids, never secret). The server store (providerKeyStore.ts)
// builds these shapes; atlasKeys.ts re-exports them for its importers.

import { PROVIDER_IDS, type ProviderId } from "@/lib/providers";

/** A key as attribution names it. */
export type KeySummary = { id: string; name: string; last4: string };

/** What a key carries besides itself (provider_keys.extra; never secret). RunPod: the account's endpoint id per worker
 *  (runpod.json's id → the endpoint id); Atlas and OpenRouter keys carry nothing. */
export type ProviderKeyExtra = { endpoints?: Record<string, string> };

/** A live (undeleted) key, as Settings › Keys lists it. `extra` only when the key carries something (a RunPod key). */
export type KeyInfo = KeySummary & { active: boolean; createdAt: string; extra?: ProviderKeyExtra };
/** A soft-deleted key: name + last4 kept so old rows can still say which key made them. */
export type DeletedKey = KeySummary & { deletedAt: string };

/** One provider's keys (GET /api/account/keys answers one per provider, and so does every write; the (app) layout seeds
 *  the shell with the same shape). `set` / `last4` are the pre-2026-09-26 fields, derived from `active` — the Studio /
 *  Bulk gating reads them unchanged. */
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

/** Every provider's keys at once (getProviderKeyStates — one read). */
export type ProviderKeyStates = Record<ProviderId, KeyState>;

export const NO_PROVIDER_KEYS: ProviderKeyStates = Object.freeze({ atlas: NO_KEYS, openrouter: NO_KEYS, runpod: NO_KEYS });

/** The key a row ran on, as it should be named now. */
export type KeyRef = { id: string | null; name: string; last4: string; deleted: boolean };

export const KEY_NOT_RECORDED = "key not recorded";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** "Work key ····99ee" · "Work key ····99ee (deleted)" · "key not recorded" */
export function keyRefText(ref: KeyRef | null): string {
  if (!ref) return KEY_NOT_RECORDED;
  return `${ref.name} ····${ref.last4}${ref.deleted ? " (deleted)" : ""}`;
}

/** A RunPod endpoint id (runpod.ts's own rule) and a worker id (runpod.json's keys). */
export const ENDPOINT_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const WORKER_ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/i;

/** Anything (a stored jsonb, a body, an answer) → a clean ProviderKeyExtra: only `endpoints` with well-formed worker →
 *  endpoint pairs (trimmed); everything else is dropped. Nothing kept → {}. */
export function readKeyExtra(v: unknown): ProviderKeyExtra {
  const eps = obj(obj(v).endpoints);
  const endpoints: Record<string, string> = {};
  for (const [worker, ep] of Object.entries(eps)) {
    const e = str(ep).trim();
    if (WORKER_ID_RE.test(worker) && ENDPOINT_ID_RE.test(e)) endpoints[worker] = e;
  }
  return Object.keys(endpoints).length ? { endpoints } : {};
}

/** True when the extra carries nothing. */
export const emptyExtra = (x: ProviderKeyExtra): boolean => !x.endpoints || Object.keys(x.endpoints).length === 0;

/** Read an unknown JSON answer (the route, a focus re-read) into a KeyState; junk → null. */
export function readKeyState(b: unknown): KeyState | null {
  const o = obj(b);
  if (!Array.isArray(o.keys)) return null;
  const sum = (v: unknown): KeySummary | null => {
    const x = obj(v);
    return str(x.id) ? { id: str(x.id), name: str(x.name) || "API key", last4: str(x.last4) || "????" } : null;
  };
  const keys = (o.keys as unknown[])
    .map((k): KeyInfo | null => {
      const s = sum(k);
      if (!s) return null;
      const extra = readKeyExtra(obj(k).extra);
      return { ...s, active: obj(k).active === true, createdAt: str(obj(k).createdAt), ...(emptyExtra(extra) ? {} : { extra }) };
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

/** Read `{ atlas, openrouter, runpod }` (each a KeyState) into ProviderKeyStates: a provider the answer leaves out (or
 *  answers junk for) reads as NO_KEYS; an answer with no readable provider at all → null. */
export function readProviderKeyStates(b: unknown): ProviderKeyStates | null {
  const o = obj(b);
  let any = false;
  const out = { ...NO_PROVIDER_KEYS };
  for (const p of PROVIDER_IDS) {
    const s = readKeyState(o[p]);
    if (s) {
      out[p] = s;
      any = true;
    }
  }
  return any ? out : null;
}

/** Same content → true (a focus re-read that changed nothing keeps the old object). */
export function sameKeyState(a: KeyState, b: KeyState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ── a key's remaining balance (Settings › Keys, 2026-09-26 — Daniel: "just convenient") ──
// The balance route answers one row per live key (read on the server; a key never leaves it). Atlas: its
// /public/v1/balance — money is USD there today; `currency` is kept so a non-USD answer is not mislabelled with a "$".
// OpenRouter (PK1 C — Fable, 2026-10-30): its GET /api/v1/key, in its OWN shape (the Atlas rows keep their number):
// what the key has spent, its cap and what is left under it — both null for a key with no cap ("$y used"). RunPod has
// no balance read.

/** One Atlas key's balance: `balance` = what it can still spend (`available`); `bonus` = promotional money (bonus +
 *  subscription_bonus); `frozen` = held for running jobs. */
export type KeyBalance =
  | { id: string; ok: true; balance: number; cash?: number; bonus?: number; frozen?: number; currency?: string }
  | { id: string; ok: false; error: string };

/** One OpenRouter key's spend: `usage` USD spent on it; `limit` its cap and `remaining` what is left under it — null
 *  for a key with no cap. */
export type OpenrouterBalance =
  | { id: string; ok: true; usage: number; limit: number | null; remaining: number | null }
  | { id: string; ok: false; error: string };

/** The balance row each provider answers (RunPod: none). */
export type BalanceOf = { atlas: KeyBalance; openrouter: OpenrouterBalance; runpod: never };

const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const numOrNull = (v: unknown): number | null => num(v) ?? null;

/** The Atlas balance route's answer → its rows; junk rows are dropped. */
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

/** The OpenRouter rows of a balance answer; junk rows are dropped. */
export function readOpenrouterBalances(b: unknown): OpenrouterBalance[] {
  const list = obj(b).balances;
  if (!Array.isArray(list)) return [];
  const out: OpenrouterBalance[] = [];
  for (const v of list as unknown[]) {
    const x = obj(v);
    const id = str(x.id);
    if (!id) continue;
    const usage = num(x.usage);
    if (x.ok === true && usage !== undefined) out.push({ id, ok: true, usage, limit: numOrNull(x.limit), remaining: numOrNull(x.remaining) });
    else out.push({ id, ok: false, error: str(x.error) || "balance unavailable" });
  }
  return out;
}

/** A balance answer read as the provider's rows (RunPod: always []). */
export function readProviderBalances<P extends ProviderId>(provider: P, b: unknown): BalanceOf[P][] {
  if (provider === "atlas") return readKeyBalances(b) as BalanceOf[P][];
  if (provider === "openrouter") return readOpenrouterBalances(b) as BalanceOf[P][];
  return [];
}

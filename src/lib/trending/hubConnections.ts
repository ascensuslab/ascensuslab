// Trend Hub both ways — the connections (TH2, 2026-11-01 — docs/TRENDING.md "Trend Hub both ways (TH2)";
// supabase/phase-bw-agency-connections.sql). SERVER-ONLY.
// One row of `agency_connections` per person (RLS on, zero policies: the service role only — like provider_keys): the
// CRM's access + refresh tokens, each encrypted with the key secret (secretBox.ts — the provider keys' cipher), their
// expiry, the scope, when it was connected / last used, and `revoked_at` + `last_error` once the CRM refused it. Nothing
// of a token ever leaves this module unencrypted except as the argument of the caller's `fn` (the bearer of ONE call).
//
//   getConnectionState(admin, userId)   none | connected | revoked — no ciphertext, no token (the Costs box, the mark route)
//   isHubConnected(admin, userId)       the cheap read the mark route asks (any failure → false: today's path)
//   saveConnection(admin, userId, t)    connecting (again) OVERWRITES the row — the old refresh token is NOT revoked (below)
//   deleteConnection(admin, userId)     Disconnect: the CRM told to forget it (best effort), the row deleted
//   withHubToken(admin, userId, fn)     the bearer for one call, refreshed FIRST when under a minute is left
//
// Revoking at the CRM (Fable, 2026-11-01): ONLY on an explicit Disconnect (deleteConnection) and for a fresh pair that
// could not be saved (the callback). A re-connect leaves the old refresh token to die by the CRM's idle limit (30 days):
// until Adam says whether the CRM's revoke cascades to every token of the person for our client, revoking the old pair
// on a re-connect could kill the new pair too.
//
// Refresh with rotation, safely (the contract: the old refresh token dies with the refresh; REUSING it revokes the
// connection — so it must never be sent twice):
//   1. one refresh per person per server instance at a time (callers that arrive meanwhile share it);
//   2. across instances, a LEASE: `updated_at` is set 20 s ahead, only while the row still holds the refresh token read
//      and no lease is live (updated_at ≤ now). Whoever takes it refreshes; the others poll the row (≤ 10 s) until the
//      refresh token changed and use THAT pair — they never send the old one;
//   3. the refreshed pair is written with a compare-and-set (`… where user_id = $1 and refresh_ciphertext = $old`); 0 rows
//      changed = another instance wrote meanwhile → re-read and use ITS pair (never a second refresh with the old token);
//   4. a refresh answered invalid_grant / 400 / 401 → revoked_at + last_error → HubNotConnected (428 at the routes); the
//      CRM down → HubUnavailable (502 / 504), the lease given back, nothing revoked;
//   5. a call answered 401 with a token that was not just refreshed → one refresh and one retry; a 401 after a fresh token
//      → revoked → HubNotConnected. last_used_at is written after a call that went through (fire-and-forget).
// A row whose ciphertext does not open under a PRESENT key secret (another deploy's — the dev server shares the
// production database) reads as not connected for this server and is never revoked or rewritten from here; a MISSING
// secret throws ProviderKeyConfigError (loud, as the provider keys).
// The store is an interface (HubConnectionStore) so scripts/hub-golden.mts runs every rule in memory; dbHubConnections(admin)
// is the real one.

import type { SupabaseClient } from "@supabase/supabase-js";
import { KEY_SECRET_MISSING, ProviderKeyConfigError, decryptKey, encryptKey } from "@/lib/secretBox";
import { HUB_NO_CONNECTION } from "@/lib/trending/hubCalls";
import { HubGrantRefused, HubUnavailable, hubOrigin, needsRefresh, refreshTokens, revokeToken, type HubTokens } from "@/lib/trending/hubOauth";

export const HUB_TABLE = "agency_connections";
export const HUB_MIGRATION = "run supabase/phase-bw-agency-connections.sql";
/** the refresh lease: longer than the token route's 15 s timeout */
export const HUB_LEASE_MS = 20_000;
/** how long a caller waits for another instance's refresh */
export const HUB_WAIT_MS = 10_000;
const POLL_MS = 300;
const ERROR_MAX = 300;

export type HubConnectionRow = {
  user_id: string;
  access_ciphertext: string;
  refresh_ciphertext: string;
  expires_at: string;
  scope: string;
  connected_at: string;
  updated_at: string;
  last_used_at: string | null;
  last_error: string | null;
  revoked_at: string | null;
};
type PairPatch = Pick<HubConnectionRow, "access_ciphertext" | "refresh_ciphertext" | "expires_at" | "scope" | "updated_at" | "last_error">;

/** What the rules reach the table through (the golden passes an in-memory one). */
export type HubConnectionStore = {
  /** the person's row (null = none); throws on a database failure */
  read(userId: string): Promise<HubConnectionRow | null>;
  /** insert or REPLACE the row */
  put(row: HubConnectionRow): Promise<void>;
  /** → true when a row went */
  remove(userId: string): Promise<boolean>;
  /** the refresh lease: updated_at := untilIso, only while the row holds `refreshCt`, is not revoked and has no live lease
   *  (updated_at ≤ nowIso) → true = ours */
  lease(userId: string, refreshCt: string, nowIso: string, untilIso: string): Promise<boolean>;
  /** compare-and-set: the refreshed pair, only while the row still holds `oldRefreshCt` (and is not revoked) → true = written */
  swap(userId: string, oldRefreshCt: string, patch: PairPatch): Promise<boolean>;
  /** the lease given back (a refresh that failed for a reason that revokes nothing) */
  release(userId: string, refreshCt: string, nowIso: string): Promise<void>;
  /** revoked_at + last_error */
  revoke(userId: string, words: string, nowIso: string): Promise<void>;
  /** last_used_at */
  touch(userId: string, nowIso: string): Promise<void>;
};

/** The person has no live connection (none, revoked / expired, or not readable by this server): 428 no_hub_connection. */
export class HubNotConnected extends Error {
  readonly status = 428;
  readonly code = HUB_NO_CONNECTION.code;
  constructor(readonly why: "none" | "revoked" | "unreadable" | "not set up") {
    super(HUB_NO_CONNECTION.error);
    this.name = "HubNotConnected";
  }
}
/** phase-bw is not applied yet */
export class HubTableMissing extends Error {
  constructor() {
    super(`the Trend Hub connections table is missing — ${HUB_MIGRATION}`);
    this.name = "HubTableMissing";
  }
}

export type HubDeps = {
  store?: HubConnectionStore;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  /** the CRM's origin (default: TRENDING_API_URL's) */
  origin?: string | null;
};

const iso = (t: number): string => new Date(t).toISOString();
const cap = (s: string): string => (s.length > ERROR_MAX ? `${s.slice(0, ERROR_MAX - 1)}…` : s);
const sleepMs = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** a ciphertext → the token; another deploy's ciphertext → null; a missing secret → throws (loud) */
function open(ct: string): string | null {
  try {
    return decryptKey(ct);
  } catch (e) {
    if (e instanceof ProviderKeyConfigError && e.message === KEY_SECRET_MISSING) throw e;
    return null;
  }
}

// ── the state (what a browser may see) ─────────────────────────────────────────────────────────────────────────────
export type HubConnectionState =
  | { state: "none"; configured: boolean; notSetUp?: string }
  | { state: "connected"; configured: boolean; connected_at: string; last_used_at: string | null; scope: string }
  | { state: "revoked"; configured: boolean; connected_at: string; revoked_at: string; last_error: string | null };

/** the row → its state, no ciphertext (pure) */
export function stateOfRow(row: HubConnectionRow | null, configured: boolean): HubConnectionState {
  if (!row) return { state: "none", configured };
  if (row.revoked_at) return { state: "revoked", configured, connected_at: row.connected_at, revoked_at: row.revoked_at, last_error: row.last_error };
  return { state: "connected", configured, connected_at: row.connected_at, last_used_at: row.last_used_at, scope: row.scope };
}

export async function getConnectionState(admin: SupabaseClient, userId: string, deps: HubDeps = {}): Promise<HubConnectionState> {
  const configured = !!(deps.origin === undefined ? hubOrigin() : deps.origin);
  try {
    return stateOfRow(await (deps.store ?? dbHubConnections(admin)).read(userId), configured);
  } catch (e) {
    if (e instanceof HubTableMissing) return { state: "none", configured, notSetUp: e.message };
    throw e;
  }
}

/** the mark route's question: a live connection? Any failure (no table, the database down) → false — today's path. */
export async function isHubConnected(admin: SupabaseClient, userId: string, deps: HubDeps = {}): Promise<boolean> {
  try {
    const st = await getConnectionState(admin, userId, deps);
    return st.state === "connected" && st.configured;
  } catch (e) {
    console.warn(`trend hub: the connection of ${userId} could not be read (${e instanceof Error ? e.message.slice(0, 160) : "error"}) — as the app`);
    return false;
  }
}

// ── connect / disconnect ───────────────────────────────────────────────────────────────────────────────────────────
/** Connecting (again) OVERWRITES the row. The old refresh token is NOT revoked at the CRM (see the header: a revoke that
 *  cascades per person + client would kill the new pair too) — it dies by the CRM's idle limit (30 days). */
export async function saveConnection(admin: SupabaseClient, userId: string, tokens: HubTokens, deps: HubDeps = {}): Promise<HubConnectionState> {
  const store = deps.store ?? dbHubConnections(admin);
  const origin = deps.origin === undefined ? hubOrigin() : deps.origin;
  const now = (deps.now ?? Date.now)();
  // the ciphertexts first: a missing secret stops here, before anything is written
  const row: HubConnectionRow = {
    user_id: userId,
    access_ciphertext: encryptKey(tokens.access),
    refresh_ciphertext: encryptKey(tokens.refresh),
    expires_at: tokens.expiresAt,
    scope: tokens.scope,
    connected_at: iso(now),
    updated_at: iso(now),
    last_used_at: null,
    last_error: null,
    revoked_at: null,
  };
  await store.put(row);
  return stateOfRow(row, !!origin);
}

/** Disconnect: the CRM is asked to forget the refresh token (best effort), then the row goes. → true when a row went. */
export async function deleteConnection(admin: SupabaseClient, userId: string, deps: HubDeps = {}): Promise<boolean> {
  const store = deps.store ?? dbHubConnections(admin);
  const origin = deps.origin === undefined ? hubOrigin() : deps.origin;
  let old: HubConnectionRow | null;
  try {
    old = await store.read(userId);
  } catch (e) {
    if (e instanceof HubTableMissing) return false;
    throw e;
  }
  if (!old) return false;
  if (!old.revoked_at && origin) {
    const rt = open(old.refresh_ciphertext);
    if (rt) await revokeToken({ origin, token: rt, hint: "refresh_token" });
  }
  return store.remove(userId);
}

// ── the bearer for one call ────────────────────────────────────────────────────────────────────────────────────────
export type HubAnswer = { status: number; data: unknown };

const G = globalThis as typeof globalThis & { __rsHubRefresh?: Map<string, Promise<HubConnectionRow>> };
const inflight = (G.__rsHubRefresh ??= new Map());

/** the live row, or HubNotConnected */
async function liveRow(store: HubConnectionStore, userId: string): Promise<HubConnectionRow> {
  let row: HubConnectionRow | null;
  try {
    row = await store.read(userId);
  } catch (e) {
    if (e instanceof HubTableMissing) throw new HubNotConnected("not set up");
    throw e;
  }
  if (!row) throw new HubNotConnected("none");
  if (row.revoked_at) throw new HubNotConnected("revoked");
  return row;
}

/** the refresh, held: the lease is ours — send the old refresh token ONCE, write the new pair by compare-and-set */
async function refreshHeld(store: HubConnectionStore, userId: string, cur: HubConnectionRow, origin: string, deps: HubDeps): Promise<HubConnectionRow> {
  const now = deps.now ?? Date.now;
  const refresh = open(cur.refresh_ciphertext);
  if (!refresh) {
    await store.release(userId, cur.refresh_ciphertext, iso(now())).catch(() => {});
    throw new HubNotConnected("unreadable");
  }
  let tokens: HubTokens;
  try {
    tokens = await refreshTokens({ origin, refresh }, now);
  } catch (e) {
    if (e instanceof HubGrantRefused) {
      await store.revoke(userId, cap(`The token refresh was refused (HTTP ${e.status}${e.code ? `, ${e.code}` : ""}) — connect again.`), iso(now()));
      throw new HubNotConnected("revoked");
    }
    await store.release(userId, cur.refresh_ciphertext, iso(now())).catch(() => {});
    throw e;
  }
  const patch: PairPatch = {
    access_ciphertext: encryptKey(tokens.access),
    refresh_ciphertext: encryptKey(tokens.refresh),
    expires_at: tokens.expiresAt,
    scope: tokens.scope,
    updated_at: iso(now()),
    last_error: null,
  };
  if (await store.swap(userId, cur.refresh_ciphertext, patch)) return { ...cur, ...patch };
  // 0 rows: another instance wrote meanwhile — use ITS pair (never a second refresh with the old token)
  return liveRow(store, userId);
}

/** the lease, or wait for whoever holds it; → a row whose access token is fresh */
async function refreshRow(store: HubConnectionStore, userId: string, row: HubConnectionRow, origin: string, deps: HubDeps): Promise<HubConnectionRow> {
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? sleepMs;
  const deadline = now() + HUB_WAIT_MS;
  let cur = row;
  for (;;) {
    const t = now();
    if (!(Date.parse(cur.updated_at) > t) && (await store.lease(userId, cur.refresh_ciphertext, iso(t), iso(t + HUB_LEASE_MS)))) {
      return refreshHeld(store, userId, cur, origin, deps);
    }
    // another instance holds the lease (or refreshed meanwhile): wait for its pair
    if (now() >= deadline) throw new HubUnavailable("Trend Hub's sign-in is being renewed — try again in a moment.", 504);
    await sleep(POLL_MS);
    const next = await liveRow(store, userId);
    if (next.refresh_ciphertext !== cur.refresh_ciphertext) return next;
    cur = next;
  }
}

/** one refresh per person per instance (the callers that arrive meanwhile share it) */
function refreshed(store: HubConnectionStore, userId: string, row: HubConnectionRow, origin: string, deps: HubDeps): Promise<HubConnectionRow> {
  const had = inflight.get(userId);
  if (had) return had;
  const p = refreshRow(store, userId, row, origin, deps).finally(() => inflight.delete(userId));
  inflight.set(userId, p);
  return p;
}

/** `fn` gets the person's bearer for ONE call (fresh: refreshed first when under a minute is left) and answers the CRM's
 *  { status, data }. A 401 → one refresh + one retry when the token was not just refreshed; a 401 after a fresh token →
 *  revoked → HubNotConnected. Throws HubNotConnected (none / revoked / unreadable / not set up), HubUnavailable (the CRM
 *  down, a refresh held elsewhere too long), ProviderKeyConfigError (no key secret). */
export async function withHubToken(admin: SupabaseClient, userId: string, fn: (access: string) => Promise<HubAnswer>, deps: HubDeps = {}): Promise<HubAnswer> {
  const store = deps.store ?? dbHubConnections(admin);
  const now = deps.now ?? Date.now;
  const origin = deps.origin === undefined ? hubOrigin() : deps.origin;
  if (!origin) throw new HubUnavailable("Trend Hub is not configured on this server (TRENDING_API_URL).", 503);
  let row = await liveRow(store, userId);
  // a row this server cannot open (another deploy's secret) is not connected HERE — and is never leased, refreshed or
  // revoked from here
  if (!open(row.access_ciphertext) || !open(row.refresh_ciphertext)) throw new HubNotConnected("unreadable");
  let fresh = false;
  if (needsRefresh(row.expires_at, now())) {
    row = await refreshed(store, userId, row, origin, deps);
    fresh = true;
  }
  const bearer = (r: HubConnectionRow): string => {
    const t = open(r.access_ciphertext);
    if (!t) throw new HubNotConnected("unreadable");
    return t;
  };
  let answer = await fn(bearer(row));
  if (answer.status === 401 && !fresh) {
    row = await refreshed(store, userId, row, origin, deps);
    fresh = true;
    answer = await fn(bearer(row));
  }
  if (answer.status === 401) {
    await store.revoke(userId, cap("Trend Hub refused the connection (HTTP 401) — connect again."), iso(now()));
    throw new HubNotConnected("revoked");
  }
  if (answer.status >= 200 && answer.status < 300) {
    void store.touch(userId, iso(now())).catch(() => {});
  }
  return answer;
}

// ── the real store ─────────────────────────────────────────────────────────────────────────────────────────────────
const MISSING = new Set(["42P01", "PGRST205"]);
const COLS = "user_id, access_ciphertext, refresh_ciphertext, expires_at, scope, connected_at, updated_at, last_used_at, last_error, revoked_at";

function dbError(e: { code?: string | null; message: string }): Error {
  return MISSING.has(e.code ?? "") ? new HubTableMissing() : new Error(e.message);
}

export function dbHubConnections(admin: SupabaseClient): HubConnectionStore {
  const t = () => admin.from(HUB_TABLE);
  return {
    async read(userId) {
      const { data, error } = await t().select(COLS).eq("user_id", userId).maybeSingle();
      if (error) throw dbError(error);
      return (data as HubConnectionRow | null) ?? null;
    },
    async put(row) {
      const { error } = await t().upsert(row, { onConflict: "user_id" });
      if (error) throw dbError(error);
    },
    async remove(userId) {
      const { data, error } = await t().delete().eq("user_id", userId).select("user_id");
      if (error) throw dbError(error);
      return !!data?.length;
    },
    async lease(userId, refreshCt, nowIso, untilIso) {
      const { data, error } = await t()
        .update({ updated_at: untilIso })
        .eq("user_id", userId)
        .eq("refresh_ciphertext", refreshCt)
        .is("revoked_at", null)
        .lte("updated_at", nowIso)
        .select("user_id");
      if (error) throw dbError(error);
      return data?.length === 1;
    },
    async swap(userId, oldRefreshCt, patch) {
      const { data, error } = await t().update(patch).eq("user_id", userId).eq("refresh_ciphertext", oldRefreshCt).is("revoked_at", null).select("user_id");
      if (error) throw dbError(error);
      return data?.length === 1;
    },
    async release(userId, refreshCt, nowIso) {
      const { error } = await t().update({ updated_at: nowIso }).eq("user_id", userId).eq("refresh_ciphertext", refreshCt);
      if (error) throw dbError(error);
    },
    async revoke(userId, words, nowIso) {
      const { error } = await t().update({ revoked_at: nowIso, last_error: words, updated_at: nowIso }).eq("user_id", userId);
      if (error) throw dbError(error);
    },
    async touch(userId, nowIso) {
      const { error } = await t().update({ last_used_at: nowIso }).eq("user_id", userId);
      if (error) throw dbError(error);
    },
  };
}

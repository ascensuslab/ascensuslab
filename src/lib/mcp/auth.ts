// MCP API tokens (table: supabase/phase-ak-api-tokens.sql).
// A token = "rs_" + 32 base64url characters (24 random bytes, 192 bits) and lives in the MCP URL's path
// (https://<app host>/api/mcp/<token>, claude.ai's "no auth" connector). It is shown ONCE, in the
// create answer; the table keeps its sha256 (hex) and a hint ("rs_8f3k…q2Lw": 8 of the 32 characters, 144
// bits stay secret) for the Claude connector box's masked URL (Settings). Every MCP request re-reads its row, so a revoke, a
// pause or a deactivated account takes effect on the very next request.
// Server only (the service-role client). Every function takes the admin client last; absent = a new one
// (a golden passes a fake).
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/server";
import { isMissingRelation } from "@/lib/charactersServer";
import { ownerIdsOf } from "@/lib/storageOwners";

export const TOKEN_PREFIX = "rs_";
export const TOKEN_RE = /^rs_[A-Za-z0-9_-]{32}$/;
export const API_TOKENS_MIGRATION = "API tokens are not set up yet — run supabase/phase-ak-api-tokens.sql first";
export const TOKEN_NAME_MAX = 40;
export const DEFAULT_TOKEN_NAME = "Agent";
/** A machine key (e.g. "Machine: Raw outfits intake (VPS)"): made for one server pipeline (the agency's raw-outfit intake,
 *  /api/agency/raw-outfits). The MCP refuses it, and the Claude connector box (Settings) leaves it out of its "current
 *  URL" / "older URLs" and lists it on its own line, so a "New token" or "Revoke them" never cuts a pipeline off. */
export const MACHINE_TOKEN_PREFIX = "Machine: ";
export const isMachineTokenName = (name: string | null | undefined): boolean =>
  typeof name === "string" && name.startsWith(MACHINE_TOKEN_PREFIX);
/** live (unrevoked) tokens per account */
export const MAX_LIVE_TOKENS = 10;
export const CAP_MAX_USD = 1000;
export const IN_FLIGHT_MAX = 50;
/** a new token's limits: max_in_flight 1 and a $2 cap */
export const DEFAULT_CAP_USD = 2;
export const DEFAULT_IN_FLIGHT = 1;

/** every column but token_hash */
const TOKEN_COLUMNS =
  "id, user_id, name, token_hint, created_at, last_used_at, revoked_at, daily_usd_cap, max_in_flight, paused";

/** The table is missing (the migration not run): the routes answer 503 with API_TOKENS_MIGRATION. */
export class ApiTokensNotSetUp extends Error {
  constructor() {
    super(API_TOKENS_MIGRATION);
    this.name = "ApiTokensNotSetUp";
  }
}
/** A bad request (400) or a token that is not the user's / not live (404), with the words why. */
export class ApiTokenInputError extends Error {
  constructor(message: string, readonly status: 400 | 404 = 400) {
    super(message);
    this.name = "ApiTokenInputError";
  }
}

/** A fresh raw token: "rs_" + base64url(24 random bytes) = exactly 32 characters, no padding. */
export function newRawToken(): string {
  return TOKEN_PREFIX + randomBytes(24).toString("base64url");
}
/** What the table stores: sha256 of the whole raw token ("rs_" included), hex. */
export function hashToken(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}
/** What the Claude connector box (Settings) shows of a token later: "rs_" + its first 4 and last 4 characters. */
export function tokenHint(raw: string): string {
  return `${TOKEN_PREFIX}${raw.slice(TOKEN_PREFIX.length, TOKEN_PREFIX.length + 4)}…${raw.slice(-4)}`;
}
export function isTokenShape(raw: unknown): raw is string {
  return typeof raw === "string" && TOKEN_RE.test(raw);
}

/** What an MCP request runs as. `userId` = the ACCOUNT (the data owner — profiles.account_id of the token's person;
*  the person's own id for an owner or without the team columns); `actorId` = the token's person (api_tokens.user_id). */
export type ResolvedToken = {
  userId: string;
  actorId: string;
  /** the team columns are there (the profile answered account_id) */
  actorColumns: boolean;
  /** the person's role on the account (a member is capped per day — memberCap) */
  role: "owner" | "manager";
  tokenId: string;
  tokenName: string;
  /** daily_usd_cap; null = no cap */
  capUsd: number | null;
  /** max_in_flight; null = no limit */
  maxInFlight: number | null;
  paused: boolean;
  lastUsedAt: string | null;
  /** the ACCOUNT's owner-id set — the account first + its former owners (storageOwners.ownerIdsOf,
   *  public.account_file_owners): the own-file rule's owner for every tool (McpCtx.ownerIds) */
  ownerIds: string[];
};
export type TokenRefusal = "malformed" | "unknown" | "revoked" | "inactive" | "not-set-up";
export type TokenCheck = { ok: true; token: ResolvedToken } | { ok: false; reason: TokenRefusal };

/** A token as the account route answers it (never the hash, never the raw token). */
export type TokenInfo = {
  id: string;
  name: string;
  /** "rs_8f3k…q2Lw" */
  hint: string;
  createdAt: string;
  lastUsedAt: string | null;
  dailyUsdCap: number | null;
  maxInFlight: number | null;
  paused: boolean;
};
/** A token as the Claude connector box (Settings) shows it: + what its jobs spent or committed since 00:00 UTC. */
export type TokenView = TokenInfo & { spentTodayUsd: number };

type TokenRow = {
  id: string;
  user_id: string;
  name: string;
  token_hint: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
  daily_usd_cap: unknown;
  max_in_flight: unknown;
  paused: boolean | null;
};

const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const toInfo = (r: TokenRow): TokenInfo => ({
  id: r.id,
  name: r.name,
  hint: r.token_hint ?? "",
  createdAt: r.created_at,
  lastUsedAt: r.last_used_at,
  dailyUsdCap: numOrNull(r.daily_usd_cap),
  maxInFlight: numOrNull(r.max_in_flight),
  paused: r.paused === true,
});
const adminOr = (db?: SupabaseClient): SupabaseClient => db ?? createAdminClient();
type DbError = { code?: string | null; message: string } | null;
/** a missing table → ApiTokensNotSetUp; any other error → an Error with the table's name */
function dbFail(error: DbError, what: string): never {
  if (error && isMissingRelation(error.code)) throw new ApiTokensNotSetUp();
  throw new Error(`${what}: ${error?.message ?? "no answer"}`);
}

/**
* Checks a raw token from the URL: its shape (no database read for a malformed one), its row by hash, not
* revoked, the owner's profiles.is_active (as the middleware: false = locked out; a missing profile row =
* active). A read error THROWS (fails closed — the route answers 500). The table missing = "not-set-up".
* A live token then reads the account's owner-id set (one read — storageOwners.ownerIdsOf); unread →
* throws storageOwners.OwnerIdsUnread (the route answers 503 in its words).
*/
export async function checkToken(raw: string, db?: SupabaseClient): Promise<TokenCheck> {
  if (!isTokenShape(raw)) return { ok: false, reason: "malformed" };
  const admin = adminOr(db);
  const { data, error } = await admin.from("api_tokens").select(TOKEN_COLUMNS).eq("token_hash", hashToken(raw)).maybeSingle();
  if (error) {
    if (isMissingRelation(error.code)) return { ok: false, reason: "not-set-up" };
    throw new Error(`api_tokens read: ${error.message}`);
  }
  const row = data as TokenRow | null;
  if (!row) return { ok: false, reason: "unknown" };
  if (row.revoked_at) return { ok: false, reason: "revoked" };
  // the person's profile answers their ACCOUNT too (account_id; without the column the person is the account)
  const readProfile = (cols: string) => admin.from("profiles").select(cols).eq("id", row.user_id).maybeSingle();
  let actorColumns = true;
  let { data: profile, error: pErr } = await readProfile("is_active, account_id");
  if (pErr && (pErr.code === "42703" || pErr.code === "PGRST204")) {
    actorColumns = false;
    ({ data: profile, error: pErr } = await readProfile("is_active"));
  }
  if (pErr) throw new Error(`profiles read: ${pErr.message}`);
  const p = profile as { is_active?: unknown; account_id?: unknown } | null;
  if (p && p.is_active === false) return { ok: false, reason: "inactive" };
  const accountId = actorColumns && typeof p?.account_id === "string" && p.account_id ? p.account_id.toLowerCase() : row.user_id;
  let seatRole: "owner" | "manager" = "owner";
  if (accountId !== row.user_id) {
    // a seat's token: removed (their row) or the account switched off → refused as inactive; the role is the row's
    const [{ data: m, error: mErr }, { data: o, error: oErr }] = await Promise.all([
      admin.from("account_members").select("removed_at, role").eq("member_user_id", row.user_id).eq("account_id", accountId).maybeSingle(),
      admin.from("profiles").select("is_active").eq("id", accountId).maybeSingle(),
    ]);
    if (mErr) throw new Error(`account_members read: ${mErr.message}`);
    if (oErr) throw new Error(`profiles read: ${oErr.message}`);
    if (!o || (o as { is_active?: unknown }).is_active === false || (m as { removed_at?: unknown } | null)?.removed_at) return { ok: false, reason: "inactive" };
    seatRole = (m as { role?: unknown } | null)?.role === "owner" ? "owner" : "manager";
  }
  const ownerIds = await ownerIdsOf(admin, accountId);
  const info = toInfo(row);
  return {
    ok: true,
    token: {
      userId: accountId,
      actorId: row.user_id,
      actorColumns,
      role: seatRole,
      tokenId: row.id,
      tokenName: row.name,
      capUsd: info.dailyUsdCap,
      maxInFlight: info.maxInFlight,
      paused: info.paused,
      lastUsedAt: row.last_used_at,
      ownerIds,
    },
  };
}

/** The contract's resolver: the token, or null for every refusal (checkToken says which). */
export async function resolveToken(raw: string, db?: SupabaseClient): Promise<ResolvedToken | null> {
  const c = await checkToken(raw, db);
  return c.ok ? c.token : null;
}

// ── input readers (the account route's bodies) ──

/** a name: whitespace collapsed, 1–40 characters */
export function readTokenName(v: unknown): string {
  if (typeof v !== "string") throw new ApiTokenInputError("the name must be text");
  const name = v.replace(/\s+/g, " ").trim();
  if (!name) throw new ApiTokenInputError("the name is empty");
  if (name.length > TOKEN_NAME_MAX) throw new ApiTokenInputError(`the name is over ${TOKEN_NAME_MAX} characters`);
  return name;
}
/** a daily cap in USD: null = no cap, else 0 – 1000 (rounded to a hundredth of a cent) */
export function readCap(v: unknown): number | null {
  if (v === null) return null;
  const n = typeof v === "number" ? v : NaN;
  if (!Number.isFinite(n) || n < 0 || n > CAP_MAX_USD) {
    throw new ApiTokenInputError(`the daily cap must be a number of dollars from 0 to ${CAP_MAX_USD}, or null for none`);
  }
  return Math.round(n * 10_000) / 10_000;
}
/** jobs in flight: null = no limit, else a whole number 0 – 50 (0 = nothing can start) */
export function readInFlight(v: unknown): number | null {
  if (v === null) return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > IN_FLIGHT_MAX) {
    throw new ApiTokenInputError(`jobs in flight must be a whole number from 0 to ${IN_FLIGHT_MAX}, or null for no limit`);
  }
  return v;
}

// ── the account route's operations ──

/** The user's live tokens, oldest first. */
export async function listTokens(userId: string, db?: SupabaseClient): Promise<TokenInfo[]> {
  const { data, error } = await adminOr(db)
    .from("api_tokens")
    .select(TOKEN_COLUMNS)
    .eq("user_id", userId)
    .is("revoked_at", null)
    .eq("internal", false) // the old in-app agent's internal token is never listed
    .order("created_at");
  if (error) dbFail(error, "api_tokens read");
  return ((data ?? []) as TokenRow[]).map(toInfo);
}

/**
 * A new token for the user. Returns the RAW token — the only time it exists outside the caller's hands;
 * only its hash (and the hint) is stored, and nothing here logs it. Absent fields take the defaults
 * ("Agent", $2/day, 1 in flight, on); at most MAX_LIVE_TOKENS live tokens (`replacing` = one of them is
 * about to be revoked: it does not count).
 */
export async function createToken(
  userId: string,
  name: unknown,
  caps: { dailyUsdCap?: unknown; maxInFlight?: unknown; paused?: boolean },
  db?: SupabaseClient,
  replacing = false,
): Promise<{ raw: string; token: TokenInfo }> {
  const admin = adminOr(db);
  const row = {
    user_id: userId,
    name: name === undefined ? DEFAULT_TOKEN_NAME : readTokenName(name),
    daily_usd_cap: caps.dailyUsdCap === undefined ? DEFAULT_CAP_USD : readCap(caps.dailyUsdCap),
    max_in_flight: caps.maxInFlight === undefined ? DEFAULT_IN_FLIGHT : readInFlight(caps.maxInFlight),
    paused: caps.paused === true,
  };
  const { count, error: cErr } = await admin
    .from("api_tokens")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("revoked_at", null)
    .eq("internal", false); // the internal token does not count against the 10
  if (cErr) dbFail(cErr, "api_tokens count");
  if ((count ?? 0) - (replacing ? 1 : 0) >= MAX_LIVE_TOKENS) {
    throw new ApiTokenInputError(`this account already has ${MAX_LIVE_TOKENS} live tokens — revoke one first`);
  }
  // a hash collision (23505 on token_hash) is ~2^-96: one retry with a fresh token, then give up
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = newRawToken();
    const { data, error } = await admin
      .from("api_tokens")
      .insert({ ...row, token_hash: hashToken(raw), token_hint: tokenHint(raw) })
      .select(TOKEN_COLUMNS)
      .single();
    if (error?.code === "23505" && attempt === 0) continue;
    if (error) dbFail(error, "api_tokens insert");
    return { raw, token: toInfo(data as TokenRow) };
  }
  throw new Error("api_tokens insert: could not mint a unique token");
}

/**
 * "New token" in the Claude connector box (Settings): a fresh token with the old one's name, cap, in-flight limit and switch,
 * THEN the old one revoked (the new raw token is in hand first, so a failed revoke never loses it —
 * `oldRevoked: false` says the old one still works). 404 when `oldId` is not a live token of the user's.
 */
export async function rotateToken(
  userId: string,
  oldId: string,
  db?: SupabaseClient,
): Promise<{ raw: string; token: TokenInfo; oldRevoked: boolean }> {
  const admin = adminOr(db);
  const { data, error } = await admin
    .from("api_tokens")
    .select(TOKEN_COLUMNS)
    .eq("id", oldId)
    .eq("user_id", userId)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) dbFail(error, "api_tokens read");
  const old = data as TokenRow | null;
  if (!old) throw new ApiTokenInputError("no such live token", 404);
  const info = toInfo(old);
  const made = await createToken(
    userId,
    info.name,
    { dailyUsdCap: info.dailyUsdCap, maxInFlight: info.maxInFlight, paused: info.paused },
    admin,
    true,
  );
  let oldRevoked = false;
  try {
    oldRevoked = await revokeToken(userId, oldId, admin);
  } catch (e) {
    console.error(`mcp: the replaced token ${oldId} could not be revoked: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { ...made, oldRevoked };
}

/** Changes a live token's name / cap / in-flight / pause (only the fields given). */
export async function updateToken(
  userId: string,
  id: string,
  patch: { name?: unknown; dailyUsdCap?: unknown; maxInFlight?: unknown; paused?: unknown },
  db?: SupabaseClient,
): Promise<TokenInfo> {
  const set: Record<string, unknown> = {};
  if (patch.name !== undefined) set.name = readTokenName(patch.name);
  if (patch.dailyUsdCap !== undefined) set.daily_usd_cap = readCap(patch.dailyUsdCap);
  if (patch.maxInFlight !== undefined) set.max_in_flight = readInFlight(patch.maxInFlight);
  if (patch.paused !== undefined) {
    if (typeof patch.paused !== "boolean") throw new ApiTokenInputError("paused must be true or false");
    set.paused = patch.paused;
  }
  if (Object.keys(set).length === 0) {
    throw new ApiTokenInputError("nothing to change (name, daily_usd_cap, max_in_flight or paused)");
  }
  const { data, error } = await adminOr(db)
    .from("api_tokens")
    .update(set)
    .eq("id", id)
    .eq("user_id", userId)
    .is("revoked_at", null)
    .select(TOKEN_COLUMNS);
  if (error) dbFail(error, "api_tokens update");
  const row = (data as TokenRow[] | null)?.[0];
  if (!row) throw new ApiTokenInputError("no such live token", 404);
  return toInfo(row);
}

/** Revokes a live token of the user's (revoked_at = now; the row stays). false = none to revoke. */
export async function revokeToken(userId: string, id: string, db?: SupabaseClient): Promise<boolean> {
  const { data, error } = await adminOr(db)
    .from("api_tokens")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId)
    .is("revoked_at", null)
    .select("id");
  if (error) dbFail(error, "api_tokens revoke");
  return (data?.length ?? 0) > 0;
}

/** last_used_at = now. Never throws (a failed stamp must not fail the request); logs no token. */
export async function touch(tokenId: string, db?: SupabaseClient): Promise<void> {
  try {
    const { error } = await adminOr(db).from("api_tokens").update({ last_used_at: new Date().toISOString() }).eq("id", tokenId);
    if (error) console.error(`mcp: last_used_at not stamped (token ${tokenId}): ${error.message}`);
  } catch (e) {
    console.error(`mcp: last_used_at not stamped (token ${tokenId}): ${e instanceof Error ? e.message : String(e)}`);
  }
}

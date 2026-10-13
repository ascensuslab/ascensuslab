// The in-app agent's own API token (Hairline A3, brief §1): ONE per user, made on first use, named "In-app agent",
// `internal: true` (supabase/phase-ay-agent.sql — the Connect panel never lists it, it does not count against the 10
// live tokens), with a new token's default caps (src/lib/mcp/auth.ts: $2 / day, 1 job in flight, on). The MCP guard,
// the atomic claims and the `via` stamp then work exactly as for Claude over MCP: the rows the agent makes carry
// params.via.token = this token's id. The raw token is never needed (the ctx is built in-process, not from a URL), so
// it is minted only to fill token_hash and then dropped — nobody can ever present it. SERVER ONLY.
import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_CAP_USD, DEFAULT_IN_FLIGHT, hashToken, newRawToken } from "@/lib/mcp/auth";
import type { GuardToken } from "@/lib/mcp/guard";

export const INTERNAL_TOKEN_NAME = "In-app agent";

type Row = { id: string; name: string; daily_usd_cap: unknown; max_in_flight: unknown; paused: boolean | null };
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const toGuardToken = (userId: string, r: Row): GuardToken => ({
  userId,
  tokenId: r.id,
  tokenName: r.name,
  capUsd: numOrNull(r.daily_usd_cap),
  maxInFlight: numOrNull(r.max_in_flight),
  paused: r.paused === true,
});

async function readInternal(admin: SupabaseClient, userId: string): Promise<Row | null> {
  const { data, error } = await admin
    .from("api_tokens")
    .select("id, name, daily_usd_cap, max_in_flight, paused")
    .eq("user_id", userId)
    .eq("internal", true)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) throw new Error(`The agent's token could not be read (${error.message}).`);
  return (data as Row | null) ?? null;
}

/** The user's live internal token (made now when there is none). Race-safe: the partial unique index lets one insert
 *  win; the loser re-reads. */
export async function internalToken(admin: SupabaseClient, userId: string): Promise<GuardToken> {
  const have = await readInternal(admin, userId);
  if (have) return toGuardToken(userId, have);
  const raw = newRawToken();
  const { data, error } = await admin
    .from("api_tokens")
    .insert({
      user_id: userId,
      name: INTERNAL_TOKEN_NAME,
      token_hash: hashToken(raw),
      token_hint: "",
      daily_usd_cap: DEFAULT_CAP_USD,
      max_in_flight: DEFAULT_IN_FLIGHT,
      paused: false,
      internal: true,
    })
    .select("id, name, daily_usd_cap, max_in_flight, paused")
    .single();
  if (error?.code === "23505") {
    const again = await readInternal(admin, userId);
    if (again) return toGuardToken(userId, again);
  }
  if (error || !data) throw new Error(`The agent's token could not be made (${error?.message ?? "no answer"}).`);
  return toGuardToken(userId, data as Row);
}

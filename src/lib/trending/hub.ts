// Trend Hub both ways — the person's writer (docs/TRENDING.md "Trend Hub both ways"). SERVER-ONLY.
//   hubCall(admin, userId, call)   ONE allow-listed call (hubCalls.checkHubCall) to Trend Hub with the person's bearer
//                                  (hubConnections.withHubToken) → { status, data } — the error mapping below; the route
//                                  answers it as is (POST /api/trending/hub)
// 2026-12-20 (Adam; the CRM dropped "done" the same day): no Done / Retire any more — asPerson, markTrend and the mark
// route are gone, and nothing writes done / doneModel / status to Trend Hub.
//
// The error mapping (one place): not connected / revoked → 428 { error, code: "no_hub_connection" } (HUB_NO_CONNECTION —
// "Connect your CRM account on Settings to edit Trend Hub."); Trend Hub's 4xx (400 / 403 / 404 and the rest, 401 aside — that
// is the connection's) → the SAME status with the CRM's own { error } text (capped at 300); its 5xx
// → 502 in agency.ts's words; a timeout (15 s) → 504; unreachable → 502; not configured (no TRENDING_API_URL) → 503.
// Nothing of a token ever appears in an answer, an error or a log line.
// Audit: ONE console.info line per call — `trend hub: <user id> <path> <action> → <status>` (no body, no token).
//
// The change comes back by the mirror: the CRM's item.updated webhook rewrites the row within seconds (the hourly mirror
// heals a lost one).

import type { SupabaseClient } from "@supabase/supabase-js";
import { HUB_NO_CONNECTION, hubActionOf, type HubCall } from "@/lib/trending/hubCalls";
import { HubNotConnected, withHubToken, type HubAnswer, type HubDeps } from "@/lib/trending/hubConnections";
import { HubUnavailable, hubOrigin } from "@/lib/trending/hubOauth";

export type { HubAnswer };
type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const TIMEOUT_MS = 15_000;
const WORDS_MAX = 300;

// ── the error mapping ──────────────────────────────────────────────────────────────────────────────────────────────
export const HUB_NOT_CONFIGURED = "Trend Hub is not configured on this server (TRENDING_API_URL).";

/** the 428 every caller answers */
export const noConnection = (): HubAnswer => ({ status: 428, data: { error: HUB_NO_CONNECTION.error, code: HUB_NO_CONNECTION.code } });

/** The CRM's answer → ours (pure): 2xx as is; 4xx (401 aside) the same status + its own words; 5xx / anything else → 502. */
export function mapHubAnswer(a: HubAnswer): HubAnswer {
  if (a.status >= 200 && a.status < 300) return { status: a.status, data: a.data ?? { ok: true } };
  const e = obj(a.data).error;
  const said = typeof e === "string" && e.trim() ? e.trim() : "";
  if (a.status === 401) return noConnection();
  if (a.status >= 400 && a.status < 500) return { status: a.status, data: { error: said ? said.slice(0, WORDS_MAX) : `Trend Hub refused the call (HTTP ${a.status}).` } };
  // agency.ts's words (fail(): "The agency feed's <what> failed (HTTP n) — “their words”.")
  const theirs = said ? ` — “${said.slice(0, 240)}”` : "";
  return { status: 502, data: { error: `The agency feed's Trend Hub call failed (HTTP ${a.status})${theirs}.` } };
}

/** one HTTP call to Trend Hub with the bearer → the CRM's { status, data } (redirects are not followed: a bearer never
 *  travels to another host) */
async function send(origin: string, access: string, call: HubCall): Promise<HubAnswer> {
  let res: Response;
  try {
    res = await fetch(`${origin}${call.path}`, {
      method: call.method,
      cache: "no-store",
      redirect: "manual",
      headers: { Authorization: `Bearer ${access}`, Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(call.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new HubUnavailable(`The agency feed didn't answer within ${TIMEOUT_MS / 1000} s.`, 504);
    }
    throw new HubUnavailable(`Couldn't reach the agency feed (${e instanceof Error ? e.message.slice(0, 120) : "network error"}).`, 502);
  }
  return { status: res.status, data: await res.json().catch(() => null) };
}

export type HubCallDeps = HubDeps & { log?: (line: string) => void };

/** ONE call to Trend Hub as the person → our answer ({ status, data } — the mapping above). Throws only what is not the
 *  CRM's or the connection's (the database down, no key secret) — the route answers that as failed(). */
export async function hubCall(admin: SupabaseClient, userId: string, call: HubCall, deps: HubCallDeps = {}): Promise<HubAnswer> {
  const log = deps.log ?? ((line: string) => console.info(line));
  const audit = (what: string | number) => log(`trend hub: ${userId} ${call.path} ${hubActionOf(call)} → ${what}`);
  const origin = deps.origin === undefined ? hubOrigin() : deps.origin;
  if (!origin) {
    audit("503 not configured");
    return { status: 503, data: { error: HUB_NOT_CONFIGURED } };
  }
  let crm: HubAnswer;
  try {
    crm = await withHubToken(admin, userId, (access) => send(origin, access, call), { ...deps, origin });
  } catch (e) {
    if (e instanceof HubNotConnected) {
      audit(`428 not connected (${e.why})`);
      return noConnection();
    }
    if (e instanceof HubUnavailable) {
      audit(`${e.status} ${e.status === 504 ? "timeout" : e.status === 503 ? "not configured" : "unreachable"}`);
      return { status: e.status, data: { error: e.message } };
    }
    audit("failed");
    throw e;
  }
  audit(crm.status);
  return mapHubAnswer(crm);
}

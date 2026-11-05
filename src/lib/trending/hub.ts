// Trend Hub both ways — the person's writer (TH2, 2026-11-01 — the agency's contract §2,
// docs/changes/2026-11-01-trend-hub-two-way.md; docs/TRENDING.md "Trend Hub both ways (TH2)"). SERVER-ONLY.
//   hubCall(admin, userId, call)   ONE allow-listed call (hubCalls.checkHubCall) to Trend Hub with the person's bearer
//                                  (hubConnections.withHubToken) → { status, data } — the error mapping below; the route
//                                  answers it as is (POST /api/trending/hub)
//   asPerson(source, …)            a TrendingSource whose two writes (setStatus, setModelsDone) go to Trend Hub as the person
//   markTrend(deps, userId, …)     the lightbox's Done / Retire (POST /api/trending/mark): as the person when connected,
//                                  else EXACTLY today's path (the app key's PATCH) — no 428 there
//
// The error mapping (one place): not connected / revoked → 428 { error, code: "no_hub_connection" } (HUB_NO_CONNECTION —
// "Connect your CRM account on Settings to edit Trend Hub."); Trend Hub's 4xx (400 / 403 / 404 and the rest, 401 aside — that
// is the connection's) → the SAME status with the CRM's own { error } text (capped at 300, as setModelsDone does); its 5xx
// → 502 in agency.ts's words; a timeout (15 s) → 504; unreachable → 502; not configured (no TRENDING_API_URL) → 503.
// Nothing of a token ever appears in an answer, an error or a log line.
// Audit: ONE console.info line per call — `trend hub: <user id> <path> <action> → <status>` (no body, no token).
//
// The change comes back by the mirror: the CRM's item.updated webhook rewrites the row within seconds (the hourly mirror
// heals a lost one). Until then the page shows what the person did through the SAME write-through today's path makes in
// store mode (stored.ts setStatus / setModelsDone: the agency's answer first, then the row's status / models_done) —
// `optimistic` below, store mode only; the webhook's version overwrites it (its etag differs from the one held).

import type { SupabaseClient } from "@supabase/supabase-js";
import type { MarkDoneArgs, TrendingDeps } from "@/lib/mcp/tools/trending";
import type { MarksStore } from "@/lib/trending/marks";
import { TrendingSourceError } from "@/lib/trending/errors";
import type { TrendingSource } from "@/lib/trending/source";
import type { TrendingItem, TrendingStatus } from "@/lib/trending/types";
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

// ── today's edits as the person ────────────────────────────────────────────────────────────────────────────────────
/** what today's write-through writes on the stored row after the agency's answer (stored.ts) */
export type RowPatch = { status?: TrendingStatus; models_done?: string[] };
export type AsPersonOpts = {
  /** one call as the person (hubCall bound to the user) */
  hub: (call: HubCall) => Promise<HubAnswer>;
  /** the stored row's write-through after Trend Hub said yes (store mode) — null / absent = none */
  optimistic?: ((id: string, patch: RowPatch) => Promise<void>) | null;
  /** which way the write went: "hub" (as the person) or "app" (the connection went meanwhile → today's path) */
  onVia?: (via: "hub" | "app") => void;
};

const refusedBy = (a: HubAnswer): TrendingSourceError => {
  const e = obj(a.data).error;
  return new TrendingSourceError(typeof e === "string" && e.trim() ? e.trim().slice(0, WORDS_MAX) : `Trend Hub refused the edit (HTTP ${a.status}).`, a.status);
};
const ok2xx = (a: HubAnswer): boolean => a.status >= 200 && a.status < 300;

/** `base` with its two writes sent to Trend Hub as the person:
 *   setStatus(id, done | todo)   → POST /api/trends { action: "done" | "undone", id }
 *   setModelsDone(id, names)     → POST /api/trends { action: "doneModel", id, model, done } per name added (done: true) /
 *                                  taken off (done: false) against the item this source last answered for `id` (markDone
 *                                  reads it first — the name is the character's agency name as marks.ts resolves it);
 *                                  no item read → today's path
 * A 428 (the connection went between the check and the call) → today's path (base's write) — never a 428 from here.
 * Trend Hub's refusal → TrendingSourceError with its words and status (markDone keeps it in `agency`, as today). */
export function asPerson<T extends TrendingSource>(base: T, o: AsPersonOpts): T {
  const seen = new Map<string, TrendingItem>();
  const write = async (id: string, patch: RowPatch) => {
    if (!o.optimistic) return;
    try {
      await o.optimistic(id, patch);
    } catch (e) {
      console.warn(`trend hub: ${id}'s row was not written ahead of the webhook (${e instanceof Error ? e.message.slice(0, 160) : "error"})`);
    }
  };
  return {
    ...base,
    async get(id: string) {
      const it = await base.get(id);
      if (it) seen.set(id, it);
      return it;
    },
    async setStatus(id: string, status: TrendingStatus) {
      const a = await o.hub({ path: "/api/trends", method: "POST", body: { action: status === "done" ? "done" : "undone", id } });
      if (a.status === 428) {
        o.onVia?.("app");
        return base.setStatus(id, status);
      }
      if (!ok2xx(a)) throw refusedBy(a);
      o.onVia?.("hub");
      await write(id, { status });
      return "ok" as const;
    },
    async setModelsDone(id: string, names: string[]) {
      const item = seen.get(id);
      if (!item) {
        o.onVia?.("app");
        return base.setModelsDone(id, names);
      }
      const was = item.models_done;
      const changes = [
        ...names.filter((n) => !was.includes(n)).map((model) => ({ model, done: true })),
        ...was.filter((n) => !names.includes(n)).map((model) => ({ model, done: false })),
      ];
      for (const [i, c] of changes.entries()) {
        const a = await o.hub({ path: "/api/trends", method: "POST", body: { action: "doneModel", id, model: c.model, done: c.done } });
        if (a.status === 428 && i === 0) {
          o.onVia?.("app");
          return base.setModelsDone(id, names);
        }
        if (!ok2xx(a)) throw refusedBy(a);
      }
      o.onVia?.("hub");
      if (changes.length) await write(id, { models_done: names });
      return "ok" as const;
    },
  };
}

export type MarkAction = "done" | "undo" | "retire" | "unretire";
export type MarkDeps = {
  /** today's source (getSource) */
  source: (userId: string) => TrendingSource;
  copy: TrendingDeps["copy"];
  marks: MarksStore;
  /** the MCP's mark_done / unmark_done writer (src/lib/mcp/tools/trending.ts markDone — OUR source_marks + the agency's
   *  done-by), called in-process as today */
  markDone: (deps: TrendingDeps, marks: MarksStore, userId: string, args: MarkDoneArgs, undo: boolean) => Promise<Obj>;
  /** a live connection? (hubConnections.isHubConnected — a failure reads as no) */
  connected: (userId: string) => Promise<boolean>;
  /** one call as the person */
  hub: (userId: string, call: HubCall) => Promise<HubAnswer>;
  /** the stored row's write-through (store mode), null = none */
  optimistic: ((id: string, patch: RowPatch) => Promise<void>) | null;
};

/** The lightbox's For row: Retire / Unretire (the item's status), Done / Undo for a character (OUR mark + the agency's
 *  done-by). Connected → the agency's part goes as the person (asPerson); not connected → exactly today's path. Answers
 *  today's shape + `via` ("hub" | "app"). Throws what today's path throws (McpRefusal, TrendingSourceError).
 *  TM1 (2026-11-04): `userId` = the ACCOUNT (the marks, the characters — its rows); `personId` = the signed-in person whose
 *  OWN Trend Hub connection carries the agency's part (absent = the account itself — an owner, the MCP). */
export async function markTrend(deps: MarkDeps, userId: string, input: { id: string; action: MarkAction; character_id?: string }, personId: string = userId): Promise<Obj> {
  const live = await deps.connected(personId).catch(() => false);
  let via: "hub" | "app" = live ? "hub" : "app";
  const source = live
    ? (uid: string) => asPerson(deps.source(uid), { hub: (call) => deps.hub(personId, call), optimistic: deps.optimistic, onVia: (v) => (via = v) })
    : deps.source;
  if (input.action === "retire" || input.action === "unretire") {
    const result = await source(userId).setStatus(input.id, input.action === "retire" ? "done" : "todo");
    return { ok: true, result, via };
  }
  const out = await deps.markDone({ source, copy: deps.copy }, deps.marks, userId, { source: { trending_id: input.id }, character_id: input.character_id ?? "" }, input.action === "undo");
  return { ok: true, ...out, via };
}

/** the store's row write-through (the same two columns stored.ts writes after the agency's PATCH) */
export function storedRowWriter(admin: SupabaseClient): (id: string, patch: RowPatch) => Promise<void> {
  return async (id, patch) => {
    const { error } = await admin.from("trending_items").update(patch).eq("id", id);
    if (error) throw new Error(error.message);
  };
}

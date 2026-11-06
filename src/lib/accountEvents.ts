// The account's event log (WD1 part 6, 2026-11-06 — supabase/phase-ce-account-events.sql; docs/TEAM.md "Who did it (WD1)";
// opus5-changes/2026-11-06-who-did-it-wd1/BRIEF.md ADDENDUM). Daniel: "this should be for anything really — like when someone
// generates content or marks content done" · "we just need a log on everything in the settings visible to all".
// One row per WRITE a person makes — who (the person), for which account, what (the action), when, the ids it named — and
// NEVER a body, a URL, a name, a prompt or a key: ids only. Written from two choke points, never per route or per tool:
//   - the app   apiRoute.requireUser — the gate every session route opens with — once the person is known: a request whose
//               method is POST / PATCH / PUT / DELETE (the middleware hands the gate the request's method + path in OP_HEADER;
//               a header a client sent is dropped there). action = "<METHOD> <path>" with ids as :id (routeActionOf);
//               target_ids = the uuid-shaped values of the path and the query (the gate never reads a body); status = NULL —
//               the gate runs BEFORE the handler: these are the ATTEMPTS, the outcome is not recorded. GET / HEAD / OPTIONS,
//               the machine paths (webhooks, cron, the tick, the MCP — no session) and the polls / previews listed in
//               NOT_LOGGED (the 12 s reconcile, a run's advance nudges, an estimate, a validate, a presign) write nothing.
//               At most one row per request (a request that opens the gate twice is noted once).
//   - the MCP   mcp/server.ts buildServer wraps registerTool once: every tool that does NOT declare itself read-only
//               (annotations.readOnlyHint) — but reconcile / presign_upload — logs one row per call: action = the tool's
//               name, target_ids = the uuid-shaped values of its arguments (≤ 2 levels), status 200 · 400 (a refusal / an
//               error answer) · 500 (it threw). The answer is the tool's own, untouched.
// The insert runs AFTER the response (next/server after()); outside a request (a script, a golden) nothing is written — the
// golden injects its own sink (setEventDeps). It never fails a request: the table missing → ONE console.warn per process
// (the wardrobeUses idiom), any other failure → one warning too, then silence. The worker's own writes are not recorded (the
// run's start is — the run route / run_workflow). Read by GET /api/account/events (Settings › Activity — lib/activityWords.ts).

import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";

export type EventSource = "app" | "mcp" | "worker";
/** a row as it is written (the table's defaults fill id and at) */
export type AccountEventRow = {
  account_id: string;
  actor_id: string | null;
  source: EventSource;
  action: string;
  target_ids: string[];
  status: number | null;
};
/** a row as it is read (GET /api/account/events) */
export type StoredEvent = AccountEventRow & { id: number; at: string };

export const EVENTS_TABLE = "account_events";
export const EVENTS_MIGRATION_FILE = "supabase/phase-ce-account-events.sql";
/** the most ids a row carries */
export const MAX_TARGETS = 16;
/** the request header the middleware hands the gate: "<METHOD> <pathname><search>" (set for every /api path, dropped for
 *  every other — a value a client sent never reaches the gate) */
export const OP_HEADER = "x-ascensus-op";
/** the longest action kept */
const ACTION_MAX = 120;

const MUTATING = new Set(["POST", "PATCH", "PUT", "DELETE"]);
export const isMutating = (method: string): boolean => MUTATING.has(method.trim().toUpperCase());

/** POST routes that change nothing a person did (a poll, a nudge, a preview, a check, a presign before the real write) */
export const NOT_LOGGED: readonly string[] = ["/api/reconcile", "/api/workflows/advance", "/api/models/estimate", "/api/workflows/validate", "/api/upload/presign"];
/** the MCP's tools that are not read-only by annotation yet change nothing (the sync, the presign before the real write) */
export const MCP_NOT_LOGGED: readonly string[] = ["reconcile", "presign_upload"];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_IN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
/** a route's own word ("wardrobe", "copy-run") — anything else in a path is an id or a name and is never stored */
const WORD_RE = /^[a-z][a-z0-9_-]{0,39}$/;
/** the route folders whose next segment is an [id] (a workflow's slug such as "wan-one-call" too), with their own static
 *  children (src/app/api/…/[id]) */
const ID_PARENTS: Readonly<Record<string, readonly string[]>> = {
  "api/workflows": ["advance", "export", "import", "presets", "run-definition", "runs", "tick", "validate"],
  "api/workflows/runs": [],
  "api/workflows/presets": [],
  "api/workflows/export": [],
  "api/reviews": [],
};

/** "<METHOD> <path>" with every id as :id — a uuid, a Trending profile's handle (:handle), anything that is not a plain
 *  route word (a slug "builtin:video", a number) — so no name ever lands in the log. "POST /api/wardrobe/links". */
export function routeActionOf(method: string, path: string): string {
  const segs = path.split("?")[0].split("#")[0].split("/").filter(Boolean);
  const out = segs.map((s, i) => {
    let seg = s;
    try {
      seg = decodeURIComponent(s);
    } catch {
      // a malformed escape: the raw segment (it is not a word either way)
    }
    if (UUID_RE.test(seg)) return ":id";
    if (segs[i - 1] === "profiles" && segs[i - 2] === "trending") return ":handle";
    const statics = ID_PARENTS[segs.slice(0, i).join("/")];
    if (statics && !statics.includes(seg)) return ":id";
    return WORD_RE.test(seg) ? seg : ":id";
  });
  return `${method.trim().toUpperCase()} /${out.join("/")}`.slice(0, ACTION_MAX);
}

/** the uuid-shaped values among `values` — strings (every uuid inside one), arrays, objects (their values, two levels
 *  deep) — lower-cased, each once, at most MAX_TARGETS. Never anything else of them. */
export function targetIdsOf(...values: unknown[]): string[] {
  const out: string[] = [];
  const add = (s: string) => {
    for (const m of s.match(UUID_IN) ?? []) {
      const id = m.toLowerCase();
      if (out.length < MAX_TARGETS && !out.includes(id)) out.push(id);
    }
  };
  const walk = (v: unknown, depth: number) => {
    if (out.length >= MAX_TARGETS) return;
    if (typeof v === "string") add(v);
    else if (Array.isArray(v)) {
      if (depth <= 2) for (const x of v) walk(x, depth + 1);
    } else if (v && typeof v === "object") {
      if (depth <= 2) for (const x of Object.values(v as Record<string, unknown>)) walk(x, depth + 1);
    }
  };
  for (const v of values) walk(v, 1);
  return out;
}

/** the middleware's op ("POST /api/wardrobe/links?x=1") → its parts; null = none / not one */
export function readOp(op: string | null | undefined): { method: string; path: string; query: string } | null {
  const m = typeof op === "string" ? /^([A-Z]+) (\/[^?#\s]*)(\?[^#\s]*)?$/.exec(op.trim()) : null;
  return m ? { method: m[1], path: m[2], query: m[3] ?? "" } : null;
}

/** The app's row for a request the gate let through — a write only (isMutating), not a NOT_LOGGED path; else null. The
 *  query's VALUES are read for ids only (never stored as text). */
export function appEventOf(op: string | null | undefined, accountId: string, actorId: string | null): AccountEventRow | null {
  const o = readOp(op);
  if (!o || !isMutating(o.method) || !o.path.startsWith("/api/")) return null;
  if (NOT_LOGGED.includes(o.path.replace(/\/+$/, ""))) return null;
  let queryValues: string[] = [];
  try {
    queryValues = [...new URLSearchParams(o.query).values()];
  } catch {
    queryValues = [];
  }
  return {
    account_id: accountId,
    actor_id: actorId,
    source: "app",
    action: routeActionOf(o.method, o.path),
    target_ids: targetIdsOf(o.path, queryValues),
    status: null,
  };
}

/** The MCP's row for one tool call (the dispatcher's) — null for the tools that change nothing (MCP_NOT_LOGGED). */
export function mcpEventOf(tool: string, accountId: string, actorId: string | null, args: unknown, status: number): AccountEventRow | null {
  if (MCP_NOT_LOGGED.includes(tool)) return null;
  return { account_id: accountId, actor_id: actorId, source: "mcp", action: tool.slice(0, ACTION_MAX), target_ids: targetIdsOf(args), status };
}

// ── the writer ────────────────────────────────────────────────────────────────────────────────────────────────────
type EventDeps = {
  /** the golden's sink (in place of the insert) */
  write?: (row: AccountEventRow) => Promise<void> | void;
  /** when the write runs (default: after the response — next/server after(); outside a request nothing runs) */
  schedule?: (work: () => Promise<void>) => void;
};
let deps: EventDeps | null = null;
/** The golden: a sink and an inline schedule (null = the real insert after the response). Forgets the warnings. */
export function setEventDeps(d: EventDeps | null): void {
  deps = d;
  warned.clear();
}

const MISSING = new Set(["42P01", "PGRST205"]);
const warned = new Set<string>();
const warnOnce = (kind: string, words: string) => {
  if (warned.has(kind)) return;
  warned.add(kind);
  console.warn(words);
};

/** ONE insert; never throws. The table missing → one warning per process (run the migration); another failure → one too. */
export async function writeEvent(admin: SupabaseClient, row: AccountEventRow): Promise<void> {
  try {
    const { error } = await admin.from(EVENTS_TABLE).insert(row);
    if (!error) return;
    if (MISSING.has(error.code ?? "")) warnOnce("missing", `account events: the table is missing — run ${EVENTS_MIGRATION_FILE} (nothing is recorded until then)`);
    else warnOnce("failed", `account events: a row was not written: ${error.message}`);
  } catch (e) {
    warnOnce("failed", `account events: a row was not written: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** Record a row after the response (never awaited by the request; never fails it). `admin` is asked only when it runs. */
export function recordEvent(admin: () => SupabaseClient, row: AccountEventRow | null): void {
  if (!row) return;
  const work = async () => {
    try {
      if (deps?.write) await deps.write(row);
      else await writeEvent(admin(), row);
    } catch (e) {
      warnOnce("failed", `account events: a row was not written: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  try {
    if (deps?.schedule) deps.schedule(work);
    else after(work);
  } catch {
    // outside a request scope (a script, a golden without a sink): nothing is recorded
  }
}

// ── the read (GET /api/account/events) ───────────────────────────────────────────────────────────────────────────
export const EVENTS_PAGE = 50;
export const EVENTS_PAGE_MAX = 100;
/** `before` / `limit` as the route takes them: a positive whole id (else none), 1 … 100 (else the default 50) */
export function readEventsQuery(sp: URLSearchParams): { before: number | null; limit: number } {
  const b = Number(sp.get("before"));
  const l = Number(sp.get("limit"));
  return {
    before: Number.isSafeInteger(b) && b > 0 ? b : null,
    limit: Number.isInteger(l) && l >= 1 ? Math.min(EVENTS_PAGE_MAX, l) : EVENTS_PAGE,
  };
}

/** The account's rows, newest first (at, then id — the (account_id, at desc) index), `before` = the last id shown (the
 *  identity follows the time of writing, so the next page is the ids below it); the table missing → [] (nothing recorded
 *  yet). Other errors throw (the route answers 500). */
export async function readEvents(admin: SupabaseClient, accountId: string, q: { before: number | null; limit: number }): Promise<StoredEvent[]> {
  let read = admin.from(EVENTS_TABLE).select("id, account_id, actor_id, at, source, action, target_ids, status").eq("account_id", accountId);
  if (q.before !== null) read = read.lt("id", q.before);
  const { data, error } = await read.order("at", { ascending: false }).order("id", { ascending: false }).limit(q.limit);
  if (error) {
    if (MISSING.has(error.code ?? "")) return [];
    throw new Error(`account events read: ${error.message}`);
  }
  return ((data ?? []) as unknown as StoredEvent[]).map((r) => ({ ...r, id: Number(r.id), target_ids: Array.isArray(r.target_ids) ? r.target_ids : [] }));
}

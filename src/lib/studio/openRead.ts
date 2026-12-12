// The Studio's open in one read (OP9 A2, 2026-12-08). The page used to wait for three reads one after the other: the
// sessions (/api/studio/sessions), then the open session's strip page (workflow_runs, from the browser), then its tries'
// states (generations + workflow_runs, from the browser) — each browser read with its own CORS preflight, and the run-id
// read walking the whole account under row security (rls-runid-scan). Here the server does the same three with the
// service role, scoped to the account in code (team mode: the data owner — the route's requireActiveUser), and answers
// once. The same query and mapping as the browser's (lib/studio/stripRead.ts selectTries, blueprints/triesView.ts
// readTryViews), so the page shows what it would have read itself. SERVER ONLY (the route hands in the admin client).

import type { SupabaseClient } from "@supabase/supabase-js";
import { listSessions, sessionsOfRows, type SessionRow } from "@/lib/studio/sessions";
import { filterOfSession, openOf, type SessionFilter, type StudioScope, type StudioSession } from "@/lib/studio/session";
import { plainTryIds, selectTries, stripKeyOf, stripPageOfRows, type StripPage, type StripRow } from "@/lib/studio/stripRead";
import { readTryViews, tryViewsOfRows, type TryRow, type TryRunRow, type TryView } from "@/components/blueprints/triesView";

/** the answer: the sessions (as /api/studio/sessions); the open one's first strip page under its key; the states of its
 *  model tries (`viewIds` = the ids read, a missing state = no row yet). A strip or states read that failed leaves them
 *  out: the page reads them itself, as before. */
export type StudioOpen = { sessions: StudioSession[]; stripKey?: string; strip?: StripPage; viewIds?: string[]; views?: Record<string, TryView> };

/** OP9 (2026-12-08): where the open's time goes on the server, ms per part (sent as Server-Timing so a walk sees it) */
export type OpenTimings = Partial<Record<"gate" | "one" | "sessions" | "strip" | "states", number>>;
/** the Server-Timing header's value: `name;dur=ms` per part measured, in order (OP9 (i): `one` = the one call). Pure. */
export const serverTimingOf = (t: OpenTimings): string =>
  (["gate", "one", "sessions", "strip", "states"] as const)
    .filter((k) => typeof t[k] === "number" && Number.isFinite(t[k]))
    .map((k) => `${k};dur=${Math.round(t[k]! * 10) / 10}`)
    .join(", ");

export async function readStudioOpen(admin: SupabaseClient, account: string, studio: StudioScope, kept: string | null, timings: OpenTimings = {}, now: () => number = () => performance.now()): Promise<StudioOpen> {
  if (!account) throw new Error("readStudioOpen: no account");
  let t0 = now();
  const lap = (k: keyof OpenTimings) => {
    const t = now();
    timings[k] = t - t0;
    t0 = t;
  };
  // OP9 (i): the three reads in one call (public.studio_open), when it answers and its rows fit (below); else as before.
  // `one` is timed only when the function is asked (not while it is held back after a missing answer or a timeout)
  const asked = openFnReady();
  const one = asked ? await readOpenOne(admin, account, studio, kept) : null;
  if (asked) lap("one");
  if (one) {
    const sessions = sessionsOfRows(one.sessions, studio);
    const open = openOf(sessions, kept);
    if (open) {
      const filter = filterOfSession(open);
      if (sameOpen(one.open, filter)) return { sessions, ...openRestOfRows(one, filter) };
      // the rows are another session's (a folded first session, US1): the strip and the states read as before
      return stripAndStates(admin, account, sessions, filter, lap);
    }
    // no session yet: listSessions makes the first one (a write the function does not do)
  }
  const sessions = await listSessions(admin, account, studio);
  lap("sessions");
  const open = openOf(sessions, kept);
  if (!open) return { sessions };
  return stripAndStates(admin, account, sessions, filterOfSession(open), lap);
}

/** the open session's strip page and its tries' states, read (the path before OP9 (i), and its fallback) */
async function stripAndStates(admin: SupabaseClient, account: string, sessions: StudioSession[], filter: SessionFilter, lap: (k: keyof OpenTimings) => void): Promise<StudioOpen> {
  try {
    const strip = await selectTries(admin, "studio", null, filter, account);
    lap("strip");
    const viewIds = plainTryIds(strip.tries.filter((t) => !filter.out?.includes(t.id)));
    const views = await readTryViews(admin, viewIds, account);
    lap("states");
    return { sessions, stripKey: stripKeyOf("studio", filter), strip, viewIds, views };
  } catch (e) {
    // the page reads the strip and the states itself (the slow path): said in the logs, so a read that fails on every
    // open is seen
    console.error(`studio open read: ${e instanceof Error ? e.message : String(e)}`);
    return { sessions };
  }
}

// ── OP9 (i), 2026-12-12: the open in ONE database call ──────────────────────────────────────────────────────────────
// public.studio_open(p_account, p_scope, p_kept) (supabase/2026-12-12-op9-studio-open.sql) answers the rows of the three
// reads above: the sessions, the strip page of the session it takes as the open one (the kept id when listed, else the
// newest), and the states' runs and generations rows for every strip id. The shaping stays here, in the same pure
// functions the reads use (sessionsOfRows, stripPageOfRows, plainTryIds, tryViewsOfRows), and the open session is chosen
// here by its own rules: the rows are used only when the function's open session has the filter ours has (else the strip
// and the states are read as before). Missing (PGRST202 / 42883) or no answer in OPEN_FN_MS → the reads, and the
// function is asked again only after OPEN_FN_RETRY_MS (a slow database costs the deadline once a minute per instance);
// any other error or another shape → the reads. Each kind logged once per process. (The audit's rule from #365.)

export const OPEN_FN = "studio_open";
export const OPEN_FN_RETRY_MS = 60_000;
/** the one call's own deadline (it answers in tens of ms) */
export const OPEN_FN_MS = 1_500;

/** the function's open session: its id and the two values its strip was read with */
export type OpenGuess = { id: string; earlier: boolean; cleared: number | null };
export type StudioOpenRows = { sessions: SessionRow[]; open: OpenGuess | null; strip: StripRow[]; runs: TryRunRow[]; gens: TryRow[] };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
/** the answer has the shape the shaping expects. Pure. */
export function isStudioOpenRows(v: unknown): v is StudioOpenRows {
  return isObj(v) && (v.open === null || (isObj(v.open) && typeof v.open.id === "string")) && ["sessions", "strip", "runs", "gens"].every((k) => Array.isArray(v[k]));
}

/** the function read the strip with OUR filter: the same session, the same earlier and cleared, nothing folded in (the
 *  function does not fold: US1's merged ids → the reads). `out` is applied after the read either way. Pure. */
export const sameOpen = (g: OpenGuess | null, f: SessionFilter): boolean =>
  !!g && g.id === f.id && g.earlier === f.earlier && (g.cleared ?? undefined) === f.cleared && !f.mergedIds?.length;

/** the strip and the states from the rows (the same as stripAndStates reads them for this filter). Pure. */
export function openRestOfRows(rows: StudioOpenRows, filter: SessionFilter): Omit<StudioOpen, "sessions"> {
  const strip = stripPageOfRows(rows.strip);
  const viewIds = plainTryIds(strip.tries.filter((t) => !filter.out?.includes(t.id)));
  return { stripKey: stripKeyOf("studio", filter), strip, viewIds, views: tryViewsOfRows(rows.runs, rows.gens, viewIds) };
}

/** a "the function is not there" answer: PostgREST's PGRST202 or Postgres' 42883 */
export const openFnMissing = (e: { code?: unknown } | null | undefined): boolean => e?.code === "PGRST202" || e?.code === "42883";

const fnState = { missingUntil: 0, loggedMissing: false, loggedSlow: false, loggedError: false };
/** the golden's reset (a new process) */
export const resetOpenFn = () => Object.assign(fnState, { missingUntil: 0, loggedMissing: false, loggedSlow: false, loggedError: false });
/** the function is asked now (not held back after a missing answer or a timeout) */
export const openFnReady = (now: () => number = Date.now): boolean => now() >= fnState.missingUntil;

const FN_TIMEOUT = Symbol("timeout");
/** One call of studio_open → its rows; null = read as before (missing, an error, another shape, no answer in time). */
export async function readOpenOne(admin: SupabaseClient, account: string, studio: StudioScope, kept: string | null, ms = OPEN_FN_MS, now: () => number = Date.now): Promise<StudioOpenRows | null> {
  if (!openFnReady(now)) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const call = (async () => {
      const { data, error } = await admin.rpc(OPEN_FN, { p_account: account, p_scope: studio, p_kept: kept });
      if (error) throw Object.assign(new Error(error.message || String(error.code)), { code: error.code });
      if (!isStudioOpenRows(data)) throw new Error("an answer of another shape");
      return data;
    })();
    // a call that fails after the deadline is nobody's to handle (the race has moved on): caught here (as shell_seed's)
    void call.catch(() => {});
    const got = await Promise.race([call, new Promise<typeof FN_TIMEOUT>((r) => (timer = setTimeout(() => r(FN_TIMEOUT), ms)))]);
    if (got === FN_TIMEOUT) {
      fnState.missingUntil = now() + OPEN_FN_RETRY_MS;
      if (!fnState.loggedSlow) console.error(`studio open read: ${OPEN_FN} gave no answer in ${ms} ms; read as before (asked again after ${OPEN_FN_RETRY_MS / 1000} s; logged once)`);
      fnState.loggedSlow = true;
      return null;
    }
    return got;
  } catch (e) {
    if (openFnMissing(e as { code?: unknown })) {
      fnState.missingUntil = now() + OPEN_FN_RETRY_MS;
      if (!fnState.loggedMissing) console.error(`studio open read: ${OPEN_FN} is not in the database yet; read as before (asked again every ${OPEN_FN_RETRY_MS / 1000} s; logged once)`);
      fnState.loggedMissing = true;
    } else {
      if (!fnState.loggedError) console.error(`studio open read: ${OPEN_FN} failed (read as before; logged once):`, e instanceof Error ? e.message : e);
      fnState.loggedError = true;
    }
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

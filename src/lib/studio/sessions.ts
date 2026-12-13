// Studio sessions, server side (SS1; the shape and the rules: lib/studio/session.ts). Kept in workflow_presets (no
// migration, as the prompt templates) as rows with workflow_slug "studio:session", name = the session's name, values
// { studio: "image" | "video", earlier?: true }; the account (team mode: the data owner) owns them. A Studio with no
// session yet gets its first one (`earlier`: it holds the tries from before sessions) on its first list. Deleting a
// session deletes that row only — no run, no picture. SERVER ONLY (the route hands in the admin client).
//   listSessions(admin, account, studio)            → the Studio's sessions, oldest first (made: its first one)
//   createSession(admin, account, by, studio, name?, id?, byName?) → the new session (name left out = the lowest free
//       "Session N" — SN1: "<byName> session N" among the person's own; id = the page's own, so its tab shows at once and
//       the save goes on behind it; SM1: `by` = the person who made it, kept as values.by)
//   renameSession(admin, account, id, name)         → the session renamed, else null
//   clearSession(admin, account, id)               → the session with every try made so far out of it (values.cleared = now), else null
//   deleteSession(admin, account, who, id)          → whether one went (the page keeps one: the last has no ×); SM1: a
//       manager's on a session they did not make → SessionRefusal 403 (mayDeleteSession)
//   removeFromSession(admin, account, id, keys, mergedIds?) → SR2: the session with those tries out of it (values.out
//       += keys, deduped, capped; the merged earlier rows too), else null — no run, no picture
//   runningInSession(admin, account, id, mergedIds?) → BS1: how many tries in it are still queued or running, else null
//       (no such session); deleteSession refuses (409) while there is one, whoever asks
//   adoptTry(admin, account, id, runId)             → BS1: a try whose session is gone joins this one (its run's
//       params.studio.session moved here), else null (no such session); a try a session still holds, or one still
//       queued / running (the worker writes its params) → SessionRefusal 409

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { StudioKind } from "@/lib/studio/play";
import type { TeamRole } from "@/lib/team";
import { SESSION_BUSY_STATES, SESSION_LIMITS, SESSION_WORDS, busyCount, cleanSessionName, cleanTryKeys, holderOf, isSessionId, mayDeleteSession, nextSessionName, readOut, sessionOfStamp, withOut, type StudioScope, type StudioSession } from "@/lib/studio/session";

export const SESSION_SLUG = "studio:session";
const COLUMNS = "id, name, values, created_at";

export class SessionRefusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

export type SessionRow = { id: string; name: string; values: { studio?: unknown; earlier?: unknown; cleared?: unknown; out?: unknown; by?: unknown } | null; created_at: string };
type Row = SessionRow;
const view = (r: Row): StudioSession => {
  const out = readOut(r.values?.out);
  const by = r.values?.by;
  return {
    id: r.id,
    name: r.name,
    studio: r.values?.studio === "video" ? "video" : "image",
    earlier: r.values?.earlier === true,
    at: Date.parse(r.created_at) || 0,
    ...(typeof r.values?.cleared === "number" ? { cleared: r.values.cleared } : {}),
    ...(out ? { out } : {}),
    ...(isSessionId(by) ? { by: by.toLowerCase() } : {}),
  };
};
const dbError = (what: string, e: { message: string } | null) => new Error(`${what}: ${e?.message ?? "no answer"}`);
export const readStudioKind = (v: unknown): StudioKind | null => (v === "image" || v === "video" ? v : null);
export const readStudioScope = (v: unknown): StudioScope | null => (v === "image" || v === "video" || v === "all" ? v : null);

/** US1: fold duplicate untouched earlier "Session 1" rows (one from old Image Studio, one from old Video Studio) into
 *  the oldest earlier session so unified Studio shows one "Session 1" holding both studios' earlier tries. Pure. */
export function mergeUnifiedSessions(rows: readonly StudioSession[]): StudioSession[] {
  const earlierRows = rows.filter((r) => r.earlier);
  if (earlierRows.length < 2) return [...rows];
  // Primary: the first earlier row (prefer a renamed one if any, else the oldest)
  const primary = earlierRows.find((r) => r.name !== SESSION_WORDS.first) ?? earlierRows[0];
  const extras = earlierRows.filter((r) => r.id !== primary.id && r.name === SESSION_WORDS.first);
  if (!extras.length) return [...rows];
  const extraIds = new Set(extras.map((r) => r.id));
  const group = [primary, ...extras];
  const cleared = group.every((r) => typeof r.cleared === "number") ? Math.min(...group.map((r) => r.cleared!)) : undefined;
  // SR2: a try taken out of any folded row is out of the one shown
  const out = group.reduce<string[] | undefined>((acc, r) => (r.out?.length ? withOut(acc, r.out) : acc), undefined);
  return rows
    .filter((r) => !extraIds.has(r.id))
    .map((r) =>
      r.id === primary.id
        ? {
            id: r.id,
            name: r.name,
            studio: r.studio,
            earlier: r.earlier,
            at: r.at,
            ...(cleared !== undefined ? { cleared } : {}),
            mergedIds: extras.map((e) => e.id),
            ...(out ? { out } : {}),
          }
        : r,
    );
}

const rowsOf = async (admin: SupabaseClient, account: string, studio: StudioScope): Promise<StudioSession[]> => {
  let q = admin
    .from("workflow_presets")
    .select(COLUMNS)
    .eq("user_id", account)
    .eq("workflow_slug", SESSION_SLUG);
  if (studio !== "all") q = q.eq("values->>studio", studio);
  const { data, error } = await q
    .order("created_at", { ascending: true })
    .limit(studio === "all" ? SESSION_LIMITS.count * 2 : SESSION_LIMITS.count);
  if (error) throw dbError("studio sessions list", error);
  return ((data ?? []) as Row[]).map(view);
};

async function insert(admin: SupabaseClient, account: string, studio: StudioKind, name: string, earlier: boolean, id: string = randomUUID(), by: string | null = null): Promise<StudioSession> {
  const at = new Date().toISOString();
  const values = { studio, ...(earlier ? { earlier: true } : {}), ...(by && isSessionId(by) ? { by: by.toLowerCase() } : {}) };
  const { data, error } = await admin
    .from("workflow_presets")
    .insert({ id: id.toLowerCase(), user_id: account, workflow_id: null, workflow_slug: SESSION_SLUG, character_id: null, name, values, created_at: at, updated_at: at })
    .select(COLUMNS)
    .single();
  if (error || !data) throw dbError("studio session insert", error);
  return view(data as Row);
}

/** the sessions read's rows (oldest first) → the Studio's list, as listSessions gives it when there is one (OP9 (i): the
 *  open's one call reads the same rows). Pure. */
export const sessionsOfRows = (rows: readonly SessionRow[], studio: StudioScope): StudioSession[] => {
  const list = rows.map(view);
  return studio === "all" ? mergeUnifiedSessions(list) : list;
};

export async function listSessions(admin: SupabaseClient, account: string, studio: StudioScope): Promise<StudioSession[]> {
  const list = await rowsOf(admin, account, studio);
  if (list.length) return studio === "all" ? mergeUnifiedSessions(list) : list;
  // the Studio's first session: the tries from before sessions are its own. Two first visits at once (two tabs) may
  // both make one — the older keeps them, the other is an empty session that can be deleted. SM1: it holds everyone's
  // earlier tries, so no maker is kept (nobody's: owners delete it).
  return [await insert(admin, account, studio === "video" ? "video" : "image", SESSION_WORDS.first, true)];
}

export async function createSession(admin: SupabaseClient, account: string, by: string, studio: StudioScope, name?: unknown, id?: unknown, byName?: string | null): Promise<StudioSession> {
  const raw = await rowsOf(admin, account, studio);
  const list = studio === "all" ? mergeUnifiedSessions(raw) : raw;
  if (list.length >= SESSION_LIMITS.count) throw new SessionRefusal(`Up to ${SESSION_LIMITS.count} sessions — delete one first.`);
  if (id !== undefined && !isSessionId(id)) throw new SessionRefusal("id is a UUID.");
  return insert(admin, account, studio === "video" ? "video" : "image", cleanSessionName(name) ?? nextSessionName(list, byName), false, id, by);
}

export async function renameSession(admin: SupabaseClient, account: string, id: unknown, name: unknown): Promise<StudioSession | null> {
  if (!isSessionId(id)) return null;
  const clean = cleanSessionName(name);
  if (!clean) throw new SessionRefusal("Give the session a name.");
  const { data, error } = await admin
    .from("workflow_presets")
    .update({ name: clean, updated_at: new Date().toISOString() })
    .eq("id", id.toLowerCase())
    .eq("user_id", account)
    .eq("workflow_slug", SESSION_SLUG)
    .select(COLUMNS);
  if (error) throw dbError("studio session rename", error);
  const rows = (data ?? []) as Row[];
  return rows.length === 1 ? view(rows[0]) : null;
}

/** CL1: Clear — every try made so far leaves the session, whatever its state (failed, cancelled, running, done); the runs
 *  and pictures stay in History / All generations. Kept as a time on the session, so a reload shows it cleared too. */
export async function clearSession(admin: SupabaseClient, account: string, id: unknown, mergedIds?: unknown): Promise<StudioSession | null> {
  if (!isSessionId(id)) return null;
  const now = Date.now();
  const stamp = new Date(now).toISOString();
  const extras = Array.isArray(mergedIds) ? mergedIds.filter(isSessionId).map((x) => x.toLowerCase()) : [];
  const where = { id: id.toLowerCase(), user_id: account, workflow_slug: SESSION_SLUG };
  const { data: found, error: readError } = await admin.from("workflow_presets").select(COLUMNS).match(where).maybeSingle();
  if (readError) throw dbError("studio session clear", readError);
  if (!found) return null;
  const row = found as Row;
  const { data, error } = await admin
    .from("workflow_presets")
    .update({ values: { ...(row.values ?? {}), cleared: now }, updated_at: stamp })
    .match(where)
    .select(COLUMNS);
  if (error) throw dbError("studio session clear", error);
  for (const extraId of extras) {
    const ew = { id: extraId, user_id: account, workflow_slug: SESSION_SLUG };
    const { data: ef } = await admin.from("workflow_presets").select(COLUMNS).match(ew).maybeSingle();
    if (!ef) continue;
    await admin.from("workflow_presets").update({ values: { ...((ef as Row).values ?? {}), cleared: now }, updated_at: stamp }).match(ew);
  }
  const rows = (data ?? []) as Row[];
  if (rows.length !== 1) return null;
  const out = view(rows[0]);
  return extras.length ? { ...out, mergedIds: extras } : out;
}

/** SR2: Remove from session — the picked tries (their tile keys) leave the session; kept in values.out so a reload shows
 *  it too. The runs and pictures stay in History / All generations. `keys` refused (not strings of the key shape, none,
 *  too many) → SessionRefusal. The US1 merged earlier rows get the same keys (should one stop being folded). */
export async function removeFromSession(admin: SupabaseClient, account: string, id: unknown, keys: unknown, mergedIds?: unknown): Promise<StudioSession | null> {
  const clean = cleanTryKeys(keys);
  if (!clean) throw new SessionRefusal(`Send remove: 1 to ${SESSION_LIMITS.removeAtOnce} try ids.`);
  if (!isSessionId(id)) return null;
  const stamp = new Date().toISOString();
  const extras = Array.isArray(mergedIds) ? mergedIds.filter(isSessionId).map((x) => x.toLowerCase()) : [];
  const where = { id: id.toLowerCase(), user_id: account, workflow_slug: SESSION_SLUG };
  const { data: found, error: readError } = await admin.from("workflow_presets").select(COLUMNS).match(where).maybeSingle();
  if (readError) throw dbError("studio session remove", readError);
  if (!found) return null;
  const row = found as Row;
  const { data, error } = await admin
    .from("workflow_presets")
    .update({ values: { ...(row.values ?? {}), out: withOut(readOut(row.values?.out), clean) }, updated_at: stamp })
    .match(where)
    .select(COLUMNS);
  if (error) throw dbError("studio session remove", error);
  for (const extraId of extras) {
    const ew = { id: extraId, user_id: account, workflow_slug: SESSION_SLUG };
    const { data: ef } = await admin.from("workflow_presets").select(COLUMNS).match(ew).maybeSingle();
    if (!ef) continue;
    const ev = (ef as Row).values ?? {};
    await admin.from("workflow_presets").update({ values: { ...ev, out: withOut(readOut(ev.out), clean) }, updated_at: stamp }).match(ew);
  }
  const rows = (data ?? []) as Row[];
  if (rows.length !== 1) return null;
  const done = view(rows[0]);
  return extras.length ? { ...done, mergedIds: extras } : done;
}

/** the session rows of these ids (the account's), as views */
async function rowsOfIds(admin: SupabaseClient, account: string, ids: readonly string[], what: string): Promise<StudioSession[]> {
  const { data, error } = await admin.from("workflow_presets").select(COLUMNS).in("id", ids).eq("user_id", account).eq("workflow_slug", SESSION_SLUG);
  if (error) throw dbError(what, error);
  return ((data ?? []) as Row[]).map(view);
}
const idsOf = (id: string, mergedIds?: unknown): string[] => [id.toLowerCase(), ...(Array.isArray(mergedIds) ? mergedIds.filter(isSessionId).map((x) => x.toLowerCase()) : [])];

/** BS1: how many tries the sessions (the rows of one session as the page shows it: US1's folded rows too) hold that are
 *  still queued or running. One narrow read of the account's live Studio runs stamped with them (+ the unstamped ones for
 *  a first session; workflow_runs_user_open_idx), then the strip's rule (busyCount: Clear, Remove from session). */
async function runningIn(admin: SupabaseClient, account: string, rows: readonly StudioSession[]): Promise<number> {
  if (!rows.length) return 0;
  const stamped = `params->studio->>session.in.(${rows.map((r) => r.id).join(",")})`;
  const { data, error } = await admin
    .from("workflow_runs")
    .select("id, created_at, session:params->studio->>session, page:params->studio->>page")
    .eq("user_id", account)
    .in("status", [...SESSION_BUSY_STATES])
    .is("parent_run_id", null)
    .eq("params->>source", "studio")
    .or(rows.some((r) => r.earlier) ? `${stamped},and(params->studio->>session.is.null,params->studio.not.is.null)` : stamped)
    .limit(500);
  if (error) throw dbError("studio session running", error);
  const runs = ((data ?? []) as { id: string; created_at: string; session: string | null; page: string | null }[]).map((r) => ({
    id: r.id.toLowerCase(),
    at: Date.parse(r.created_at) || 0,
    session: isSessionId(r.session) ? r.session.toLowerCase() : null,
    page: typeof r.page === "string" ? r.page : null,
  }));
  return busyCount(runs, mergeUnifiedSessions(rows));
}

/** BS1: the ⋯ menu's question before Delete — how many tries in the session are still queued or running; null = no
 *  such session. */
export async function runningInSession(admin: SupabaseClient, account: string, id: unknown, mergedIds?: unknown): Promise<number | null> {
  if (!isSessionId(id)) return null;
  const ids = idsOf(id, mergedIds);
  const rows = await rowsOfIds(admin, account, ids, "studio session running");
  if (!rows.some((r) => r.id === ids[0])) return null;
  return runningIn(admin, account, rows);
}

/** the grouping only: its tries stay (History, All generations); no Trash, there is nothing in it to restore. SM1: an
 *  owner deletes any; a manager only sessions they made — every row it would take (the US1 folded ones too, which have no
 *  maker), else nothing goes and it is refused (403). BS1: while a try in it is still queued or running, nobody deletes
 *  it (409, the words say how many). */
export async function deleteSession(admin: SupabaseClient, account: string, who: { id: string; role: TeamRole }, id: unknown, mergedIds?: unknown): Promise<boolean> {
  if (!isSessionId(id)) return false;
  const ids = idsOf(id, mergedIds);
  const rows = await rowsOfIds(admin, account, ids, "studio session delete");
  if (!rows.some((r) => r.id === ids[0])) return false;
  if (who.role !== "owner" && !rows.every((r) => mayDeleteSession(r, who))) throw new SessionRefusal(`${SESSION_WORDS.notYours}.`, 403);
  const running = await runningIn(admin, account, rows);
  if (running) throw new SessionRefusal(SESSION_WORDS.busy(running), 409);
  const { data, error } = await admin.from("workflow_presets").delete().in("id", ids).eq("user_id", account).eq("workflow_slug", SESSION_SLUG).select("id");
  if (error) throw dbError("studio session delete", error);
  return Array.isArray(data) && data.length >= 1;
}

/** BS1: a try whose session is gone (no session holds its stamp — holderOf) joins this session for good: its run's
 *  params.studio.session is moved here, guarded on the state and the stamp it was read with. Organisation only: nothing
 *  else of the run changes. A try a session still holds, or one still queued / running (the worker writes its params
 *  meanwhile; BS1 keeps its session from going, so only one from before BS1 can be) → 409; not the account's Studio try
 *  → 404; no such session → null. */
export async function adoptTry(admin: SupabaseClient, account: string, id: unknown, runId: unknown): Promise<StudioSession | null> {
  if (!isSessionId(id)) return null;
  if (!isSessionId(runId)) throw new SessionRefusal("adopt is a try's run id.");
  const list = mergeUnifiedSessions(await rowsOf(admin, account, "all"));
  const to = list.find((s) => s.id === id.toLowerCase());
  if (!to) return null;
  const { data: found, error: readError } = await admin
    .from("workflow_runs")
    .select("id, status, params")
    .eq("id", runId.toLowerCase())
    .eq("user_id", account)
    .eq("params->>source", "studio")
    .is("parent_run_id", null)
    .maybeSingle();
  if (readError) throw dbError("studio session adopt", readError);
  const run = found as { id: string; status: string; params: Record<string, unknown> | null } | null;
  const studio = run?.params?.studio;
  if (!run || !studio || typeof studio !== "object" || Array.isArray(studio)) throw new SessionRefusal("No such Studio try.", 404);
  const stamp = sessionOfStamp(studio);
  if (holderOf(stamp, list)) throw new SessionRefusal("That try is in a session already.", 409);
  if ((SESSION_BUSY_STATES as readonly string[]).includes(run.status)) throw new SessionRefusal("That try is still running.", 409);
  let q = admin
    .from("workflow_runs")
    .update({ params: { ...run.params, studio: { ...(studio as Record<string, unknown>), session: to.id } } })
    .eq("id", run.id)
    .eq("user_id", account)
    .eq("status", run.status);
  const raw = (studio as { session?: unknown }).session;
  q = typeof raw === "string" ? q.eq("params->studio->>session", raw) : q.is("params->studio->>session", null);
  const { data, error } = await q.select("id");
  if (error) throw dbError("studio session adopt", error);
  if (!Array.isArray(data) || !data.length) throw new SessionRefusal("That try changed meanwhile.", 409);
  return to;
}

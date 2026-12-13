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

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { StudioKind } from "@/lib/studio/play";
import type { TeamRole } from "@/lib/team";
import { SESSION_LIMITS, SESSION_WORDS, cleanSessionName, cleanTryKeys, isSessionId, mayDeleteSession, nextSessionName, readOut, withOut, type StudioScope, type StudioSession } from "@/lib/studio/session";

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

/** the grouping only: its tries stay (History, All generations); no Trash, there is nothing in it to restore. SM1: an
 *  owner deletes any; a manager only sessions they made — every row it would take (the US1 folded ones too, which have no
 *  maker), else nothing goes and it is refused (403). */
export async function deleteSession(admin: SupabaseClient, account: string, who: { id: string; role: TeamRole }, id: unknown, mergedIds?: unknown): Promise<boolean> {
  if (!isSessionId(id)) return false;
  const ids = [id.toLowerCase(), ...(Array.isArray(mergedIds) ? mergedIds.filter(isSessionId).map((x) => x.toLowerCase()) : [])];
  if (who.role !== "owner") {
    const { data: found, error: readError } = await admin.from("workflow_presets").select(COLUMNS).in("id", ids).eq("user_id", account).eq("workflow_slug", SESSION_SLUG);
    if (readError) throw dbError("studio session delete", readError);
    const rows = ((found ?? []) as Row[]).map(view);
    if (!rows.some((r) => r.id === ids[0])) return false;
    if (!rows.every((r) => mayDeleteSession(r, who))) throw new SessionRefusal(`${SESSION_WORDS.notYours}.`, 403);
  }
  const { data, error } = await admin.from("workflow_presets").delete().in("id", ids).eq("user_id", account).eq("workflow_slug", SESSION_SLUG).select("id");
  if (error) throw dbError("studio session delete", error);
  return Array.isArray(data) && data.length >= 1;
}

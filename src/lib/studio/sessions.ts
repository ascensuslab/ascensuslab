// Studio sessions, server side (SS1; the shape and the rules: lib/studio/session.ts). Kept in workflow_presets (no
// migration, as the prompt templates) as rows with workflow_slug "studio:session", name = the session's name, values
// { studio: "image" | "video", earlier?: true }; the account (team mode: the data owner) owns them. A Studio with no
// session yet gets its first one (`earlier`: it holds the tries from before sessions) on its first list. Deleting a
// session deletes that row only — no run, no picture. SERVER ONLY (the route hands in the admin client).
//   listSessions(admin, account, studio)            → the Studio's sessions, oldest first (made: its first one)
//   createSession(admin, account, studio, name?, id?) → the new session (name left out = the lowest free "Session N";
//       id = the page's own, so its tab shows at once and the save goes on behind it)
//   renameSession(admin, account, id, name)         → the session renamed, else null
//   clearSession(admin, account, id)               → the session with every try made so far out of it (values.cleared = now), else null
//   deleteSession(admin, account, id)               → whether one went (the page keeps one: the last has no ×)

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { StudioKind } from "@/lib/studio/play";
import { SESSION_LIMITS, SESSION_WORDS, cleanSessionName, isSessionId, nextSessionName, type StudioSession } from "@/lib/studio/session";

export const SESSION_SLUG = "studio:session";
const COLUMNS = "id, name, values, created_at";

export class SessionRefusal extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

type Row = { id: string; name: string; values: { studio?: unknown; earlier?: unknown; cleared?: unknown } | null; created_at: string };
const view = (r: Row): StudioSession => ({
  id: r.id,
  name: r.name,
  studio: r.values?.studio === "video" ? "video" : "image",
  earlier: r.values?.earlier === true,
  at: Date.parse(r.created_at) || 0,
  ...(typeof r.values?.cleared === "number" ? { cleared: r.values.cleared } : {}),
});
const dbError = (what: string, e: { message: string } | null) => new Error(`${what}: ${e?.message ?? "no answer"}`);
export const readStudioKind = (v: unknown): StudioKind | null => (v === "image" || v === "video" ? v : null);

const rowsOf = async (admin: SupabaseClient, account: string, studio: StudioKind): Promise<StudioSession[]> => {
  const { data, error } = await admin
    .from("workflow_presets")
    .select(COLUMNS)
    .eq("user_id", account)
    .eq("workflow_slug", SESSION_SLUG)
    .eq("values->>studio", studio)
    .order("created_at", { ascending: true })
    .limit(SESSION_LIMITS.count);
  if (error) throw dbError("studio sessions list", error);
  return ((data ?? []) as Row[]).map(view);
};

async function insert(admin: SupabaseClient, account: string, studio: StudioKind, name: string, earlier: boolean, id: string = randomUUID()): Promise<StudioSession> {
  const at = new Date().toISOString();
  const { data, error } = await admin
    .from("workflow_presets")
    .insert({ id: id.toLowerCase(), user_id: account, workflow_id: null, workflow_slug: SESSION_SLUG, character_id: null, name, values: { studio, ...(earlier ? { earlier: true } : {}) }, created_at: at, updated_at: at })
    .select(COLUMNS)
    .single();
  if (error || !data) throw dbError("studio session insert", error);
  return view(data as Row);
}

export async function listSessions(admin: SupabaseClient, account: string, studio: StudioKind): Promise<StudioSession[]> {
  const list = await rowsOf(admin, account, studio);
  if (list.length) return list;
  // the Studio's first session: the tries from before sessions are its own. Two first visits at once (two tabs) may
  // both make one — the older keeps them, the other is an empty session that can be deleted.
  return [await insert(admin, account, studio, SESSION_WORDS.first, true)];
}

export async function createSession(admin: SupabaseClient, account: string, studio: StudioKind, name?: unknown, id?: unknown): Promise<StudioSession> {
  const list = await rowsOf(admin, account, studio);
  if (list.length >= SESSION_LIMITS.count) throw new SessionRefusal(`Up to ${SESSION_LIMITS.count} sessions — delete one first.`);
  if (id !== undefined && !isSessionId(id)) throw new SessionRefusal("id is a UUID.");
  return insert(admin, account, studio, cleanSessionName(name) ?? nextSessionName(list), false, id);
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
export async function clearSession(admin: SupabaseClient, account: string, id: unknown): Promise<StudioSession | null> {
  if (!isSessionId(id)) return null;
  const where = { id: id.toLowerCase(), user_id: account, workflow_slug: SESSION_SLUG };
  const { data: found, error: readError } = await admin.from("workflow_presets").select(COLUMNS).match(where).maybeSingle();
  if (readError) throw dbError("studio session clear", readError);
  if (!found) return null;
  const row = found as Row;
  const { data, error } = await admin
    .from("workflow_presets")
    .update({ values: { ...(row.values ?? {}), cleared: Date.now() }, updated_at: new Date().toISOString() })
    .match(where)
    .select(COLUMNS);
  if (error) throw dbError("studio session clear", error);
  const rows = (data ?? []) as Row[];
  return rows.length === 1 ? view(rows[0]) : null;
}

/** the grouping only: its tries stay (History, All generations); no Trash, there is nothing in it to restore */
export async function deleteSession(admin: SupabaseClient, account: string, id: unknown): Promise<boolean> {
  if (!isSessionId(id)) return false;
  const { data, error } = await admin.from("workflow_presets").delete().eq("id", id.toLowerCase()).eq("user_id", account).eq("workflow_slug", SESSION_SLUG).select("id");
  if (error) throw dbError("studio session delete", error);
  return Array.isArray(data) && data.length === 1;
}

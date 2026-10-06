// The "sent" mark and the job note — the server cores (2026-10-06, opus5-changes/2026-10-07-models/g-sent-notes; the
// shapes are src/lib/jobNotes.ts). One core per write, shared by the session routes (POST /api/history/sent,
// POST /api/history/note) and the MCP tools (mark_sent, set_job_note — src/lib/mcp/tools/notes.ts), on the
// service-role client, every read and write scoped to the user (the WHERE is the whole guard).
// No migration: both live in generations.params. supabase-js has no jsonb merge, so each write is read-then-write of
// the row's params with ONLY the one key changed (withSent / withNote copy the rest as read), and conditional on the
// status read:
//   markSent  — a DONE row only (status completed; a running or failed one is skipped, never written); the mark is
//               kept when it is already there (the first "sent" stands), removed on unmark
//   setNote   — a done or failed row; a row still in flight is refused (409): its settle rewrites params from the
//               copy it read, so a note written meanwhile could be lost — set it when the job ends, or at creation
import type { SupabaseClient } from "@supabase/supabase-js";
import { cleanNote, readSent, sentMark, withNote, withSent, type NoteBy, type SentBy, type SentMark } from "@/lib/jobNotes";

type Obj = Record<string, unknown>;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** the most ids one call marks */
export const SENT_MAX_IDS = 50;
const SETTLED = ["completed", "failed"];

/** generations.status → the words the answers use */
export const STATUS_WORD: Record<string, string> = { pending: "queued", processing: "running", completed: "done", failed: "failed" };

/** The ids of a body: 1–50 UUIDs (lower case, each once), else null. */
export function readIds(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > SENT_MAX_IDS) return null;
  if (!v.every((x) => typeof x === "string" && UUID_RE.test(x))) return null;
  return [...new Set((v as string[]).map((x) => x.toLowerCase()))];
}
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

/** The user's name as the shell shows it (useCredits: profiles.username, else the email) — here the email's local
 *  part, so "daniel.bartolic@…" reads "daniel.bartolic". "" when neither is known. */
export async function userDisplayName(admin: SupabaseClient, user: { id: string; email?: string | null }): Promise<string> {
  try {
    const { data } = await admin.from("profiles").select("username").eq("id", user.id).maybeSingle();
    const u = (data as { username?: unknown } | null)?.username;
    if (typeof u === "string" && u.trim()) return u.trim();
  } catch {
    // the email below
  }
  return (user.email ?? "").split("@")[0].trim();
}

type Row = { id: string; status: string; params: Obj | null };

async function readRows(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<Row[]> {
  const { data, error } = await admin.from("generations").select("id, status, params").eq("user_id", userId).in("id", [...ids]);
  if (error) throw new Error(`generations read: ${error.message}`);
  return (data ?? []) as unknown as Row[];
}

export type MarkSentResult = {
  /** the rows written (marked, or unmarked) */
  updated: string[];
  /** already as asked (sent already / not sent) — nothing written */
  unchanged: string[];
  /** not written: a row not done (only done rows can be sent), or one that changed under the write */
  skipped: { id: string; status: string }[];
  /** ids that are not rows of this user (nothing is written for them) */
  missing: string[];
  /** the mark written (null on unmark) */
  mark: SentMark | null;
};

/**
 * Mark (sent = true) or unmark the user's rows. `strict` (the MCP): any id that is not the user's refuses the whole
 * call BEFORE anything is written (`missing` filled, nothing else). Without it (the route) those ids are only listed.
 */
export async function markSent(
  admin: SupabaseClient,
  userId: string,
  input: { ids: readonly string[]; sent: boolean; by: SentBy; name: string; strict?: boolean; now?: () => Date },
): Promise<MarkSentResult> {
  const ids = [...new Set(input.ids.map((x) => x.toLowerCase()))];
  const rows = await readRows(admin, userId, ids);
  const byId = new Map(rows.map((r) => [r.id.toLowerCase(), r]));
  const missing = ids.filter((id) => !byId.has(id));
  const mark = input.sent ? sentMark(input.by, input.name, (input.now?.() ?? new Date()).toISOString()) : null;
  const out: MarkSentResult = { updated: [], unchanged: [], skipped: [], missing, mark };
  if (input.strict && missing.length) return out;
  for (const id of ids) {
    const row = byId.get(id);
    if (!row) continue;
    const has = readSent(row.params) !== null;
    if (input.sent ? has : !has) {
      out.unchanged.push(row.id);
      continue;
    }
    if (input.sent && row.status !== "completed") {
      out.skipped.push({ id: row.id, status: STATUS_WORD[row.status] ?? row.status });
      continue;
    }
    // only the one key changes; the write holds only while the row is still done (a mark exists only on done rows)
    const { data, error } = await admin
      .from("generations")
      .update({ params: withSent(row.params, mark) })
      .eq("id", row.id)
      .eq("user_id", userId)
      .eq("status", "completed")
      .select("id");
    if (error) throw new Error(`generations write: ${error.message}`);
    if (Array.isArray(data) && data.length) out.updated.push(row.id);
    else out.skipped.push({ id: row.id, status: STATUS_WORD[row.status] ?? row.status });
  }
  return out;
}

export type SetNoteResult =
  | { ok: true; id: string; note: string | null; noteBy: NoteBy | null }
  | { ok: false; status: 404 | 409; error: string };

/** The words a note on a running job is refused with (the route's 409, the MCP's refusal). */
export const NOTE_IN_FLIGHT_WORDS =
  "This job is still running: when it finishes, its result is written over the job's details, and a note added now could be lost. Add it once the job is done or failed — or give the note when you start a job.";

/** Set (or clear, with "" / null) the note on one of the user's rows that is done or failed. */
export async function setJobNote(
  admin: SupabaseClient,
  userId: string,
  input: { id: string; note: string | null; by: SentBy; name: string; now?: () => Date },
): Promise<SetNoteResult> {
  const id = input.id.toLowerCase();
  const { data, error } = await admin.from("generations").select("id, status, params").eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw new Error(`generations read: ${error.message}`);
  const row = data as Row | null;
  if (!row) return { ok: false, status: 404, error: "No job with that id in your account." };
  if (!SETTLED.includes(row.status)) return { ok: false, status: 409, error: NOTE_IN_FLIGHT_WORDS };
  const note = cleanNote(input.note);
  const by: NoteBy = { by: input.by, name: input.name, at: (input.now?.() ?? new Date()).toISOString() };
  const params = withNote(row.params, note, by);
  const { data: wrote, error: werr } = await admin
    .from("generations")
    .update({ params })
    .eq("id", row.id)
    .eq("user_id", userId)
    .eq("status", row.status)
    .select("id");
  if (werr) throw new Error(`generations write: ${werr.message}`);
  if (!Array.isArray(wrote) || !wrote.length) return { ok: false, status: 409, error: NOTE_IN_FLIGHT_WORDS };
  return { ok: true, id: row.id, note, noteBy: note ? (params.noteBy as NoteBy) : null };
}

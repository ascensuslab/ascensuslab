// Trash — the store (docs/SAVED.md "Trash"). SERVER-ONLY. The routes (/api/saved/trash, /api/saved/trash/restore, the
// Saved tree's count on GET /api/saved/folders) go through these functions; the words and rules are trashModel.ts's.
// Nothing here deletes a row or touches a file (originals are sacred):
//   trashRows     the owner's rows → generations.trashed_at = now + a POINTER each in the owner's Trash folder
//                 (saved_folders.system = 'trash', made on first use — once per owner, the unique index); a row already in
//                 Trash is `already` (its pointer made sure of); an id that is not the owner's is `missing`
//   restoreRows   trashed_at back to null + the TRASH folder's pointers removed (a row may also sit in the owner's own
//                 folders — those pointers stay); a row not in Trash is `already`
//   listTrash     the owner's trashed rows (ROW_COLUMNS + trashed_at), newest trashed first, + the total
//   trashInfo     the Saved tree's Trash row: { count, ready } — ready false = phase-bk not applied (the row still shows)
//   feedRows      the MCP's list_feed: the Feed's rows (no failed / error / cancelled, nothing in Trash unless asked)
//   trashedIds    History's "in Trash" chip: the owner's trashed row ids
//   trashReadyServer  is phase-bk applied (one probe, kept per instance — true for good, false re-asked after a minute):
//                 the Feed's page hands it down, so a browser never asks for a column that is not there (no 400 in its
//                 console) and the verb answers the soft failure itself
// The database through `TrashDb` (`dbTrash(admin)`, the service role, every call scoped to the owner in code; a memory
// one in the goldens — scripts/saved-memdb.ts MemTrash). phase-bk not applied → TrashMissingError (the routes answer
// 503 { error, setup: true }; the Feed's verb says "The Trash migration is not applied yet").

import type { SupabaseClient } from "@supabase/supabase-js";
import { ROW_COLUMNS, type GenRow } from "@/lib/jobs";
import { FEED_HIDDEN_IN, TRASH_ERR, TRASH_LIST_MAX, isMissingColumn } from "@/lib/saved/trashModel";
import { missingColumn } from "@/lib/team";

/** phase-bk is not applied (no trashed_at / system / generation_id yet) */
export class TrashMissingError extends Error {
  constructor(message: string = TRASH_ERR.missing) {
    super(message);
    this.name = "TrashMissingError";
  }
}

export type TrashRow = GenRow & { trashed_at: string | null };
export type FeedQuery = {
  /** true = the trashed rows too (each with its trashed_at) */
  trash: boolean;
  mode?: string | null;
  characterId?: string | null;
  limit: number;
  /** the previous page's last created_at (exclusive) */
  cursor?: string | null;
};

/** what the store reaches the database through (the goldens pass a memory one) */
export interface TrashDb {
  /** the owner's rows among these ids (archived ones left out), with their trashed_at */
  rows(userId: string, ids: readonly string[]): Promise<{ id: string; trashed_at: string | null }[]>;
  /** the owner's Trash folder id; `create` makes it when there is none (once per owner) */
  folder(userId: string, create: boolean): Promise<string | null>;
  setTrashed(userId: string, ids: readonly string[], at: string | null): Promise<void>;
  /** one pointer per (folder, generation) — one already there is left as it is; `by` = the person moving them (TW1:
   *  saved_by on the Trash folder's pointer = who moved it to Trash — the Trash page's "Deleted by") */
  addPointers(userId: string, folderId: string, ids: readonly string[], by?: string | null): Promise<void>;
  /** the pointers to these generations in ONE folder (the Trash's — a row saved into the owner's own folders keeps
  *  those) */
  dropPointers(userId: string, folderId: string, ids: readonly string[]): Promise<void>;
  list(userId: string, limit: number): Promise<{ rows: TrashRow[]; total: number }>;
  count(userId: string): Promise<number>;
  /** list_feed's rows; `trashReady` false = the trashed_at filter could not be asked (phase-bk not applied — nothing is
   *  in Trash then) */
  feed(userId: string, q: FeedQuery): Promise<{ rows: TrashRow[]; trashReady: boolean }>;
  /** the owner's trashed row ids (≤ 2,000 — History's chip) */
  trashedIds(userId: string): Promise<string[]>;
}

// ── the moves ──
export type TrashAnswer = { trashed: number; already: number; missing: string[] };
export type RestoreAnswer = { restored: number; already: number; missing: string[] };

const nowIso = () => new Date().toISOString();

/** Move the owner's rows to Trash (see the header). */
export async function trashRows(db: TrashDb, userId: string, ids: readonly string[], at: string = nowIso(), by: string | null = null): Promise<TrashAnswer> {
  const want = [...new Set(ids.map((x) => x.toLowerCase()))];
  const own = await db.rows(userId, want);
  const mine = new Set(own.map((r) => r.id));
  const fresh = own.filter((r) => !r.trashed_at).map((r) => r.id);
  if (own.length) {
    const folder = await db.folder(userId, true);
    if (!folder) throw new Error("the Trash folder could not be made");
    // the pointers first (one already there stays): a row is never marked without its place in Trash
    await db.addPointers(userId, folder, own.map((r) => r.id), by);
    if (fresh.length) await db.setTrashed(userId, fresh, at);
  }
  return { trashed: fresh.length, already: own.length - fresh.length, missing: want.filter((id) => !mine.has(id)) };
}

/** Restore the owner's rows from Trash (see the header). */
export async function restoreRows(db: TrashDb, userId: string, ids: readonly string[]): Promise<RestoreAnswer> {
  const want = [...new Set(ids.map((x) => x.toLowerCase()))];
  const own = await db.rows(userId, want);
  const mine = new Set(own.map((r) => r.id));
  const back = own.filter((r) => !!r.trashed_at).map((r) => r.id);
  if (back.length) await db.setTrashed(userId, back, null);
  // the Trash folder's pointers of these rows go (a stale one too — the row is back in the Feed); a save of the row
  // in one of the owner's own folders stays (it shows there again)
  const folder = own.length ? await db.folder(userId, false) : null;
  if (folder) await db.dropPointers(userId, folder, own.map((r) => r.id));
  return { restored: back.length, already: own.length - back.length, missing: want.filter((id) => !mine.has(id)) };
}

export async function listTrash(db: TrashDb, userId: string, limit = TRASH_LIST_MAX): Promise<{ rows: TrashRow[]; total: number }> {
  return db.list(userId, Math.max(1, Math.min(TRASH_LIST_MAX, limit)));
}

/** the Saved tree's Trash row — never throws: phase-bk missing (or the count not read) → { count: 0, ready: false } (the
 *  row still shows; the Trash view reads for itself) */
export async function trashInfo(db: TrashDb, userId: string): Promise<{ count: number; ready: boolean }> {
  try {
    return { count: await db.count(userId), ready: true };
  } catch (e) {
    if (!(e instanceof TrashMissingError)) console.warn(`trash count not read: ${e instanceof Error ? e.message : String(e)}`);
    return { count: 0, ready: false };
  }
}

export async function feedRows(db: TrashDb, userId: string, q: FeedQuery): Promise<{ rows: TrashRow[]; trashReady: boolean }> {
  return db.feed(userId, q);
}

/** History's chip: { ids, ready } — never throws for a missing phase-bk (ready false, no ids) */
export async function trashedIds(db: TrashDb, userId: string): Promise<{ ids: string[]; ready: boolean }> {
  try {
    return { ids: await db.trashedIds(userId), ready: true };
  } catch (e) {
    if (e instanceof TrashMissingError) return { ids: [], ready: false };
    throw e;
  }
}

// ── is phase-bk applied (see the header) ──
let probed: { ready: boolean; at: number } | null = null;
const PROBE_AGAIN_MS = 60_000;
export async function trashReadyServer(admin: SupabaseClient): Promise<boolean> {
  if (probed && (probed.ready || Date.now() - probed.at < PROBE_AGAIN_MS)) return probed.ready;
  try {
    const { error } = await admin.from("generations").select("trashed_at").limit(0);
    // a missing column → not applied; any other trouble → not known: read as not applied, asked again soon
    probed = { ready: !error, at: Date.now() };
    if (error && !isMissingColumn(error)) console.warn(`trash probe: ${error.message}`);
  } catch (e) {
    probed = { ready: false, at: Date.now() };
    console.warn(`trash probe: ${e instanceof Error ? e.message : String(e)}`);
  }
  return probed.ready;
}

// ── the database (phase-bk, the service role; every call scoped to the owner) ──
type PgErr = { code?: string | null; message: string } | null;
const MISSING_TABLE = new Set(["42P01", "PGRST205"]);
function check(e: PgErr, what: string, words: string = TRASH_ERR.missing): void {
  if (!e) return;
  if (isMissingColumn(e) || MISSING_TABLE.has(e.code ?? "")) throw new TrashMissingError(words);
  throw new Error(`trash ${what}: ${e.message || e.code || "no answer from the database"}`);
}
const chunks = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const TRASH_COLS = `${ROW_COLUMNS}, trashed_at`;

export function dbTrash(admin: SupabaseClient): TrashDb {
  const trashFolder = async (userId: string): Promise<string | null> => {
    const { data, error } = await admin.from("saved_folders").select("id").eq("user_id", userId).eq("system", "trash").limit(1);
    check(error, "folder read");
    return ((data ?? []) as { id: string }[])[0]?.id ?? null;
  };
  return {
    async rows(userId, ids) {
      const out: { id: string; trashed_at: string | null }[] = [];
      for (const part of chunks(ids, 100)) {
        const { data, error } = await admin.from("generations").select("id, trashed_at").eq("user_id", userId).is("archived_at", null).in("id", part as string[]);
        check(error, "rows read");
        out.push(...((data ?? []) as { id: string; trashed_at: string | null }[]));
      }
      return out;
    },
    async folder(userId, create) {
      const id = await trashFolder(userId);
      if (id || !create) return id;
      // once per owner: a second writer's insert meets the unique (user_id, system) and is ignored — then read it
      const { error } = await admin
        .from("saved_folders")
        .upsert({ user_id: userId, parent_id: null, name: "Trash", system: "trash" }, { onConflict: "user_id,system", ignoreDuplicates: true });
      check(error, "folder write");
      return trashFolder(userId);
    },
    async setTrashed(userId, ids, at) {
      for (const part of chunks(ids, 100)) {
        const { error } = await admin.from("generations").update({ trashed_at: at }).eq("user_id", userId).in("id", part as string[]);
        check(error, "mark");
      }
    },
    async addPointers(userId, folderId, ids, by) {
      for (const part of chunks(ids, 200)) {
        const write = (stamp: boolean) =>
          admin
            .from("saved_items")
            .upsert(part.map((generation_id) => ({ user_id: userId, folder_id: folderId, generation_id, item_id: null, ...(stamp && by ? { saved_by: by } : {}) })), {
              onConflict: "user_id,folder_id,generation_id",
              ignoreDuplicates: true,
            });
        let { error } = await write(true);
        // saved_by missing (phase-by not applied): the pointers without it
        if (error && by && missingColumn(error, "saved_by")) ({ error } = await write(false));
        check(error, "pointer write");
      }
    },
    async dropPointers(userId, folderId, ids) {
      for (const part of chunks(ids, 100)) {
        const { error } = await admin.from("saved_items").delete().eq("user_id", userId).eq("folder_id", folderId).in("generation_id", part as string[]);
        check(error, "pointer delete");
      }
    },
    async list(userId, limit) {
      const { data, error, count } = await admin
        .from("generations")
        .select(TRASH_COLS, { count: "exact" })
        .eq("user_id", userId)
        .is("archived_at", null)
        .not("trashed_at", "is", null)
        .order("trashed_at", { ascending: false })
        .limit(limit);
      check(error, "list", TRASH_ERR.missingList);
      const rows = (data ?? []) as unknown as TrashRow[];
      return { rows, total: count ?? rows.length };
    },
    async trashedIds(userId) {
      const { data, error } = await admin.from("generations").select("id").eq("user_id", userId).not("trashed_at", "is", null).limit(2000);
      check(error, "ids", TRASH_ERR.missingList);
      return ((data ?? []) as { id: string }[]).map((r) => r.id);
    },
    async count(userId) {
      // a GET (not a HEAD): a refused read answers its code in the body (a HEAD's has none — the column check needs it)
      const { error, count } = await admin.from("generations").select("id", { count: "exact" }).eq("user_id", userId).is("archived_at", null).not("trashed_at", "is", null).limit(1);
      check(error, "count", TRASH_ERR.missingList);
      return count ?? 0;
    },
    async feed(userId, q) {
      const run = (withTrash: boolean) => {
        let r = admin
          .from("generations")
          .select(withTrash ? TRASH_COLS : ROW_COLUMNS)
          .eq("user_id", userId)
          .is("archived_at", null)
          .is("dismissed_at", null)
          .not("status", "in", FEED_HIDDEN_IN);
        if (withTrash && !q.trash) r = r.is("trashed_at", null);
        if (q.mode) r = r.eq("mode", q.mode);
        if (q.characterId) r = r.eq("character_id", q.characterId);
        if (q.cursor) r = r.lt("created_at", q.cursor);
        return r.order("created_at", { ascending: false }).limit(q.limit);
      };
      let res = await run(true);
      let trashReady = true;
      if (res.error && isMissingColumn(res.error)) {
        // phase-bk not applied: nothing is in Trash — the Feed as is (asked for the Trash: say so)
        if (q.trash) throw new TrashMissingError(TRASH_ERR.missingList);
        trashReady = false;
        res = await run(false);
      }
      if (res.error) throw new Error(`generations read: ${res.error.message}`);
      const rows = ((res.data ?? []) as unknown as TrashRow[]).map((r) => ({ ...r, trashed_at: r.trashed_at ?? null }));
      return { rows, trashReady };
    },
  };
}

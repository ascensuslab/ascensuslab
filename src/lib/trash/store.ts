// The Trash — the store (docs/TRASH.md). SERVER-ONLY. Every delete of a thing people make goes through `trashDelete`: the rows
// (and what the delete takes with them) are kept in trash_items until an OWNER deletes them for good (`purgeTrash`; the
// 30-day job is off since 2026-11-27). Files are never touched. The page's reads and restores are `listTrashPage` /
// `restoreTrash`; the Feed's own Trash (src/lib/saved/trash.ts — generations.trashed_at) is read and restored through its
// functions, so both live on one page.
// Until the migration is applied the rpc is missing: `trashDelete` answers null and the caller deletes as before.

import type { SupabaseClient } from "@supabase/supabase-js";
import { posterUrlOf } from "@/lib/poster";
import { TrashMissingError, dbTrash, listTrash, restoreRows } from "@/lib/saved/trash";
import { currentActor } from "@/lib/apiRoute";
import { TRASH_DELETE_ACTIONS, TRASH_EVENT_AFTER_MS, TRASH_EVENT_BEFORE_MS, authorOfRows, deleterFromEvents, feedEntryId, generationOfEntry, readTrashBy, rowsLeft, type TrashBy, type TrashEntry, type TrashEvent, type TrashKind } from "@/lib/trash/model";
import { noteTrash, receiptOpen } from "@/lib/trash/receipt";
import { dropOutfitIndex } from "@/lib/wardrobePairsCache";

/** RD1p (the audit): the kinds whose delete or restore changes the Library's outfit data (a Studio copy or a raw gone or
 *  back, a model gone or back) — the account's cached outfit index (wardrobePairsCache.ts) is dropped after it. An
 *  unlink's own row (library_links) never drops it: links never change the pairs (the unlinked list is read fresh). */
const OUTFIT_KINDS: ReadonlySet<TrashKind> = new Set<TrashKind>(["library_picture", "character"]);

/** the tables a kind deletes from (the rpc takes only these) */
export const TRASH_TABLE: Record<TrashKind, string> = {
  library_picture: "wardrobe_items",
  library_links: "wardrobe_character_items",
  character: "characters",
  character_picture: "character_assets",
  saved_folder: "saved_folders",
  saved_items: "saved_items",
  template: "workflow_presets",
};

type PgErr = { code?: string | null; message?: string | null } | null;
/** the migration is not applied: the function (PGRST202 / 42883) or the table (42P01 / PGRST205) is not there */
const notApplied = (e: PgErr): boolean => ["PGRST202", "42883", "42P01", "PGRST205"].includes(e?.code ?? "");

/** Delete `ids` (the account's rows of `kind`) into the Trash → the deleted rows as they were (none of them the account's
 *  → []), or null when the Trash is not set up yet (nothing deleted — the caller deletes as before). `label` / `thumb`
 *  name the row on the page (absent: the row's own name / picture). */
export async function trashDelete<T = Record<string, unknown>>(
  admin: SupabaseClient,
  userId: string,
  kind: TrashKind,
  ids: readonly string[],
  named: { label?: string | null; thumb?: string | null; by?: TrashBy | null } = {},
): Promise<T[] | null> {
  if (!ids.length) return [];
  const { data, error } = await admin.rpc("trash_delete", {
    p_user: userId,
    p_kind: kind,
    p_table: TRASH_TABLE[kind],
    p_ids: [...ids],
    p_label: named.label ?? null,
    p_thumb: named.thumb ?? null,
  });
  if (error) {
    if (notApplied(error)) return null;
    // the callers' own error mapping reads `code` (a refused delete keeps its Postgres code)
    throw Object.assign(new Error(`trash delete: ${error.message || error.code}`), { code: error.code });
  }
  const rows = (Array.isArray(data) ? data : []) as T[];
  if (rows.length && OUTFIT_KINDS.has(kind)) dropOutfitIndex(userId);
  if (rows.length) {
    // TW1: who deleted it, kept in the row's payload (`by` — trash_restore reads only payload.tables / .nulls)
    const by = named.by !== undefined ? named.by : await deleterNow();
    const receipt = receiptOpen();
    if (by || receipt) {
      const row = await trashRowOf(admin, userId, kind, rows[0], !!by);
      if (row && by) await stampBy(admin, userId, row, by).catch((e) => console.error(`trash: "Deleted by" not kept on ${row.id}: ${e instanceof Error ? e.message : String(e)}`));
      if (receipt) noteTrash(row?.id ?? null);
    }
  }
  return rows;
}

/** TW1: the person deleting — the session's (the app's routes; the MCP and the jobs have none → null, no name kept) */
async function deleterNow(): Promise<TrashBy | null> {
  const a = await currentActor();
  return a?.actorId ? readTrashBy({ id: a.actorId, name: a.actorName }) : null;
}

type WrittenRow = { id: string; payload?: Record<string, unknown> | null };

/** the Trash row a trash_delete just wrote: the newest of the kind whose first deleted row is `root` (a row's id is unique;
 *  the same row deleted again after a restore is a newer Trash row); `withPayload` reads its payload too (TW1's stamp) */
async function trashRowOf(admin: SupabaseClient, userId: string, kind: TrashKind, root: unknown, withPayload = false): Promise<WrittenRow | null> {
  const id = root && typeof root === "object" ? (root as { id?: unknown }).id : null;
  if (id === null || id === undefined) return null;
  const { data, error } = await admin
    .from("trash_items")
    .select(withPayload ? "id, payload" : "id")
    .eq("user_id", userId)
    .eq("kind", kind)
    .eq("payload->tables->0->rows->0->>id", String(id))
    .order("deleted_at", { ascending: false })
    .limit(1);
  if (error) {
    console.error(`trash receipt: the row of ${kind} ${String(id)} not read back (no Undo offered, no "Deleted by"): ${error.message}`);
    return null;
  }
  return ((data as unknown as WrittenRow[] | null)?.[0]) ?? null;
}

/** TW1: payload.by = the deleter on the row just written (its payload otherwise as written). Never fails the delete: a
 *  failure is logged and the row simply shows no "Deleted by". */
async function stampBy(admin: SupabaseClient, userId: string, row: WrittenRow, by: TrashBy): Promise<void> {
  const payload = row.payload;
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.tables)) return;
  // the payload goes back whole: only when every number in it survives the trip exactly (a bigint past 2^53 or a long
  // decimal would come back changed — the restore must put back what was deleted, so no stamp then)
  if (!jsonRoundTrips(payload)) {
    console.error(`trash: "Deleted by" not kept on ${row.id}: a number in its rows would not come back exactly`);
    return;
  }
  const { error } = await admin.from("trash_items").update({ payload: { ...payload, by } }).eq("user_id", userId).eq("id", row.id);
  if (error) console.error(`trash: "Deleted by" not kept on ${row.id}: ${error.message || error.code}`);
}

/** Delete these Trash rows for good — an OWNER's call (the route checks the role). The Feed's outputs (`g:` ids) are not
 *  Trash rows and stay until restored. → how many went. Files are never touched. */
export async function purgeTrash(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<number> {
  const own = ids.filter((x) => !generationOfEntry(x));
  if (!own.length) return 0;
  const { data, error } = await admin.from("trash_items").delete().eq("user_id", userId).in("id", own).select("id");
  if (error) throw new Error(`trash purge: ${error.message || error.code}`);
  return (data ?? []).length;
}

/** Keep rows the caller is about to delete itself (a table the rpc does not take — rows without an `id`, e.g. a picture's links
 *  to a character) as ONE Trash row: trash_restore puts them back like any other. Nothing here deletes. → true when kept,
 *  false when the Trash is not set up yet. Call it BEFORE the delete; a failure throws (the caller deletes nothing). */
export async function keepInTrash(
  admin: SupabaseClient,
  userId: string,
  kind: TrashKind,
  rows: readonly Record<string, unknown>[],
  named: { label: string; thumb?: string | null; by?: TrashBy | null },
): Promise<boolean> {
  if (!rows.length) return true;
  // TW1: who deleted it, in the payload (`by`; the session's person unless the caller names one)
  const by = named.by !== undefined ? named.by : await deleterNow();
  const { data, error } = await admin.from("trash_items").insert({
    user_id: userId,
    kind,
    label: named.label.slice(0, 200),
    thumb: named.thumb ?? null,
    count: rows.length,
    payload: { v: 1, tables: [{ t: TRASH_TABLE[kind], rows }], nulls: [], ...(by ? { by } : {}) },
  }).select("id");
  if (!error) {
    if (OUTFIT_KINDS.has(kind)) dropOutfitIndex(userId);
    noteTrash((data as { id: string }[] | null)?.[0]?.id);
    return true;
  }
  if (notApplied(error)) return false;
  throw new Error(`trash keep: ${error.message || error.code}`);
}

/** every number in `v` is one JavaScript keeps exactly — a safe integer, or a decimal of at most 15 significant digits */
export function jsonRoundTrips(v: unknown): boolean {
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return false;
    if (Number.isInteger(v)) return Number.isSafeInteger(v);
    const digits = v.toExponential().split("e")[0].replace(/[-.]/g, "").replace(/0+$/, "");
    return digits.length <= 15;
  }
  if (Array.isArray(v)) return v.every(jsonRoundTrips);
  if (v && typeof v === "object") return Object.values(v).every(jsonRoundTrips);
  return true;
}

type TrashRowDb = { id: string; kind: TrashKind; label: string; thumb: string | null; count: number; deleted_at: string; by?: unknown; t0?: string | null; rows?: unknown };

/** a Feed output's picture: its first output; a video → its poster */
const feedThumb = (urls: string[] | null): string | null => {
  const u = urls?.[0] ?? null;
  if (!u) return null;
  return /\.(mp4|mov|webm)(\?|$)/i.test(u) ? posterUrlOf(u) : u;
};

/** the page: the Trash's rows (newest first) + the Feed's outputs in Trash. `ready` false = the migration is not applied (only
 *  the Feed's show). */
export async function listTrashPage(admin: SupabaseClient, userId: string): Promise<{ entries: TrashEntry[]; ready: boolean }> {
  const [own, feed] = await Promise.all([
    admin
      .from("trash_items")
      .select("id, kind, label, thumb, count, deleted_at, by:payload->by, t0:payload->tables->0->>t, rows:payload->tables->0->rows")
      .eq("user_id", userId)
      .order("deleted_at", { ascending: false })
      .limit(1000),
    listTrash(dbTrash(admin), userId).catch((e) => {
      if (e instanceof TrashMissingError) return { rows: [], total: 0 };
      throw e;
    }),
  ]);
  if (own.error && !notApplied(own.error)) throw new Error(`trash read: ${own.error.message}`);
  const entries: TrashEntry[] = ((own.data ?? []) as unknown as TrashRowDb[]).map((r) => {
    // TW1: the author from the deleted rows themselves (only while payload.tables[0] is still the kind's table — a partly
    // restored row keeps what is left), the deleter from payload.by
    const author = (r.t0 ?? "").replace(/^public\./, "") === TRASH_TABLE[r.kind] ? authorOfRows(r.kind, r.rows) : null;
    const by = readTrashBy(r.by);
    return {
      id: r.id,
      kind: r.kind,
      label: r.label,
      thumb: r.thumb,
      count: r.count,
      deleted_at: r.deleted_at,
      added_by: author?.by ?? null,
      added_at: author?.at ?? null,
      deleted_by: by?.id ?? null,
      deleted_by_name: by?.name ?? null,
    };
  });
  const gens = feed.rows;
  const [starters, trashers] = await Promise.all([feedStarters(admin, userId, gens), feedTrashers(admin, userId, gens.map((g) => g.id))]);
  for (const g of gens) {
    const s = starters.get(g.id);
    entries.push({
      id: feedEntryId(g.id),
      kind: "feed_output",
      label: g.model ?? g.mode ?? "",
      thumb: feedThumb(g.image_urls),
      count: 1,
      deleted_at: g.trashed_at ?? g.created_at,
      added_by: s?.by ?? null,
      added_at: s?.at ?? null,
      deleted_by: trashers.get(g.id) ?? null,
      deleted_by_name: null,
    });
  }
  // TW1: a delete made before TW1 kept no deleter — the account's event log names it when one person's delete is there
  await deletersFromLog(admin, userId, entries.filter((e) => !e.deleted_by));
  return { entries, ready: !own.error };
}

// ── TW1: who added / deleted — extra reads; a failure leaves the tags off, never the page ──

const tw1Warn = (what: string, e: { message?: string | null; code?: string | null } | unknown) =>
  console.error(`trash: ${what} not read (no tag): ${e && typeof e === "object" && "message" in e ? String((e as { message?: unknown }).message) : String(e)}`);
const chunked = <T,>(xs: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** a Feed output's run (params.workflow.runId — jobsView.feedRunOf's field) */
function runIdOf(params: unknown): string | null {
  const w = params && typeof params === "object" ? (params as { workflow?: unknown }).workflow : null;
  const id = w && typeof w === "object" ? (w as { runId?: unknown }).runId : null;
  return typeof id === "string" && UUID_RE.test(id) ? id.toLowerCase() : null;
}

/** who made each Feed output (the Feed's "By", feedItems.starterOf): the run's started_by (+ the run's day), else the row's
 *  own generations.started_by (+ its day) */
async function feedStarters(admin: SupabaseClient, userId: string, gens: readonly { id: string; params?: unknown; created_at: string }[]): Promise<Map<string, { by: string; at: string | null }>> {
  const out = new Map<string, { by: string; at: string | null }>();
  if (!gens.length) return out;
  try {
    const runOf = new Map(gens.map((g) => [g.id, runIdOf(g.params)]));
    const runIds = [...new Set([...runOf.values()].filter((x): x is string => !!x))];
    const runs = new Map<string, { by: string; at: string | null }>();
    for (const part of chunked(runIds, 100)) {
      const { data, error } = await admin.from("workflow_runs").select("id, started_by, created_at").eq("user_id", userId).in("id", part);
      if (error) throw error;
      for (const r of (data ?? []) as { id: string; started_by: string | null; created_at: string | null }[]) if (r.started_by) runs.set(r.id, { by: r.started_by, at: r.created_at });
    }
    const rest = gens.filter((g) => !runs.has(runOf.get(g.id) ?? "")).map((g) => g.id);
    const rows = new Map<string, string>();
    for (const part of chunked(rest, 100)) {
      const { data, error } = await admin.from("generations").select("id, started_by").eq("user_id", userId).in("id", part);
      if (error) throw error;
      for (const r of (data ?? []) as { id: string; started_by: string | null }[]) if (r.started_by) rows.set(r.id, r.started_by);
    }
    for (const g of gens) {
      const run = runs.get(runOf.get(g.id) ?? "");
      const own = rows.get(g.id);
      if (run) out.set(g.id, run);
      else if (own) out.set(g.id, { by: own, at: g.created_at });
    }
  } catch (e) {
    tw1Warn("the Feed outputs' makers", e);
  }
  return out;
}

/** who moved each Feed output to Trash: its pointer in the account's Trash folder (saved_items.saved_by — POST
 *  /api/saved/trash stamps it since TW1) */
async function feedTrashers(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!ids.length) return out;
  try {
    const folder = await dbTrash(admin).folder(userId, false);
    if (!folder) return out;
    for (const part of chunked(ids, 100)) {
      const { data, error } = await admin.from("saved_items").select("generation_id, saved_by").eq("user_id", userId).eq("folder_id", folder).in("generation_id", part);
      if (error) throw error;
      for (const r of (data ?? []) as { generation_id: string | null; saved_by: string | null }[]) if (r.generation_id && r.saved_by) out.set(r.generation_id, r.saved_by);
    }
  } catch (e) {
    tw1Warn("the Feed outputs' deleters", e);
  }
  return out;
}

/** the deleter of the rows made before TW1, from the event log (model.deleterFromEvents — one person or none); the log
 *  missing → nothing */
async function deletersFromLog(admin: SupabaseClient, accountId: string, legacy: TrashEntry[]): Promise<void> {
  const times = legacy.map((e) => Date.parse(e.deleted_at)).filter(Number.isFinite);
  if (!times.length) return;
  const actions = [...new Set(legacy.flatMap((e) => TRASH_DELETE_ACTIONS[e.kind]))];
  const from = new Date(Math.min(...times) - TRASH_EVENT_BEFORE_MS).toISOString();
  const to = new Date(Math.max(...times) + TRASH_EVENT_AFTER_MS).toISOString();
  const events: TrashEvent[] = [];
  try {
    for (let page = 0; page < 10; page++) {
      const { data, error } = await admin
        .from("account_events")
        .select("at, action, actor_id")
        .eq("account_id", accountId)
        .in("action", actions)
        .gte("at", from)
        .lte("at", to)
        .order("at", { ascending: true })
        .order("id", { ascending: true })
        .range(page * 1000, page * 1000 + 999);
      if (error) {
        if (!notApplied(error)) tw1Warn("the event log", error);
        return;
      }
      const got = (data ?? []) as TrashEvent[];
      events.push(...got);
      if (got.length < 1000) break;
    }
  } catch (e) {
    tw1Warn("the event log", e);
    return;
  }
  for (const e of legacy) e.deleted_by = deleterFromEvents(e, events);
}

/** Put back a row a delete must not have taken (charactersServer replacedOut: trash_delete takes rows by id alone, so a
 *  picture that left its slot between the caller's read and the delete was taken with it) → whether it came back.
 *  `taken` = the row as trash_delete answered it in THIS request. Only the Trash row that delete wrote is put back: the
 *  newest of `kind` whose first row is `taken`, holding that one row and nothing else, exactly as answered (an older
 *  Trash row of the same picture — deleted, restored, changed, deleted again — holds another state; a row that took a
 *  cascade holds more) — anything else → false, nothing restored. */
export async function untrashOne(admin: SupabaseClient, userId: string, kind: TrashKind, taken: Record<string, unknown>): Promise<boolean> {
  const row = await trashRowOf(admin, userId, kind, taken, true);
  if (!row || !isTrashOf(row.payload, taken)) return false;
  const r = await restoreTrash(admin, userId, [row.id]);
  return r.restored > 0;
}

/** a Trash row's payload holds exactly `taken`: one table, one row, the same value (keys in any order — jsonb sorts them) */
export function isTrashOf(payload: unknown, taken: Record<string, unknown>): boolean {
  const tables = payload && typeof payload === "object" ? (payload as { tables?: unknown }).tables : null;
  if (!Array.isArray(tables) || tables.length !== 1) return false;
  const rows = tables[0] && typeof tables[0] === "object" ? (tables[0] as { rows?: unknown }).rows : null;
  return Array.isArray(rows) && rows.length === 1 && sortedJson(rows[0]) === sortedJson(taken);
}
const sortedJson = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(sortedJson).join(",")}]`
    : v && typeof v === "object"
      ? `{${Object.keys(v as Record<string, unknown>).sort().map((k) => `${JSON.stringify(k)}:${sortedJson((v as Record<string, unknown>)[k])}`).join(",")}}`
      : JSON.stringify(v ?? null);

/** put these back (page ids: trash_items ids, `g:<generation>` for the Feed's) → how many came back, how many could not,
 *  how many rows stay in the Trash for a later restore (`left`, TR1b: what could not come back — its parent not there yet —
 *  is kept, never lost; 0 = every Trash row is gone), and the ids not found (not the account's, or already restored). */
export async function restoreTrash(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<{ restored: number; skipped: number; left: number; missing: string[]; kinds: TrashKind[] }> {
  const gens = ids.map(generationOfEntry).filter((x): x is string => !!x);
  const own = ids.filter((x) => !generationOfEntry(x));
  let restored = 0;
  let skipped = 0;
  let left = 0;
  const missing: string[] = [];
  const kinds = new Set<TrashKind>();
  if (gens.length) {
    const a = await restoreRows(dbTrash(admin), userId, gens);
    restored += a.restored + a.already;
    missing.push(...a.missing.map(feedEntryId));
  }
  // DN1: the Library pictures among them, read before they leave the Trash — an outfit put back sends its raws to Done again
  const pictures = await libraryPicturesIn(admin, userId, own);
  const back: string[] = [];
  // one at a time: each is its own transaction (a clash in one never stops the rest)
  for (const id of own) {
    const { data, error } = await admin.rpc("trash_restore", { p_user: userId, p_id: id });
    if (error) {
      if (notApplied(error)) {
        missing.push(id);
        continue;
      }
      throw new Error(`trash restore: ${error.message || error.code}`);
    }
    const a = data as { restored: number; skipped: number; kind: TrashKind; left?: unknown } | null;
    if (!a) {
      missing.push(id);
      continue;
    }
    restored += a.restored;
    skipped += a.skipped;
    // RD1p: a picture, a character or links back → the account's outfit index read again (wardrobePairsCache.ts)
    if (OUTFIT_KINDS.has(a.kind)) dropOutfitIndex(userId);
    if (a.restored > 0) back.push(...(pictures.get(id) ?? []));
    left += rowsLeft(a.left);
    kinds.add(a.kind);
  }
  if (back.length) {
    // a dynamic import: wardrobeDoneSync → wardrobeLinks imports this file
    const { redoneOfRestored } = await import("@/lib/wardrobeDoneSync");
    await redoneOfRestored(admin, userId, back);
  }
  return { restored, skipped, left, missing, kinds: [...kinds] };
}

/** DN1: Trash row id → the Library picture ids it holds (its wardrobe_items rows), for the rows of kind library_picture among
 *  `ids`. A read that fails → none (the restore goes on; only the Done move is skipped). */
async function libraryPicturesIn(admin: SupabaseClient, userId: string, ids: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (!ids.length) return out;
  const { data, error } = await admin.from("trash_items").select("id, payload").eq("user_id", userId).eq("kind", "library_picture").in("id", [...ids]);
  if (error) {
    console.warn("[done-sync] Trash read skipped:", error.message);
    return out;
  }
  for (const r of (data ?? []) as { id: string; payload?: unknown }[]) {
    const tables = (r.payload as { tables?: unknown } | null)?.tables;
    const pics: string[] = [];
    if (Array.isArray(tables))
      for (const t of tables as { t?: unknown; rows?: unknown }[])
        if (t?.t === TRASH_TABLE.library_picture && Array.isArray(t.rows))
          for (const row of t.rows as { id?: unknown }[]) if (typeof row?.id === "string") pics.push(row.id);
    out.set(r.id, pics);
  }
  return out;
}

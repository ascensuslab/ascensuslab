// Batch copy of trending media in the background (E2, 2026-10-12 — docs/HAIRLINE_PLAN.md E2; supabase/phase-at-copy-
// jobs.sql). SERVER-ONLY. copy_trending_media ran minutes per profile with nothing to show meanwhile: with `items`
// (1–50) it now writes ONE copy_jobs row and answers at once with its id; the copies run behind it and
// get_copy_job(id) reads the progress. The copy itself is the existing one (copy.ts copyItemMedia: originals byte for
// byte, a file already copied is reused — so a batch that is resumed never copies a file twice), CHUNK items at a time.
//
// A run-like record (the workflow runner's lease pattern, smaller): whoever advances a batch takes its lease first
// (a conditional update — only when no one holds it, or the holder's lease ran out); every write after that is
// conditional on lease_token = mine, so two advancers never both write. It advances until the batch is done or its
// time runs out (a chunk is only started with CHUNK_MIN_MS left), then releases the lease with next_wake_at = now.
// Who advances it:
//   • the tool itself, right after answering (next/server after() — the MCP route's 300 s budget);
//   • get_copy_job, when it finds a batch due and nobody holding it (it kicks the same after(), and answers at once);
//   • the net: advanceDueCopyJobs(admin, { budgetMs }) — E5 calls it from the minute tick (Fable, 2026-10-12), so a
//     batch whose server stopped is resumed with no one polling.
// An item that cannot be copied (gone from the feed, an expired link, over the size cap) is recorded with its words and
// the batch goes on; the batch is `done` when every item has a result (failed_count says how many did not land).

import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { copyItemMedia } from "@/lib/trending/copy";
import type { TrendingSource } from "@/lib/trending/source";
import type { TrendingCopiedItemFile, TrendingItem } from "@/lib/trending/types";

type Obj = Record<string, unknown>;

export const COPY_JOBS_MIGRATION = "run supabase/phase-at-copy-jobs.sql";
export const MAX_BATCH_ITEMS = 50;
/** items copied side by side (each copies its own files 4 lanes wide). U10 (2026-10-14, Daniel: the batch is too slow):
 *  3 → 6 — a batch is now only the owner's picks, copied after the Sources review */
const CHUNK = 6;
/** a chunk starts while any time is left (U10: 25 s → 0). The deadline (the route's budget less its margin) still ends
 *  the loop; a chunk that outlives the function is lost only in part — its finished files are reused when the next call
 *  (or the tick's net) resumes the batch after the lease (deadline + LEASE_MARGIN_MS) runs out */
const CHUNK_MIN_MS = 0;
/** the lease outlives the advancer's deadline by this much: a copy in flight when the time runs out still lands */
const LEASE_MARGIN_MS = 60_000;

export type CopyJobItem = { id: string; media: "all" | number[] };
export type CopyJobFile = { index: number; url: string; kind: string; width: number | null; height: number | null; seconds: number | null; name: string; bytes: number | null };
export type CopyJobResult = { index: number; id: string; ok: true; type: string; files: CopyJobFile[] } | { index: number; id: string; ok: false; error: string };
export type CopyJobStatus = "queued" | "running" | "done" | "cancelled";
export type CopyJobRow = {
  id: string;
  user_id: string;
  status: CopyJobStatus;
  items: CopyJobItem[];
  results: CopyJobResult[];
  total: number;
  done_count: number;
  failed_count: number;
  files_count: number;
  lease_token: string | null;
  claimed_until: string | null;
  next_wake_at: string | null;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
};

/** the table, behind an interface (the golden runs it in memory) */
export type CopyJobStore = {
  insert(userId: string, items: CopyJobItem[]): Promise<CopyJobRow>;
  get(userId: string, id: string): Promise<CopyJobRow | null>;
  /** take the lease: only while queued / running and nobody holds it (or the holder's ran out) → the row, else null */
  claim(userId: string, id: string, token: string, untilIso: string, nowIso: string): Promise<CopyJobRow | null>;
  /** write under the lease (lease_token = token) → false when the lease is no longer mine */
  save(id: string, token: string, patch: Partial<CopyJobRow>): Promise<boolean>;
  /** ids due now (queued / running, next_wake_at ≤ now, nobody holding them), oldest due first */
  due(nowIso: string, limit: number): Promise<{ id: string; user_id: string }[]>;
};

/** what copying an item takes: the user's feed and the copy (the golden passes fakes) */
export type CopyJobDeps = {
  store: CopyJobStore;
  source: (userId: string) => Pick<TrendingSource, "get">;
  copy: typeof copyItemMedia;
  now?: () => number;
};

/** a file as the tools answer it (copy_trending_media's single path uses the same) */
export function fileViews(item: Pick<TrendingItem, "media">, media: "all" | number[], files: TrendingCopiedItemFile[]): CopyJobFile[] {
  const asked = media === "all" ? null : [...new Set(media)].filter((n) => n < item.media.length);
  return files.map((f, k) => ({
    index: asked ? asked[k] : k,
    url: f.url,
    kind: f.kind,
    width: f.width || null,
    height: f.height || null,
    seconds: f.seconds,
    name: f.name,
    bytes: f.bytes,
  }));
}

/** a new batch (queued, due now) */
export async function createCopyJob(store: CopyJobStore, userId: string, items: CopyJobItem[]): Promise<CopyJobRow> {
  if (!items.length || items.length > MAX_BATCH_ITEMS) throw new Error(`A batch copies 1–${MAX_BATCH_ITEMS} items.`);
  return store.insert(userId, items);
}

/** Copy one item → its result (words on failure; never throws for the item's own problems). */
async function copyOne(deps: CopyJobDeps, userId: string, index: number, it: CopyJobItem): Promise<CopyJobResult> {
  try {
    const item = await deps.source(userId).get(it.id);
    if (!item) return { index, id: it.id, ok: false, error: "This item is gone from the feed (deleted, or no longer listed)." };
    const files = await deps.copy(userId, item, it.media);
    return { index, id: it.id, ok: true, type: item.type, files: fileViews(item, it.media, files) };
  } catch (e) {
    return { index, id: it.id, ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Advance one batch until it is done or `deadlineMs` (absolute) comes — under its lease. → the row as it is now
 *  (null = not the user's / no such batch); `advanced` false = someone else holds it, or it is finished. */
export async function advanceCopyJob(
  deps: CopyJobDeps,
  userId: string,
  id: string,
  deadlineMs: number,
): Promise<{ row: CopyJobRow | null; advanced: boolean }> {
  const now = deps.now ?? Date.now;
  const token = randomUUID();
  const iso = (ms: number) => new Date(ms).toISOString();
  const row = await deps.store.claim(userId, id, token, iso(deadlineMs + LEASE_MARGIN_MS), iso(now()));
  if (!row) return { row: await deps.store.get(userId, id), advanced: false };
  const results = [...row.results];
  const doneIdx = new Set(results.map((r) => r.index));
  const todo = row.items.map((it, index) => ({ it, index })).filter(({ index }) => !doneIdx.has(index));
  const counts = () => ({
    done_count: results.filter((r) => r.ok).length,
    failed_count: results.filter((r) => !r.ok).length,
    files_count: results.reduce((n, r) => n + (r.ok ? r.files.length : 0), 0),
  });
  let mine = true;
  while (todo.length && mine && deadlineMs - now() >= CHUNK_MIN_MS) {
    const chunk = todo.splice(0, CHUNK);
    const got = await Promise.all(chunk.map(({ it, index }) => copyOne(deps, userId, index, it)));
    results.push(...got);
    results.sort((a, b) => a.index - b.index);
    mine = await deps.store.save(id, token, { status: "running", results, ...counts(), updated_at: iso(now()) });
  }
  if (!mine) return { row: await deps.store.get(userId, id), advanced: true };
  const finished = results.length >= row.items.length;
  const t = iso(now());
  await deps.store.save(id, token, {
    ...(finished ? { status: "done" as const, finished_at: t, next_wake_at: null } : { status: "running" as const, next_wake_at: t }),
    results,
    ...counts(),
    lease_token: null,
    claimed_until: null,
    updated_at: t,
  });
  return { row: await deps.store.get(userId, id), advanced: true };
}

/** The net (E5 calls it from the minute tick): every batch due and unheld, advanced in turn until `budgetMs` is spent.
 *  Never throws for one batch; → what it did. */
export async function advanceDueCopyJobs(
  admin: SupabaseClient,
  opts: { budgetMs: number; deps?: Partial<CopyJobDeps> },
): Promise<{ looked: number; advanced: number; finished: number; errors: number }> {
  const started = Date.now();
  const deadline = started + Math.max(0, opts.budgetMs);
  const { getSource } = await import("@/lib/trending/source");
  const deps: CopyJobDeps = { store: dbCopyJobs(admin), source: getSource, copy: copyItemMedia, ...opts.deps };
  const out = { looked: 0, advanced: 0, finished: 0, errors: 0 };
  if (deadline - Date.now() < CHUNK_MIN_MS) return out;
  let due: { id: string; user_id: string }[];
  try {
    due = await deps.store.due(new Date().toISOString(), 10);
  } catch (e) {
    console.error("copy jobs: the due read failed:", e instanceof Error ? e.message : String(e));
    return { ...out, errors: 1 };
  }
  out.looked = due.length;
  for (const d of due) {
    if (deadline - Date.now() < CHUNK_MIN_MS) break;
    try {
      const r = await advanceCopyJob(deps, d.user_id, d.id, deadline);
      if (r.advanced) out.advanced++;
      if (r.row?.status === "done") out.finished++;
    } catch (e) {
      out.errors++;
      console.error(`copy jobs: batch ${d.id} failed to advance:`, e instanceof Error ? e.message : String(e));
    }
  }
  return out;
}

/** A batch as get_copy_job answers it: the counts, each finished item's files or words, what is left. */
export function copyJobView(row: CopyJobRow): Obj {
  const finished = row.results.length;
  return {
    id: row.id,
    status: row.status,
    total: row.total,
    copied: row.done_count,
    failed: row.failed_count,
    left: Math.max(0, row.total - finished),
    files: row.files_count,
    items: row.items.map((it, index) => {
      const r = row.results.find((x) => x.index === index);
      if (!r) return { index, id: it.id, status: "waiting" };
      return r.ok ? { index, id: r.id, status: "copied", type: r.type, files: r.files } : { index, id: r.id, status: "failed", error: r.error };
    }),
    created_at: row.created_at,
    updated_at: row.updated_at,
    finished_at: row.finished_at,
  };
}

/** The batch is due for someone to advance it (not finished, nobody holding it, its wake time come). */
export function copyJobDue(row: CopyJobRow, nowMs: number): boolean {
  if (row.status === "done" || row.status === "cancelled") return false;
  if (row.claimed_until && Date.parse(row.claimed_until) > nowMs) return false;
  return !row.next_wake_at || Date.parse(row.next_wake_at) <= nowMs;
}

// ── the real store ───────────────────────────────────────────────────────────────────────────────────────────────
const COLS = "id, user_id, status, items, results, total, done_count, failed_count, files_count, lease_token, claimed_until, next_wake_at, created_at, updated_at, finished_at";
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dbError = (e: { code?: string | null; message: string }) => new Error(MISSING.has(e.code ?? "") ? COPY_JOBS_MIGRATION : e.message);
const toRow = (r: unknown): CopyJobRow => {
  const o = (r ?? {}) as Obj;
  return { ...(o as unknown as CopyJobRow), items: Array.isArray(o.items) ? (o.items as CopyJobItem[]) : [], results: Array.isArray(o.results) ? (o.results as CopyJobResult[]) : [] };
};

export function dbCopyJobs(admin: SupabaseClient): CopyJobStore {
  return {
    async insert(userId, items) {
      const { data, error } = await admin
        .from("copy_jobs")
        .insert({ user_id: userId, items, total: items.length, status: "queued", next_wake_at: new Date().toISOString() })
        .select(COLS)
        .single();
      if (error) throw dbError(error);
      return toRow(data);
    },
    async get(userId, id) {
      if (!UUID_RE.test(id)) return null;
      const { data, error } = await admin.from("copy_jobs").select(COLS).eq("id", id.toLowerCase()).eq("user_id", userId).maybeSingle();
      if (error) throw dbError(error);
      return data ? toRow(data) : null;
    },
    async claim(userId, id, token, untilIso, nowIso) {
      if (!UUID_RE.test(id)) return null;
      // timestamps inside or() are quoted: PostgREST reserves "." and ":" there
      const { data, error } = await admin
        .from("copy_jobs")
        .update({ lease_token: token, claimed_until: untilIso, status: "running", updated_at: nowIso })
        .eq("id", id.toLowerCase())
        .eq("user_id", userId)
        .in("status", ["queued", "running"])
        .or(`claimed_until.is.null,claimed_until.lt."${nowIso}"`)
        .select(COLS);
      if (error) throw dbError(error);
      return data?.length ? toRow(data[0]) : null;
    },
    async save(id, token, patch) {
      const { data, error } = await admin.from("copy_jobs").update(patch).eq("id", id).eq("lease_token", token).select("id");
      if (error) throw dbError(error);
      return !!data?.length;
    },
    async due(nowIso, limit) {
      const { data, error } = await admin
        .from("copy_jobs")
        .select("id, user_id")
        .in("status", ["queued", "running"])
        .lte("next_wake_at", nowIso)
        .or(`claimed_until.is.null,claimed_until.lt."${nowIso}"`)
        .order("next_wake_at", { ascending: true })
        .limit(limit);
      if (error) throw dbError(error);
      return (data ?? []) as { id: string; user_id: string }[];
    },
  };
}

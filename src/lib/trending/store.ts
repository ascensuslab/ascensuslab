// Trending — the agency feed STORED at Realstagram: the writer (T1, 2026-10-14; BRIEF §2; supabase/phase-az-trending-store.sql;
// docs/TRENDING.md "Stored (T1)"). SERVER-ONLY.
// Daniel, 2026-10-14: "we should automatically store them once they arrive". One shared row per agency item (the feed is
// agency-wide — never a copy per user), written by the webhook (/api/trending/webhook) and the walks (reconcile.ts);
// the copies are made behind it by the Trigger.dev task trending-copy (storeCopy.ts). Every agency row is read with
// shape.ts first (the one reader); this file only maps the read item to columns and decides what changes.
//
// The rules (pure — planItem / planHighlight, the store golden runs them):
//   • newer-or-equal wins: a write whose agency_updated_at is OLDER than the row's only bumps seen_at (an old webhook
//     never overwrites a newer reconcile; the same id read from /profiles/{h}/reels after /trending — the library's
//     copy is older — leaves the trend in place). An equal stamp with nothing changed is a "seen" too.
//   • copy_status: unchanged media[].url → it stays what it was (done stays done); changed → pending (attempts 0 —
//     the copier puts the new files under NEW key indexes, the old keys stay: originals are sacred); no readable file
//     (`media: []`) or an unavailable_reason → skipped.
//   • profile_handle is kept once known: a profile reel re-posted on Telegram (source flips to telegram, profile null)
//     stays in its library (docs/TRENDING.md "The source rule" — the agency answers it from both endpoints).
//   • any read that returns an item clears deleted_at (the agency listing it is the truth); markDeleted sets it (the row
//     and its files stay).
// Writes under races: an existing row is updated conditionally (`agency_updated_at <= mine`), a new one inserted with
// ON CONFLICT DO NOTHING — two writers never put an older version over a newer one.
// enqueueCopies → tasks.trigger("trending-copy", …) in chunks of 25 through the app's one trigger wrapper
// (workflows/worker.ts triggerTask), idempotencyKey = a hash of the chunk + the hour: the same ids twice in an hour = one
// task. Never throws; with no TRIGGER_SECRET_KEY here (a dev box) it queues nothing and says so — the daily walk queues
// every pending copy anyway.

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readItemExtras, readProfile } from "@/lib/trending/shape";
import type { TrendingHighlight, TrendingHighlightMedia, TrendingItem, TrendingMedia, TrendingProfile } from "@/lib/trending/types";
import { triggerTask } from "@/lib/workflows/worker";

export const STORE_MIGRATION = "run supabase/phase-az-trending-store.sql";
export const COPY_TASK_ID = "trending-copy";
export const RECONCILE_TASK_ID = "trending-reconcile";
/** ids per copy task (BRIEF §2) */
export const COPY_CHUNK = 25;
/** a failed copy is tried again until it has failed this often (BRIEF §4) */
export const MAX_COPY_ATTEMPTS = 3;

export type CopyStatus = "pending" | "done" | "failed" | "skipped";
export type CopyKind = "items" | "highlights" | "avatars";
/** what trending-copy takes: item ids, highlight ids, and profiles as "network:handle" (≤ 25 in all) */
export type CopyPayload = { ids?: string[]; highlights?: string[]; avatars?: string[] };

/** one of OUR copies, per media position (`n` = the key's index, `src` = the agency URL it was copied from) */
export type StoredFile = { n: number; key: string; url: string; poster_url: string | null; bytes: number | null; content_type: string; src: string };

/** where a row was read: the context for what the item itself leaves out (no `source` → a trend from /trending, a
 *  library's from its profile) */
export type ReadContext = { source?: "telegram" | "profile"; handle?: string };

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const MISSING = new Set(["42P01", "PGRST205", "42703", "PGRST204"]);
export const dbError = (e: { code?: string | null; message: string }, what: string): Error =>
  new Error(MISSING.has(e.code ?? "") ? `trending store: ${STORE_MIGRATION}` : `trending store ${what}: ${e.message}`);

// ── the items: the mapping (pure) ────────────────────────────────────────────────────────────────────────────────────

/** the columns the writer reads back to decide (planItem's `prev`) */
export const ITEM_STATE_COLS =
  "id, agency_updated_at, media, copy_status, copy_attempts, profile_handle, source, status, models, models_done, tags, caption, unavailable_reason, profile_models, deleted_at";
export type ItemState = {
  id: string;
  agency_updated_at: string;
  media: TrendingMedia[];
  copy_status: CopyStatus;
  copy_attempts: number;
  profile_handle: string | null;
  source: string;
  status: string;
  models: string[];
  models_done: string[];
  tags: string[];
  caption: string | null;
  unavailable_reason: string | null;
  profile_models: string[] | null;
  deleted_at: string | null;
};

/** the read item → its columns (the copy fields and the stamps of our own come from planItem) */
export function itemColumns(item: TrendingItem, raw: unknown, ctx: ReadContext = {}) {
  const extras = readItemExtras(raw);
  return {
    id: item.id,
    type: item.type,
    network: item.network,
    country: item.country,
    source: item.source ?? ctx.source ?? "telegram",
    status: item.status,
    profile_handle: item.profile?.handle ?? ctx.handle ?? null,
    author_handle: item.author_handle,
    original_url: item.original_url,
    caption: item.caption,
    notes: extras.notes,
    tags: item.tags,
    models: item.models,
    models_done: item.models_done,
    profile_models: item.profile_models ?? null,
    added_by: item.added_by.id,
    unavailable_reason: extras.unavailable_reason,
    agency_created_at: item.created_at,
    agency_updated_at: item.updated_at,
    media: item.media,
    media_count: item.media.length,
    raw: raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {},
  };
}
export type ItemColumns = ReturnType<typeof itemColumns>;

export const mediaUrls = (media: readonly Pick<TrendingMedia, "url">[] | null | undefined): string[] => (Array.isArray(media) ? media.map((m) => m?.url ?? "") : []);
const sameList = (a: readonly unknown[] | null | undefined, b: readonly unknown[] | null | undefined): boolean => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

/** what the copier has to do for these columns: nothing to copy → skipped */
const skipsCopy = (c: Pick<ItemColumns, "media_count" | "unavailable_reason">): boolean => c.media_count === 0 || !!c.unavailable_reason;

export type ItemPlan =
  | { kind: "insert"; row: ItemColumns & { copy_status: CopyStatus; copy_attempts: number; first_seen_at: string; seen_at: string; deleted_at: null } }
  | { kind: "update"; row: ItemColumns & { copy_status: CopyStatus; copy_attempts?: number; copy_error?: null; seen_at: string; deleted_at: null }; mediaChanged: boolean }
  /** older or the same version: only seen_at (+ deleted_at cleared, + profile_handle when this read is the first to know it) */
  | { kind: "seen"; older: boolean; profile_handle?: string };

/** Decide one write (see the header). Pure. */
export function planItem(prev: ItemState | null, item: TrendingItem, raw: unknown, ctx: ReadContext, nowIso: string): ItemPlan {
  const cols = itemColumns(item, raw, ctx);
  if (!prev) {
    return { kind: "insert", row: { ...cols, copy_status: skipsCopy(cols) ? "skipped" : "pending", copy_attempts: 0, first_seen_at: nowIso, seen_at: nowIso, deleted_at: null } };
  }
  const mine = Date.parse(cols.agency_updated_at);
  const theirs = Date.parse(prev.agency_updated_at);
  const handle = cols.profile_handle && !prev.profile_handle ? { profile_handle: cols.profile_handle } : {};
  if (Number.isFinite(theirs) && mine < theirs) return { kind: "seen", older: true, ...handle };
  const mediaChanged = !sameList(mediaUrls(prev.media), mediaUrls(cols.media));
  const same =
    mine === theirs &&
    !mediaChanged &&
    prev.source === cols.source &&
    prev.status === cols.status &&
    prev.caption === cols.caption &&
    (prev.unavailable_reason ?? null) === cols.unavailable_reason &&
    sameList(prev.models, cols.models) &&
    sameList(prev.models_done, cols.models_done) &&
    sameList(prev.tags, cols.tags) &&
    sameList(prev.profile_models, cols.profile_models) &&
    (!cols.profile_handle || cols.profile_handle === prev.profile_handle);
  if (same) return { kind: "seen", older: false, ...handle };
  const row = { ...cols, profile_handle: cols.profile_handle ?? prev.profile_handle, seen_at: nowIso, deleted_at: null as null };
  if (skipsCopy(cols)) return { kind: "update", row: { ...row, copy_status: "skipped" }, mediaChanged };
  if (mediaChanged) return { kind: "update", row: { ...row, copy_status: "pending", copy_attempts: 0, copy_error: null }, mediaChanged };
  // the same files: the copy stands as it was (a skipped row whose files came back is copied now)
  return { kind: "update", row: { ...row, copy_status: prev.copy_status === "skipped" ? "pending" : prev.copy_status }, mediaChanged };
}

/** the copy status a plan leaves the row in (null = untouched) */
export const plannedCopyStatus = (p: ItemPlan): CopyStatus | null => (p.kind === "seen" ? null : p.row.copy_status);

// ── the items: the writes ────────────────────────────────────────────────────────────────────────────────────────────

export type UpsertCounts = {
  /** rows read in this call */
  seen: number;
  new: number;
  changed: number;
  /** read and already known as is (seen only — older or the same version) */
  unchanged: number;
  /** ids whose copy is pending after this write */
  pending: string[];
};

const chunks = <T,>(list: readonly T[], n: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
};

/** Several read items at once (a walk's page). → the counts. Throws on a database error (the walk records it). */
export async function upsertItems(admin: SupabaseClient, entries: { item: TrendingItem; raw: unknown }[], ctx: ReadContext = {}, nowIso = new Date().toISOString()): Promise<UpsertCounts> {
  // one entry per id — the newest (a page never repeats an id; a caller's list might)
  const byId = new Map<string, { item: TrendingItem; raw: unknown }>();
  for (const e of entries) {
    const had = byId.get(e.item.id);
    if (!had || Date.parse(e.item.updated_at) >= Date.parse(had.item.updated_at)) byId.set(e.item.id, e);
  }
  const list = [...byId.values()];
  const out: UpsertCounts = { seen: list.length, new: 0, changed: 0, unchanged: 0, pending: [] };
  if (!list.length) return out;
  const prev = new Map<string, ItemState>();
  for (const ids of chunks(list.map((e) => e.item.id), 200)) {
    const { data, error } = await admin.from("trending_items").select(ITEM_STATE_COLS).in("id", ids);
    if (error) throw dbError(error, "read");
    for (const r of (data ?? []) as ItemState[]) prev.set(r.id, r);
  }
  const inserts: Obj[] = [];
  const updates: { id: string; at: string; row: Obj }[] = [];
  const seenIds: string[] = [];
  const handles: { id: string; handle: string }[] = [];
  for (const { item, raw } of list) {
    const p = planItem(prev.get(item.id) ?? null, item, raw, ctx, nowIso);
    if (p.kind === "insert") {
      inserts.push(p.row);
      out.new++;
    } else if (p.kind === "update") {
      updates.push({ id: item.id, at: p.row.agency_updated_at, row: p.row });
      out.changed++;
    } else {
      out.unchanged++;
      if (p.profile_handle) handles.push({ id: item.id, handle: p.profile_handle });
      else seenIds.push(item.id);
    }
    if (plannedCopyStatus(p) === "pending") out.pending.push(item.id);
  }
  for (const rows of chunks(inserts, 200)) {
    const { error } = await admin.from("trending_items").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
    if (error) throw dbError(error, "insert");
  }
  for (const u of updates) {
    // conditional: a newer version written meanwhile (another writer) is never overwritten
    const { error } = await admin.from("trending_items").update(u.row).eq("id", u.id).lte("agency_updated_at", u.at);
    if (error) throw dbError(error, "update");
  }
  for (const h of handles) {
    const { error } = await admin.from("trending_items").update({ seen_at: nowIso, deleted_at: null, profile_handle: h.handle }).eq("id", h.id);
    if (error) throw dbError(error, "seen");
  }
  for (const ids of chunks(seenIds, 200)) {
    const { error } = await admin.from("trending_items").update({ seen_at: nowIso, deleted_at: null }).in("id", ids);
    if (error) throw dbError(error, "seen");
  }
  return out;
}

/** One read item (the webhook's). → what happened and whether its copy is pending now. */
export async function upsertItem(admin: SupabaseClient, item: TrendingItem, raw: unknown, ctx: ReadContext = {}): Promise<{ action: "new" | "changed" | "unchanged"; pending: boolean }> {
  const c = await upsertItems(admin, [{ item, raw }], ctx);
  return { action: c.new ? "new" : c.changed ? "changed" : "unchanged", pending: c.pending.includes(item.id) };
}

/** item.deleted (or nothing else — a full walk marks in bulk, reconcile.ts): the row and its files stay, hidden. → whether a row was marked */
export async function markDeleted(admin: SupabaseClient, id: string, nowIso = new Date().toISOString()): Promise<boolean> {
  const { data, error } = await admin.from("trending_items").update({ deleted_at: nowIso }).eq("id", id).is("deleted_at", null).select("id");
  if (error) throw dbError(error, "delete");
  return !!data?.length;
}

// ── the profiles ─────────────────────────────────────────────────────────────────────────────────────────────────────

const stamp = (v: unknown): string | null => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null);

/** the read profile → its columns (raw = the agency's row; the avatar copy is reset when the agency's avatar moved) */
export function profileColumns(p: TrendingProfile, raw: unknown) {
  const o = obj(raw);
  return {
    handle: p.handle,
    network: p.network,
    name: p.name,
    avatar_url: p.avatar_url,
    country: p.country,
    reel_count: p.reel_count,
    post_count: p.post_count,
    last_check_at: p.last_check_at,
    status: p.status,
    models: p.models ?? null,
    // AT1 (phase-bd): [{ id, name }] as /profiles sends; null = the answer did not carry it
    account_types: p.account_types ?? null,
    models_updated_at: stamp(o.models_updated_at),
    agency_updated_at: stamp(o.updated_at),
    raw: o,
  };
}

const PROFILE_STATE_COLS = "handle, network, avatar_url, avatar_key, raw, position";
type ProfileState = { handle: string; network: string; avatar_url: string | null; avatar_key: string | null; raw: Obj; position: number };

/** The /api/v1/profiles walk: every profile listed (position = its place), removed_at for one no longer listed (only
 *  when the answer listed any — an empty answer is not trusted to remove 51 profiles). → how many are new. */
export async function upsertProfiles(admin: SupabaseClient, listed: { profile: TrendingProfile; raw: unknown }[], nowIso = new Date().toISOString()): Promise<{ new: number; removed: number }> {
  const { data, error } = await admin.from("trending_profiles").select(PROFILE_STATE_COLS);
  if (error) throw dbError(error, "profiles read");
  const prev = new Map(((data ?? []) as ProfileState[]).map((r) => [`${r.network}:${r.handle}`, r]));
  const rows = listed.map(({ profile, raw }, i) => {
    const had = prev.get(`${profile.network}:${profile.handle}`);
    const cols = profileColumns(profile, raw);
    return { ...cols, position: i, seen_at: nowIso, removed_at: null, ...(had && had.avatar_url !== cols.avatar_url ? { avatar_key: null } : {}) };
  });
  // two upserts: rows that reset the avatar copy carry the column, the rest leave it alone
  const withKey = rows.filter((r) => "avatar_key" in r);
  const rest = rows.filter((r) => !("avatar_key" in r));
  for (const part of [withKey, rest]) {
    if (!part.length) continue;
    const { error: e } = await admin.from("trending_profiles").upsert(part, { onConflict: "handle,network" });
    if (e) throw dbError(e, "profiles write");
  }
  const listedKeys = new Set(rows.map((r) => `${r.network}:${r.handle}`));
  let removed = 0;
  if (rows.length) {
    for (const r of prev.values()) {
      if (listedKeys.has(`${r.network}:${r.handle}`)) continue;
      const { data: d, error: e } = await admin.from("trending_profiles").update({ removed_at: nowIso }).eq("handle", r.handle).eq("network", r.network).is("removed_at", null).select("handle");
      if (e) throw dbError(e, "profiles remove");
      removed += d?.length ?? 0;
    }
  }
  return { new: rows.filter((r) => !prev.has(`${r.network}:${r.handle}`)).length, removed };
}

/** profile.updated (the webhook — E4: { handle, network, models, … }, maybe not every field): merged over the stored
 *  agency row, read with shape.readProfile, written. A profile new to us is added (its library comes with the next
 *  walk — never walked inside the webhook). → null when the body is not a readable profile. */
export async function upsertProfile(admin: SupabaseClient, raw: unknown, nowIso = new Date().toISOString()): Promise<{ created: boolean; profile: TrendingProfile } | null> {
  const o = obj(raw);
  const handle = String(o.handle ?? "").trim().replace(/^@/, "");
  const network = typeof o.network === "string" ? o.network.trim().toLowerCase() : "";
  let q = admin.from("trending_profiles").select(PROFILE_STATE_COLS).eq("handle", handle);
  if (network) q = q.eq("network", network);
  const { data, error } = await q.order("position", { ascending: true }).limit(1);
  if (error) throw dbError(error, "profile read");
  const had = ((data ?? []) as ProfileState[])[0] ?? null;
  const merged = { ...(had?.raw ?? {}), ...o };
  const p = readProfile(merged);
  if (!p) return null;
  const cols = profileColumns(p, merged);
  const row = { ...cols, seen_at: nowIso, removed_at: null, ...(had ? {} : { position: 9999, first_seen_at: nowIso }), ...(had && had.avatar_url !== cols.avatar_url ? { avatar_key: null } : {}) };
  const { error: e } = await admin.from("trending_profiles").upsert(row, { onConflict: "handle,network" });
  if (e) throw dbError(e, "profile write");
  return { created: !had, profile: p };
}

// ── the highlights ───────────────────────────────────────────────────────────────────────────────────────────────────

export type HighlightState = { id: string; handle: string; network: string; media: TrendingHighlightMedia[]; cover_url: string | null; scraped_at: string | null; copy_status: CopyStatus; copy_attempts: number; removed_at: string | null };
const HL_STATE_COLS = "id, handle, network, media, cover_url, scraped_at, copy_status, copy_attempts, removed_at";

/** One highlight's row (pure): a re-scrape (the files moved) → pending, attempts 0; the same files → the copy stands. */
export function planHighlight(prev: HighlightState | null, h: TrendingHighlight, p: { handle: string; network: string }, position: number, nowIso: string) {
  const cols = {
    id: h.id,
    handle: p.handle,
    network: p.network,
    title: h.title,
    cover_url: h.cover_url,
    original_url: h.original_url,
    scraped_at: h.scraped_at || null,
    scraped_by: h.scraped_by,
    media: h.media,
    position,
    seen_at: nowIso,
    removed_at: null,
  };
  if (!prev) return { ...cols, first_seen_at: nowIso, copy_status: "pending" as CopyStatus, copy_attempts: 0 };
  const moved = !sameList(mediaUrls(prev.media), mediaUrls(h.media));
  return {
    ...cols,
    ...(prev.cover_url !== h.cover_url ? { cover_key: null } : {}),
    ...(moved ? { copy_status: "pending" as CopyStatus, copy_attempts: 0, copy_error: null } : { copy_status: prev.copy_status }),
  };
}

/** A profile's highlights as the agency answered them (all at once — no cursor): each written, the ones gone from the
 *  answer get removed_at. → the counts and the ids whose copy is pending. */
export async function upsertHighlights(
  admin: SupabaseClient,
  profile: { handle: string; network: string },
  highlights: TrendingHighlight[],
  nowIso = new Date().toISOString(),
): Promise<{ new: number; changed: number; removed: number; pending: string[] }> {
  const { data, error } = await admin.from("trending_highlights").select(HL_STATE_COLS).eq("handle", profile.handle).eq("network", profile.network);
  if (error) throw dbError(error, "highlights read");
  const prev = new Map(((data ?? []) as HighlightState[]).map((r) => [r.id, r]));
  // ids already stored under another profile are read too (an id is unique; the agency would not move one, but a row must not be duplicated)
  const others = highlights.map((h) => h.id).filter((id) => !prev.has(id));
  if (others.length) {
    const { data: d, error: e } = await admin.from("trending_highlights").select(HL_STATE_COLS).in("id", others);
    if (e) throw dbError(e, "highlights read");
    for (const r of (d ?? []) as HighlightState[]) prev.set(r.id, r);
  }
  const out = { new: 0, changed: 0, removed: 0, pending: [] as string[] };
  const rows = highlights.map((h, i) => {
    const had = prev.get(h.id) ?? null;
    const row = planHighlight(had, h, profile, i, nowIso);
    if (!had) out.new++;
    else if (!sameList(mediaUrls(had.media), mediaUrls(h.media))) out.changed++;
    if (row.copy_status === "pending" || (row.copy_status === "failed" && (had?.copy_attempts ?? 0) < MAX_COPY_ATTEMPTS)) out.pending.push(h.id);
    return row;
  });
  // rows that reset cover_key / the copy fields carry those columns; PostgREST wants one shape per upsert
  const shapes = new Map<string, Obj[]>();
  for (const r of rows) {
    const k = Object.keys(r).sort().join(",");
    shapes.set(k, [...(shapes.get(k) ?? []), r]);
  }
  for (const part of shapes.values()) {
    const { error: e } = await admin.from("trending_highlights").upsert(part, { onConflict: "id" });
    if (e) throw dbError(e, "highlights write");
  }
  const listed = new Set(highlights.map((h) => h.id));
  for (const r of prev.values()) {
    if (listed.has(r.id) || r.removed_at || r.handle !== profile.handle) continue;
    const { error: e } = await admin.from("trending_highlights").update({ removed_at: nowIso }).eq("id", r.id);
    if (e) throw dbError(e, "highlights remove");
    out.removed++;
  }
  return out;
}

// ── the copies' queue ────────────────────────────────────────────────────────────────────────────────────────────────

type StoreDeps = {
  trigger: (taskId: string, payload: unknown, options: Record<string, unknown>) => Promise<{ id: string }>;
  canTrigger: () => boolean;
  now: () => number;
};
let override: Partial<StoreDeps> | null = null;
/** The golden: a fake trigger / clock. null = the real ones. */
export function setStoreDeps(d: Partial<StoreDeps> | null): void {
  override = d;
}
const deps = (): StoreDeps => ({ trigger: triggerTask, canTrigger: () => !!process.env.TRIGGER_SECRET_KEY, now: () => Date.now(), ...(override ?? {}) });

/** the idempotency key of one chunk: its kind, a hash of its ids (sorted) and the hour — the same ids twice in an hour =
 *  one task (Trigger.dev answers the first one) */
export function copyKey(kind: CopyKind, ids: readonly string[], nowMs: number): string {
  const h = createHash("sha1").update([...ids].sort().join("\n")).digest("hex").slice(0, 20);
  return `trending-copy:${kind}:${h}:${Math.floor(nowMs / 3_600_000)}`;
}

let warned = false;
/** Queue the copies of these ids (items by default) — trending-copy tasks of ≤ 25 ids. → how many tasks were asked
 *  for. Never throws (a failed trigger is logged; the daily walk queues every pending copy again). `admin` is the
 *  caller's client (unused today: the queue is Trigger.dev's — kept in the signature so a caller never needs to know). */
export async function enqueueCopies(admin: SupabaseClient | null, ids: readonly string[], kind: CopyKind = "items"): Promise<number> {
  void admin;
  const d = deps();
  const list = [...new Set(ids.filter((s) => typeof s === "string" && s.length > 0))];
  if (!list.length) return 0;
  if (!d.canTrigger()) {
    if (!warned) console.info(`trending store: no TRIGGER_SECRET_KEY here — ${list.length} ${kind} copies left pending (the daily walk queues them)`);
    warned = true;
    return 0;
  }
  let asked = 0;
  for (const part of chunks(list, COPY_CHUNK)) {
    const payload: CopyPayload = kind === "items" ? { ids: part } : kind === "highlights" ? { highlights: part } : { avatars: part };
    try {
      await d.trigger(COPY_TASK_ID, payload, { idempotencyKey: copyKey(kind, part, d.now()), idempotencyKeyTTL: "1h", tags: ["trending-copy"] });
      asked++;
    } catch (e) {
      console.error(`trending store: queueing ${part.length} ${kind} copies failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return asked;
}

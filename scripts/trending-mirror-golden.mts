// Trending MIRROR golden (slice SY1, 2026-10-31 — opus5-changes/2026-10-31-trending-mirror/BRIEF.md "Gates"; docs/TRENDING.md
// "The mirror (SY1)"): offline, pure — no network (a fake agency), no database (an in-memory PostgREST), no Trigger.dev.
//   (a) the pure rules: readSync (abort on a malformed payload), planTrends, planItem's etag + force, libraryDirty (a first
//       etag never dirties, a changed one does, library_etag decides once present), planProfiles' guard
//   (b) a dry run writes NOTHING (not even the sync row), and plans what the real run then does
//   (c) the real run: missing → fetch + upsert; etag differs → fetch; equal → nothing; extra → soft delete; a library-bound
//       extra rechecked; a failed fetch never deletes; profiles (dirty, first etag, removed + cascaded); the library
//       REPLACED; account types (CRM ids, soft removal); model briefs; the copies, the ring, the sync row
//   (d) a second run with nothing changed does nothing
//   (e) the 50 % guard, per collection
//   (f) ≤ 10 libraries a run, the oldest mark first; a failed refresh stays dirty and deletes nothing
//   (g) library_etag in /sync decides
//   (h) abort: a malformed /sync, the sync log refusing kind 'mirror' (phase-bv not applied)
//   (i) profile.deleted's cascade (store.removeProfiles); the writers before phase-bv (sy1Write / sy1Read)
//   (j) the trends LIST FIRST (the fix after the first run, 2026-10-31 15:29Z — the per-id endpoint ≈ 20 s): the paged list
//       answers the fetch set; per-id only for the ids it lacks + the rechecks, ≤ 8 a run, 2 at once, the rest deferred;
//       the step's budget; ≤ 10 pages; a failed page falls back to per-id and deletes nothing; an equal etag is not written
//                                                                    npm run trending:mirror-golden   (exit 0 = N/N OK)
import type { SupabaseClient } from "@supabase/supabase-js";
import { LIBRARIES_PER_RUN, LIST_PAGES, PER_ID_CONCURRENCY, PER_ID_MAX, TREND_BUDGET_MS, mirror, planTrends, readSync, type MirrorDeps, type TrendState } from "@/lib/trending/mirror";
import { libraryDirty, planItem, planProfiles, removeProfiles, resetSy1Columns, sy1ColumnsMissing, upsertItems, upsertProfiles, type ItemState } from "@/lib/trending/store";
import { readItem, readProfile } from "@/lib/trending/shape";
import type { TrendingProfile } from "@/lib/trending/types";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
  }
}
const section = (s: string) => console.log(`· ${s}`);

type Row = Record<string, unknown>;
const AG = "https://ascensus-storage.example.workers.dev";
const T0 = "2026-10-31T15:17:00.000Z";
const OLD = "2026-10-30T05:00:00.000Z";
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// ── a tiny in-memory PostgREST ──────────────────────────────────────────────────────────────────────────────────────

type DbOpts = { missing?: Record<string, string[]>; missingTables?: string[]; refuseKind?: string };
function fakeDb(init: Record<string, Row[]>, o: DbOpts = {}) {
  const tables: Record<string, Row[]> = {};
  for (const [k, v] of Object.entries(init)) tables[k] = clone(v);
  const writes: string[] = [];
  const PK: Record<string, string[]> = { trending_profiles: ["handle", "network"] };
  let seq = 0;
  const cmp = (a: unknown, b: unknown): number => {
    if (typeof a === "number" && typeof b === "number") return a - b;
    const da = Date.parse(String(a));
    const db = Date.parse(String(b));
    if (Number.isFinite(da) && Number.isFinite(db)) return da - db;
    return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
  };
  const from = (table: string) => {
    const rows = () => (tables[table] ??= []);
    const filters: ((r: Row) => boolean)[] = [];
    const named: string[] = [];
    let op: "select" | "insert" | "upsert" | "update" | "delete" = "select";
    let payload: Row | Row[] | null = null;
    let cols = "*";
    let returning = false;
    let single = false;
    let counting = false;
    let onConflict: string[] | null = null;
    let ignoreDup = false;
    const orders: { c: string; asc: boolean }[] = [];
    let win: [number, number] | null = null;
    let lim: number | null = null;
    const f = (c: string, test: (r: Row) => boolean) => {
      named.push(c);
      filters.push(test);
      return b;
    };
    const list = (): Row[] => (Array.isArray(payload) ? payload : payload ? [payload] : []);
    const run = () => {
      if (o.missingTables?.includes(table)) return { data: null, error: { code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache` } };
      const cs = [...(op === "select" ? cols.split(",").map((c) => c.trim()) : []), ...named, ...list().flatMap((p) => Object.keys(p))];
      const miss = cs.find((c) => o.missing?.[table]?.includes(c));
      if (miss) {
        return op === "select" || named.includes(miss)
          ? { data: null, error: { code: "42703", message: `column ${table}.${miss} does not exist` } }
          : { data: null, error: { code: "PGRST204", message: `Could not find the '${miss}' column of '${table}' in the schema cache` } };
      }
      let m = rows().filter((r) => filters.every((t) => t(r)));
      if (op === "select") {
        for (const { c, asc } of [...orders].reverse()) m = [...m].sort((a, z) => (asc ? 1 : -1) * cmp(a[c], z[c]));
        if (win) m = m.slice(win[0], win[1] + 1);
        if (lim !== null) m = m.slice(0, lim);
        if (counting) return { data: m.map((r) => clone(r)), count: m.length, error: null };
        return { data: single ? clone(m[0] ?? null) : m.map((r) => clone(r)), error: null };
      }
      if (op === "insert") {
        if (table === "trending_sync" && o.refuseKind && list().some((p) => p.kind === o.refuseKind)) {
          return { data: null, error: { code: "23514", message: 'new row for relation "trending_sync" violates check constraint "trending_sync_kind_check"' } };
        }
        const made = list().map((p) => ({ ...(table === "trending_sync" ? { id: `sync-${++seq}`, started_at: T0, finished_at: null } : {}), ...p }));
        rows().push(...made);
        writes.push(`insert ${table} ${made.length}`);
        return { data: single ? { id: made[0].id } : made.map((r) => clone(r)), error: null };
      }
      if (op === "upsert") {
        const keys = onConflict ?? PK[table] ?? ["id"];
        for (const p of list()) {
          const had = rows().find((r) => keys.every((k) => r[k] === p[k]));
          if (had && !ignoreDup) Object.assign(had, p);
          else if (!had) rows().push({ ...p });
        }
        writes.push(`upsert ${table} ${list().length}`);
        return { data: null, error: null };
      }
      if (op === "update") {
        for (const r of m) Object.assign(r, payload);
        writes.push(`update ${table} {${Object.keys(payload as Row).sort().join(",")}} ${m.length}`);
        return { data: returning ? m.map((r) => ({ id: r.id, handle: r.handle })) : null, error: null };
      }
      tables[table] = rows().filter((r) => !m.includes(r));
      writes.push(`delete ${table} ${m.length}`);
      return { data: null, error: null };
    };
    const b = {
      select(c?: string, opt?: { count?: string }) {
        if (op === "select") cols = c ?? "*";
        else returning = true;
        if (opt?.count) counting = true;
        return b;
      },
      insert: (p: Row | Row[]) => ((op = "insert"), (payload = p), b),
      upsert(p: Row | Row[], opt?: { onConflict?: string; ignoreDuplicates?: boolean }) {
        op = "upsert";
        payload = p;
        onConflict = opt?.onConflict ? opt.onConflict.split(",").map((k) => k.trim()) : null;
        ignoreDup = !!opt?.ignoreDuplicates;
        return b;
      },
      update: (p: Row) => ((op = "update"), (payload = p), b),
      delete: () => ((op = "delete"), b),
      eq: (c: string, v: unknown) => f(c, (r) => r[c] === v),
      neq: (c: string, v: unknown) => f(c, (r) => r[c] !== v),
      in: (c: string, v: unknown[]) => f(c, (r) => v.includes(r[c])),
      is: (c: string, v: null) => f(c, (r) => (r[c] ?? null) === v),
      // `not(c, "is", null)` — the only not() the mirror writes
      not: (c: string) => f(c, (r) => (r[c] ?? null) !== null),
      gt: (c: string, v: unknown) => f(c, (r) => r[c] != null && cmp(r[c], v) > 0),
      gte: (c: string, v: unknown) => f(c, (r) => r[c] != null && cmp(r[c], v) >= 0),
      lt: (c: string, v: unknown) => f(c, (r) => r[c] != null && cmp(r[c], v) < 0),
      lte: (c: string, v: unknown) => f(c, (r) => r[c] != null && cmp(r[c], v) <= 0),
      order: (c: string, opt?: { ascending?: boolean }) => (orders.push({ c, asc: opt?.ascending !== false }), b),
      range: (a: number, z: number) => ((win = [a, z]), b),
      limit: (n: number) => ((lim = n), b),
      single: () => ((single = true), b),
      then(resolve: (v: unknown) => void, reject: (e: unknown) => void) {
        try {
          resolve(run());
        } catch (e) {
          reject(e);
        }
      },
    };
    return b;
  };
  return { admin: { from } as unknown as SupabaseClient, tables, writes };
}

// ── a fake agency ───────────────────────────────────────────────────────────────────────────────────────────────────

const item = (id: string, over: Row = {}): Row => ({
  id,
  type: "reel",
  network: "telegram",
  country: "US",
  status: "todo",
  source: "telegram",
  profile: null,
  author_handle: "lina",
  original_url: "",
  caption: null,
  notes: [],
  tags: [],
  models: [],
  models_done: [],
  added_by: "Adam",
  created_at: "2026-10-30T10:00:00.000Z",
  updated_at: "2026-10-30T11:00:00.000Z",
  media: [{ kind: "video", url: `${AG}/${encodeURIComponent(id)}.mp4`, content_type: "video/mp4" }],
  etag: `e-${id}`,
  ...over,
});
const libItem = (id: string, handle: string, over: Row = {}): Row => item(id, { network: "instagram", source: "profile", profile: { handle }, author_handle: handle, ...over });
const profileRaw = (handle: string, over: Row = {}): Row => ({
  id: `instagram:${handle}`,
  handle,
  network: "instagram",
  name: handle,
  avatar_url: null,
  country: "US",
  reel_count: 1,
  post_count: 0,
  last_check_at: OLD,
  status: "ready",
  models: [],
  updated_at: OLD,
  added_at: OLD,
  added_by: "Adam",
  auto_follow: true,
  state: "active",
  error: null,
  note: { text: "good reels", by: "Adam", at: OLD },
  account_types: [],
  etag: `p-${handle}`,
  ...over,
});
const highlight = (id: string, n = 1): Row => ({ id, title: "Highlights", cover_url: null, original_url: "", scraped_at: OLD, scraped_by: "bot", media: [{ kind: "image", url: `${AG}/h/${id}-${n}.jpg`, content_type: "image/jpeg" }] });
const UUID1 = "c131c122-3267-450e-8d13-91f4542378a6";
const UUID3 = "0f6a0f1e-0000-4000-8000-000000000003";
const CRM2 = "crm:DE:ce794d1a-cad";
const accountType = (id: string, name: string, country = "US"): Row => ({ id, name, country, position: 0, models: [], personal: false, notion_url: null, profiles: [], links_not_imported: [], created_at: OLD, updated_at: OLD, etag: `a-${id}` });
const brief = (id: string): Row => ({ id, country: id.split(":")[0], model: id.split(":")[1], brief: "…", notes: [], account_types: [], other_good_accounts: [], synced_at: OLD, etag: `b-${id}` });

type Agency = {
  trending: Row[];
  /** what /api/v1/trending/{id} answers beyond the listed ones (a recheck); null = 404 */
  byId: Record<string, Row | null>;
  /** listed ids /api/v1/trending/{id} answers 404 for */
  gone: Set<string>;
  /** listed ids the paged list (/api/v1/trending?status=all) leaves out — they go by id */
  listOmit?: Set<string>;
  /** the list's page size whatever the `limit` asked (to walk many pages) */
  listPageSize?: number;
  /** called on every per-id GET (a golden moves its clock here) */
  onPerId?: () => void;
  throwsFor: Set<string>;
  profiles: Row[];
  /** /sync's profile entries' extra keys (library_etag) by handle */
  syncProfileExtra: Record<string, Row>;
  libs: Record<string, { reels: Row[]; posts: Row[]; highlights: Row[] }>;
  /** profiles whose /highlights answers 404 (their reels and posts answer) */
  highlights404?: Set<string>;
  /** VL1: /api/v1/sync/profiles/{id}?full=1 answers from `libs` (otherwise 404 → the pages) */
  syncLibs?: boolean;
  accountTypes: Row[];
  briefs: Row[];
  syncOverride?: Row;
};
function fakeAgency(a: Agency) {
  const asked: string[] = [];
  const flight = { now: 0, max: 0 };
  const get = async (path: string): Promise<unknown | null> => {
    asked.push(path);
    const [p, qs] = path.split("?");
    const sp = new URLSearchParams(qs ?? "");
    if (a.throwsFor.has(p)) throw new Error("The agency feed didn't answer within 15 s.");
    if (p === "/api/v1/sync") {
      return (
        a.syncOverride ?? {
          generated_at: T0,
          routes: {},
          meta: { etag: "m" },
          trending: a.trending.map((t) => ({ id: t.id, status: t.status, updated_at: t.updated_at, etag: t.etag })),
          profiles: a.profiles.map((x) => ({ id: x.id, handle: x.handle, network: x.network, updated_at: x.updated_at, etag: x.etag, ...(a.syncProfileExtra[String(x.handle)] ?? {}) })),
          account_types: a.accountTypes.map((t) => ({ id: t.id, country: t.country, updated_at: t.updated_at, etag: t.etag })),
          model_briefs: a.briefs.map((b) => ({ id: b.id, country: b.country, model: b.model, etag: b.etag })),
        }
      );
    }
    if (p === "/api/v1/trending") {
      const all = a.trending.filter((t) => !a.listOmit?.has(String(t.id)));
      const at = Number(sp.get("cursor") ?? 0);
      const n = a.listPageSize ?? Number(sp.get("limit") ?? 50);
      return { items: clone(all.slice(at, at + n)), next_cursor: at + n < all.length ? String(at + n) : null, total: all.length };
    }
    const one = /^\/api\/v1\/trending\/(.+)$/.exec(p);
    if (one) {
      // a per-id GET: slow in real life (≈ 20 s) — here it yields, so the lanes overlap and the in-flight count is real
      a.onPerId?.();
      flight.now++;
      flight.max = Math.max(flight.max, flight.now);
      await new Promise((r) => setTimeout(r, 2));
      flight.now--;
      const id = decodeURIComponent(one[1]);
      const listed = a.trending.find((t) => t.id === id);
      const x = a.gone.has(id) ? null : (listed ?? a.byId[id] ?? null);
      return x ? { item: clone(x) } : null;
    }
    if (p === "/api/v1/profiles") return { profiles: clone(a.profiles) };
    const syncLib = /^\/api\/v1\/sync\/profiles\/([^/]+)$/.exec(p);
    if (syncLib) {
      if (!a.syncLibs || sp.get("full") !== "1") return null;
      const id = decodeURIComponent(syncLib[1]);
      const h = id.split(":")[1] ?? "";
      const l = a.libs[h];
      if (!l) return null;
      // the CRM's answer: full items (as /reels and /posts, minus profile_models), the highlights as /highlights's
      return { profile: { id, handle: h, network: "instagram" }, reels: clone(l.reels), posts: clone(l.posts), highlights: clone(l.highlights) };
    }
    const lib = /^\/api\/v1\/profiles\/([^/]+)\/(reels|posts|highlights)$/.exec(p);
    if (lib) {
      const h = decodeURIComponent(lib[1]);
      const l = a.libs[h];
      if (!l) return null;
      if (lib[2] === "highlights") return a.highlights404?.has(h) ? null : { profile: { handle: h, network: "instagram" }, highlights: clone(l.highlights), total: l.highlights.length };
      const all = l[lib[2] as "reels" | "posts"];
      const at = Number(sp.get("cursor") ?? 0);
      const n = Number(sp.get("limit") ?? 100);
      const page = all.slice(at, at + n);
      return { profile: { handle: h, network: "instagram" }, items: clone(page), next_cursor: at + n < all.length ? String(at + n) : null, total: all.length };
    }
    if (p === "/api/v1/account-types") return { account_types: clone(a.accountTypes), synced_at: { US: OLD } };
    if (p === "/api/v1/model-briefs") return { model_briefs: clone(a.briefs) };
    return null;
  };
  return { get, asked, flight };
}

const depsOf = (get: MirrorDeps["get"], clock: { t: number }, sink: { logs: string[]; rings: number; queued: { kind: string; ids: string[] }[] }): Partial<MirrorDeps> => ({
  get,
  now: () => clock.t,
  log: (l) => void sink.logs.push(l),
  ring: async () => void sink.rings++,
  enqueue: async (_a, ids, kind) => (sink.queued.push({ kind, ids: [...ids].sort() }), 1),
});
const sinkOf = () => ({ logs: [] as string[], rings: 0, queued: [] as { kind: string; ids: string[] }[] });

// the stored rows (as the walk / the webhook left them)
const storedItem = (raw: Row, over: Row = {}): Row => {
  const it = readItem(raw, undefined, { keepEmpty: true })!;
  return {
    id: it.id,
    type: it.type,
    network: it.network,
    country: it.country,
    source: it.source ?? "telegram",
    status: it.status,
    profile_handle: it.profile?.handle ?? null,
    caption: it.caption,
    tags: it.tags,
    models: it.models,
    models_done: it.models_done,
    profile_models: null,
    unavailable_reason: null,
    agency_created_at: it.created_at,
    agency_updated_at: it.updated_at,
    media: it.media,
    media_count: it.media.length,
    copy_status: it.source === "profile" ? "lazy" : "done",
    copy_attempts: 0,
    files: null,
    raw,
    etag: raw.etag ?? null,
    deleted_at: null,
    first_seen_at: OLD,
    seen_at: OLD,
    ...over,
  };
};
const storedProfile = (raw: Row, i: number, over: Row = {}): Row => ({
  handle: raw.handle,
  network: raw.network,
  avatar_url: null,
  avatar_key: null,
  raw,
  position: i,
  removed_at: null,
  etag: raw.etag,
  library_etag: null,
  library_dirty_at: null,
  seen_at: OLD,
  ...over,
});

// ═════════════════════════════════════════════════════════════════════════════════════════════════════════════════════

section("(a) the pure rules");
{
  check("a: readSync — the four lists + generated_at", (() => {
    const r = readSync({ generated_at: T0, trending: [{ id: "t1", etag: "x" }, { id: "" }], profiles: [{ id: "instagram:lina", etag: "p" }], account_types: [], model_briefs: [] });
    return "error" in r ? r.error : [r.trending, r.profiles, r.skipped];
  })(), [[{ id: "t1", etag: "x" }], [{ id: "instagram:lina", etag: "p", handle: "lina", network: "instagram" }], 1]);
  check("a: readSync — library_etag only when the entry carries the key", (() => {
    const r = readSync({ generated_at: T0, trending: [], profiles: [{ id: "instagram:a", etag: "p", library_etag: "L" }, { id: "instagram:b", etag: "p" }], account_types: [], model_briefs: [] });
    return "error" in r ? r.error : r.profiles.map((p) => ("library_etag" in p ? p.library_etag : "absent"));
  })(), ["L", "absent"]);
  const bad = (d: unknown) => {
    const r = readSync(d);
    return "error" in r ? r.error : "read";
  };
  check("a: readSync — no generated_at → the abort's words", bad({ trending: [], profiles: [], account_types: [], model_briefs: [] }), "the sync answer is malformed (no generated_at) — nothing written");
  check("a: readSync — a list missing → the abort's words", bad({ generated_at: T0, trending: [], profiles: [], account_types: [] }), "the sync answer is malformed (no model_briefs list) — nothing written");
  check("a: readSync — not JSON / null → the abort", bad(null).startsWith("the sync answer is malformed"), true);

  const st = (id: string, over: Partial<TrendState> = {}): TrendState => ({ id, etag: `e-${id}`, deleted_at: null, source: "telegram", profile_handle: null, ...over });
  const ours = new Map<string, TrendState>([
    ["same", st("same")],
    ["moved", st("moved", { etag: "old" })],
    ["none", st("none", { etag: null })],
    ["gone", st("gone", { deleted_at: OLD })],
    ["lib", st("lib", { source: "profile", profile_handle: "lina" })],
  ]);
  const listed = ["same", "moved", "none", "gone", "lib", "new"].map((id) => ({ id, etag: `e-${id}` }));
  const live = [...ours.values()].filter((r) => !r.deleted_at && r.source !== "profile").map((r) => ({ id: r.id, profile_handle: r.profile_handle }));
  const p = planTrends(listed, ours, [...live, { id: "extra", profile_handle: null }, { id: "extra-lib", profile_handle: "lina" }]);
  check("a: planTrends — equal → nothing; etag differs / none stored / deleted here / a library row / missing → fetched, with the reason", p.fetch, [
    { id: "moved", why: "etag" }, { id: "none", why: "no etag" }, { id: "gone", why: "deleted" }, { id: "lib", why: "library" }, { id: "new", why: "new" },
  ]);
  check("a: planTrends — an extra → unlisted (KP1: kept, never deleted); an extra that sits in a library → recheck", [p.unlisted, p.recheck, p.guard], [["extra"], ["extra-lib"], null]);
  check("a: planTrends — full → every listed id refetched (the equal one too)", planTrends(listed, ours, live, { full: true }).fetch.find((f) => f.id === "same"), { id: "same", why: "full" });
  const g = planTrends([{ id: "same", etag: "e-same" }], ours, [...live, { id: "x1", profile_handle: null }, { id: "x2", profile_handle: null }]);
  check("a: planTrends — the guard: 1 listed of 5 live → nothing deleted, the words", [g.unlisted, g.recheck, /trends: the list holds 1, under half of the 5/.test(g.guard ?? "")], [[], [], true]);
  check("a: planTrends — an empty list counts nothing", planTrends([], ours, live).unlisted, []);

  // planItem — the etag rules (SY1)
  const raw = item("t1", { etag: "e2" });
  const it = readItem(raw)!;
  const prevOf = (over: Partial<ItemState> = {}): ItemState => ({
    id: "t1", agency_updated_at: it.updated_at, media: it.media, copy_status: "done", copy_attempts: 0, profile_handle: null, source: "telegram", status: "todo",
    models: [], models_done: [], tags: [], caption: null, unavailable_reason: null, profile_models: null, deleted_at: null, etag: "e2", ...over,
  });
  check("a: planItem — same fields, same etag → seen", planItem(prevOf(), it, raw, {}, T0).kind, "seen");
  check("a: planItem — same fields, a CHANGED etag → update (written, etag stored)", (() => { const x = planItem(prevOf({ etag: "e1" }), it, raw, {}, T0); return [x.kind, x.kind === "update" && x.row.etag]; })(), ["update", "e2"]);
  check("a: planItem — same fields, a FIRST etag (none stored) → seen for the walk / the webhook (no rewrite of every row)", planItem(prevOf({ etag: null }), it, raw, {}, T0).kind, "seen");
  check("a: planItem — …but an update under force (the mirror's refetch stores it)", planItem(prevOf({ etag: null }), it, raw, {}, T0, { force: true }).kind, "update");
  check("a: planItem — etag not read (phase-bv not applied) → not compared", planItem(prevOf({ etag: undefined }), it, raw, {}, T0, { force: true }).kind, "seen");
  const older = readItem({ ...raw, updated_at: "2026-10-30T09:00:00.000Z", caption: "new words", etag: "e3" })!;
  check("a: planItem — an OLDER stamp → seen (the walk's rule) …", planItem(prevOf(), older, raw, {}, T0).kind, "seen");
  check("a: planItem — …but force writes it: compare etags, never dates", (() => { const x = planItem(prevOf(), older, { ...raw, etag: "e3" }, {}, T0, { force: true }); return [x.kind, x.kind === "update" && x.row.caption]; })(), ["update", "new words"]);

  // libraryDirty
  check("a: libraryDirty — a profile new to us → dirty", libraryDirty(null, { etag: "p1" }), true);
  check("a: libraryDirty — a FIRST etag (none stored) never dirties", libraryDirty({ etag: null }, { etag: "p1" }), false);
  check("a: libraryDirty — etag not read (phase-bv not applied) → never", libraryDirty({}, { etag: "p1" }), false);
  check("a: libraryDirty — the same etag → clean; a changed one → dirty", [libraryDirty({ etag: "p1" }, { etag: "p1" }), libraryDirty({ etag: "p1" }, { etag: "p2" })], [false, true]);
  check("a: libraryDirty — library_etag present: the profile etag alone no longer dirties", libraryDirty({ etag: "p1", library_etag: "L1" }, { etag: "p2", library_etag: "L1" }), false);
  check("a: libraryDirty — library_etag changed → dirty; its first value → never", [libraryDirty({ etag: "p1", library_etag: "L1" }, { etag: "p1", library_etag: "L2" }), libraryDirty({ etag: "p1", library_etag: null }, { etag: "p2", library_etag: "L1" })], [true, false]);
  check("a: libraryDirty — a stored library_etag keeps a row WITHOUT one (the walk's /profiles, the webhook) from dirtying on the profile etag", libraryDirty({ etag: "p1", library_etag: "L1" }, { etag: "p2" }), false);

  // planProfiles
  const prof = (h: string, over: Row = {}) => ({ profile: readProfile(profileRaw(h, over)) as TrendingProfile, raw: profileRaw(h, over) });
  const prev = ["a", "b", "c", "d"].map((h, i) => storedProfile(profileRaw(h), i)) as unknown as Parameters<typeof planProfiles>[0];
  const pp = planProfiles(prev, [prof("a"), prof("b", { etag: "changed" }), prof("e")], T0);
  check("a: planProfiles — counts: e new, b changed; dirty b (changed) + e (new); c, d unlisted (KP1: kept)", [pp.new, pp.changed, pp.dirty, pp.unlisted.map((r) => r.handle), pp.guard], [1, 1, 2, ["c", "d"], null]);
  check("a: planProfiles — the row keeps the /profiles fields + etag (SY1)", (({ agency_id, added_by, auto_follow, state, note, etag }) => ({ agency_id, added_by, auto_follow, state, note, etag }))(pp.rows[0] as Row), { agency_id: "instagram:a", added_by: "Adam", auto_follow: true, state: "active", note: { text: "good reels", by: "Adam", at: OLD }, etag: "p-a" });
  check("a: planProfiles — `keep` (the /sync list) saves a profile /profiles left out", planProfiles(prev, [prof("a"), prof("b"), prof("c")], T0, new Set(["instagram:d"])).unlisted, []);
  check("a: planProfiles — the guard: 1 listed of 4 live → nothing counted", (() => { const x = planProfiles(prev, [prof("a")], T0); return [x.unlisted, /profiles: the list holds 1, under half of the 4/.test(x.guard ?? "")]; })(), [[], true]);
  check("a: planProfiles — an already dirty library keeps its older mark (oldest first)", (() => {
    const x = planProfiles([storedProfile(profileRaw("a"), 0, { library_dirty_at: OLD })] as never, [prof("a", { etag: "changed" })], T0);
    return [x.rows[0].library_dirty_at, x.dirty];
  })(), [OLD, 0]);
  check("a: planProfiles — a removed profile listed again comes back, its library dirty", (() => {
    const x = planProfiles([storedProfile(profileRaw("a"), 0, { removed_at: OLD })] as never, [prof("a")], T0);
    return [x.rows[0].removed_at, x.rows[0].library_dirty_at];
  })(), [null, T0]);
}

// ── the scenario: ours as the walk + the webhook left it, Trend Hub as it is now ────────────────────────────────────
const agencyNow = (): Agency => ({
  trending: [
    item("T1"),
    item("T2", { caption: "the agency changed the words", updated_at: "2026-10-31T09:00:00.000Z" }),
    item("T3"),
    item("T4"),
    item("T5"),
    item("T6"),
    item("T9-trend-by-p5", { profile: null }),
  ],
  byId: { X2: libItem("X2", "p2", { updated_at: "2026-10-31T10:00:00.000Z" }) }, // X3: 404
  gone: new Set(["T6"]),
  listOmit: new Set(["T5", "T6"]),
  throwsFor: new Set(["/api/v1/trending/T5"]),
  profiles: [profileRaw("p1"), profileRaw("p2", { etag: "p-p2-v2" }), profileRaw("p3"), profileRaw("p4")],
  syncProfileExtra: {},
  libs: {
    p2: { reels: [libItem("L1", "p2"), libItem("L3", "p2")], posts: [], highlights: [highlight("H-new")] },
    p4: { reels: [libItem("L4", "p4")], posts: [], highlights: [] },
  },
  accountTypes: [accountType(UUID1, "viral seedance reels"), accountType(CRM2, "viral reels", "DE")],
  briefs: [brief("US:aria"), brief("FR:valentine")],
});
const oursNow = (): Record<string, Row[]> => {
  const T6 = item("T6");
  return {
    trending_items: [
      storedItem(item("T1")),
      storedItem(item("T2"), { etag: "old" }),
      storedItem(item("T4"), { etag: null }),
      storedItem(T6, { etag: "old" }),
      storedItem(item("X1")),
      storedItem(item("X2"), { profile_handle: "p2" }),
      storedItem(item("X3"), { profile_handle: "p2" }),
      storedItem(libItem("L1", "p2")),
      storedItem(libItem("L2", "p2")),
      storedItem(libItem("L9", "p5")),
      storedItem(item("T9-trend-by-p5"), { profile_handle: "p5" }),
    ],
    trending_profiles: [
      storedProfile(profileRaw("p1"), 0),
      storedProfile(profileRaw("p2"), 1),
      storedProfile(profileRaw("p3"), 2, { etag: null }),
      storedProfile(profileRaw("p5"), 3),
    ],
    trending_highlights: [
      { id: "H-old", handle: "p2", network: "instagram", media: [], cover_url: null, scraped_at: OLD, copy_status: "done", copy_attempts: 0, removed_at: null },
      { id: "H9", handle: "p5", network: "instagram", media: [], cover_url: null, scraped_at: OLD, copy_status: "done", copy_attempts: 0, removed_at: null },
    ],
    trending_account_types: [
      { id: UUID1, name: "viral seedance reels", country: "US", position: 0, models: [], notion_url: null, profiles: [], links: [], agency_created_at: OLD, agency_updated_at: OLD, seen_at: OLD, etag: `a-${UUID1}`, removed_at: null },
      { id: UUID3, name: "gone on their side", country: "US", position: 1, models: [], notion_url: null, profiles: [], links: [], agency_created_at: OLD, agency_updated_at: OLD, seen_at: OLD, etag: "a-3", removed_at: null },
    ],
    trending_model_briefs: [
      { id: "US:aria", etag: "b-US:aria", deleted_at: null, raw: {} },
      { id: "US:old", etag: "b-old", deleted_at: null, raw: {} },
    ],
    trending_sync: [],
  };
};
const live = (rows: Row[], col = "deleted_at") => rows.filter((r) => !r[col]).map((r) => String(r.id ?? r.handle)).sort();

section("(b) a dry run writes nothing");
{
  resetSy1Columns();
  const db = fakeDb(oursNow());
  const ag = fakeAgency(agencyNow());
  const sink = sinkOf();
  const r = await mirror(db.admin, { dryRun: true }, depsOf(ag.get, { t: Date.parse(T0) }, sink));
  check("b: dry run — NOTHING written (no sync row, no row of any table), nothing queued, no ring", [db.writes, sink.queued, sink.rings, r.syncId], [[], [], 0, null]);
  check("b: dry run — only the lists were read from the agency, the trends' paged list included (no per-id GET, no library)", ag.asked, ["/api/v1/sync", "/api/v1/trending?status=all&limit=100", "/api/v1/profiles", "/api/v1/account-types", "/api/v1/model-briefs"]);
  check("b: dry run — the trends' transport: 3 of the 5 in the list (1 page), 4 by id (T5, T6 + the 2 rechecks), none deferred", r.trends && [r.trends.found_in_list, r.trends.pages, r.trends.per_id, r.trends.deferred], [3, 1, 4, 0]);
  check("b: dry run — the trends' plan", r.trends && [r.trends.listed, r.trends.live, r.trends.fetch, r.trends.fetch_why, r.trends.unlisted, r.trends.recheck], [7, 8, 5, "2 etag · 2 new · 1 no etag", 1, 2]);
  check("b: dry run — the profiles' plan (p4 new, p2 changed, p3 first etag; p2 + p4 to mark dirty; p5 no longer listed — kept)", r.profiles && [r.profiles.new, r.profiles.changed, r.profiles.first_etag, r.profiles.dirty, r.profiles.unlisted], [1, 1, 1, 2, 1]);
  check("b: dry run — the libraries it would take", r.libraries?.picked, ["instagram:p2", "instagram:p4"]);
  check("b: dry run — account types (the CRM id new, one to remove) and briefs (one new, one to delete)", [r.account_types && [r.account_types.new, r.account_types.to_remove], r.model_briefs && [r.model_briefs.new, r.model_briefs.to_delete]], [[1, 1], [1, 1]]);
  check("b: dry run — the tables as they were", JSON.stringify(db.tables) === JSON.stringify(fakeDb(oursNow()).tables), true);
}

section("(c) the real run");
const run1 = fakeDb(oursNow());
const clock1 = { t: Date.parse(T0) };
const sink1 = sinkOf();
const ag1 = fakeAgency(agencyNow());
const r1 = await mirror(run1.admin, {}, depsOf(ag1.get, clock1, sink1));
{
  const items = new Map(run1.tables.trending_items.map((r) => [String(r.id), r]));
  check("c: trends — the counts (T3 new; T2 / T4 / X2 changed; T5 threw, T6 404 → failed; X1, X3 no longer listed — kept)", r1.trends && [r1.trends.fetched, r1.trends.new, r1.trends.changed, r1.trends.failed, r1.trends.unlisted_kept], [4, 1, 3, 2, 2]);
  check("c: trends — equal (T1) → not fetched", ag1.asked.includes("/api/v1/trending/T1"), false);
  check("c: trends — missing (T3) → fetched + inserted with its etag", [items.get("T3")?.etag, items.get("T3")?.copy_status], ["e-T3", "pending"]);
  check("c: trends — etag differs (T2) → fetched, overwritten (the new caption, the new etag)", [items.get("T2")?.caption, items.get("T2")?.etag], ["the agency changed the words", "e-T2"]);
  check("c: trends — no etag stored (T4) → fetched, the etag stored (force)", items.get("T4")?.etag, "e-T4");
  check("c: trends — a failed refetch never deletes: T6 (404) live with its old etag; T5 (threw) never created", [items.get("T6")?.deleted_at, items.get("T6")?.etag, items.has("T5")], [null, "old", false]);
  check("c: trends — the failures in the words", /trends: 2 refetches failed · .*(T5: .*T6: 404|T6: 404.*T5: )/.test(r1.errors.join(" · ")), true);
  check("c: trends — the list first: T2, T3, T4 from its one page; by id only T5, T6 (the list lacks them) and the rechecks X2, X3", [
    r1.trends && [r1.trends.pages, r1.trends.found_in_list, r1.trends.per_id, r1.trends.deferred], ag1.asked.filter((x) => x.startsWith("/api/v1/trending/")).sort(),
  ], [[1, 3, 4, 0], ["/api/v1/trending/T5", "/api/v1/trending/T6", "/api/v1/trending/X2", "/api/v1/trending/X3"]]);
  check(`c: trends — at most ${PER_ID_CONCURRENCY} per-id GETs at once`, ag1.flight.max <= PER_ID_CONCURRENCY && ag1.flight.max > 0, true);
  check("c/KP1: trends — an extra (X1, no longer listed by the agency) → KEPT visible, untouched", [items.get("X1")?.deleted_at, items.has("X1")], [null, true]);
  check("c: trends — an extra in a library answered as a library item (X2) → back in its library, live", [items.get("X2")?.source, items.get("X2")?.deleted_at, items.get("X2")?.profile_handle], ["profile", null, "p2"]);
  check("c/KP1: trends — an extra in a library the agency answers 404 for (X3) → KEPT visible", items.get("X3")?.deleted_at, null);
  check("c: trends — the new trend's copy queued (eager), once", sink1.queued.filter((q) => q.kind === "items"), [{ kind: "items", ids: ["T3"] }]);
  check("c: trends — one ring (a trend was created)", [sink1.rings, r1.rang], [1, true]);

  const profiles = new Map(run1.tables.trending_profiles.map((r) => [String(r.handle), r]));
  check("c: profiles — p4 new; p2's etag changed → dirty, then refreshed (clean); p3's first etag stored, never dirty", [profiles.has("p4"), profiles.get("p2")?.etag, profiles.get("p3")?.etag, profiles.get("p3")?.library_dirty_at ?? null], [true, "p-p2-v2", "p-p3", null]);
  check("c: profiles — the counts", r1.profiles && [r1.profiles.new, r1.profiles.changed, r1.profiles.first_etag, r1.profiles.dirty, r1.profiles.unlisted], [1, 1, 1, 2, 1]);
  check("c/KP1: profiles — p5 (no longer listed) KEPT visible: no removed_at, its library item and highlight visible, its trend untouched", [
    profiles.get("p5")?.removed_at, items.get("L9")?.deleted_at, run1.tables.trending_highlights.find((h) => h.id === "H9")?.removed_at, items.get("T9-trend-by-p5")?.deleted_at,
  ], [null, null, null, null]);
  check("c: profiles — the /profiles fields kept", (({ agency_id, state, auto_follow }) => ({ agency_id, state, auto_follow }))(profiles.get("p4") as Row), { agency_id: "instagram:p4", state: "active", auto_follow: true });

  check("c: libraries — p2 and p4 refreshed (the dirty ones), both clean after", [r1.libraries?.picked, r1.libraries?.refreshed, profiles.get("p2")?.library_dirty_at, profiles.get("p4")?.library_dirty_at], [["instagram:p2", "instagram:p4"], 2, null, null]);
  check("c/KP1: libraries — L2 (no longer in p2's reels) KEPT visible, its last sighting older; L1 kept; L3 + L4 new (lazy)", [items.get("L2")?.deleted_at, String(items.get("L2")?.seen_at) < T0, items.get("L1")?.deleted_at, run1.tables.trending_items.find((r) => r.id === "L3")?.copy_status, run1.tables.trending_items.find((r) => r.id === "L4")?.copy_status], [null, true, null, "lazy", "lazy"]);
  check("c/KP1: libraries — the highlights: H-old (no longer listed) KEPT visible, H-new stored, its copy queued", [run1.tables.trending_highlights.find((h) => h.id === "H-old")?.removed_at, run1.tables.trending_highlights.find((h) => h.id === "H-new")?.removed_at, sink1.queued.find((q) => q.kind === "highlights")?.ids], [null, null, ["H-new"]]);
  // OP6 (12-08) repin 1 → 2: the refresh counts by the ids it read. L2 and X2 are p2 reels its listing no longer holds;
  // X2 was stamped by this run's trend recheck (the frozen test clock = the refresh's start), which the old stamp count
  // skipped — on a real clock that stamp is older than the refresh's start and the old count held 2 as well
  check("c: libraries — the counts", r1.libraries && [r1.libraries.items_new, r1.libraries.items_unseen_kept, r1.libraries.highlights_unlisted_kept], [2, 2, 1]);
  check("c: libraries — the refresh stamps a listed, unchanged row only when stale: L1 (stamped at OLD, a day before) keeps its stamp", String(items.get("L1")?.seen_at) < T0, true);
  // VL1 repin: the sync answer first (this fake answers it 404 → the pages, as before); LIBRARY_LANES at a time, so the two
  // libraries' reads interleave — each one's own order is checked
  const libReads = (h: string) => ag1.asked.filter((p) => p.startsWith(`/api/v1/profiles/${h}/`)).map((p) => p.split("?")[0]);
  check("c: libraries — the one sync answer asked first, then (404 here) a whole library read to the end (reels, posts, highlights of each)", [
    ag1.asked.filter((p) => p.startsWith("/api/v1/sync/profiles/")), libReads("p2"), libReads("p4"),
  ], [
    ["/api/v1/sync/profiles/instagram%3Ap2?full=1", "/api/v1/sync/profiles/instagram%3Ap4?full=1"],
    ["/api/v1/profiles/p2/reels", "/api/v1/profiles/p2/posts", "/api/v1/profiles/p2/highlights"],
    ["/api/v1/profiles/p4/reels", "/api/v1/profiles/p4/posts", "/api/v1/profiles/p4/highlights"],
  ]);

  const types = new Map(run1.tables.trending_account_types.map((r) => [String(r.id), r]));
  check("c: account types — the CRM id stored as sent; the absent uuid removed_at (soft — the row kept); etags stored", [types.has(CRM2), types.get(UUID3)?.removed_at, types.get(CRM2)?.etag, run1.tables.trending_account_types.length], [true, T0, `a-${CRM2}`, 3]);
  const briefs = new Map(run1.tables.trending_model_briefs.map((r) => [String(r.id), r]));
  check("c: model briefs — FR:valentine new (raw + etag), US:old deleted_at (kept)", [briefs.get("FR:valentine")?.etag, (briefs.get("FR:valentine")?.raw as Row)?.brief, briefs.get("US:old")?.deleted_at], ["b-FR:valentine", "…", T0]);

  const sync = run1.tables.trending_sync[0];
  check("c: one trending_sync row — kind mirror, finished, the trends' counts, every collection in the cursor, the failures in the words", [
    run1.tables.trending_sync.length, sync.kind, sync.finished_at, sync.items_seen, sync.items_new, sync.items_changed, Object.keys(sync.cursor as Row), /refetches failed/.test(String(sync.error)),
  ], [1, "mirror", T0, 7, 1, 3, ["generated_at", "trends", "profiles", "libraries", "account_types", "model_briefs", "rang", "ms"], true]);
  check("c: one log line per collection (+ the end)", sink1.logs.filter((l) => /^trending mirror: (trends|profiles|libraries|account types|model briefs) /.test(l)).length, 5);
  check("c/KP1: ours after one run = the agency's (7 listed = 6 + T5, whose refetch failed) + what it no longer lists, KEPT (X1, X3, p5)", [
    live(run1.tables.trending_items.filter((r) => r.source !== "profile")), live(run1.tables.trending_profiles, "removed_at"), live(run1.tables.trending_account_types, "removed_at").length, live(run1.tables.trending_model_briefs).length,
  ], [["T1", "T2", "T3", "T4", "T6", "T9-trend-by-p5", "X1", "X3"], ["p1", "p2", "p3", "p4", "p5"], 2, 2]);
}

section("(d) a second run with nothing changed does nothing");
{
  const clock = { t: Date.parse(T0) + 3_600_000 };
  const sink = sinkOf();
  const ag = fakeAgency(agencyNow());
  const before = clone(run1.tables);
  run1.writes.length = 0;
  const r = await mirror(run1.admin, {}, depsOf(ag.get, clock, sink));
  check("d: trends — only what failed last time is fetched again (T5, T6) + the kept library-linked extra's recheck (X3); nothing new, the 2 extras still kept", [ag.asked.filter((p) => p.startsWith("/api/v1/trending/")).sort(), r.trends?.new, r.trends?.changed, r.trends?.unlisted_kept], [["/api/v1/trending/T5", "/api/v1/trending/T6", "/api/v1/trending/X3"], 0, 0, 2]);
  check("d: profiles — no change, no dirty; p5 still unlisted, still kept", r.profiles && [r.profiles.new, r.profiles.changed, r.profiles.dirty, r.profiles.unlisted], [0, 0, 0, 1]);
  check("d: libraries — none dirty, none read", [r.libraries?.dirty, ag.asked.some((p) => /\/(reels|posts|highlights)/.test(p))], [0, false]);
  check("d: account types / briefs — nothing new, nothing removed", [r.account_types?.new, r.account_types?.removed, r.model_briefs?.new, r.model_briefs?.deleted], [0, 0, 0, 0]);
  check("d: no ring, no copy", [sink.rings, sink.queued], [0, []]);
  const sameItems = run1.tables.trending_items.every((x) => {
    const b = before.trending_items.find((y) => y.id === x.id)!;
    return x.deleted_at === b.deleted_at && x.etag === b.etag && x.caption === b.caption;
  });
  check("d: the items as they were (deleted_at, etag, data)", sameItems, true);
  check("d: T6 still live — failing every hour never deletes it", run1.tables.trending_items.find((x) => x.id === "T6")?.deleted_at, null);
  // 2026-12-21: a type starred in the agency's CRM (no column of ours: it lives in the row as received)
  check("d: account types — `favorite` not sent yet (the CRM before it): no change", r.account_types?.changed, 0);
  const starred = agencyNow();
  starred.accountTypes = starred.accountTypes.map((t) => (t.id === UUID1 ? { ...t, favorite: true } : t));
  const db = fakeDb(clone(run1.tables));
  const r2 = await mirror(db.admin, {}, depsOf(fakeAgency(starred).get, clock, sinkOf()));
  check("d: account types — one starred on their side (the etag as before) = one change, written", [r2.account_types?.changed, (db.tables.trending_account_types.find((t) => t.id === UUID1)?.raw as Row)?.favorite], [1, true]);
}

section("(e) the 50 % guard, per collection");
{
  const ag = agencyNow();
  ag.trending = [item("T1")];
  ag.profiles = [profileRaw("p1")];
  ag.accountTypes = [];
  ag.briefs = [];
  const ours = oursNow();
  ours.trending_account_types.push({ ...ours.trending_account_types[0], id: "0f6a0f1e-0000-4000-8000-000000000004" });
  ours.trending_model_briefs.push({ id: "US:x", etag: "b", deleted_at: null, raw: {} });
  const db = fakeDb(ours);
  const sink = sinkOf();
  const r = await mirror(db.admin, {}, depsOf(fakeAgency(ag).get, { t: Date.parse(T0) }, sink));
  check("e: trends — 1 listed of 8 live → nothing counted, the guard's words", [r.trends?.unlisted_kept, r.trends?.recheck, live(db.tables.trending_items.filter((x) => x.source !== "profile")).length, /trends: the list holds 1, under half of the 8/.test(r.errors.join(" · "))], [0, 0, 8, true]);
  check("e: profiles — 1 listed of 4 live → nothing counted, every profile live", [r.profiles?.unlisted, live(db.tables.trending_profiles, "removed_at").length, /profiles: the list holds 1, under half of the 4/.test(r.errors.join(" · "))], [0, 4, true]);
  check("e: account types — an empty list → nothing removed", [r.account_types?.removed, live(db.tables.trending_account_types, "removed_at").length, /account types: the list holds 0/.test(r.errors.join(" · "))], [0, 3, true]);
  check("e: model briefs — an empty list → nothing deleted", [r.model_briefs?.deleted, live(db.tables.trending_model_briefs).length, /model briefs: the list holds 0/.test(r.errors.join(" · "))], [0, 3, true]);
  check("e: the guards are in the sync row's words", (String(db.tables.trending_sync[0].error).match(/the 50 % guard/g) ?? []).length, 4);
}

section(`(f) ≤ ${LIBRARIES_PER_RUN} libraries a run, the oldest mark first; a failed refresh stays dirty`);
{
  // VL1 repin: LIBRARIES_PER_RUN 10 → 60 — the run still holds two more than it takes
  const N = LIBRARIES_PER_RUN + 2;
  const handles = Array.from({ length: N }, (_, i) => `q${String(i).padStart(2, "0")}`);
  const ag: Agency = { ...agencyNow(), trending: [], profiles: handles.map((h) => profileRaw(h)), libs: {}, accountTypes: [], briefs: [] };
  for (const h of handles) ag.libs[h] = { reels: [libItem(`R-${h}`, h)], posts: [], highlights: [] };
  // dirty marks: the last handle the oldest … q00 the newest
  const marks = handles.map((h, i) => new Date(Date.parse(OLD) + (N - 1 - i) * 60_000).toISOString());
  const db = fakeDb({
    trending_items: handles.map((h) => storedItem(libItem(`old-${h}`, h))),
    trending_profiles: handles.map((h, i) => storedProfile(profileRaw(h), i, { library_dirty_at: marks[i] })),
    trending_highlights: [],
    trending_account_types: [],
    trending_model_briefs: [],
    trending_sync: [],
  });
  const oldest = handles[N - 1];
  ag.throwsFor = new Set([`/api/v1/profiles/${oldest}/reels`]); // the oldest fails
  const r = await mirror(db.admin, {}, depsOf(fakeAgency(ag).get, { t: Date.parse(T0) }, sinkOf()));
  const dirtyLeft = db.tables.trending_profiles.filter((p) => p.library_dirty_at).map((p) => p.handle).sort();
  check(`f: at most ${LIBRARIES_PER_RUN} a run, the oldest first`, r.libraries?.picked, [...handles].reverse().slice(0, LIBRARIES_PER_RUN).map((h) => `instagram:${h}`));
  check(`f: ${LIBRARIES_PER_RUN - 1} refreshed, the failed one (${oldest}) left dirty with the 2 not reached (q01, q00)`, [r.libraries?.refreshed, r.libraries?.failed, dirtyLeft], [LIBRARIES_PER_RUN - 1, 1, ["q00", "q01", oldest]]);
  // (each lane's count added after its read — `+= await` lost the other lanes' counts)
  check("f/KP1: the failed library deletes nothing; a refreshed one keeps what it no longer lists too — every lane counted", [db.tables.trending_items.find((x) => x.id === `old-${oldest}`)?.deleted_at, db.tables.trending_items.find((x) => x.id === "old-q10")?.deleted_at, r.libraries?.items_unseen_kept], [null, null, LIBRARIES_PER_RUN - 1]);
  check("f: the failure in the words", new RegExp(`@${oldest} library: The agency feed didn't answer within 15 s\\. — left dirty`).test(r.errors.join(" · ")), true);
}

section("(g) library_etag in /sync decides");
{
  const ag: Agency = { ...agencyNow(), trending: [], accountTypes: [], briefs: [], libs: { a: { reels: [], posts: [], highlights: [] }, b: { reels: [], posts: [], highlights: [] }, c: { reels: [], posts: [], highlights: [] } } };
  ag.profiles = [profileRaw("a", { etag: "p-a-v2" }), profileRaw("b"), profileRaw("c", { etag: "p-c-v2" })];
  ag.syncProfileExtra = { a: { library_etag: "La" }, b: { library_etag: "Lb-v2" }, c: { library_etag: "Lc" } };
  const db = fakeDb({
    trending_items: [],
    trending_profiles: [
      storedProfile(profileRaw("a"), 0, { library_etag: "La" }), // the profile etag changed, the library's did not
      storedProfile(profileRaw("b"), 1, { library_etag: "Lb" }), // the library's changed
      storedProfile(profileRaw("c"), 2, { library_etag: null }), // the first library_etag (+ a changed profile etag)
    ],
    trending_highlights: [],
    trending_account_types: [],
    trending_model_briefs: [],
    trending_sync: [],
  });
  const r = await mirror(db.admin, { dryRun: true }, depsOf(fakeAgency(ag).get, { t: Date.parse(T0) }, sinkOf()));
  check("g: /sync carries library_etag → it decides: only b (its library_etag changed) is dirty", [r.profiles?.library_etag, r.libraries?.picked], [true, ["instagram:b"]]);
  const real = await mirror(db.admin, {}, depsOf(fakeAgency(ag).get, { t: Date.parse(T0) }, sinkOf()));
  check("g: the run stores /sync's library_etag on the row", [db.tables.trending_profiles.map((p) => p.library_etag), real.libraries?.refreshed], [["La", "Lb-v2", "Lc"], 1]);
  // the daily walk then writes /profiles' rows (no library_etag): a changed profile etag no longer dirties
  const listed = [profileRaw("a", { etag: "p-a-v3" })].map((x) => ({ profile: readProfile(x) as TrendingProfile, raw: x }));
  const w = await upsertProfiles(db.admin, [...listed, ...[profileRaw("b"), profileRaw("c")].map((x) => ({ profile: readProfile(x) as TrendingProfile, raw: x }))], T0);
  check("g: the walk's /profiles row (no library_etag) does not dirty a profile holding one", [w.dirty, db.tables.trending_profiles.find((p) => p.handle === "a")?.library_dirty_at ?? null, db.tables.trending_profiles.find((p) => p.handle === "a")?.library_etag], [0, null, "La"]);
}

section("(h) abort");
{
  const ag = agencyNow();
  ag.syncOverride = { trending: [], profiles: [], account_types: [], model_briefs: [] };
  const db = fakeDb(oursNow());
  const r = await mirror(db.admin, {}, depsOf(fakeAgency(ag).get, { t: Date.parse(T0) }, sinkOf()));
  check("h: no generated_at → aborted; the sync row has the words; nothing else written", [r.aborted, db.writes, db.tables.trending_sync[0]?.error], [
    "the sync answer is malformed (no generated_at) — nothing written", ["insert trending_sync 1", "update trending_sync {copies_queued,cursor,error,finished_at,items_changed,items_new,items_seen} 1"], "the sync answer is malformed (no generated_at) — nothing written",
  ]);
  const ag2 = agencyNow();
  ag2.syncOverride = { generated_at: T0, trending: [], profiles: [], account_types: [] };
  const db2 = fakeDb(oursNow());
  const r2 = await mirror(db2.admin, {}, depsOf(fakeAgency(ag2).get, { t: Date.parse(T0) }, sinkOf()));
  check("h: a list missing (model_briefs) → aborted, nothing deleted (the empty trending list is never read as 'delete all')", [r2.aborted, db2.writes.filter((x) => !x.includes("trending_sync"))], ["the sync answer is malformed (no model_briefs list) — nothing written", []]);
  const ag3 = agencyNow();
  ag3.throwsFor = new Set(["/api/v1/sync"]);
  const db3 = fakeDb(oursNow());
  const r3 = await mirror(db3.admin, {}, depsOf(fakeAgency(ag3).get, { t: Date.parse(T0) }, sinkOf()));
  check("h: /sync unreachable → aborted with the words, nothing else written", [r3.aborted?.startsWith("GET /api/v1/sync failed"), db3.writes.filter((x) => !x.includes("trending_sync"))], [true, []]);
  const db4 = fakeDb(oursNow(), { refuseKind: "mirror" });
  const ag4 = fakeAgency(agencyNow());
  const r4 = await mirror(db4.admin, {}, depsOf(ag4.get, { t: Date.parse(T0) }, sinkOf()));
  check("h: phase-bv not applied (the sync log refuses kind 'mirror') → nothing read from the agency, nothing written", [r4.aborted, ag4.asked, db4.writes], ["the sync log refuses kind 'mirror' (run supabase/phase-bv-trending-mirror.sql)", [], []]);
}

section("(i) profile.deleted's cascade; the writers before phase-bv");
{
  const db = fakeDb({
    trending_profiles: [storedProfile(profileRaw("lina"), 0), storedProfile({ ...profileRaw("lina"), network: "tiktok" }, 1, { network: "tiktok" })],
    trending_items: [storedItem(libItem("A1", "lina")), storedItem(libItem("A2", "lina", { type: "carousel" })), storedItem(item("A3"), { profile_handle: "lina" }), storedItem(libItem("B1", "maya"))],
    trending_highlights: [{ id: "HL", handle: "lina", network: "instagram", removed_at: null }],
  });
  const c = await removeProfiles(db.admin, [{ handle: "lina", network: "instagram" }], T0);
  check("i: removeProfiles — the profile removed_at, its reels + posts deleted_at, its highlights removed_at", [c, db.tables.trending_items.map((x) => [x.id, x.deleted_at])], [
    { profiles: 1, items: 2, highlights: 1 }, [["A1", T0], ["A2", T0], ["A3", null], ["B1", null]],
  ]);
  check("i: removeProfiles — the network scoped (the tiktok @lina stays); soft: every row kept", [db.tables.trending_profiles.map((p) => [p.network, p.removed_at]), db.tables.trending_items.length], [[["instagram", T0], ["tiktok", null]], 4]);
  const again = await removeProfiles(db.admin, [{ handle: "lina", network: "instagram" }], "2026-11-01T00:00:00.000Z");
  check("i: removeProfiles twice → nothing more (the first stamps kept)", [again, db.tables.trending_profiles[0].removed_at], [{ profiles: 0, items: 0, highlights: 0 }, T0]);

  // before phase-bv: the database refuses the new columns — the writer strips them, once per process
  resetSy1Columns();
  const old = fakeDb({ trending_items: [] }, { missing: { trending_items: ["etag"] } });
  const origInfo = console.info;
  const said: string[] = [];
  console.info = (l: string) => void said.push(String(l));
  try {
    const raw = item("N1");
    const n = await upsertItems(old.admin, [{ item: readItem(raw)!, raw }], {}, T0);
    check("i: before phase-bv — an item is still written (without etag), one log line, the process remembers", [n.new, "etag" in (old.tables.trending_items[0] ?? {}), said.filter((l) => l.includes("no SY1 columns yet")).length, sy1ColumnsMissing("trending_items")], [1, false, 1, true]);
    const raw2 = item("N2");
    await upsertItems(old.admin, [{ item: readItem(raw2)!, raw: raw2 }], {}, T0);
    check("i: before phase-bv — the next write strips at once (no second refusal, no second line)", [old.tables.trending_items.length, said.filter((l) => l.includes("no SY1 columns yet")).length], [2, 1]);
    const oldP = fakeDb({ trending_profiles: [] }, { missing: { trending_profiles: ["etag", "agency_id", "added_at", "added_by", "auto_follow", "state", "error", "note", "library_etag", "library_dirty_at"] } });
    const pr = await upsertProfiles(oldP.admin, [{ profile: readProfile(profileRaw("z")) as TrendingProfile, raw: profileRaw("z") }], T0);
    check("i: before phase-bv — the walk's profiles written without the SY1 columns", [pr.new, oldP.tables.trending_profiles.length, "etag" in oldP.tables.trending_profiles[0]], [1, 1, false]);
  } finally {
    console.info = origInfo;
    resetSy1Columns();
  }
}

section("(j) the trends: the list first, per-id bounded");
{
  const ids = Array.from({ length: 12 }, (_, i) => `S${String(i).padStart(2, "0")}`);
  const base = (over: Partial<Agency> = {}): Agency => ({ ...agencyNow(), trending: ids.map((id) => item(id)), gone: new Set(), byId: {}, throwsFor: new Set(), profiles: [], libs: {}, accountTypes: [], briefs: [], ...over });
  const ours = (etag: string | null = "old") => ({
    trending_items: [...ids.map((id) => storedItem(item(id), { etag })), storedItem(item("STALE"))],
    trending_profiles: [], trending_highlights: [], trending_account_types: [], trending_model_briefs: [], trending_sync: [],
  });
  const byEtag = (db: ReturnType<typeof fakeDb>) => db.tables.trending_items.filter((x) => ids.includes(String(x.id))).map((x) => x.etag);

  // the list answers them all: no per-id GET, every one written, the unlisted STALE KEPT (KP1)
  const all = fakeDb(ours());
  const agAll = fakeAgency(base());
  const rAll = await mirror(all.admin, {}, depsOf(agAll.get, { t: Date.parse(T0) }, sinkOf()));
  check("j: the list holds the 12 → written from it (their new etags), no per-id GET; the unlisted one counted, KEPT (KP1)", [
    rAll.trends && [rAll.trends.pages, rAll.trends.found_in_list, rAll.trends.per_id, rAll.trends.fetched, rAll.trends.changed, rAll.trends.unlisted_kept, all.tables.trending_items.find((x) => x.id === "STALE")?.deleted_at], agAll.asked.filter((x) => x.startsWith("/api/v1/trending/")), new Set(byEtag(all)).size === 12 && !byEtag(all).includes("old"),
  ], [[1, 12, 0, 12, 12, 1, null], [], true]);
  const again = await mirror(all.admin, { full: true }, depsOf(fakeAgency(base()).get, { t: Date.parse(T0) + 60_000 }, sinkOf()));
  all.writes.length = 0;
  const again2 = await mirror(all.admin, { full: true }, depsOf(fakeAgency(base()).get, { t: Date.parse(T0) + 120_000 }, sinkOf()));
  check("j: full — every listed trend read from the list; an etag that equals ours = unchanged, NOT written", [again.trends && [again.trends.found_in_list, again.trends.unchanged, again.trends.fetched], again2.trends?.unchanged, all.writes.filter((w) => w.includes("trending_items"))], [[12, 12, 0], 12, []]);

  // the list lacks them all: ≤ 8 by id, 2 at once, 4 deferred (not written, never deleted)
  const cap = fakeDb(ours());
  const agCap = fakeAgency(base({ listOmit: new Set(ids) }));
  const rCap = await mirror(cap.admin, {}, depsOf(agCap.get, { t: Date.parse(T0) }, sinkOf()));
  check(`j: the list lacks 12 → ${PER_ID_MAX} by id (≤ ${PER_ID_CONCURRENCY} at once), 4 deferred with the words; the deferred keep their row as it was`, [
    rCap.trends && [rCap.trends.per_id, rCap.trends.fetched, rCap.trends.deferred, rCap.trends.deferred_ids, rCap.trends.deferred_why], agCap.flight.max, byEtag(cap).filter((e) => e === "old").length, cap.tables.trending_items.filter((x) => ids.includes(String(x.id)) && x.deleted_at).length,
  ], [[8, 8, 4, ["S08", "S09", "S10", "S11"], "8 by id a run"], 2, 4, 0]);
  check("j: the deferred are in the sync row's cursor", ((cap.tables.trending_sync[0].cursor as Row).trends as Row).deferred, 4);

  // the budget: a per-id GET that takes 4 minutes → the step stops issuing after the 2 in flight; c–g still run
  const clock = { t: Date.parse(T0) };
  const bud = fakeDb(ours());
  const rBud = await mirror(bud.admin, {}, depsOf(fakeAgency(base({ listOmit: new Set(ids), onPerId: () => void (clock.t += 4 * 60_000) })).get, clock, sinkOf()));
  check(`j: the step's budget (${TREND_BUDGET_MS / 60_000} min) — 2 issued, the other 10 deferred (the cap and the budget named); the run goes on to the other steps`, [
    rBud.trends && [rBud.trends.per_id, rBud.trends.deferred], /8 by id a run · the step's 6 minutes/.test(rBud.trends?.deferred_why ?? ""), rBud.account_types !== null && rBud.model_briefs !== null, bud.tables.trending_sync[0].finished_at !== null,
  ], [[2, 10], true, true, true]);

  // ≤ 10 pages: a list of 1-item pages → 10 read, the 2 beyond go by id
  const pg = fakeDb(ours());
  const agPg = fakeAgency(base({ listPageSize: 1 }));
  const rPg = await mirror(pg.admin, {}, depsOf(agPg.get, { t: Date.parse(T0) }, sinkOf()));
  check(`j: at most ${LIST_PAGES} pages — 10 found there, 2 by id`, rPg.trends && [rPg.trends.pages, rPg.trends.found_in_list, rPg.trends.per_id, rPg.trends.fetched], [10, 10, 2, 12]);

  // a list page that fails → by id within the cap; nothing listed is deleted
  const bad = fakeDb(ours());
  const agBad = fakeAgency(base({ throwsFor: new Set(["/api/v1/trending"]) }));
  const rBad = await mirror(bad.admin, {}, depsOf(agBad.get, { t: Date.parse(T0) }, sinkOf()));
  check("j: a failed list page → the words, 8 by id, 4 deferred; no row deleted (KP1: the unlisted STALE kept too)", [
    /the list's page 1 failed/.test(rBad.errors.join(" · ")), rBad.trends && [rBad.trends.pages, rBad.trends.per_id, rBad.trends.deferred, rBad.trends.unlisted_kept], bad.tables.trending_items.filter((x) => x.deleted_at).map((x) => x.id),
  ], [true, [0, 8, 4, 1], []]);
}

section("(k) OP6 12-12: a library that fails during its refresh is neither counted nor cleaned");
{
  // a: /reels answers 404 (no longer followed) · b: reels and posts read to the end, /highlights 404 · c: the control
  const handles = ["a", "b", "c"];
  const ag: Agency = { ...agencyNow(), trending: [], profiles: handles.map((h) => profileRaw(h)), libs: {}, accountTypes: [], briefs: [] };
  ag.libs.b = { reels: [libItem("R-b", "b")], posts: [], highlights: [] };
  ag.libs.c = { reels: [libItem("R-c", "c")], posts: [], highlights: [] };
  ag.highlights404 = new Set(["b"]);
  const db = fakeDb({
    // each holds one reel its listing no longer has (would count 1 each) and the listed one, stamped at OLD
    trending_items: handles.flatMap((h) => [storedItem(libItem(`old-${h}`, h)), storedItem(libItem(`R-${h}`, h))]),
    trending_profiles: handles.map((h, i) => storedProfile(profileRaw(h), i, { library_dirty_at: new Date(Date.parse(OLD) + i * 60_000).toISOString() })),
    trending_highlights: [],
    trending_account_types: [],
    trending_model_briefs: [],
    trending_sync: [],
  });
  const r = await mirror(db.admin, {}, depsOf(fakeAgency(ag).get, { t: Date.parse(T0) }, sinkOf()));
  const dirtyLeft = db.tables.trending_profiles.filter((p) => p.library_dirty_at).map((p) => p.handle).sort();
  check("k: a (404) and b (highlights 404) failed and stay dirty; c refreshed and clean", [r.libraries?.refreshed, r.libraries?.failed, dirtyLeft], [1, 2, ["a", "b"]]);
  check("k: only c's unread row is counted (a and b not counted at all)", r.libraries?.items_unseen_kept, 1);
  check("k: the words, one per failed library", [
    /@a library: reels: the agency answered 404 \(not followed\) — left dirty/.test(r.errors.join(" · ")),
    /@b library: highlights: the agency answered 404 — left dirty/.test(r.errors.join(" · ")),
    /@c library/.test(r.errors.join(" · ")),
  ], [true, true, false]);
  check("k/KP1: nothing hidden in any of the three; the unchanged listed rows keep their stamp (stale)", [
    db.tables.trending_items.filter((x) => x.deleted_at != null).length,
    db.tables.trending_items.filter((x) => String(x.id).startsWith("R-")).map((x) => String(x.seen_at) < T0),
  ], [0, [true, true, true]]);
}

section("(l) VL1 12-20: a library refreshed from ONE sync answer — only new and changed items written");
{
  const sP = profileRaw("s", { models: ["aria"] });
  const ag: Agency = { ...agencyNow(), trending: [], profiles: [sP], libs: {}, accountTypes: [], briefs: [], syncLibs: true };
  ag.libs.s = {
    reels: [libItem("S-same", "s"), libItem("S-changed", "s", { caption: "new words", etag: "e-S-changed-v2" }), libItem("S-new", "s")],
    posts: [libItem("P-new", "s", { type: "carousel" })],
    highlights: [highlight("H-s")],
  };
  const db = fakeDb({
    trending_items: [
      storedItem(libItem("S-same", "s"), { profile_models: ["aria"] }),
      storedItem(libItem("S-changed", "s"), { profile_models: ["aria"] }),
      storedItem(libItem("S-gone", "s")), // no longer in the answer: kept, counted (KP1)
    ],
    trending_profiles: [storedProfile(sP, 0, { library_dirty_at: OLD, models: ["aria"] })],
    trending_highlights: [],
    trending_account_types: [],
    trending_model_briefs: [],
    trending_sync: [],
  });
  const f = fakeAgency(ag);
  const r = await mirror(db.admin, {}, depsOf(f.get, { t: Date.parse(T0) }, sinkOf()));
  const items = new Map(db.tables.trending_items.map((x) => [String(x.id), x]));
  check("l: only the sync answer is asked for the library (no /reels, /posts, /highlights)", [
    f.asked.filter((p) => p.startsWith("/api/v1/sync/profiles/")), f.asked.filter((p) => p.startsWith("/api/v1/profiles/s/")),
  ], [["/api/v1/sync/profiles/instagram%3As?full=1"], []]);
  check("l: refreshed from the answer, clean after; counted from_sync, not walked", [
    r.libraries?.refreshed, r.libraries?.from_sync, r.libraries?.walked, r.libraries?.failed, db.tables.trending_profiles[0].library_dirty_at,
  ], [1, 1, 0, 0, null]);
  check("l: S-new and P-new inserted (lazy); S-changed overwritten (new etag + words); S-same untouched (old stamp)", [
    items.get("S-new")?.copy_status, items.get("P-new")?.copy_status, items.get("S-changed")?.etag, items.get("S-changed")?.caption, String(items.get("S-same")?.seen_at) < T0,
  ], ["lazy", "lazy", "e-S-changed-v2", "new words", true]);
  check("l: the counts — 2 new, 1 changed, S-gone kept visible and counted", [
    r.libraries?.items_new, r.libraries?.items_changed, r.libraries?.items_unseen_kept, items.get("S-gone")?.deleted_at,
  ], [2, 1, 1, null]);
  check("l: the reels carry the profile's models (the sync answer has no profile_models); the highlight stored from the answer", [
    items.get("S-new")?.profile_models, db.tables.trending_highlights.map((h) => h.id),
  ], [["aria"], ["H-s"]]);
  // a second run, nothing changed in the CRM: the answer is read again, nothing written
  db.tables.trending_profiles[0].library_dirty_at = OLD;
  db.writes.length = 0;
  const r2 = await mirror(db.admin, {}, depsOf(fakeAgency(ag).get, { t: Date.parse(T0) + 60_000 }, sinkOf()));
  check("l: the same answer again → 0 new, 0 changed, no item written", [
    r2.libraries?.from_sync, r2.libraries?.items_new, r2.libraries?.items_changed, db.writes.filter((w) => / trending_items /.test(w)).length,
  ], [1, 0, 0, 0]);
}

console.log(fail ? `${pass}/${pass + fail} OK — ${fail} FAILED` : `${pass}/${pass} OK`);
process.exit(fail ? 1 : 0);

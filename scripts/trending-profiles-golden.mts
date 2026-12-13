// Trending profiles golden (W7 P1a, 2026-12-13): GET /api/trending/profiles' stored read, its two reads side by side
// and its Server-Timing — offline, pure (an in-memory fake admin, no network, no database, no agency).
//   (a) the same answer as main's serial read (frozen below as mainProfiles) over the fixtures, with and without a
//       timings object, and pinned as a literal
//   (b) side by side: the account-types read starts before the rows read answers; both rounds overlap
//   (c) an empty table (no agency configured) → [] as before; the types read's answer is dropped
//   (d) the rows read fails → the same TrendingSourceError as before; a types failure beside it → no unhandled rejection
//   (e) the types read fails → /profiles' own tags, as before
//   (f) an empty types table (→ its trending_sync read) → /profiles' own tags, as before
//   (g) Server-Timing: rows + types measured; the header's order; a failed part keeps no time
//   (h) the route: the timings passed to the source, the same body (JSON.stringify) and its Content-Type
//                                                                    npm run trending:profiles-golden   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { storedSource } from "@/lib/trending/stored";
import { storedAccountTypes, profileTypesOf } from "@/lib/trending/accountTypes";
import { readProfile } from "@/lib/trending/shape";
import { R2_PUBLIC } from "@/lib/r2";
import { TrendingSourceError } from "@/lib/trending/errors";
import { PROFILES_TIMING_PARTS, profilesTimingOf, type ProfilesTimings } from "@/lib/trending/profilesTiming";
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

let unhandled = 0;
process.on("unhandledRejection", () => {
  unhandled++;
});

// ── the fake admin: from(t).select().is().eq().not().order().limit(), thenable; each read is logged at its start and its
//    answer, after `delay` ms; a table in `errors` answers that error ──
type Row = Record<string, unknown>;
type Fake = { admin: SupabaseClient; log: string[] };
function fakeAdmin(tables: Record<string, Row[]>, opts: { delay?: Record<string, number>; errors?: Record<string, { code?: string; message: string }> } = {}): Fake {
  const log: string[] = [];
  const from = (table: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    const orders: [string, boolean][] = [];
    let lim: number | null = null;
    const b = {
      select: () => b,
      is(c: string, v: null) {
        filters.push((r) => (r[c] ?? null) === v);
        return b;
      },
      eq(c: string, v: unknown) {
        filters.push((r) => r[c] === v);
        return b;
      },
      // only `.not(c, "is", null)` is asked (the sync row's finished_at)
      not(c: string) {
        filters.push((r) => r[c] != null);
        return b;
      },
      order(c: string, o?: { ascending?: boolean }) {
        orders.push([c, o?.ascending !== false]);
        return b;
      },
      limit(n: number) {
        lim = n;
        return b;
      },
      then<A, B = never>(ok: (v: { data: Row[] | null; error: { code?: string; message: string } | null }) => A, bad?: (e: unknown) => B) {
        log.push(`${table}:start`);
        const run = async () => {
          await new Promise((r) => setTimeout(r, opts.delay?.[table] ?? 0));
          log.push(`${table}:end`);
          const err = opts.errors?.[table];
          if (err) return { data: null, error: err };
          let rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
          rows = [...rows].sort((x, y) => {
            for (const [c, asc] of orders) {
              const a = x[c] as string | number, z = y[c] as string | number;
              if (a !== z) return (a < z ? -1 : 1) * (asc ? 1 : -1);
            }
            return 0;
          });
          if (lim != null) rows = rows.slice(0, lim);
          return { data: rows, error: null };
        };
        return run().then(ok, bad);
      },
    };
    return b;
  };
  return { admin: { from } as unknown as SupabaseClient, log };
}

// ── main's read, frozen (stored.ts profiles() before W7 P1a: the rows, then the types) ──
const PROFILE_COLS = "handle, network, country, raw, avatar_url, avatar_key, models, stored_reels, stored_posts";
type ProfileRow = { handle: string; network: string; raw: Record<string, unknown>; avatar_key: string | null; stored_reels: number; stored_posts: number };
const ownUrl = (key: string | null): string | null => (key ? `${R2_PUBLIC()}/${key}` : null);
async function mainProfiles(admin: SupabaseClient): Promise<TrendingProfile[]> {
  const { data, error } = await admin.from("trending_profiles").select(PROFILE_COLS).is("removed_at", null).order("position", { ascending: true });
  if (error) throw new TrendingSourceError(`main: ${error.message}`, 502);
  const rows = (data ?? []) as unknown as ProfileRow[];
  // (no agency in this golden: an empty table answers its rows, [])
  const types = await storedAccountTypes(admin).then((x) => x.types).catch(() => []);
  return rows
    .map((r): TrendingProfile | null => {
      const p = readProfile({ ...r.raw, handle: r.handle, network: r.network });
      if (!p) return null;
      const tags = profileTypesOf(p, types);
      const { account_types: _own, ...rest } = p;
      void _own;
      return { ...rest, ...(tags ? { account_types: tags } : {}), avatar_url: ownUrl(r.avatar_key) ?? p.avatar_url, stored_reels: r.stored_reels, stored_posts: r.stored_posts };
    })
    .filter((p): p is TrendingProfile => p !== null);
}

// ── fixtures: 4 rows (one removed, one with a bad handle, one with our avatar copy, one with /profiles' own tags) and
//    2 account types (one joins a row by network + handle, any case) ──
const T1 = "7b0c4c2e-1111-4a1a-9a9a-000000000001";
const T2 = "7b0c4c2e-2222-4a1a-9a9a-000000000002";
const OWN = "crm:FR:ce794d1a-cad";
const profilesTable = (): Row[] => [
  { handle: "lina.moves", network: "instagram", country: "us", position: 1, removed_at: null, avatar_url: "https://x.example/l.jpg", avatar_key: "trending/profiles/instagram/lina.moves/avatar-0123456789.jpg", models: ["Belle"], stored_reels: 12, stored_posts: 3, raw: { handle: "lina.moves", network: "instagram", name: "Lina", avatar_url: "https://x.example/l.jpg", country: "us", reel_count: 40, post_count: 3, status: "ready", models: ["Belle"] } },
  { handle: "Aiko.Afterparty", network: "tiktok", country: "fr", position: 0, removed_at: null, avatar_url: null, avatar_key: null, models: [], stored_reels: 0, stored_posts: 0, raw: { handle: "Aiko.Afterparty", network: "tiktok", name: "Aiko", country: "fr", reel_count: 9, last_check_at: "2026-12-13T08:00:00.000Z", account_types: [{ id: OWN, name: "kept" }] } },
  { handle: "gone.one", network: "instagram", country: "us", position: 2, removed_at: "2026-12-01T00:00:00.000Z", avatar_url: null, avatar_key: null, models: [], stored_reels: 0, stored_posts: 0, raw: { handle: "gone.one", network: "instagram" } },
  { handle: "bad handle!", network: "instagram", country: "us", position: 3, removed_at: null, avatar_url: null, avatar_key: null, models: [], stored_reels: 0, stored_posts: 0, raw: { handle: "bad handle!" } },
];
const typesTable = (): Row[] => [
  { id: T1, name: "Uni girl", country: "US", position: 0, models: ["Belle"], notion_url: null, profiles: [{ handle: "lina.moves", network: "instagram" }], links: [], agency_created_at: "2026-11-01T00:00:00.000Z", agency_updated_at: "2026-11-02T00:00:00.000Z", seen_at: "2026-12-13T11:00:00.000Z", etag: "e1", removed_at: null },
  { id: T2, name: "Biker girl", country: "FR", position: 1, models: [], notion_url: null, profiles: [{ handle: "aiko.afterparty", network: "tiktok" }], links: [], agency_created_at: "2026-11-01T00:00:00.000Z", agency_updated_at: "2026-11-02T00:00:00.000Z", seen_at: "2026-12-13T11:00:00.000Z", etag: "e2", removed_at: null },
];
const syncTable = (): Row[] => [{ kind: "account_types", error: null, started_at: "2026-12-13T10:00:00.000Z", finished_at: "2026-12-13T10:00:05.000Z" }];
const tables = (o: { profiles?: Row[]; types?: Row[] } = {}) => ({ trending_profiles: o.profiles ?? profilesTable(), trending_account_types: o.types ?? typesTable(), trending_sync: syncTable() });

const strip = (ps: TrendingProfile[]) => JSON.parse(JSON.stringify(ps)) as TrendingProfile[];

// ── (a) the same answer ──
section("(a) the same answer as main's serial read, with and without timings, pinned");
{
  const want = await mainProfiles(fakeAdmin(tables()).admin);
  const got = await storedSource(fakeAdmin(tables()).admin).profiles();
  const t: ProfilesTimings = {};
  const gotT = await storedSource(fakeAdmin(tables()).admin).profiles(t);
  check("a: = main (no timings)", strip(got), strip(want));
  check("a: = main (timings)", strip(gotT), strip(want));
  check("a: the order (position), the removed row and the bad handle left out", got.map((p) => p.handle), ["Aiko.Afterparty", "lina.moves"]);
  check("a: pinned", strip(got), [
    { handle: "Aiko.Afterparty", name: "Aiko", avatar_url: null, network: "tiktok", country: "FR", reel_count: 9, post_count: 0, last_check_at: "2026-12-13T08:00:00.000Z", status: "ready", expected_count: null, account_types: [{ id: T2, name: "Biker girl" }], stored_reels: 0, stored_posts: 0 },
    { handle: "lina.moves", name: "Lina", avatar_url: `${R2_PUBLIC()}/trending/profiles/instagram/lina.moves/avatar-0123456789.jpg`, network: "instagram", country: "US", reel_count: 40, post_count: 3, last_check_at: null, status: "ready", expected_count: null, models: ["Belle"], account_types: [{ id: T1, name: "Uni girl" }], stored_reels: 12, stored_posts: 3 },
  ]);
  // /profiles' own tag that the table does not hold: profileTypesOf keeps the table's join only when the table has types
  check("a: /profiles' own tag id kept when the table names it too", strip(await storedSource(fakeAdmin(tables({ types: [...typesTable(), { ...typesTable()[0], id: OWN, name: "Kept type", position: 2, profiles: [] }] })).admin).profiles()).map((p) => p.account_types), strip(await mainProfiles(fakeAdmin(tables({ types: [...typesTable(), { ...typesTable()[0], id: OWN, name: "Kept type", position: 2, profiles: [] }] })).admin)).map((p) => p.account_types));
}

// ── (b) side by side ──
section("(b) side by side: the types read starts before the rows read answers");
{
  const f = fakeAdmin(tables(), { delay: { trending_profiles: 60, trending_account_types: 60 } });
  const t0 = performance.now();
  await storedSource(f.admin).profiles();
  const ms = performance.now() - t0;
  check("b: both start before either answers", f.log.slice(0, 2).sort(), ["trending_account_types:start", "trending_profiles:start"]);
  check("b: the types read starts before the rows read ends", f.log.indexOf("trending_account_types:start") < f.log.indexOf("trending_profiles:end"), true);
  check("b: one round's time, not two (60 + 60 ms each → under 110 ms)", ms < 110, true);
  const m = fakeAdmin(tables(), { delay: { trending_profiles: 60, trending_account_types: 60 } });
  await mainProfiles(m.admin);
  check("b: main was serial (the control)", m.log.indexOf("trending_account_types:start") > m.log.indexOf("trending_profiles:end"), true);
}

// ── (c) an empty table ──
section("(c) an empty table, no agency configured → [] as before");
{
  const f = fakeAdmin(tables({ profiles: [] }));
  check("c: []", await storedSource(f.admin).profiles(), await mainProfiles(fakeAdmin(tables({ profiles: [] })).admin));
  const g = fakeAdmin(tables({ profiles: [] }), { errors: { trending_account_types: { message: "boom" } } });
  check("c: a failing types read beside an empty table → still []", await storedSource(g.admin).profiles(), []);
}

// ── (d) the rows read fails ──
section("(d) the rows read fails → the same error as before; a types failure beside it is no unhandled rejection");
{
  const f = fakeAdmin(tables(), { errors: { trending_profiles: { code: "57014", message: "canceling statement" }, trending_account_types: { message: "boom" } }, delay: { trending_account_types: 20 } });
  let err: unknown = null;
  try {
    await storedSource(f.admin).profiles({});
  } catch (e) {
    err = e;
  }
  check("d: a TrendingSourceError, 502, the profiles read named", [err instanceof TrendingSourceError, (err as TrendingSourceError | null)?.status, String((err as Error | null)?.message)], [true, 502, "The trending store's profiles read failed (canceling statement · code 57014)."]);
  const m = fakeAdmin(tables(), { errors: { trending_profiles: { code: "42P01", message: "relation does not exist" } } });
  let miss: unknown = null;
  try {
    await storedSource(m.admin).profiles();
  } catch (e) {
    miss = e;
  }
  check("d: the store missing → its own words, 502", [(miss as TrendingSourceError | null)?.status, /isn't set up on this server/.test(String((miss as Error | null)?.message))], [502, true]);
  await new Promise((r) => setTimeout(r, 60));
}

// ── (e) the types read fails ──
section("(e) the types read fails → /profiles' own tags, as before");
{
  const opts = { errors: { trending_account_types: { message: "boom" } } };
  const got = await storedSource(fakeAdmin(tables(), opts).admin).profiles();
  check("e: = main", strip(got), strip(await mainProfiles(fakeAdmin(tables(), opts).admin)));
  check("e: /profiles' own tags only", got.map((p) => p.account_types ?? null), [[{ id: OWN, name: "kept" }], null]);
}

// ── (f) an empty types table ──
section("(f) an empty types table (→ its trending_sync read) → /profiles' own tags, as before");
{
  const f = fakeAdmin(tables({ types: [] }));
  const got = await storedSource(f.admin).profiles();
  check("f: = main", strip(got), strip(await mainProfiles(fakeAdmin(tables({ types: [] })).admin)));
  check("f: the sync row read once", f.log.filter((x) => x === "trending_sync:start").length, 1);
}

// ── (g) Server-Timing ──
section("(g) Server-Timing: the parts, their order, a failed part keeps no time");
{
  const t: ProfilesTimings = {};
  await storedSource(fakeAdmin(tables(), { delay: { trending_profiles: 15, trending_account_types: 25 } }).admin).profiles(t);
  check("g: rows + types measured, nothing else by the source", Object.keys(t).sort(), ["rows", "types"]);
  check("g: each part about its own read (rows ≥ 14, types ≥ 24)", [t.rows! >= 14, t.types! >= 24], [true, true]);
  const tf: ProfilesTimings = {};
  await storedSource(fakeAdmin(tables(), { errors: { trending_account_types: { message: "boom" } } }).admin).profiles(tf);
  check("g: a failed types read keeps no time (rows still kept)", Object.keys(tf).sort(), ["rows"]);
  check("g: the parts' order", [...PROFILES_TIMING_PARTS], ["gate", "read", "rows", "types", "json", "bytes"]);
  check("g: the header (0.1 ms, a part not measured left out)", profilesTimingOf({ bytes: 32123, types: 80.04, gate: 3.46, rows: 120.25, read: 201 }), "gate;dur=3.5, read;dur=201, rows;dur=120.3, types;dur=80, bytes;dur=32123");
  check("g: no part → an empty header", profilesTimingOf({}), "");
}

// ── (h) the route ──
section("(h) the route: the timings to the source, the same body and Content-Type");
{
  const src = readFileSync(new URL("../src/app/api/trending/profiles/route.ts", import.meta.url), "utf8");
  check("h: the source gets the route's timings", /timedPart\(t, "read", \(\) => source\.profiles\(t\)\)/.test(src), true);
  check("h: the body = JSON.stringify(answer), sent as application/json with Server-Timing", [/const body = JSON\.stringify\(answer\);/.test(src), /"Content-Type": "application\/json", "Server-Timing": profilesTimingOf\(t\)/.test(src)], [true, true]);
  check("h: the refusal before any timing; the failures as before (TrendingSourceError's status)", [/if \(!user\) return refusal;\n  const t: ProfilesTimings/.test(src), /if \(err instanceof TrendingSourceError\) return failed\(err, err\.status\);/.test(src)], [true, true]);
  check("h: no cache header added (never cached, as before)", /Cache-Control/.test(src), false);
}

check("no unhandled rejection anywhere", unhandled, 0);
console.log(`\ntrending profiles golden: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);

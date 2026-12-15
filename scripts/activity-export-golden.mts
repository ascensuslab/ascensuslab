// SR3 — Settings › Activity → export (2026-12-15 — docs/SETTINGS.md "Activity export"). Offline, free, NO network (every
// fetch throws), no database: the session and the service-role client are fakes (apiRoute.setSessionDeps + an in-memory
// PostgREST-ish client, the team golden's pattern). The viewer's clock is Europe/Berlin (TZ set before anything reads a
// date) and the brand "Ascensus Lab" (the file names' prefix).
//   A  the CSV: RFC 4180 quoting (a comma, a quote, a line break, a CR, edge spaces), CRLF lines, the formula guard (a text
//      cell starting with = + - @ / a tab / a CR gets a leading '; a number never), null → empty, the cap's last line
//   B  the file's name: ascensus-<kind>-<from>-to-<to>.csv, one day once, the person's name (accents / punctuation folded),
//      the brand's first word; Content-Disposition and its reading back
//   C  the range: the presets on the viewer's calendar (Today; Last 7 days = the 7 days through today — Costs' Week; This
//      month from the 1st), across a month and a clock change; the instants with the viewer's offset (exclusive end); the
//      URL; the refusals (none · not a day · reversed · > 366 days); the server's query (normalised UTC, the viewer's days
//      back from the offsets, 366 days across the clock change allowed, 367 refused, the person a uuid, lower-cased)
//   D  owners only, through the routes: no session → 401; a manager seat → 403 in words (events, runs, the people list);
//      an owner seat and a personal account's owner → 200; a bad range → 400 in words; every route opens with
//      requireActiveUser, GET only
//   E  events.csv: the ACCOUNT's rows only (never another account's), newest first, the columns (Time UTC · Person · Action in
//      words / as stored · Via app / connector · Status ok / failed / — · Target ids ";"-joined), the names from the
//      account's people (someone for an unnamed id), the headers (text/csv; charset=utf-8, the attachment, no-store, the
//      row count); the person filter (the read's actor_id, the file's name); paged (keyset `before`) and capped (the last
//      line says so only when rows are left)
//   F  runs.csv: Costs' ledger rows (costRowOf — the one money rule) grouped as Costs groups them: a workflow run (its
//      batch children's rows under the parent), an old batch, a single row; the run started in the range that made
//      nothing yet; another account's and archived rows out; Cost USD = Costs' sum of the completed rows (a failed row
//      costs nothing), Outputs = the completed rows; who started it (the run's started_by, a row's own, a connector token's
//      person); the models in words; the status words; the person filter; the cap
//   G  the People list: the account's people (a removed seat too) without the team's own self row; a personal account →
//      the person (the session's name when no self row)
//   H  one money rule: the Costs ledger hook builds its rows with costRowOf; useSpend re-exports the row rules (no copy)
//   I  the section (ActivityExportView, pure): the button follows the ticks, the dates read only but on Custom, the range's
//      refusal, People (Everyone + the people, the picked one), the export's row (the 2 px bar, "Preparing · N events, M
//      runs"), a failure in --m-red, the files' rows with a quiet Download, no "stay here" words; kindsOf / shareOf
//   npm run activity-export:golden     exit 0 = all passed; otherwise the failures, exit 1

import { readFileSync } from "node:fs";
import { join } from "node:path";

process.env.TZ = "Europe/Berlin";
process.env.NEXT_PUBLIC_BRAND_NAME = "Ascensus Lab";

type Obj = Record<string, unknown>;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
globalThis.fetch = (async (input: unknown) => {
  throw new Error(`the activity export golden tried the network: ${String(input).slice(0, 80)}`);
}) as typeof fetch;

const ROOT = new URL("..", import.meta.url).pathname;
const src = (p: string) => readFileSync(join(ROOT, p), "utf8");
let pass = 0;
const fails: string[] = [];
function check(name: string, cond: boolean, got?: unknown) {
  if (cond) {
    pass++;
    console.log(`PASS  ${name}`);
  } else {
    fails.push(name);
    console.log(`FAIL  ${name}${got === undefined ? "" : `\n      got ${String(JSON.stringify(got)).slice(0, 900)}`}`);
  }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const section = (s: string) => console.log(`· ${s}`);
const pick = <T,>(m: unknown, k: string): T => {
  const o = m as Obj;
  return (o[k] ?? (o.default as Obj | undefined)?.[k]) as T;
};

const { createElement: h } = await import("react");
const { renderToStaticMarkup } = await import("react-dom/server");
const { NextRequest } = await import("next/server");
const AX = await import("@/lib/activityExport");
const AXS = await import("@/lib/activityExportServer");
const AR = await import("@/lib/apiRoute");
const CL = await import("@/lib/costLedger");

const TEAM = "11111111-1111-4111-8111-111111111111"; // a team account (its own self row)
const DAN = "22222222-2222-4222-8222-222222222222"; // an owner seat
const MIA = "33333333-3333-4333-8333-333333333333"; // a manager seat
const GONE = "44444444-4444-4444-8444-444444444444"; // a removed seat
const SOLO = "55555555-5555-4555-8555-555555555555"; // a personal account
const ELSE = "66666666-6666-4666-8666-666666666666"; // another account
const CID = "c0000000-0000-4000-8000-0000000000c1";
const TOK = "70000000-0000-4000-8000-000000000007";

// ── an in-memory PostgREST-ish client: select (+ count/head), eq, in, gte, lt, is, order (real), range, limit, maybeSingle ──
type Tables = Record<string, Obj[]>;
type Q = { table: string; cols: string; head: boolean; filters: [string, string, unknown][]; orders: [string, boolean][]; range?: [number, number]; limit?: number };
// a timestamp compares as a time (as Postgres does — "…+00:00" and "….000Z" are the same instant), a number as a number
const TS_RE = /^\d{4}-\d{2}-\d{2}T/;
const cmp = (x: unknown, v: unknown) => {
  if (typeof v === "number") return Number(x) - v;
  if (typeof x === "string" && typeof v === "string" && TS_RE.test(x) && TS_RE.test(v)) return Date.parse(x) - Date.parse(v);
  return String(x) < String(v) ? -1 : String(x) > String(v) ? 1 : 0;
};
function memDb(tables: Tables, opts: { fail?: (q: Q) => { code?: string; message: string } | null } = {}) {
  const log: Q[] = [];
  const db = {
    from(table: string) {
      const q: Q = { table, cols: "", head: false, filters: [], orders: [] };
      log.push(q);
      const run = () => {
        const bad = opts.fail?.(q) ?? null;
        if (bad) return { data: null, count: null, error: bad };
        let rows = [...(tables[table] ?? [])];
        for (const [op, k, v] of q.filters) {
          rows = rows.filter((r) => {
            const x = r[k];
            if (op === "eq") return x === v;
            if (op === "in") return (v as unknown[]).includes(x);
            if (op === "gte") return x !== undefined && x !== null && cmp(x, v) >= 0;
            if (op === "lt") return x !== undefined && x !== null && cmp(x, v) < 0;
            if (op === "is") return (x ?? null) === v;
            return true;
          });
        }
        if (q.orders.length)
          rows.sort((a, b) => {
            for (const [k, asc] of q.orders) {
              const c = cmp(a[k], typeof b[k] === "number" ? b[k] : String(b[k]));
              if (c) return asc ? c : -c;
            }
            return 0;
          });
        const count = rows.length;
        if (q.range) rows = rows.slice(q.range[0], q.range[1] + 1);
        if (q.limit !== undefined) rows = rows.slice(0, q.limit);
        return { data: q.head ? null : rows, count, error: null };
      };
      const api: Any = {
        select: (c: string, o?: { head?: boolean }) => ((q.cols = c), (q.head = !!o?.head), api),
        eq: (k: string, v: unknown) => (q.filters.push(["eq", k, v]), api),
        in: (k: string, v: unknown[]) => (q.filters.push(["in", k, v]), api),
        gte: (k: string, v: unknown) => (q.filters.push(["gte", k, v]), api),
        lt: (k: string, v: unknown) => (q.filters.push(["lt", k, v]), api),
        is: (k: string, v: unknown) => (q.filters.push(["is", k, v]), api),
        order: (k: string, o?: { ascending?: boolean }) => (q.orders.push([k, o?.ascending !== false]), api),
        range: (a: number, b: number) => ((q.range = [a, b]), api),
        limit: (n: number) => ((q.limit = n), api),
        maybeSingle: () => {
          const r = run();
          return Promise.resolve({ data: r.data?.[0] ?? null, error: r.error });
        },
        then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
      };
      return api;
    },
    rpc: async () => ({ data: null, error: { code: "PGRST202", message: "no function" } }),
  };
  return { db: db as unknown as import("@supabase/supabase-js").SupabaseClient, log };
}

const people = (): Obj[] => [
  { account_id: TEAM, member_user_id: TEAM, role: "owner", display_name: "Ascensus Lab", removed_at: null, added_at: "2026-11-04T00:00:00Z", daily_cap_usd: null },
  { account_id: TEAM, member_user_id: DAN, role: "owner", display_name: "Daniel", removed_at: null, added_at: "2026-11-04T01:00:00Z", daily_cap_usd: null },
  { account_id: TEAM, member_user_id: MIA, role: "manager", display_name: "Mia Kovačić", removed_at: null, added_at: "2026-11-04T02:00:00Z", daily_cap_usd: 25 },
  { account_id: TEAM, member_user_id: GONE, role: "manager", display_name: "Rhein", removed_at: "2026-11-20T00:00:00Z", added_at: "2026-11-04T03:00:00Z", daily_cap_usd: 25 },
];
const profiles = (): Obj[] => [
  { id: DAN, is_active: true, username: "daniel", account_id: TEAM },
  { id: MIA, is_active: true, username: "mia", account_id: TEAM },
  { id: TEAM, is_active: true, username: "team", account_id: TEAM },
  { id: SOLO, is_active: true, username: "solo", account_id: SOLO },
];
/** a session as `sub` over these tables (the gate's reads + the export's) */
const as = (sub: string | null, more: Tables = {}, opts: Parameters<typeof memDb>[1] = {}) => {
  const m = memDb({ profiles: profiles(), account_members: people(), ...more }, opts);
  AR.setSessionDeps({ claims: async () => (sub ? { sub, email: `${sub.slice(0, 4)}@clients.example.com` } : null), admin: () => m.db });
  return m;
};
const body = (t: string) => t.replace(/^﻿/, "");
const linesOf = (t: string) => body(t).split("\r\n").filter((l, i, a) => !(i === a.length - 1 && l === ""));

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("A the CSV");
{
  check("A a plain cell as it is; a comma, a quote, a line break, a CR, an edge space → quoted, quotes doubled",
    eq(
      ["plain", "a,b", 'say "hi"', "two\nlines", "cr\rhere", " lead", "trail ", "Mia Kovačić"].map(AX.csvCell),
      ["plain", '"a,b"', '"say ""hi"""', '"two\nlines"', '"cr\rhere"', '" lead"', '"trail "', "Mia Kovačić"],
    ));
  check("A the formula guard: = + - @ (and a tab / a CR) first → a leading '; a number never; the guard then quoted when it must be",
    eq(["=SUM(A1:A9)", "+1", "-2", "@cmd", "\tx", "=HYPERLINK(\"x\",\"y\")", "a=b", "—"].map(AX.csvCell), ["'=SUM(A1:A9)", "'+1", "'-2", "'@cmd", "'\tx", '"\'=HYPERLINK(""x"",""y"")"', "a=b", "—"]) &&
      AX.csvCell(-2) === "-2" && AX.csvCell(0.76) === "0.76" && AX.csvCell(null) === "" && AX.csvCell(undefined) === "" && AX.csvCell(NaN) === "");
  check("A a line ends CRLF; the file starts with a UTF-8 BOM; the cap's last line says where it stopped",
    AX.csvLine(["a", "b,c", null, 3]) === 'a,"b,c",,3\r\n' && AX.CSV_BOM === "﻿" && AX.capLineOf(100000) === '"Stopped at 100,000 rows — export a shorter range for the rest."\r\n' &&
      AX.EXPORT_MAX_ROWS === 100000 && AX.EXPORT_MAX_DAYS === 366);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("B the file's name");
{
  check("B ascensus-events-2026-12-08-to-2026-12-15.csv; one day once; the person's name folded (accents, spaces, punctuation)",
    AX.exportFileName("events", "2026-12-08", "2026-12-15") === "ascensus-events-2026-12-08-to-2026-12-15.csv" && AX.exportFileName("runs", "2026-12-15", "2026-12-15") === "ascensus-runs-2026-12-15.csv" &&
      AX.exportFileName("runs", "2026-11-01", "2026-11-30", "Mia Kovačić") === "ascensus-runs-2026-11-01-to-2026-11-30-mia-kovacic.csv" &&
      AX.exportFileName("events", "2026-12-08", "2026-12-15", "  O'Neil, Jr. ") === "ascensus-events-2026-12-08-to-2026-12-15-o-neil-jr.csv" && AX.EXPORT_FILE_PREFIX === "ascensus",
    [AX.exportFileName("runs", "2026-11-01", "2026-11-30", "Mia Kovačić"), AX.EXPORT_FILE_PREFIX]);
  check("B the attachment header and its reading back", AX.attachmentOf("ascensus-runs-2026-12-15.csv") === 'attachment; filename="ascensus-runs-2026-12-15.csv"' &&
    AX.fileNameOfDisposition('attachment; filename="ascensus-runs-2026-12-15.csv"') === "ascensus-runs-2026-12-15.csv" && AX.fileNameOfDisposition(null) === null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("C the range");
{
  const at = (y: number, mo: number, d: number, hh = 12) => new Date(y, mo - 1, d, hh, 0).getTime(); // the viewer's clock (Berlin)
  const now = at(2026, 12, 15, 0);
  check("C the presets on the viewer's calendar: Today; Last 7 days = the 7 days through today (Costs' Week); This month = the 1st through today; across a month",
    eq(AX.presetRange("today", now), { from: "2026-12-15", to: "2026-12-15" }) && eq(AX.presetRange("week", now), { from: "2026-12-09", to: "2026-12-15" }) &&
      eq(AX.presetRange("month", now), { from: "2026-12-01", to: "2026-12-15" }) && eq(AX.presetRange("week", at(2026, 12, 3, 23)), { from: "2026-11-27", to: "2026-12-03" }) &&
      AX.daysIn(AX.presetRange("week", now)) === 7 && AX.daysIn({ from: "2026-12-15", to: "2026-12-15" }) === 1);
  const inst = AX.instantsOf({ from: "2026-12-08", to: "2026-12-15" });
  const dst = AX.instantsOf({ from: "2026-03-28", to: "2026-03-29" }); // Berlin goes to summer time on 29 March 2026
  check("C the instants carry the viewer's offset: the first day's local midnight, the midnight after the last day (exclusive) — across the clock change too",
    eq(inst, { from: "2026-12-08T00:00:00+01:00", to: "2026-12-16T00:00:00+01:00" }) && eq(dst, { from: "2026-03-28T00:00:00+01:00", to: "2026-03-30T00:00:00+02:00" }), [inst, dst]);
  const url = AX.exportUrlOf("events", { from: "2026-12-08", to: "2026-12-15" }, DAN);
  check("C the URL: /api/account/export/<kind>?from=&to=(&person=) — the + of the offset encoded",
    url === `/api/account/export/events?from=2026-12-08T00%3A00%3A00%2B01%3A00&to=2026-12-16T00%3A00%3A00%2B01%3A00&person=${DAN}` &&
      !AX.exportUrlOf("runs", { from: "2026-12-08", to: "2026-12-15" }, null).includes("person"), url);
  check("C the section's refusals: none · not a day · reversed · more than 366 days (366 is fine)",
    AX.dayRangeError({ from: "", to: "2026-12-15" }) === "Pick a start and an end day." && AX.dayRangeError({ from: "2026-02-30", to: "2026-03-02" }) === "That is not a day." &&
      AX.dayRangeError({ from: "2026-12-15", to: "2026-12-14" }) === "The end comes before the start." && AX.dayRangeError({ from: "2025-12-15", to: "2026-12-16" }) === AX.EXPORT_COPY.tooLong &&
      AX.dayRangeError({ from: "2025-12-16", to: "2026-12-16" }) === null && AX.EXPORT_COPY.tooLong === "A range is at most 366 days — pick a shorter one.");
  const q = (s: string) => AX.readExportQuery(new URLSearchParams(s));
  const ok = q(new URLSearchParams({ from: inst.from, to: inst.to, person: DAN.toUpperCase() }).toString());
  const year = AX.instantsOf({ from: "2025-12-16", to: "2026-12-16" });
  const yearOver = AX.instantsOf({ from: "2025-12-15", to: "2026-12-16" });
  const sp = (r: { from: string; to: string }) => new URLSearchParams(r).toString();
  check("C the server's query: normalised to UTC, the viewer's days back from the offsets (the end exclusive), the person lower-cased",
    "ok" in ok && eq(ok.ok, { from: "2026-12-07T23:00:00.000Z", to: "2026-12-15T23:00:00.000Z", fromDay: "2026-12-08", toDay: "2026-12-15", person: DAN }), ok);
  check("C … the refusals in words: none · not an instant · reversed / empty · > 366 days (366 across a clock change allowed) · a person that is not an id",
    eq(q("from=2026-12-08T00:00:00Z"), { error: "Pick a start and an end day." }) && eq(q("from=yesterday&to=today"), { error: "That is not a day." }) &&
      eq(q("from=2026-12-08&to=2026-12-09"), { error: "That is not a day." }) && eq(q("from=2026-12-09T00:00:00Z&to=2026-12-09T00:00:00Z"), { error: "The end comes before the start." }) &&
      "ok" in q(sp(year)) && eq(q(sp(yearOver)), { error: AX.EXPORT_COPY.tooLong }) && eq(q(`${sp(inst)}&person=daniel`), { error: "Pick a person from the list." }) &&
      "ok" in q(`${sp(inst)}&person=`) && (q(`${sp(inst)}&person=`) as Any).ok.person === null, [q(sp(year)), q(sp(yearOver))]);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("D owners only, through the routes");
const RE = await import("@/app/api/account/export/events/route");
const RR = await import("@/app/api/account/export/runs/route");
const RP = await import("@/app/api/account/export/route");
const RANGE = "from=2026-12-08T00:00:00%2B01:00&to=2026-12-16T00:00:00%2B01:00";
const call = async (route: { GET: (req: Any) => Promise<Response> }, path: string, qs = RANGE) => {
  const res = await route.GET(new NextRequest(`http://localhost:3005${path}${qs ? `?${qs}` : ""}`));
  // the bytes as sent (Response.text() would drop the BOM)
  return { status: res.status, headers: res.headers, text: new TextDecoder("utf-8", { ignoreBOM: true }).decode(await res.arrayBuffer()) };
};
{
  as(null);
  const anon = [await call(RE, "/api/account/export/events"), await call(RR, "/api/account/export/runs"), await call(RP, "/api/account/export", "")];
  as(MIA);
  const mgr = [await call(RE, "/api/account/export/events"), await call(RR, "/api/account/export/runs"), await call(RP, "/api/account/export", "")];
  as(DAN);
  const own = [await call(RE, "/api/account/export/events"), await call(RR, "/api/account/export/runs"), await call(RP, "/api/account/export", "")];
  as(SOLO);
  const solo = [await call(RE, "/api/account/export/events"), await call(RR, "/api/account/export/runs"), await call(RP, "/api/account/export", "")];
  as(DAN);
  const bad = [await call(RE, "/api/account/export/events", "from=2026-12-08T00:00:00Z"), await call(RR, "/api/account/export/runs", "from=2025-01-01T00:00:00Z&to=2026-12-16T00:00:00Z")];
  check("D no session → 401 everywhere", anon.every((r) => r.status === 401), anon.map((r) => r.status));
  check("D a MANAGER seat → 403 in words (the events, the runs, the People list)", mgr.every((r) => r.status === 403 && JSON.parse(r.text).error === "Only owners export the activity."), mgr.map((r) => [r.status, r.text]));
  check("D an OWNER seat in a team and a personal account's owner → 200", [...own, ...solo].every((r) => r.status === 200), [...own, ...solo].map((r) => [r.status, r.text.slice(0, 80)]));
  check("D a bad range → 400 in words", bad[0].status === 400 && JSON.parse(bad[0].text).error === "Pick a start and an end day." && bad[1].status === 400 && JSON.parse(bad[1].text).error === AX.EXPORT_COPY.tooLong, bad.map((r) => r.text));
  const routes = ["src/app/api/account/export/route.ts", "src/app/api/account/export/events/route.ts", "src/app/api/account/export/runs/route.ts"].map(src);
  check("D every export route opens with requireActiveUser, answers GET only, never names the person's own id (the account's rows), reads with the session's service role",
    routes.every((r) => /const \{ user, refusal \} = await requireActiveUser\(\);\n  if \(!user\) return refusal;/.test(r) && !/export async function (POST|PATCH|PUT|DELETE)/.test(r) && !/actorId/.test(r) && /sessionAdmin\(\)/.test(r)) &&
      /if \(user\.role !== "owner"\) return \{ gate: null, refusal: refuse\(EXPORT_COPY\.ownersOnly, 403\) \};/.test(src("src/lib/activityExportServer.ts")));
  AR.setSessionDeps(null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("E events.csv");
{
  const ev = (id: number, account: string, actor: string | null, at: string, source: string, action: string, target: string[] = [], status: number | null = null): Obj => ({ id, account_id: account, actor_id: actor, at, source, action, target_ids: target, status });
  const rows = (): Obj[] => [
    ev(9, TEAM, DAN, "2026-12-15T13:02:00+00:00", "app", "POST /api/wardrobe", [CID]),
    ev(8, ELSE, ELSE, "2026-12-15T12:00:00+00:00", "app", "POST /api/wardrobe"),
    ev(7, TEAM, MIA, "2026-12-14T09:30:00+00:00", "mcp", "character_delete", [CID, "c0000000-0000-4000-8000-0000000000c2"], 400),
    ev(6, TEAM, MIA, "2026-12-13T09:30:00+00:00", "mcp", "generate_video", [], 200),
    ev(5, TEAM, GONE, "2026-12-12T08:00:00+00:00", "app", "POST /api/brand-new"),
    ev(4, TEAM, "dddd0000-0000-4000-8000-000000000009", "2026-12-10T08:00:00+00:00", "app", "DELETE /api/saved/items"),
    ev(3, TEAM, DAN, "2026-12-07T22:59:00+00:00", "app", "POST /api/characters"), // 23:59 Berlin on the 7th: before the range
    ev(2, TEAM, DAN, "2026-12-15T23:00:00+00:00", "app", "POST /api/characters"), // 00:00 Berlin on the 16th: after it
  ];
  const m = as(DAN, { account_events: rows() });
  const all = await call(RE, "/api/account/export/events");
  const L = linesOf(all.text);
  check("E the ACCOUNT's rows of the range only (not another account's, not the day before / after on the viewer's calendar), newest first, the columns as the brief",
    all.status === 200 && all.text.startsWith("﻿") &&
      eq(L, [
        "Time (UTC),Person,Action,Via,Status,Target ids",
        `2026-12-15T13:02:00.000Z,Daniel,Added a picture to the Library,app,—,${CID}`,
        `2026-12-14T09:30:00.000Z,Mia Kovačić,Deleted a character,connector,failed,${CID};c0000000-0000-4000-8000-0000000000c2`,
        "2026-12-13T09:30:00.000Z,Mia Kovačić,Generated a video,connector,ok,",
        "2026-12-12T08:00:00.000Z,Rhein,POST /api/brand-new,app,—,",
        "2026-12-10T08:00:00.000Z,someone,Unsaved,app,—,",
      ]) && m.log.filter((q) => q.table === "account_events").every((q) => q.filters.some(([op, k, v]) => op === "eq" && k === "account_id" && v === TEAM)), { L, log: m.log.filter((q) => q.table === "account_events") });
  check("E the answer: text/csv; charset=utf-8, an attachment named for the viewer's days, no-store, the row count",
    all.headers.get("content-type") === "text/csv; charset=utf-8" && all.headers.get("content-disposition") === 'attachment; filename="ascensus-events-2026-12-08-to-2026-12-15.csv"' &&
      all.headers.get("cache-control") === "no-store" && all.headers.get(AX.EXPORT_ROWS_HEADER) === "5", [...all.headers.entries()]);
  as(DAN, { account_events: rows() });
  const mia = await call(RE, "/api/account/export/events", `${RANGE}&person=${MIA}`);
  check("E the person filter: only their rows (the read asks actor_id), the file named for them",
    eq(linesOf(mia.text).slice(1).map((l) => l.split(",")[2]), ["Deleted a character", "Generated a video"]) && mia.headers.get("content-disposition") === 'attachment; filename="ascensus-events-2026-12-08-to-2026-12-15-mia-kovacic.csv"' &&
      mia.headers.get(AX.EXPORT_ROWS_HEADER) === "2", linesOf(mia.text));
  // paged + capped, straight through eventsExport with small limits
  const gate = (person: string | null = null) => ({ account: TEAM, query: { ...(AX.readExportQuery(new URLSearchParams(RANGE)) as Any).ok, person }, people: { [DAN]: "Daniel", [MIA]: "Mia Kovačić" } });
  const pm = memDb({ account_events: rows() });
  const paged = await AXS.eventsExport(pm.db, gate(), { page: 2, max: 100 });
  const pL = linesOf(await paged.text());
  const reads = pm.log.filter((q) => q.table === "account_events" && !q.head);
  check("E paged: a page at a time (limit = the page), the next one below the last id (`before`), the same 5 rows in order, never twice",
    pL.length === 6 && eq(pL.slice(1).map((l) => l.slice(0, 10)), ["2026-12-15", "2026-12-14", "2026-12-13", "2026-12-12", "2026-12-10"]) && reads.length === 3 && reads.every((q) => q.limit === 2) &&
      reads[1].filters.some(([op, k, v]) => op === "lt" && k === "id" && v === 7) && reads[2].filters.some(([op, k, v]) => op === "lt" && k === "id" && v === 5), reads.map((q) => q.filters));
  const capped = linesOf(await (await AXS.eventsExport(memDb({ account_events: rows() }).db, gate(), { page: 2, max: 3 })).text());
  const exact = linesOf(await (await AXS.eventsExport(memDb({ account_events: rows() }).db, gate(), { page: 2, max: 5 })).text());
  check("E capped: at the cap the last line says so — only when rows are left (exactly the cap → no such line)",
    capped.length === 5 && capped[4] === "Stopped at 3 rows — export a shorter range for the rest." && exact.length === 6 && !exact.some((l) => l.startsWith("Stopped")), { capped, exact });
  const missing = await AXS.eventsExport(memDb({}, { fail: (q) => (q.table === "account_events" ? { code: "42P01", message: "relation does not exist" } : null) }).db, gate());
  const broken = await AXS.eventsExport(memDb({ account_events: rows() }, { fail: (q) => (q.table === "account_events" && q.filters.some(([op, k]) => op === "lt" && k === "id") ? { message: "boom" } : null) }).db, gate(), { page: 2, max: 100 }).then(
    async (r) => {
      try {
        await r.text();
        return "read";
      } catch {
        return "cut off";
      }
    },
  );
  check("E the table missing → the header line alone; a read failing after the first page cuts the stream (never a silent short file)",
    body(await missing.text()) === "Time (UTC),Person,Action,Via,Status,Target ids\r\n" && broken === "cut off", broken);
  AR.setSessionDeps(null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("F runs.csv");
{
  const RUN = "a0000000-0000-4000-8000-0000000000a1"; // a batch parent (Dan) with one child
  const KID = "a0000000-0000-4000-8000-0000000000a2";
  const IDLE = "a0000000-0000-4000-8000-0000000000a3"; // started in the range, made nothing yet
  const OLD = "a0000000-0000-4000-8000-0000000000a4"; // started before the range, a row inside it
  const BATCH = "b0000000-0000-4000-8000-0000000000b1";
  const run = (id: string, over: Obj): Obj => ({ id, user_id: TEAM, parent_run_id: null, name: "Wan one call", workflow_id: null, workflow_slug: "wan-one-call", characterId: CID, status: "done", created_at: "2026-12-14T10:00:00+00:00", started_by: DAN, ...over });
  const gen = (id: string, over: Obj): Obj => ({ id, user_id: TEAM, mode: "video", prompt: "[video]", params: {}, image_urls: [`https://storage.example.com/${id}.mp4`], created_at: "2026-12-14T10:05:00+00:00", batch_id: null, status: "completed", model: "wan3", started_by: null, archived_at: null, ...over });
  const wanP = (runId: string | null, usd: number, extra: Obj = {}) => ({ wan: true, atlasUsd: usd, analysisUsd: 0.007, ...(runId ? { workflow: { runId } } : {}), ...extra });
  const tables = (): Tables => ({
    characters: [{ id: CID, user_id: TEAM, name: "Anna", created_at: "2026-11-01T00:00:00Z" }, { id: "c0000000-0000-4000-8000-0000000000c9", user_id: ELSE, name: "Other", created_at: "2026-11-01T00:00:00Z" }],
    workflow_runs: [
      run(RUN, {}),
      run(KID, { parent_run_id: RUN, created_at: "2026-12-14T10:00:01+00:00" }),
      run(IDLE, { status: "queued", created_at: "2026-12-15T09:00:00+00:00", started_by: MIA, characterId: null, name: "Character swap" }),
      run(OLD, { created_at: "2026-12-01T10:00:00+00:00", status: "failed" }),
      run("a0000000-0000-4000-8000-0000000000a9", { user_id: ELSE, started_by: ELSE }),
    ],
    generations: [
      gen("g1", { params: wanP(RUN, 0.76, { settings: { duration: 12.5 } }), started_by: DAN }),
      gen("g2", { params: wanP(KID, 0.5), started_by: DAN, created_at: "2026-12-14T10:06:00+00:00" }),
      gen("g3", { params: wanP(KID, 0.9), status: "failed", image_urls: [], created_at: "2026-12-14T10:07:00+00:00" }),
      gen("g4", { mode: "model", params: { run: { model: "bytedance/seedance-2", name: "Seedance 2.0", kind: "video", endpoint: "generateVideo", inputs: { prompt: "x" } }, atlasUsd: 0.31 }, model: "bytedance/seedance-2", started_by: MIA, created_at: "2026-12-13T09:00:00+00:00" }),
      gen("g5", { params: wanP(null, 0.42, { via: { token: TOK } }), created_at: "2026-12-12T09:00:00+00:00" }),
      gen("g6", { params: wanP(null, 0.2), batch_id: BATCH, started_by: DAN, created_at: "2026-12-11T09:00:00+00:00" }),
      gen("g7", { params: wanP(null, 0.25), batch_id: BATCH, started_by: DAN, status: "failed", created_at: "2026-12-11T09:01:00+00:00" }),
      gen("g8", { params: wanP(OLD, 0.33), started_by: DAN, created_at: "2026-12-09T09:00:00+00:00" }),
      gen("g9", { params: wanP(null, 5), archived_at: "2026-12-14T00:00:00Z", started_by: DAN }),
      gen("gx", { user_id: ELSE, params: wanP(null, 9), started_by: ELSE }),
      gen("gy", { params: wanP(null, 7), started_by: DAN, created_at: "2026-12-16T09:00:00+00:00" }), // after the range
    ],
    api_tokens: [{ id: TOK, user_id: MIA }],
  });
  const m = as(DAN, tables());
  const res = await call(RR, "/api/account/runs".replace("/runs", "/export/runs"));
  const L = linesOf(res.text);
  // Costs' own money for the same rows (costRowOf — the ledger the Costs page builds)
  const t = tables();
  const idx = CL.ledgerCharactersOf([{ id: CID, name: "Anna" }]);
  const runsBy = new Map((t.workflow_runs as Any[]).map((r) => [r.id, r]));
  const costOf = (ids: string[]) => ids.map((id) => (t.generations as Any[]).find((g) => g.id === id)).reduce((s, g) => s + CL.costUsdOf(CL.costRowOf(g, runsBy.get(CL.ledgerRunIdOf(g)), idx)), 0);
  const cost = (ids: string[]) => AX.costCell(costOf(ids));
  check("F one line per run as Costs groups them — the batch parent (its child's rows under it), the run started in the range with nothing yet, a row of a run started before the range, a single row, a connector's job, an old batch — newest first; another account's, archived and out-of-range rows out",
    res.status === 200 &&
      eq(L, [
        "Started (UTC),Person,What,Models,Character,Status,Cost USD,Outputs,Run id",
        `2026-12-15T09:00:00.000Z,Mia Kovačić,Character swap,,,queued,0.00,0,${IDLE}`,
        `2026-12-14T10:00:00.000Z,Daniel,Wan one call,Wan 3.0 Prime,Anna,done,${cost(["g1", "g2"])},2,${RUN}`,
        `2026-12-13T09:00:00.000Z,Mia Kovačić,Seedance 2.0,Seedance 2.0,,done,${cost(["g4"])},1,g4`,
        `2026-12-12T09:00:00.000Z,Mia Kovačić,Video · Wan 3.0 Prime,Wan 3.0 Prime,,done,${cost(["g5"])},1,g5`,
        `2026-12-11T09:00:00.000Z,Daniel,Video · Wan 3.0 Prime,Wan 3.0 Prime,,partly failed,${cost(["g6"])},1,${BATCH}`,
        `2026-12-01T10:00:00.000Z,Daniel,Wan one call,Wan 3.0 Prime,Anna,failed,${cost(["g8"])},1,${OLD}`,
      ]), L);
  check("F Cost USD is Costs' number: the completed rows' costRowOf sum (Atlas + the Gemini analysis), a failed row nothing, written as Costs writes money (no $)",
    cost(["g1", "g2"]) === "1.27" && Math.abs(costOf(["g1", "g2"]) - (0.76 + 0.007 + 0.5 + 0.007)) < 1e-9 && cost(["g4"]) === "0.31" && AX.costCell(0) === "0.00" && AX.costCell(0.004) === "0.004",
    [cost(["g1", "g2"]), cost(["g4"])]);
  check("F the reads are the ACCOUNT's: generations (not archived, in the range), workflow_runs (in the range + by id), characters — every one with user_id = the account",
    m.log.filter((q) => ["generations", "workflow_runs", "characters"].includes(q.table)).every((q) => q.filters.some(([op, k, v]) => op === "eq" && k === "user_id" && v === TEAM)) &&
      m.log.some((q) => q.table === "generations" && q.filters.some(([op, k, v]) => op === "is" && k === "archived_at" && v === null)) &&
      res.headers.get("content-disposition") === 'attachment; filename="ascensus-runs-2026-12-08-to-2026-12-15.csv"' && res.headers.get(AX.EXPORT_ROWS_HEADER) === "6");
  as(DAN, tables());
  const mia = linesOf((await call(RR, "/api/account/export/runs", `${RANGE}&person=${MIA}`)).text);
  check("F the person filter: the runs they started (the run's started_by, a row's own, their connector token's job)", eq(mia.slice(1).map((l) => l.split(",").at(-1)), [IDLE, "g4", "g5"]), mia);
  const g = { account: TEAM, query: { ...(AX.readExportQuery(new URLSearchParams(RANGE)) as Any).ok, person: null }, people: {} };
  const cap = linesOf(await (await AXS.runsExport(memDb(tables()).db, g, { page: 2, max: 2 })).text());
  check("F capped: at most the cap's lines, the last line says so; nobody named → someone, no person recorded → empty",
    cap.length === 4 && cap[3] === "Stopped at 2 rows — export a shorter range for the rest." && cap[1].split(",")[1] === "someone", cap);
  check("F the status words: a run's queued · running · paused · done · failed · cancelled → stopped; a row's pending / processing → running, completed → done; mixed rows",
    eq(["queued", "running", "paused", "done", "failed", "cancelled", "pending", "processing", "completed"].map(AX.statusWord), ["queued", "running", "paused", "done", "failed", "stopped", "running", "running", "done"]) &&
      AX.rowsStatusOf(["completed", "failed"]) === "partly failed" && AX.rowsStatusOf(["completed", "processing"]) === "running" && AX.rowsStatusOf(["failed", "failed"]) === "failed" && AX.rowsStatusOf([]) === "—");
  AR.setSessionDeps(null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("G the People list");
{
  as(DAN);
  const team = await call(RP, "/api/account/export", "");
  as(SOLO);
  const solo = await call(RP, "/api/account/export", "");
  check("G a team: its people as the app names them (a removed seat too), the team's own self row left out", team.status === 200 && eq(JSON.parse(team.text).people, [{ id: DAN, name: "Daniel" }, { id: MIA, name: "Mia Kovačić" }, { id: GONE, name: "Rhein" }]), team.text);
  check("G a personal account with no self row: the person, by the session's own name", solo.status === 200 && eq(JSON.parse(solo.text).people, [{ id: SOLO, name: "solo" }]), solo.text);
  check("G peopleListOf: a lone self row stays (a personal account's own)", eq(AXS.peopleListOf({ [SOLO]: "solo" }, SOLO), [{ id: SOLO, name: "solo" }]) && eq(AXS.peopleListOf({ [TEAM]: "Team", [DAN]: "Daniel" }, TEAM), [{ id: DAN, name: "Daniel" }]));
  AR.setSessionDeps(null);
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("H one money rule");
{
  // MERGE REPIN (2026-12-15, SR3 + SR4): the ledger hook left CostsNext for components/costs/costLedger.ts (SR4 — Settings › Costs
  // reads it too); the hook builds its rows with costRowOf, and neither file carries a money rule of its own
  const costs = src("src/components/costs/CostsNext.tsx");
  const hook = src("src/components/costs/costLedger.ts");
  const spend = src("src/lib/useSpend.ts");
  check("H the Costs ledger (CostsNext → components/costs/costLedger.ts useCostLedger) builds its rows with costRowOf (lib/costLedger.ts) — no money rule of its own",
    /import \{ useCostLedger \} from "@\/components\/costs\/costLedger";/.test(costs) && /gens\.map\(\(g\) => costRowOf\(g, runs\.get\(ledgerRunIdOf\(g\)\), idx\)\)/.test(hook) &&
      !/wanAtlasUsd|wanAnalysisUsd|upscaleUsdOf|rowUsd\(/.test(costs) && !/wanAtlasUsd|wanAnalysisUsd|upscaleUsdOf|rowUsd\(/.test(hook));
  check("H useSpend re-exports the row rules from lib/costLedger.ts (defined once)",
    /export \{ VIDEO_MODE_PREFIX, isVideoRow, isWanRow, rowUsd, wanAnalysisUsd, wanAtlasUsd, type SpendRow \} from "@\/lib\/costLedger";/.test(spend) && !/export function rowUsd|export function isWanRow/.test(spend) &&
      !/^"use client"/.test(src("src/lib/costLedger.ts")) && /costRowOf\(r, run, idx\)/.test(src("src/lib/activityExportServer.ts")));
}

// ════════════════════════════════════════════════════════════════════════════════════════════════════════════════
section("I the section");
{
  const AS = await import("@/components/settings/activity/ActivitySection");
  const View = pick<(p: Any) => Any>(AS, "ActivityExportView");
  const kindsOf = pick<(t: Any) => string[]>(AS, "kindsOf");
  const shareOf = pick<(j: Any) => number>(AS, "shareOf");
  const noop = () => {};
  const base = { preset: "week", range: { from: "2026-12-09", to: "2026-12-15" }, rangeError: null, people: [{ id: DAN, name: "Daniel" }, { id: MIA, name: "Mia Kovačić" }], person: null, ticks: { events: true, runs: true }, job: null, files: [],
    now: new Date(2026, 11, 15, 12).getTime(), pick: noop, setDay: noop, setPerson: noop, tick: noop, go: noop, save: noop };
  const r = (over: Obj) => renderToStaticMarkup(h(View, { s: { ...base, ...over } }));
  const both = r({});
  const ev = r({ ticks: { events: true, runs: false } });
  const ru = r({ ticks: { events: false, runs: true } });
  check("I the button follows the ticks: \"Export 2 files\" · \"Export events\" · \"Export runs\" (with the download mark); the mute line beside it",
    /data-export-go="true"><svg[^>]*>.*?<\/svg><span>Export 2 files<\/span>/.test(both) && /<span>Export events<\/span>/.test(ev) && /<span>Export runs<\/span>/.test(ru) &&
      /<span class="ax-note">CSV files, they open in Numbers or Excel<\/span>/.test(both) && AX.exportButtonWords(["events", "runs"]) === "Export 2 files");
  const custom = r({ preset: "custom", rangeError: "The end comes before the start.", range: { from: "2026-12-15", to: "2026-12-09" } });
  check("I the range: four chips (the on one pressed); From / To show the days, read only — editable on Custom; the range's refusal in red, the button off",
    (both.match(/data-export-range="/g) ?? []).length === 4 && /aria-pressed="true" data-export-range="week">Last 7 days</.test(both) &&
      /aria-label="From" readOnly="" tabindex="-1" value="2026-12-09"|aria-label="From"[^>]*readonly[^>]*value="2026-12-09"|aria-label="From" value="2026-12-09" readOnly=""/i.test(both) &&
      !/aria-label="From"[^>]*readonly/i.test(custom) && /<p class="se-bad" data-export-range-error="true">The end comes before the start\.<\/p>/.test(custom) && /disabled="" data-export-go/.test(custom),
    both.match(/<input[^>]*>/g));
  check("I People: Everyone + the people; the picked one selected", /<option value="" selected="">Everyone<\/option><option value="2222/.test(both) && /<option value="3333[^"]*" selected="">Mia Kovačić<\/option>/.test(r({ person: MIA })));
  check("I What goes in: two tick boxes with their lines", /data-export-tick="events"[^]*?<span class="ax-box on"[^]*?<span class="t">Events<\/span><span class="s">Who did what, and when<\/span>/.test(both) &&
    /<span class="t">Runs<\/span><span class="s">Each run with its cost, status, model and character<\/span>/.test(both) && /data-export-tick="runs"><input type="checkbox"\/><span class="ax-box"/.test(ev));
  const job = { key: 1, kinds: ["events", "runs"], title: "Events and runs · 9–15 Dec · everyone", totals: { events: 1284, runs: 312 }, got: { events: 643, runs: 156 }, error: null };
  const prep = r({ job });
  const failed = r({ job: { ...job, error: "Only owners export the activity." } });
  const files = r({ files: [{ key: "1-events", kind: "events", name: "ascensus-events-2026-12-09-to-2026-12-15.csv", title: "Events · 9–15 Dec · everyone", rows: 1284, url: "blob:x" }, { key: "1-runs", kind: "runs", name: "x.csv", title: "Runs · 9–15 Dec · everyone", rows: 312, url: "blob:y" }] });
  check("I while it builds: \"Your exports\" with the export's row — its title, the 2 px bar (no spinner) and \"Preparing · 1,284 events, 312 runs\"; the button off",
    /<h2 class="sx-gtitle">Your exports<\/h2>/.test(prep) && /data-export-job="preparing"/.test(prep) && /Events and runs · 9–15 Dec · everyone/.test(prep) &&
      /<span class="ax-bar" role="progressbar"[^>]*aria-valuenow="50"[^>]*><i style="width:50\.0%"><\/i><\/span>/.test(prep) && /data-export-preparing="true">Preparing · 1,284 events, 312 runs</.test(prep) &&
      /disabled="" data-export-go/.test(prep) && !/spinner/i.test(prep), prep.slice(prep.indexOf("Your exports"), prep.indexOf("Your exports") + 700));
  check("I a failure: its words in red on the export's row (role alert); the button back on", /data-export-job="failed"/.test(failed) && /<span class="ax-bad" role="alert" data-export-error="true">Only owners export the activity\.<\/span>/.test(failed) && !/disabled="" data-export-go/.test(failed));
  check("I done: one row per file — its title, \"Ready · 1,284 events\", a quiet Download — and no words about how long they stay; nothing before the first export",
    (files.match(/data-export-file="/g) ?? []).length === 2 && /Ready · 1,284 events/.test(files) && /Ready · 312 runs/.test(files) && /<button type="button" class="se-btn" data-export-download="events"><svg[^]*?<span>Download<\/span>/.test(files) &&
      !/stay|days\./i.test(files.replace(/Last 7 days/g, "")) && !/Your exports/.test(both));
  check("I kindsOf (the files' order) and shareOf (the lines over the rows + a header each; 0 before a count)",
    eq(kindsOf({ events: true, runs: true }), ["events", "runs"]) && eq(kindsOf({ events: false, runs: true }), ["runs"]) && shareOf({ kinds: ["events"], totals: {}, got: { events: 5 } }) === 0 &&
      shareOf({ kinds: ["events", "runs"], totals: { events: 9, runs: 9 }, got: { events: 10, runs: 0 } }) === 0.5 && shareOf({ kinds: ["runs"], totals: { runs: 1 }, got: { runs: 5 } }) === 1);
  check("I the words: the range (one month · two months · one day · another year), the title, preparing / ready",
    AX.rangeWords({ from: "2026-12-08", to: "2026-12-15" }, base.now) === "8–15 Dec" && AX.rangeWords({ from: "2026-11-28", to: "2026-12-05" }, base.now) === "28 Nov – 5 Dec" &&
      AX.rangeWords({ from: "2026-12-15", to: "2026-12-15" }, base.now) === "15 Dec" && AX.rangeWords({ from: "2025-12-28", to: "2026-01-03" }, base.now) === "28 Dec 2025 – 3 Jan 2026" &&
      AX.rangeWords({ from: "2025-11-01", to: "2025-11-30" }, base.now) === "1–30 Nov 2025" && AX.exportTitleOf(["runs"], { from: "2026-11-01", to: "2026-11-30" }, "Simon", base.now) === "Runs · 1–30 Nov · Simon" &&
      AX.preparingWords({}) === "Preparing" && AX.preparingWords({ events: 1 }) === "Preparing · 1 event" && AX.readyWords("runs", 1) === "Ready · 1 run");
  const css = src("src/components/settings/activity/activity.css");
  check("I activity.css: tokens only (no hex colour), the chips' on black, the tick box 18 radius 4, the 2 px bar, the phone's 44 px targets and 16 px inputs",
    !/#[0-9a-f]{3,8}\b/i.test(css.replace(/\/\*[\s\S]*?\*\//g, "")) && /\.ax-chip\[aria-pressed=true\]\{background:var\(--m-btn\)/.test(css) && /\.ax-box\{[^}]*width:18px;height:18px;border-radius:var\(--r-icon\)/.test(css) &&
      /\.ax-bar\{[^}]*height:2px/.test(css) && /\.se-page\.phone \.ax-date\{[^}]*height:44px/.test(css) && /\.se-page\.phone \.ax-date input\{[^}]*font-size:16px/.test(css) && /\.se-page\.phone \.ax-select select\{height:44px;font-size:16px\}/.test(css));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) {
  for (const f of fails) console.log(`  - ${f}`);
  process.exit(1);
}

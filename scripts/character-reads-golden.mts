// SP-W5 2 golden (2026-12-12, wave 4 part B 2 — the character page got slower in walk 5: 3.17 → 3.6 s). The page's reads
// ran four deep, one after the other: GET /api/characters → (its ids) GET /api/characters/stats + GET
// /api/characters/made-with → (its rows) the rows' runs from the browser → (their batches) the batches' runs. Now the
// three start on arrival and the runs come with the rows. Offline: the server reads run on a recording fake client, the
// wiring is read from the source. What it pins:
//   A  namedRunIdsOf / runInfoOf (lib/feedRunRows.ts): the run ids rows name (lower case, once, in order); a row → its info
//      as the browser's runs read made it
//   B  readRowRuns (lib/characterRowsServer.ts): the rows' runs, then their batches (≤ 100 ids a read), every read scoped
//      to the account; started_by missing → read again without it; any failed read → null (the page reads them itself);
//      no named runs → no read. REPIN (C5, 12-13): ONE round, each run's batch embedded (F)
//   F  C5 (2026-12-13): readRowRuns' one round = main's two rounds (the same runs in the same order, the same asked, the
//      runs store ends the same through noteRuns), the batch kept only when it is the account's own and without its
//      owner; the embed refused → main's two rounds; readSheetHidden's two reads side by side, the same answer as main's
//   C  accountCharacterIds: the account's characters, newest first, capped
//   D  the wiring: the character page asks made-with and the counts on arrival (not once its list is in); the counts ask
//      ?all=1 first; a page's answer carries its runs (not the in-flight re-read), laid into the runs store before the
//      rows are shown; the stats route's ?all=1 counts the account's characters
//                                                              npx tsx scripts/character-reads-golden.mts   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RUN_COLS_BASE, RUN_COLS_BY, RUNS_READ_MAX, namedRunIdsOf, runColsWithOwnedParent, runInfoOf, type FeedRunRow } from "@/lib/feedRunRows";
import { STATS_ALL_MAX, accountCharacterIds, readRowRuns } from "@/lib/characterRowsServer";
import { readSheetHidden } from "@/lib/sheetBuildsServer";
import { readSheetBuilds, sheetHiddenOf, type SheetBuilds } from "@/lib/sheetBuilds";
import { missingColumn } from "@/lib/team";

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}\n    got  ${g}\n    want ${w}`);
  }
}

// ── a recording fake of the service client: each read is { table, cols, eq, in, order, limit, not, single }, answered
//    by `answer` (a value or a promise) ──
type Read = { table: string; cols: string; eq: [string, unknown][]; in: [string, unknown[]][]; order: [string, boolean][]; limit: number | null; not: [string, string, unknown][]; single: boolean };
type Answer = { data: unknown; error: { code?: string; message: string } | null };
function fakeAdmin(answer: (r: Read) => Answer | Promise<Answer>) {
  const reads: Read[] = [];
  const admin = {
    from(table: string) {
      const r: Read = { table, cols: "", eq: [], in: [], order: [], limit: null, not: [], single: false };
      const q = {
        select(cols: string) {
          r.cols = cols;
          return q;
        },
        eq(c: string, v: unknown) {
          r.eq.push([c, v]);
          return q;
        },
        in(c: string, v: unknown[]) {
          r.in.push([c, [...v]]);
          return q;
        },
        order(c: string, o: { ascending: boolean }) {
          r.order.push([c, o.ascending]);
          return q;
        },
        limit(n: number) {
          r.limit = n;
          return q;
        },
        not(c: string, op: string, v: unknown) {
          r.not.push([c, op, v]);
          return q;
        },
        maybeSingle() {
          r.single = true;
          return q;
        },
        then(ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) {
          reads.push(r);
          return Promise.resolve(answer(r)).then(ok, bad);
        },
      };
      return q;
    },
  };
  return { admin: admin as unknown as SupabaseClient, reads };
}

const ACC = "acc00000-0000-4000-8000-000000000001";
const A = "aaaa0000-0000-4000-8000-00000000000a";
const B = "bbbb0000-0000-4000-8000-00000000000b";
const P = "pppp0000-0000-4000-8000-00000000000p";
const run = (id: string, parent: string | null, extra: Partial<FeedRunRow> = {}): FeedRunRow => ({ id, parent_run_id: parent, workflow_id: "w", workflow_slug: "s", name: "N", started_by: "u", created_at: "2026-12-12T00:00:00Z", ...extra });
const rowOf = (runId: unknown) => ({ params: { workflow: { runId, stepId: "x", key: "k" } } });

// ── A ──
check("A namedRunIdsOf: params.workflow.runId, lower case, each once, in the rows' order; none / not a string / empty → skipped", namedRunIdsOf([rowOf(A.toUpperCase()), rowOf(B), rowOf(A), { params: {} }, { params: null }, rowOf(4), rowOf(""), {}]), [A, B]);
check("A runInfoOf: id + parent lower case; a name that is not a string → \"\"; an empty started_by → null; from = place, else photo, else reel (a web address)", [
  runInfoOf(run(A.toUpperCase(), P.toUpperCase(), { name: null, started_by: "", place: "https://x/p.png", photo: "https://x/q.png" })),
  runInfoOf({ id: B, parent_run_id: null, workflow_id: null, workflow_slug: null, name: "Swap" }),
], [
  [A, { parent: P, workflowId: "w", slug: "s", name: "", startedBy: null, at: "2026-12-12T00:00:00Z", from: "https://x/p.png" }],
  [B, { parent: null, workflowId: null, slug: null, name: "Swap", startedBy: null, at: null, from: null }],
]);
check("A the columns: the inputs' place / photo / reel and the definition's name; + started_by, created_at", [RUN_COLS_BASE, RUN_COLS_BY], [
  "id, parent_run_id, workflow_id, workflow_slug, name:definition->>name, place:inputs->>place, photo:inputs->>photo, reel:inputs->>reel",
  "id, parent_run_id, workflow_id, workflow_slug, name:definition->>name, place:inputs->>place, photo:inputs->>photo, reel:inputs->>reel, started_by, created_at",
]);

// ── B ──
// the server's view (service role): every run, each with its owner; a read with the batch embedded answers it (any owner)
const ownedDb = (rows: (FeedRunRow & { user_id: string })[]) => new Map(rows.map((r) => [r.id, r]));
const serverAnswer = (db: Map<string, FeedRunRow & { user_id: string }>, o: { embedRefused?: boolean; noStartedBy?: boolean; failIf?: (r: Read) => boolean } = {}) => (r: Read): Answer => {
  if (o.failIf?.(r)) return { data: null, error: { message: "boom" } };
  const embed = r.cols.includes("parent:parent_run_id(");
  if (o.noStartedBy && r.cols.includes("started_by")) return { data: null, error: { code: "42703", message: "column workflow_runs.started_by does not exist" } };
  if (embed && o.embedRefused) return { data: null, error: { code: "PGRST200", message: "Could not find a relationship between 'workflow_runs' and 'parent_run_id'" } };
  const by = r.cols.includes("started_by");
  const base = (x: FeedRunRow & { user_id: string }, owner: boolean) => {
    const { user_id, ...b } = x as FeedRunRow & { user_id: string };
    const out: Record<string, unknown> = { ...b };
    if (!by) {
      delete out.started_by;
      delete out.created_at;
    }
    if (owner) out.user_id = user_id;
    return out;
  };
  const acc = r.eq.find(([c]) => c === "user_id")?.[1];
  const data = (r.in[0]?.[1] ?? []).map((id) => db.get(String(id))).filter((x): x is FeedRunRow & { user_id: string } => !!x && x.user_id === acc).map((x) => {
    if (!embed) return base(x, false);
    const p = x.parent_run_id ? db.get(x.parent_run_id.toLowerCase()) : undefined;
    return { ...base(x, false), parent: p ? base(p, true) : null };
  });
  return { data, error: null };
};
{
  const db = ownedDb([{ ...run(A, P.toUpperCase()), user_id: ACC }, { ...run(B, null), user_id: ACC }, { ...run(P, null), user_id: ACC }]);
  const f = fakeAdmin(serverAnswer(db));
  const got = await readRowRuns(f.admin, ACC, [rowOf(A), rowOf(B), rowOf(A), { params: {} }]);
  check("B the rows' runs, then the batch a child named (lower case), the read the account's own, with started_by", [
    // REPIN (C5, 12-13): ONE read, the batch embedded (was a second read of [P])
    got?.asked, got?.runs.map((r) => r.id), f.reads.map((r) => [r.table, r.cols === runColsWithOwnedParent(RUN_COLS_BY), r.eq, r.in]),
  ], [
    [A, B], [A, B, P],
    [["workflow_runs", true, [["user_id", ACC]], [["id", [A, B]]]]],
  ]);
}
{
  const ids = Array.from({ length: 230 }, (_, i) => `r${String(i).padStart(3, "0")}`);
  const f = fakeAdmin(() => ({ data: [], error: null }));
  const got = await readRowRuns(f.admin, ACC, ids.map(rowOf));
  check("B ≤ 100 ids a read (230 → 100 + 100 + 30); a run not found stays out (no second round)", [got?.runs.length, f.reads.map((r) => r.in[0][1].length)], [0, [100, 100, 30]]);
}
{
  let n = 0;
  // REPIN (C5, 12-13): the read is the embedded one, with started_by → without it (the batch embedded the same way)
  const f = fakeAdmin((r) => (r.cols.includes("started_by") ? (n++, { data: null, error: { code: "42703", message: 'column workflow_runs.started_by does not exist' } }) : { data: [run(A, null)], error: null }));
  const got = await readRowRuns(f.admin, ACC, [rowOf(A)]);
  check("B a database without started_by: read again without it", [n, f.reads.map((r) => r.cols === runColsWithOwnedParent(RUN_COLS_BASE)), got?.runs.map((r) => r.id)], [1, [false, true], [A]]);
}
{
  // REPIN (C5, 12-13): the failing read is the one round's (with the embed, then without it) — or main's second round,
  // once the embed was refused
  const f = fakeAdmin(() => ({ data: null, error: { message: "boom" } }));
  const fails = await readRowRuns(f.admin, ACC, [rowOf(A)]);
  const f2 = fakeAdmin(serverAnswer(ownedDb([{ ...run(A, P), user_id: ACC }, { ...run(P, null), user_id: ACC }]), { embedRefused: true, failIf: (r) => r.in[0][1].includes(P) }));
  const fails2 = await readRowRuns(f2.admin, ACC, [rowOf(A)]);
  const g = fakeAdmin(() => {
    throw new Error("offline");
  });
  const throws = await readRowRuns(g.admin, ACC, [rowOf(A)]);
  const h = fakeAdmin(() => ({ data: [], error: null }));
  const none = await readRowRuns(h.admin, ACC, [{ params: {} }]);
  check("B a failed read (either round) or a throw → null (the answer carries no runs); no runs named → no read, nothing asked", [fails, f.reads.length, fails2, f2.reads.length, throws, none, h.reads.length], [null, 2, null, 3, null, { runs: [], asked: [] }, 0]);
}

// ── C ──
{
  const f = fakeAdmin(() => ({ data: [{ id: A.toUpperCase() }, { id: B }], error: null }));
  const ids = await accountCharacterIds(f.admin, ACC);
  check("C the account's characters, newest first (GET /api/characters' order), ≤ STATS_ALL_MAX, lower case", [ids, f.reads.map((r) => [r.table, r.cols, r.eq, r.order, r.limit])], [[A, B], [["characters", "id", [["user_id", ACC]], [["created_at", false]], STATS_ALL_MAX]]]);
}

// ── D ──
{
  const page = readFileSync("src/components/characters/CharacterPage.tsx", "utf8");
  const data = readFileSync("src/components/characters/useCharacterData.ts", "utf8");
  const route = readFileSync("src/app/api/characters/made-with/route.ts", "utf8");
  const stats = readFileSync("src/app/api/characters/stats/route.ts", "utf8");
  const store = readFileSync("src/components/feed/useFeedRuns.ts", "utf8");
  check("D the page asks her rows and the counts on arrival: useMadeWith(cid), useCharacterStats(ids, { early: true }) — no wait on the list", [
    /const made = useMadeWith\(cid\);/.test(page), /useMadeWith\(load === "ok"/.test(page), /const stats = useCharacterStats\(ids, \{ early: true \}\);/.test(page),
  ], [true, false, true]);
  check("D the counts: ?all=1 once on arrival; a list it covered is not read again; else by ids as before", [
    // CH4 (2026-12-14) REPIN: the URL is charactersEarly's STATS_ALL_PATH (the document boot asks the same one), and the
    // document's own read is taken first (scripts/characters-list-golden.mts pins the take)
    /getJson<StatsAnswer>\(STATS_ALL_PATH\)/.test(data) && /export const STATS_ALL_PATH = "\/api\/characters\/stats\?all=1";/.test(readFileSync("src/lib/early/charactersEarly.ts", "utf8")),
    /if \(first && list\.every\(\(id\) => first\.ids\.has\(id\)\)\) \{/.test(data),
    /`\/api\/characters\/stats\?ids=\$\{list\.slice\(i, i \+ STATS_CHUNK\)\.join\(","\)\}`/.test(data),
  ], [true, true, true]);
  check("D a page's answer carries its runs (the in-flight re-read none); laid into the runs store before the rows are returned", [
    // REPIN (SH1, 12-13): the runs are read beside her sheet builds (readSheetHidden), and the answer spreads both
    // REPIN (C4, 12-13): the same reads, each timed (timedPart), and the same body through timedJson
    /if \(q\.has\("ids"\)\) return timedJson\(t, \{ rows \}\);\s*const \[runs, sheetHidden\] = await Promise\.all\(\[\s*timedPart\(t, "runs", \(\) => readRowRuns\(admin, user\.id, rows\)\),\s*timedPart\(t, "sheet", \(\) => readSheetHidden\(/.test(route),
    /\{ rows, \.\.\.\(runs \? \{ runs: runs\.runs, runsAsked: runs\.asked \} : \{\}\), \.\.\.\(sheetHidden \? \{ sheetHidden \} : \{\}\) \}/.test(route),
    /if \(Array\.isArray\(body\.runs\) && Array\.isArray\(body\.runsAsked\)\) noteRuns\(body\.runs, body\.runsAsked\);\s*const sheetHidden = [^\n]*\n\s*return \{ rows: body\.rows, error: null,/.test(data),
  ], [true, true, true]);
  check("D the store: noteRuns keeps them as read (both rounds asked) and tells the page; its own read uses the same rule", [
    /export function noteRuns\(rows: readonly FeedRunRow\[\], were: readonly string\[\]\): void \{\s*seed\(\);/.test(store),
    /asked\.add\(id\);\s*if \(info\.parent\) asked\.add\(info\.parent\);\s*\}\s*keep\(\);\s*changed\(\);/.test(store),
    // F1 (2026-12-13) REPIN: the store's own read moved unchanged to lib/feedRunsRead.ts (shared with GET /api/feed/first)
    // F2 (2026-12-13) REPIN: + noteRunsRead (GET /api/feed/first's runs replayed as the store's own read leaves them)
    (store.match(/runInfoOf\(r\)/g) ?? []).length + (readFileSync("src/lib/feedRunsRead.ts", "utf8").match(/runInfoOf\(r\)/g) ?? []).length - (/export function noteRunsRead\([^)]*\): void \{\s*seed\(\);[\s\S]{0,200}const \[id, info\] = runInfoOf\(r\);/.test(store) ? 1 : 0),
  ], [true, true, 2]);
  check("D the stats route: ?all=1 → { ids, stats } of the account's characters; ?ids= as before", [
    // CH4 (2026-12-14) REPIN: the same reads, each timed (timedPart, the counts' `t`), the same body through answer()
    /if \(q\.get\("all"\) === "1"\) \{\s*const ids = await timedPart\(t, "ids", \(\) => accountCharacterIds\(admin, user\.id\)\);\s*return answer\(\{ ids, stats: ids\.length \? await readCharacterStats\(admin, user\.id, ids, t\) : \{\} \}, t\);/.test(stats),
    /\.slice\(0, STATS_MAX_IDS\);/.test(stats),
  ], [true, true]);
}

// ── E · C4 (2026-12-13): made-with's Server-Timing — measure only ──
{
  const route = readFileSync("src/app/api/characters/made-with/route.ts", "utf8");
  const { timingOf } = await import("@/lib/serverTiming");
  check("E the parts, in order", /const MADE_WITH_TIMING_PARTS = \["gate", "rows", "runs", "sheet", "json", "bytes", "n"\] as const;/.test(route), true);
  check("E the clock starts before the session (gate = requireActiveUser), the rows read timed as the same query", [
    /export async function GET\(req: NextRequest\) \{\s*const t0 = performance\.now\(\);\s*const \{ user, refusal \} = await requireActiveUser\(\);\s*if \(!user\) return refusal;\s*const t: Timings<MadeWithPart> = \{ gate: performance\.now\(\) - t0 \};/.test(route),
    /await timedPart\(t, "rows", async \(\) => await read\.order\("created_at", \{ ascending: false \}\)\.order\("id", \{ ascending: false \}\)\.limit\(MADE_WITH_PAGE\)\);/.test(route),
  ], [true, true]);
  check("E every 200 goes through timedJson: the body = JSON.stringify of the same answer, application/json, the header in the parts' order", [
    /const body = JSON\.stringify\(answer\);[\s\S]{0,200}t\.bytes = Buffer\.byteLength\(body\);\s*t\.n = answer\.rows\.length;\s*return new NextResponse\(body, \{ headers: \{ "Content-Type": "application\/json", "Server-Timing": timingOf\(MADE_WITH_TIMING_PARTS, t\) \} \}\);/.test(route),
    (route.match(/NextResponse\.json\(\{ rows/g) ?? []).length,
    (route.match(/return timedJson\(t, /g) ?? []).length,
    /return timedJson\(t, \{ rows, \.\.\.\(runs \? \{ runs: runs\.runs, runsAsked: runs\.asked \} : \{\}\), \.\.\.\(sheetHidden \? \{ sheetHidden \} : \{\}\) \}\);/.test(route),
  ], [true, 0, 3, true]);
  check("E the header value (lib/serverTiming): measured parts only, in order, 0.1 ms", timingOf(["gate", "rows", "runs", "sheet", "json", "bytes", "n"], { rows: 12.34, gate: 1, n: 150, bytes: 906000 }), "gate;dur=1, rows;dur=12.3, bytes;dur=906000, n;dur=150");
}

// a run's columns in one key order (PostgREST's embedded order differs; the values are what count)
const canon = (rows: readonly unknown[] | undefined) => JSON.stringify((rows ?? []).map((r) => Object.fromEntries(Object.entries(r as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))));
// ── F · C5 (2026-12-13): made-with's runs in ONE round, its sheet reads side by side — the same answers as main's ──
{
  // the reference: main's readRowRuns (0c6a33b6), verbatim — two rounds, plain reads
  const mainReadRowRuns = async (admin: SupabaseClient, accountId: string, rows: readonly { params?: unknown }[]): Promise<{ runs: FeedRunRow[]; asked: string[] } | null> => {
    const asked = namedRunIdsOf(rows);
    const seen = new Set(asked);
    const runs: FeedRunRow[] = [];
    let todo = asked;
    try {
      for (let round = 0; round < 2 && todo.length; round++) {
        const next: string[] = [];
        for (let i = 0; i < todo.length; i += RUNS_READ_MAX) {
          const part = todo.slice(i, i + RUNS_READ_MAX);
          const read = (cols: string) => admin.from("workflow_runs").select(cols).eq("user_id", accountId).in("id", part);
          let { data, error } = await read(RUN_COLS_BY);
          if (error && missingColumn(error, "started_by")) ({ data, error } = await read(RUN_COLS_BASE));
          if (error) return null;
          for (const r of (data ?? []) as unknown as FeedRunRow[]) {
            runs.push(r);
            const parent = r.parent_run_id ? r.parent_run_id.toLowerCase() : null;
            if (parent && !seen.has(parent)) {
              seen.add(parent);
              next.push(parent);
            }
          }
        }
        todo = next;
      }
    } catch {
      return null;
    }
    return { runs, asked };
  };
  const OTHER = "0the0000-0000-4000-8000-000000000002";
  const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const mine = (n: number, parent: number | null, extra: Partial<FeedRunRow> = {}) => ({ ...run(U(n), parent === null ? null : U(parent), { name: `Run ${n}`, place: n % 3 ? null : `https://storage.example/p${n}.jpg`, started_by: `user-${n % 2}`, ...extra }), user_id: ACC });
  const theirs = (n: number, parent: number | null) => ({ ...mine(n, parent), user_id: OTHER });
  // the world: 50 = another account's batch; 60 = a batch gone (deleted); 61 has its own batch 62 (two levels only);
  // 8 = another account's run a row names; 20 and 30 = batches of many
  const db = ownedDb([
    mine(1, null), mine(2, 10), mine(3, 10), mine(4, 10), mine(10, null), mine(5, 50), theirs(50, null), mine(6, 60),
    mine(7, 61), mine(61, 62), mine(62, null), theirs(8, null), mine(9, 10, { started_by: "", place: null, photo: "https://storage.example/q.png" }),
    ...Array.from({ length: 30 }, (_, k) => mine(100 + k, 20)), mine(20, null),
    ...Array.from({ length: 150 }, (_, k) => mine(300 + k, 30)), mine(30, null),
  ]);
  const cases: [string, string[]][] = [
    ["a single run", [U(1)]],
    ["children with their batch, the batch named by many", [U(2), U(3), U(4), U(9)]],
    ["a batch of another account", [U(5)]],
    ["a batch gone", [U(6)]],
    ["a batch's own batch (two levels only)", [U(7)]],
    ["a batch the rows also name", [U(10), U(2), U(3)]],
    ["a run of another account + an unknown id", [U(8), U(1), U(999)]],
    ["130 ids: a batch named in part 1 and listed in part 2", [...Array.from({ length: 30 }, (_, k) => U(100 + k)), ...Array.from({ length: 99 }, (_, k) => U(2000 + k)), U(20)]],
    ["150 children of one batch over two parts: the batch once", Array.from({ length: 150 }, (_, k) => U(300 + k))],
    ["all of it", [U(1), U(2), U(5), U(6), U(7), U(8), U(10), U(61), ...Array.from({ length: 150 }, (_, k) => U(300 + k))]],
  ];
  const FR = (await import("@/components/feed/useFeedRuns")) as unknown as {
    noteRuns: (rows: readonly FeedRunRow[], were: readonly string[]) => void;
    feedRunsTest: { reset: (c: unknown) => void; state: () => { known: Map<string, unknown>; asked: Set<string> } };
  };
  const storeOf = (a: { runs: FeedRunRow[]; asked: string[] } | null) => {
    FR.feedRunsTest.reset(() => ({ from: () => { throw new Error("no read"); } }));
    if (a) FR.noteRuns(a.runs, a.asked);
    const st = FR.feedRunsTest.state();
    return JSON.stringify([[...st.known].sort(([x], [y]) => x.localeCompare(y)), [...st.asked].sort()]);
  };
  const same: string[] = [];
  const diff: unknown[] = [];
  const reads: [number, number, number][] = [];
  for (const [name, ids] of cases) {
    const rows = ids.map(rowOf);
    const m = fakeAdmin(serverAnswer(db));
    const want = await mainReadRowRuns(m.admin, ACC, rows);
    const o = fakeAdmin(serverAnswer(db));
    const one = await readRowRuns(o.admin, ACC, rows);
    const b = fakeAdmin(serverAnswer(db, { embedRefused: true }));
    const back = await readRowRuns(b.admin, ACC, rows);
    const ok = [one, back].every((g) => !!g && canon(g.runs) === canon(want?.runs) && JSON.stringify(g.asked) === JSON.stringify(want?.asked) && storeOf(g) === storeOf(want));
    if (ok) same.push(name);
    else diff.push({ name, want: want?.runs.map((r) => r.id.slice(-4)), one: one?.runs.map((r) => r.id.slice(-4)), back: back?.runs.map((r) => r.id.slice(-4)) });
    reads.push([m.reads.length, o.reads.every((r) => r.cols === runColsWithOwnedParent(RUN_COLS_BY)) ? o.reads.length : -1, b.reads.length]);
  }
  check("F the one round = main's two rounds: the same runs (same order, same columns), the same asked, the runs store the same after noteRuns — and so is the fallback (10 cases)", [same.length, diff], [cases.length, []]);
  check("F reads per case (main · one round, all embedded · embed refused): one read per ≤ 100 ids; refused = main's count + the refused one", reads, [[1, 1, 2], [2, 1, 3], [2, 1, 3], [2, 1, 3], [2, 1, 3], [1, 1, 2], [1, 1, 2], [2, 2, 3], [3, 2, 4], [3, 2, 4]]);
}
{
  const db = ownedDb([{ ...run(A, P), user_id: ACC }, { ...run(B, "dddd0000-0000-4000-8000-00000000000d"), user_id: ACC }, { ...run(P, null), user_id: ACC }, { ...run("dddd0000-0000-4000-8000-00000000000d", null), user_id: "someone-else" }]);
  const f = fakeAdmin(serverAnswer(db));
  const got = await readRowRuns(f.admin, ACC, [rowOf(A), rowOf(B)]);
  check("F the read: the account's runs with their batch embedded with its owner — `${RUN_COLS_BY}, parent:parent_run_id(${RUN_COLS_BY}, user_id)`", [
    runColsWithOwnedParent(RUN_COLS_BY), f.reads.map((r) => [r.cols === runColsWithOwnedParent(RUN_COLS_BY), r.eq, r.in]),
  ], [`${RUN_COLS_BY}, parent:parent_run_id(${RUN_COLS_BY}, user_id)`, [[true, [["user_id", ACC]], [["id", [A, B]]]]]]);
  check("F the answer: no run carries `parent` or `user_id`; another account's batch stays out; a batch is the plain read's row", [
    got?.runs.map((r) => r.id), got?.runs.some((r) => "parent" in r || "user_id" in r), canon(got?.runs.slice(-1)) === canon([run(P, null)]),
  ], [[A, B, P], false, true]);
  // a batch embedded under another id than the run names (never from PostgREST; the reader trusts only the one it named)
  const odd = fakeAdmin(() => ({ data: [{ ...run(A, P), parent: { ...run(B, null), user_id: ACC } }], error: null }));
  const g2 = await readRowRuns(odd.admin, ACC, [rowOf(A)]);
  const caps = fakeAdmin(() => ({ data: [{ ...run(A, P), parent: { ...run(P.toUpperCase(), null), user_id: ACC.toUpperCase() } }], error: null }));
  const g3 = await readRowRuns(caps.admin, ACC, [rowOf(A)]);
  check("F a batch embedded under another id is left out; the owner and id compare in lower case", [g2?.runs.map((r) => r.id), g3?.runs.map((r) => r.id.toLowerCase())], [[A], [A, P]]);
}
{
  // the embed refused on part 1 of 2: that part again without it, part 2 without it, the batches in a second round
  const db = ownedDb([...Array.from({ length: 130 }, (_, k) => ({ ...run(`r${String(k).padStart(3, "0")}`, P), user_id: ACC })), { ...run(P, null), user_id: ACC }]);
  const f = fakeAdmin(serverAnswer(db, { embedRefused: true }));
  const got = await readRowRuns(f.admin, ACC, Array.from({ length: 130 }, (_, k) => rowOf(`r${String(k).padStart(3, "0")}`)));
  const kind = (r: Read) => `${r.cols.includes("parent:") ? "embed" : "plain"}${r.cols.includes("started_by") ? "+by" : ""}:${r.in[0][1].length}`;
  check("F the embed refused: that part again without it, the next part without it, the batch in a second round (main's reads)", [f.reads.map(kind), got?.runs.length], [["embed+by:100", "plain+by:100", "plain+by:30", "plain+by:1"], 131]);
  const g = fakeAdmin(serverAnswer(ownedDb([{ ...run(A, P), user_id: ACC }, { ...run(P, null), user_id: ACC }]), { embedRefused: true, noStartedBy: true }));
  const got2 = await readRowRuns(g.admin, ACC, [rowOf(A)]);
  check("F no started_by AND the embed refused: embedded with it → embedded without it → plain without it, then the batch (plain, with it → without it)", [g.reads.map(kind), got2?.runs.map((r) => r.id)], [["embed+by:1", "embed:1", "plain:1", "plain+by:1", "plain:1"], [A, P]]);
}
{
  // the reference: main's readSheetHidden (0c6a33b6), verbatim — her stored list, THEN the marked runs
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
  const runIdOf = (params: unknown): string | null => {
    const w = isObj(params) ? params.workflow : null;
    const id = isObj(w) ? w.runId : null;
    return typeof id === "string" && id ? id.toLowerCase() : null;
  };
  const storedOf = async (admin: SupabaseClient, accountId: string, characterId: string): Promise<{ settings: unknown; sb: SheetBuilds } | null> => {
    const { data, error } = await admin.from("characters").select("settings").eq("id", characterId).eq("user_id", accountId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const settings = (data as { settings?: unknown }).settings;
    return { settings, sb: readSheetBuilds(settings) };
  };
  const mainReadSheetHidden = async (admin: SupabaseClient, accountId: string, characterId: string, rows: readonly { id?: unknown; params?: unknown }[], all: boolean): Promise<string[] | null> => {
    try {
      const stored = await storedOf(admin, accountId, characterId);
      if (!stored) return null;
      const runIds = namedRunIdsOf(rows);
      const marked = new Set<string>();
      for (let i = 0; i < runIds.length; i += RUNS_READ_MAX) {
        const { data, error } = await admin.from("workflow_runs").select("id, sb:params->studio->sheetBuild").eq("user_id", accountId).in("id", runIds.slice(i, i + RUNS_READ_MAX)).not(`params->studio->sheetBuild`, "is", null);
        if (error) break;
        for (const r of (data ?? []) as unknown as { id: string; sb: unknown }[]) if (r.sb === true) marked.add(r.id.toLowerCase());
      }
      const markedRows = rows.flatMap((r) => (typeof r.id === "string" && marked.has(runIdOf(r.params) ?? "") ? [r.id.toLowerCase()] : []));
      const ids = new Set(rows.flatMap((r) => (typeof r.id === "string" ? [r.id.toLowerCase()] : [])));
      const hidden = sheetHiddenOf(stored.sb, markedRows);
      return all ? hidden : hidden.filter((x) => ids.has(x));
    } catch {
      return null;
    }
  };
  const CH = "c0000000-0000-4000-8000-0000000000c1";
  const G = (n: number) => `9e000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const R = (n: number) => `7a000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const gen = (g: number, r: number | null) => ({ id: G(g).toUpperCase(), params: r === null ? {} : { workflow: { runId: R(r) } } });
  // runs 1 + 3 marked (sb true), 2 marked oddly ("yes"), 4 not marked; 150 more marked for two parts
  const marks = new Map<string, unknown>([[R(1), true], [R(2), "yes"], [R(3), true], ...Array.from({ length: 150 }, (_, k) => [R(100 + k), true] as [string, unknown])]);
  type W = { stored?: unknown; storedErr?: boolean; storedThrows?: boolean; markErr?: (part: unknown[]) => boolean; markThrows?: boolean };
  const world = (w: W) => (r: Read): Answer => {
    if (r.table === "characters") {
      if (w.storedThrows) throw new Error("offline");
      if (w.storedErr) return { data: null, error: { message: "boom" } };
      return { data: w.stored === undefined ? null : { settings: w.stored }, error: null };
    }
    if (w.markThrows) throw new Error("offline");
    const part = r.in[0]?.[1] ?? [];
    if (w.markErr?.(part)) return { data: null, error: { message: "boom" } };
    return { data: part.flatMap((id) => (marks.has(String(id)) ? [{ id: String(id).toUpperCase(), sb: marks.get(String(id)) }] : [])), error: null };
  };
  const settings = { sheet_builds: { hidden: [G(9), G(5)], shown: [G(3)] }, other: 1 };
  const rows = [gen(1, 1), gen(2, 2), gen(3, 3), gen(4, 4), gen(5, null), gen(6, 1)];
  const many = [...rows, ...Array.from({ length: 150 }, (_, k) => gen(100 + k, 100 + k))];
  const cases: [string, W, typeof rows][] = [
    ["her list + the marked rows, minus the shown", { stored: settings }, rows],
    ["no stored list", { stored: {} }, rows],
    ["no such character", {}, rows],
    ["her list read fails", { storedErr: true }, rows],
    ["her list read throws", { storedThrows: true }, rows],
    ["the marker read fails", { stored: settings, markErr: () => true }, rows],
    ["the marker read throws", { stored: settings, markThrows: true }, rows],
    ["no runs named", { stored: settings }, [gen(5, null), gen(7, null)]],
    ["two marker parts", { stored: settings }, many],
    ["two marker parts, the second fails (the first's marks hold)", { stored: settings, markErr: (p) => p.length < 100 }, many],
  ];
  const got: unknown[] = [];
  const want: unknown[] = [];
  for (const [, w, rr] of cases) for (const all of [false, true]) {
    got.push(await readSheetHidden(fakeAdmin(world(w)).admin, ACC, CH, rr, all));
    want.push(await mainReadSheetHidden(fakeAdmin(world(w)).admin, ACC, CH, rr, all));
  }
  check("F readSheetHidden: the same answer as main's (10 cases × page / whole list)", got, want);
  check("F …which is not trivial: the page hides 3 (all: 4), null when her character is missing or unread, her list alone when the marker read fails", [(got[0] as string[] | null)?.length, got[1] && (got[1] as string[]).length, got[4], got[6], got[8], (got[10] as string[] | null)?.length], [3, 4, null, null, null, 1]);
  // side by side: both reads are out before either answers
  const pending: (() => void)[] = [];
  const f = fakeAdmin((r) => new Promise<Answer>((done) => pending.push(() => done(world({ stored: settings })(r)))));
  const out = readSheetHidden(f.admin, ACC, CH, rows, false);
  await new Promise((r) => setTimeout(r, 5));
  const outBefore = f.reads.map((r) => r.table).sort();
  // answer whatever is out, until it settles (one after the other would ask the second read only now)
  let settledOut = false;
  void out.then(() => (settledOut = true));
  for (let i = 0; i < 10 && !settledOut; i++) {
    for (const go of pending.splice(0)) go();
    await new Promise((r) => setTimeout(r, 5));
  }
  const answer = await out;
  check("F readSheetHidden: her list and the marked runs are both asked before either answers (side by side), the same reads as main's", [
    outBefore, f.reads.map((r) => [r.table, r.cols, r.eq, r.in.length, r.not, r.single]), answer,
  ], [
    ["characters", "workflow_runs"],
    [["characters", "settings", [["id", CH], ["user_id", ACC]], 0, [], true], ["workflow_runs", "id, sb:params->studio->sheetBuild", [["user_id", ACC]], 1, [["params->studio->sheetBuild", "is", null]], false]],
    await mainReadSheetHidden(fakeAdmin(world({ stored: settings })).admin, ACC, CH, rows, false),
  ]);
}

console.log(`${pass}/${pass + fail} OK${fail ? ` — ${fail} failed` : ""}`);
process.exit(fail ? 1 : 0);

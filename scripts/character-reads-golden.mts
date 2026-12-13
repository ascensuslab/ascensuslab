// SP-W5 2 golden (2026-12-12, wave 4 part B 2 — the character page got slower in walk 5: 3.17 → 3.6 s). The page's reads
// ran four deep, one after the other: GET /api/characters → (its ids) GET /api/characters/stats + GET
// /api/characters/made-with → (its rows) the rows' runs from the browser → (their batches) the batches' runs. Now the
// three start on arrival and the runs come with the rows. Offline: the server reads run on a recording fake client, the
// wiring is read from the source. What it pins:
//   A  namedRunIdsOf / runInfoOf (lib/feedRunRows.ts): the run ids rows name (lower case, once, in order); a row → its info
//      as the browser's runs read made it
//   B  readRowRuns (lib/characterRowsServer.ts): the rows' runs, then their batches (two rounds, ≤ 100 ids a read), every
//      read scoped to the account; started_by missing → read again without it; any failed read → null (the page reads
//      them itself); no named runs → no read
//   C  accountCharacterIds: the account's characters, newest first, capped
//   D  the wiring: the character page asks made-with and the counts on arrival (not once its list is in); the counts ask
//      ?all=1 first; a page's answer carries its runs (not the in-flight re-read), laid into the runs store before the
//      rows are shown; the stats route's ?all=1 counts the account's characters
//                                                              npx tsx scripts/character-reads-golden.mts   (exit 0 = N/N OK)
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RUN_COLS_BASE, RUN_COLS_BY, namedRunIdsOf, runInfoOf, type FeedRunRow } from "@/lib/feedRunRows";
import { STATS_ALL_MAX, accountCharacterIds, readRowRuns } from "@/lib/characterRowsServer";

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

// ── a recording fake of the service client: each read is { table, cols, eq, in, order, limit }, answered by `answer` ──
type Read = { table: string; cols: string; eq: [string, unknown][]; in: [string, unknown[]][]; order: [string, boolean][]; limit: number | null };
function fakeAdmin(answer: (r: Read) => { data: unknown[] | null; error: { code?: string; message: string } | null }) {
  const reads: Read[] = [];
  const admin = {
    from(table: string) {
      const r: Read = { table, cols: "", eq: [], in: [], order: [], limit: null };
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
{
  const db: Record<string, FeedRunRow> = { [A]: run(A, P.toUpperCase()), [B]: run(B, null), [P]: run(P, null) };
  const f = fakeAdmin((r) => ({ data: (r.in[0]?.[1] ?? []).map((id) => db[String(id)]).filter(Boolean), error: null }));
  const got = await readRowRuns(f.admin, ACC, [rowOf(A), rowOf(B), rowOf(A), { params: {} }]);
  check("B two rounds: the rows' runs, then the batch a child named (lower case), each read the account's own, with started_by", [
    got?.asked, got?.runs.map((r) => r.id), f.reads.map((r) => [r.table, r.cols === RUN_COLS_BY, r.eq, r.in]),
  ], [
    [A, B], [A, B, P],
    [["workflow_runs", true, [["user_id", ACC]], [["id", [A, B]]]], ["workflow_runs", true, [["user_id", ACC]], [["id", [P]]]]],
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
  const f = fakeAdmin((r) => (r.cols === RUN_COLS_BY ? (n++, { data: null, error: { code: "42703", message: 'column workflow_runs.started_by does not exist' } }) : { data: [run(A, null)], error: null }));
  const got = await readRowRuns(f.admin, ACC, [rowOf(A)]);
  check("B a database without started_by: read again without it", [n, f.reads.map((r) => r.cols === RUN_COLS_BASE), got?.runs.map((r) => r.id)], [1, [false, true], [A]]);
}
{
  const f = fakeAdmin((r) => (r.in[0][1].includes(P) ? { data: null, error: { message: "boom" } } : { data: [run(A, P)], error: null }));
  const fails = await readRowRuns(f.admin, ACC, [rowOf(A)]);
  const g = fakeAdmin(() => {
    throw new Error("offline");
  });
  const throws = await readRowRuns(g.admin, ACC, [rowOf(A)]);
  const h = fakeAdmin(() => ({ data: [], error: null }));
  const none = await readRowRuns(h.admin, ACC, [{ params: {} }]);
  check("B a failed read (either round) or a throw → null (the answer carries no runs); no runs named → no read, nothing asked", [fails, throws, none, h.reads.length], [null, null, { runs: [], asked: [] }, 0]);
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
    /getJson<StatsAnswer>\("\/api\/characters\/stats\?all=1"\)/.test(data), /if \(first && list\.every\(\(id\) => first\.ids\.has\(id\)\)\) \{/.test(data),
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
    (store.match(/runInfoOf\(r\)/g) ?? []).length,
  ], [true, true, 2]);
  check("D the stats route: ?all=1 → { ids, stats } of the account's characters; ?ids= as before", [
    /if \(q\.get\("all"\) === "1"\) \{\s*const ids = await accountCharacterIds\(admin, user\.id\);\s*return NextResponse\.json\(\{ ids, stats: ids\.length \? await readCharacterStats\(admin, user\.id, ids\) : \{\} \}\);/.test(stats),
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

console.log(`${pass}/${pass + fail} OK${fail ? ` — ${fail} failed` : ""}`);
process.exit(fail ? 1 : 0);

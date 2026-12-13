// Feed first golden (F1, 2026-12-13): GET /api/feed/first — All generations' first screen (the newest 100, the runs
// they name, their saved marks) in one server read — offline, pure (scripts/feed-first-fake.ts: one account's world
// under its row security, no network, no database).
//   (a) ONE builder: useJobsFeed's mount hydrate and lib/feedFirst.ts both call feedList.feedNewestSelect; its chain is
//       main's hydrate chain (frozen below as mainHydrate), with and without the Trash filter, lite and whole
//   (b) parity with the browser's three reads on one world: the rows (same rows, same order, same trash / lite), the runs
//       (the store a replay of the answer leaves = the store useFeedRuns' own read leaves; the Kept facts the same), the
//       marks (useSavedMarks' reader); the route asks a superset of the runs (namedRunIdsOf ⊇ feedRunOf) and no other
//   (c) the reads: the rows first, then the runs and the marks side by side; a batch embed refused → the two rounds as the
//       browser's, the same store; a database without started_by → asked again without it
//   (d) failing soft: a runs part that errors or throws → runs null; the marks read fails → marks null; the rows read
//       fails → it throws (the route answers 500); the browser then reads them itself
//   (e) the fallbacks (module state, so last): no Trash yet (ready false, or the column missing) → trash false, no
//       filter; no params_lite → whole params, lite false — each as the browser's feedRead
//   (f) Server-Timing: the parts in order, rows / runs / marks measured, a failed part keeps no time
//   (g) the route (its source): the session client only (no admin client anywhere in the read), requireActiveUser
//       first with the clock started before it, any query → 400, private + no-store on every answer, the body =
//       JSON.stringify(answer), Content-Type, Server-Timing; the readers import no client
//   (h) the browser's readers ARE the shared ones: useFeedRuns reads through feedRunsRead, useSavedMarks through
//       marksRead; useJobsFeed re-exports feedList's rules (OriginalBox and the goldens import them from there)
//                                                                    npm run feed-first:golden   (exit 0 = N/N OK)
import { readFileSync, existsSync } from "node:fs";
import { feedFilter, feedNewestSelect, feedRead, type FeedListClient } from "@/components/feed/feedList";
import { FEED_FIRST_TIMING_PARTS, FEED_FIRST_URL, feedFirstTimingOf, readFeedFirst, type FeedFirstAnswer, type FeedFirstClient, type FeedFirstTimings } from "@/lib/feedFirst";
import { readSavedMarks, type MarksReadClient } from "@/lib/saved/marksRead";
import { HYDRATE_LIMIT, LITE_ROW_COLUMNS, ROW_COLUMNS, mergeRows, type GenRow, type ListColumns } from "@/lib/jobs";
import { namedRunIdsOf, runInfoOf, type FeedRunRow } from "@/lib/feedRunRows";
import { feedRunOf } from "@/components/feed/jobsView";
import { feedRunsTest } from "@/components/feed/useFeedRuns";
import { cleanKeptTest, noteCleanFacts } from "@/components/feed/useCleanKept";
import { fakeDb, type Faults, type GenFixture, type RunFixture, type SavedFixture, type World } from "./feed-first-fake";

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
const src = (p: string) => readFileSync(p, "utf8");

// main's hydrate select, frozen (useJobsFeed.ts at a3acc733, the mount's `hydrate`)
const mainHydrate = (supabase: FeedListClient, trash: boolean, cols: ListColumns) =>
  feedFilter(
    (supabase.from("generations").select(cols) as unknown as { is: (c: string, v: null) => { is: (c: string, v: null) => unknown } }).is("archived_at", null).is("dismissed_at", null),
    trash,
  ) as unknown as { order: (c: string, o: { ascending: boolean }) => { limit: (n: number) => PromiseLike<{ data: unknown[] | null; error: { code?: string | null; message: string } | null }> } };
const mainSelect = (supabase: FeedListClient, trash: boolean, cols: ListColumns) => mainHydrate(supabase, trash, cols).order("created_at", { ascending: false }).limit(HYDRATE_LIMIT);

// ── the world ──
const A = "aaaaaaaa-0000-4000-8000-000000000000";
const B = "bbbbbbbb-0000-4000-8000-000000000000";
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const G = (n: number) => `11111111-0000-4000-8000-${String(n).padStart(12, "0")}`;
const F = (n: number) => `22222222-0000-4000-8000-${String(n).padStart(12, "0")}`;
const at = (n: number) => new Date(Date.UTC(2026, 11, 13, 12, 0, 0) - n * 60_000).toISOString().replace("Z", "+00:00");
function gen(n: number, extra: Partial<GenFixture> = {}, runId: number | null = 1 + (n % 7), withStep = true): GenFixture {
  const workflow = runId === null ? undefined : withStep ? { runId: U(runId).toUpperCase(), stepId: `s${n}`, key: `k${n}` } : { runId: U(runId) };
  const params = { prompt: `p${n}`, run: { inputs: { big: "x".repeat(50) }, sent: { a: 1 } }, ...(workflow ? { workflow } : {}) };
  return {
    id: G(n), provider_job_id: `job-${n}`, status: "done", prompt: `p${n}`, mode: n % 5 ? "image" : "video", model: "m", params,
    params_lite: { ...params, run: { lite: true } }, image_urls: [`https://storage.example/${n}.jpg`], error: null, created_at: at(n),
    completed_at: at(n), character_id: null, archived_at: null, dismissed_at: null, trashed_at: null, user_id: A, ...extra,
  };
}
const gens: GenFixture[] = [
  ...Array.from({ length: 140 }, (_, n) => gen(n)),
  // hidden: failed / error / cancelled, archived, cleared, in Trash, another account's
  gen(3.5 as unknown as number, { id: G(9001), status: "failed", created_at: at(3.5) }),
  gen(4, { id: G(9002), status: "error", created_at: at(4.2) }),
  gen(5, { id: G(9003), status: "cancelled", created_at: at(5.2) }),
  gen(6, { id: G(9004), archived_at: at(1), created_at: at(6.2) }),
  gen(7, { id: G(9005), dismissed_at: at(1), created_at: at(7.2) }),
  gen(8, { id: G(9006), trashed_at: at(1), created_at: at(8.2) }),
  gen(1, { id: G(9007), user_id: B, created_at: at(0.5) }),
  // a run going; a row naming a run with no step (namedRunIdsOf only); a Clean outfit try; a batch child of an unseen batch
  gen(2, { id: G(9010), status: "running", completed_at: null, created_at: at(2.5) }, 20),
  gen(3, { id: G(9011), created_at: at(3.2) }, 30, false),
  gen(9, { id: G(9012), created_at: at(9.5) }, 901),
  gen(10, { id: G(9013), created_at: at(10.5) }, 40),
  gen(11, { id: G(9014), created_at: at(11.5) }, 8),
  // deep in the 100 (about the 90th row): its run must be asked too
  gen(84, { id: G(9015), created_at: at(84.5) }, 70),
];
const run = (n: number, parent: number | null, extra: Partial<RunFixture> = {}): RunFixture => ({
  id: U(n), parent_run_id: parent === null ? null : U(parent), workflow_id: `wf-${n}`, workflow_slug: n >= 900 ? "outfit-clean" : `slug-${n}`, name: `Run ${n}`,
  place: n % 3 ? null : `https://storage.example/p${n}.jpg`, photo: null, reel: null, started_by: `user-${n % 2}`, created_at: at(n), status: "done", kept: null, user_id: A, ...extra,
});
const runs: RunFixture[] = [
  run(1, null), run(2, 10), run(3, 10), run(4, 10), run(5, null), run(6, 11), run(7, 12), run(8, 50), run(10, null), run(11, 50), run(12, 60), run(60, 61), run(61, null),
  run(50, null, { user_id: B }), run(20, null, { status: "running" }), run(30, null), run(40, 41), run(41, null),
  run(901, null, { kept: 1 }), run(70, null),
];
const saved: SavedFixture[] = [
  { generation_id: G(0), folder_id: F(1), user_id: A }, { generation_id: G(0), folder_id: F(2), user_id: A }, { generation_id: G(0), folder_id: F(1), user_id: A },
  { generation_id: G(17), folder_id: F(3), user_id: A }, { generation_id: G(9012), folder_id: F(1), user_id: A },
  { generation_id: G(150), folder_id: F(1), user_id: A } /* a row past the newest 100 */, { generation_id: G(5), folder_id: F(9), user_id: B } /* another account's save */,
];
const world: World = { account: A, generations: gens, runs, saved };

// ── the two paths ──
type Store = { known: [string, unknown][]; asked: string[]; kept: [string, unknown][] };
const sorted = (m: ReadonlyMap<string, unknown>) => [...m].sort(([a], [b]) => a.localeCompare(b));
/** the browser today: the hydrate (feedRead + the hook's select), then useFeedRuns' read of the jobs' runs, then
 *  useSavedMarks' read of the rows */
async function browser(w: World, faults: Faults = {}, ready = true) {
  const { db } = fakeDb(w, faults);
  let used: { trash: boolean; cols: ListColumns } | null = null;
  const res = await feedRead((trash, cols) => {
    used = { trash, cols };
    return feedNewestSelect(db as unknown as FeedListClient, trash, cols);
  }, ready);
  const rows = (res.data ?? []) as GenRow[];
  const jobs = mergeRows([], rows);
  const ids = [...new Set(jobs.map((j) => feedRunOf(j)?.runId).filter((id): id is string => !!id))].sort();
  feedRunsTest.reset(() => db as never);
  cleanKeptTest.reset();
  await feedRunsTest.read(ids);
  const st = feedRunsTest.state();
  const store: Store = { known: sorted(st.known), asked: [...st.asked].sort(), kept: sorted(cleanKeptTest.facts()) };
  let marks: [string, string[]][] | null = null;
  try {
    marks = [...(await readSavedMarks(db as unknown as MarksReadClient, rows.map((r) => r.id)))].filter(([, f]) => f.length > 0);
  } catch {
    marks = null;
  }
  return { rows, used: used as { trash: boolean; cols: ListColumns } | null, error: res.error, store, marks, feedRunIds: ids };
}
/** what F2's take will do with the answer's runs: each row's run and its embedded batch kept, the answer's asked ids
 *  as asked, the Clean outfit facts to the Kept store */
function replay(a: FeedFirstAnswer): Store {
  const known = new Map<string, unknown>();
  for (const r of a.runs?.rows ?? []) {
    const [id, info] = runInfoOf(r);
    known.set(id, info);
    if (info.parent && r.parent && typeof r.parent.id === "string") {
      const [pid, pinfo] = runInfoOf(r.parent as FeedRunRow);
      if (pid === info.parent) known.set(pid, pinfo);
    }
  }
  cleanKeptTest.reset();
  noteCleanFacts(a.runs?.rows ?? []);
  return { known: sorted(known), asked: [...(a.runs?.asked ?? [])].sort(), kept: sorted(cleanKeptTest.facts()) };
}
async function route(w: World, faults: Faults = {}, ready = true, t?: FeedFirstTimings) {
  const { db, log } = fakeDb(w, faults);
  const answer = await readFeedFirst(db as unknown as FeedFirstClient, async () => ready, t);
  return { answer, log };
}

// ── (a) one builder ──
section("(a) one builder");
{
  const rec = () => {
    const calls: string[] = [];
    const q: Record<string, (...a: unknown[]) => unknown> = {};
    for (const m of ["is", "not", "order", "limit", "eq", "in", "gt"]) q[m] = (...a: unknown[]) => (calls.push(`${m}(${JSON.stringify(a)})`), q);
    return { calls, db: { from: (t: string) => ({ select: (c: string) => (calls.push(`from(${t}).select(${c})`), q) }) } };
  };
  const chains: unknown[] = [];
  const want: unknown[] = [];
  for (const trash of [true, false]) {
    for (const cols of [LITE_ROW_COLUMNS, ROW_COLUMNS] as ListColumns[]) {
      const x = rec();
      const y = rec();
      feedNewestSelect(x.db as unknown as FeedListClient, trash, cols);
      mainSelect(y.db as unknown as FeedListClient, trash, cols);
      chains.push(x.calls);
      want.push(y.calls);
    }
  }
  check("(a) feedNewestSelect's chain = main's hydrate chain (Trash filter on / off × lite / whole)", chains, want);
  check("(a) the chain, pinned (lite, with the Trash filter)", chains[0], [
    `from(generations).select(${LITE_ROW_COLUMNS})`, 'is(["archived_at",null])', 'is(["dismissed_at",null])', 'not(["status","in","(failed,error,cancelled)"])', 'is(["trashed_at",null])',
    'order(["created_at",{"ascending":false}])', "limit([100])",
  ]);
  const hook = src("src/components/feed/useJobsFeed.ts");
  const hydrate = hook.slice(hook.indexOf("const hydrate = async () => {"), hook.indexOf("// The sweep starts now"));
  check("(a) the hook's mount hydrate reads through feedNewestSelect inside feedRead (with the page's trashReady); no select of its own", [
    /await feedRead\(\(trash, cols\) => feedNewestSelect\(supabase, trash, cols\), trashReady\);/.test(hydrate), /\.from\("generations"\)/.test(hydrate), /\.limit\(/.test(hydrate),
  ], [true, false, false]);
  const lib = src("src/lib/feedFirst.ts");
  check("(a) lib/feedFirst reads the rows through feedRead + feedNewestSelect; no select of its own", [/feedRead\(\(trash, cols\) => \{[\s\S]{0,200}return feedNewestSelect\(db, trash, cols\);/.test(lib), /\.from\("generations"\)/.test(lib)], [true, false]);
  check("(a) the route's URL (one builder for F2's boot) and its file", [FEED_FIRST_URL, existsSync("src/app/api/feed/first/route.ts")], ["/api/feed/first", true]);
}

// ── (b) parity with the browser's three reads ──
section("(b) parity");
{
  const b = await browser(world);
  const { answer: a } = await route(world);
  check("(b) the answer's keys, exactly", Object.keys(a), ["rows", "trash", "lite", "runs", "marks"]);
  check("(b) rows: the browser's hydrate rows, same order (100: the newest the Feed shows)", [a.rows.length, a.rows.map((r) => r.id)], [b.rows.length, b.rows.map((r) => r.id)]);
  check("(b) rows: every field the same (lite params)", a.rows, b.rows);
  check("(b) rows: none hidden (failed / error / cancelled / archived / cleared / in Trash / another account's), the newest first",
    [a.rows.some((r) => [G(9001), G(9002), G(9003), G(9004), G(9005), G(9006), G(9007)].includes(r.id)), a.rows.every((r, i) => i === 0 || a.rows[i - 1].created_at >= r.created_at), a.rows.length],
    [false, true, 100]);
  check("(b) trash / lite: what the browser's read used", [a.trash, a.lite], [b.used?.trash, b.used?.cols === LITE_ROW_COLUMNS]);
  const mainRows = await feedRead((trash, cols) => mainSelect(fakeDb(world).db as unknown as FeedListClient, trash, cols), true);
  check("(b) rows = main's frozen hydrate's answer", a.rows, mainRows.data);
  const r = replay(a);
  const extraIds = new Set(namedRunIdsOf(a.rows).filter((id) => !b.feedRunIds.includes(id)));
  const extraRuns = [...extraIds].flatMap((id) => [id, ...runs.filter((x) => x.id === id && x.parent_run_id).map((x) => x.parent_run_id!)]);
  check("(b) runs: the route asks namedRunIdsOf ⊇ feedRunOf (here one run named without its step: U(30))", [...extraIds], [U(30)]);
  check("(b) runs: the replayed store = the browser's store, but for the runs only namedRunIdsOf names", [r.known.filter(([id]) => !extraRuns.includes(id)), r.asked.filter((id) => !extraRuns.includes(id))], [b.store.known, b.store.asked]);
  check("(b) runs: what the browser knows and asked is all in the answer (a run named only deep in the 100 too)", [b.store.known.every(([id]) => r.known.some(([k]) => k === id)), b.store.asked.every((id) => r.asked.includes(id)), r.known.some(([id]) => id === U(70)), a.rows.findIndex((x) => x.id === G(9015)) > 85], [true, true, true, true]);
  check("(b) runs: the Kept facts the same (a Clean outfit try's run)", r.kept, b.store.kept);
  check("(b) runs: batches named (embedded), the unseen batch asked but unnamed, two levels only (7 → 12 → 60: 60 never asked)", [
    r.known.some(([id]) => id === U(10)), r.known.some(([id]) => id === U(11)), r.asked.includes(U(50)), r.known.some(([id]) => id === U(50)), r.asked.includes(U(60)), r.known.some(([id]) => id === U(60)),
  ], [true, true, true, false, false, false]);
  check("(b) marks: the browser's marks (folders once each; a row past the 100 and another account's save left out)", a.marks, b.marks);
  check("(b) marks, pinned", a.marks, [[G(0), [F(1), F(2)]], [G(9012), [F(1)]], [G(17), [F(3)]]].sort((x, y) => a.rows.findIndex((r) => r.id === x[0]) - a.rows.findIndex((r) => r.id === y[0])));
  check("(b) the answer survives JSON (what the route sends)", JSON.parse(JSON.stringify(a)), a);
  // an empty account
  const empty = await route({ account: A, generations: [], runs: [], saved: [] });
  check("(b) an empty account: no rows, runs { rows: [], asked: [] }, marks []", [empty.answer.rows, empty.answer.runs, empty.answer.marks], [[], { rows: [], asked: [] }, []]);
}

// ── (c) the reads ──
section("(c) the reads");
{
  const { answer, log } = await route(world, { delay: { generations: 20, workflow_runs: 30, saved_items: 30 } });
  const rows = log.find((l) => l.table === "generations")!;
  const runsR = log.filter((l) => l.table === "workflow_runs");
  const marksR = log.filter((l) => l.table === "saved_items");
  check("(c) one rows read, one runs read (the embed: no second round), one marks read", [log.filter((l) => l.table === "generations").length, runsR.length, marksR.length, runsR[0]?.cols.includes("parent:parent_run_id(")], [1, 1, 1, true]);
  check("(c) the runs and the marks start after the rows answer, side by side (each starts before the other answers)",
    [runsR[0].start >= rows.end, marksR[0].start >= rows.end, runsR[0].start < marksR[0].end, marksR[0].start < runsR[0].end], [true, true, true, true]);
  check("(c) the runs read: ≤ 100 ids, the rows' runs only", [runsR[0].filters[0], answer.runs?.asked.length], [`in(id,${namedRunIdsOf(answer.rows).length})`, answer.runs?.asked.length]);
  // the embed refused → the two rounds, the same store as the browser's own two rounds
  const b2 = await browser(world, { embedFails: true });
  const r2 = await route(world, { embedFails: true });
  const rep = replay(r2.answer);
  const extra = [U(30)];
  check("(c) the embed refused: the runs again plain, then the batches (round 2) — the same store as the browser's",
    [r2.log.filter((l) => l.table === "workflow_runs").map((l) => l.cols.includes("parent:parent_run_id(") ? "embed" : "plain"), rep.known.filter(([id]) => !extra.includes(id)), rep.asked.filter((id) => !extra.includes(id))],
    [["embed", "plain", "plain"], b2.store.known, b2.store.asked]);
  check("(c) the embed refused: no Clean outfit facts come with the runs (the Kept store reads its own, as the browser)", [rep.kept, b2.store.kept], [[], []]);
  const nb = await route(world, { noStartedBy: true });
  const nbInfo = replay(nb.answer).known.find(([id]) => id === U(1))?.[1] as { startedBy?: unknown } | undefined;
  check("(c) a database without started_by: asked again without it, the runs still answered", [nb.answer.runs !== null, nbInfo?.startedBy, nb.log.filter((l) => l.table === "workflow_runs").map((l) => l.cols.includes("started_by"))], [true, null, [true, false]]);
}

// ── (d) failing soft ──
section("(d) failing soft");
{
  const fr = await route(world, { failRuns: true });
  const tr = await route(world, { throwRuns: true });
  const fm = await route(world, { failMarks: true });
  check("(d) a runs read that answers an error → runs null (the browser reads them itself); rows and marks as ever", [fr.answer.runs, fr.answer.rows.length, fr.answer.marks?.length], [null, 100, 3]);
  check("(d) a runs read that throws → runs null", [tr.answer.runs, tr.answer.rows.length], [null, 100]);
  check("(d) the marks read fails → marks null; rows and runs as ever", [fm.answer.marks, fm.answer.runs !== null, fm.answer.rows.length], [null, true, 100]);
  let thrown = "";
  try {
    await route(world, { failRows: true });
  } catch (e) {
    thrown = e instanceof Error ? e.message : String(e);
  }
  check("(d) the rows read fails → it throws (the route answers 500, the page reads everything itself)", /^the Feed's rows: canceling statement/.test(thrown), true);
}

// ── (f) Server-Timing (before (e): (e) leaves feedRead's module state behind) ──
section("(f) Server-Timing");
{
  const t: FeedFirstTimings = { gate: 1.234 };
  await route(world, { delay: { generations: 5, workflow_runs: 5, saved_items: 5 } }, true, t);
  t.json = 0.5;
  t.bytes = 12345;
  check("(f) the parts, in order", FEED_FIRST_TIMING_PARTS, ["gate", "rows", "runs", "marks", "json", "bytes"]);
  check("(f) rows, runs and marks measured (ms, ≥ the fake's delays)", [t.rows! >= 4, t.runs! >= 4, t.marks! >= 4], [true, true, true]);
  check("(f) the header: every part in order, 0.1 ms", feedFirstTimingOf(t).split(", ").map((p) => p.split(";")[0]), ["gate", "rows", "runs", "marks", "json", "bytes"]);
  check("(f) the header's values", /^gate;dur=1\.2, rows;dur=[\d.]+, runs;dur=[\d.]+, marks;dur=[\d.]+, json;dur=0\.5, bytes;dur=12345$/.test(feedFirstTimingOf(t)), true);
  const tf: FeedFirstTimings = { gate: 1 };
  await route(world, { failRows: true }, true, tf).catch(() => null);
  check("(f) a rows read that fails keeps no time (only the gate)", feedFirstTimingOf(tf), "gate;dur=1");
  const none = await route(world);
  check("(f) no timings object = the same answer", none.answer, (await route(world, {}, true, {})).answer);
}

// ── (g) the route ──
section("(g) the route");
{
  const r = src("src/app/api/feed/first/route.ts");
  const lib = src("src/lib/feedFirst.ts");
  const readers = ["src/components/feed/feedList.ts", "src/lib/feedRunsRead.ts", "src/lib/saved/marksRead.ts", "src/lib/feedFirst.ts"].map(src);
  check("(g) the session client only: the route imports createClient from @/lib/supabase/server; no admin client, no service role, anywhere in the read", [
    /import \{ createClient \} from "@\/lib\/supabase\/server";/.test(r), /createAdminClient|service_role|SERVICE_ROLE|serviceRole/.test(r + readers.join("\n")),
  ], [true, false]);
  check("(g) the readers import no client (they are handed the session's)", readers.map((s) => /@\/lib\/supabase|@supabase\//.test(s)), [false, false, false, false]);
  const body = r.slice(r.indexOf("export async function GET"));
  check("(g) the clock starts before the gate; requireActiveUser is the first await; a refusal answers as it is", [
    /const t0 = performance\.now\(\);\s*const \{ user, refusal \} = await requireActiveUser\(\);\s*if \(!user\) return refusal;\s*const t: FeedFirstTimings = \{ gate: performance\.now\(\) - t0 \};/.test(body),
    body.indexOf("await requireActiveUser()") < body.indexOf("await createClient()") && body.indexOf("await requireActiveUser()") === body.indexOf("await "),
  ], [true, true]);
  check("(g) any query key → 400 (after the gate), private + no-store", /if \(\[\.\.\.req\.nextUrl\.searchParams\.keys\(\)\]\.length\) \{\s*return NextResponse\.json\(\{ error: [^}]+\}, \{ status: 400, headers: NO_STORE \}\);/.test(body), true);
  check("(g) the answer: readFeedFirst with the session client and the Trash probe on it; the body = JSON.stringify(answer), timed and sized; JSON, private + no-store, Server-Timing", [
    /const db = await createClient\(\);[\s\S]{0,200}const answer = await readFeedFirst\(db as unknown as FeedFirstClient, \(\) => trashReadyServer\(db\), t\);/.test(body),
    /const body = JSON\.stringify\(answer\);\s*t\.json = performance\.now\(\) - j0;\s*t\.bytes = Buffer\.byteLength\(body\);/.test(body),
    /new NextResponse\(body, \{ headers: \{ "Content-Type": "application\/json", \.\.\.NO_STORE, "Server-Timing": feedFirstTimingOf\(t\) \} \}\)/.test(body),
    /const NO_STORE = \{ "Cache-Control": "private, no-store" \};/.test(r),
  ], [true, true, true, true]);
  check("(g) a failure: failed(err) (its status, 500 otherwise), private + no-store", /const r = failed\(err\);\s*r\.headers\.set\("Cache-Control", NO_STORE\["Cache-Control"\]\);\s*return r;/.test(body), true);
  check("(g) the route is a session route (hardening's rule: requireActiveUser, not under a machine path)", [/requireActiveUser\(\)/.test(r), /\/api\/(webhooks|cron|mcp|workflows)\//.test("/api/feed/first")], [true, false]);
  check("(g) lib/feedFirst: the runs fail soft on any failed part, the marks on a throw; the rows' error throws", [
    /return got\.failed \? null : \{ rows: read, asked: \[\.\.\.asked\] \};/.test(lib), /\(\) => null,/.test(lib), /if \(res\.error\) throw new Error\(`the Feed's rows: /.test(lib),
  ], [true, true, true]);
}

// ── (h) the browser's readers are the shared ones ──
section("(h) shared readers");
{
  const fr = src("src/components/feed/useFeedRuns.ts");
  const sm = src("src/components/feed/useSavedMarks.ts");
  const jf = src("src/components/feed/useJobsFeed.ts");
  check("(h) useFeedRuns reads through lib/feedRunsRead (readRunRounds), its flags the page's life; no reader of its own", [
    /import \{ readRunRounds, type RunsReadClient, type RunsReadFlags \} from "@\/lib\/feedRunsRead";/.test(fr), /await readRunRounds\(runsClient\(\), ids, asked, flags, \(rows\) => noteCleanFacts\(rows\)\);/.test(fr),
    /from\("workflow_runs"\)/.test(fr), /function readPart/.test(fr),
  ], [true, true, false, false]);
  check("(h) useSavedMarks reads through lib/saved/marksRead; no reader of its own", [/readSavedMarks\(createClient\(\) as unknown as MarksReadClient, ids\)/.test(sm), /from\("saved_items"\)/.test(sm)], [true, false]);
  // F2 REPIN: + feedStillShownSelect (the gap check's builder)
  check("(h) useJobsFeed takes feedList's rules and re-exports them; none defined there any more", [
    /import \{ feedFilter, feedNewestSelect, feedRead, feedStillShownSelect, isMissingLite \} from "@\/components\/feed\/feedList";/.test(jf), /export \{ feedFilter, feedRead, isMissingLite \};/.test(jf),
    /export async function feedRead|export function feedFilter|let noLiteAt|let noTrashColumnAt/.test(jf),
  ], [true, true, false]);
  const J = (await import("@/components/feed/useJobsFeed")) as Record<string, unknown>;
  check("(h) the re-exports are feedList's own functions", [J.feedFilter === feedFilter, J.feedRead === feedRead], [true, true]);
}

// ── (e) the fallbacks (feedRead keeps what the database said for 5 minutes: last) ──
section("(e) fallbacks");
{
  const nr = await route(world, {}, false);
  const nrb = await browser(world, {}, false);
  check("(e) no Trash yet (the probe says no): no trashed_at filter, trash false — as the browser's read", [nr.answer.trash, nr.log[0].filters.some((f) => f.includes("trashed_at")), nr.answer.rows.map((r) => r.id)], [false, false, nrb.rows.map((r) => r.id)]);
  check("(e) …which then shows the row in Trash, as the browser's (no column: nothing can be in it)", nr.answer.rows.some((r) => r.id === G(9006)), true);
  const nl = await route(world, { noLite: true });
  check("(e) no params_lite: asked again with whole params, lite false, the rows' params whole", [nl.answer.lite, nl.log.map((l) => l.table === "generations" ? (l.cols.includes("params_lite") ? "lite" : "whole") : l.table).slice(0, 2), (nl.answer.rows[0].params as { run?: { lite?: boolean } }).run?.lite], [false, ["lite", "whole"], undefined]);
  const nlb = await browser(world, { noLite: true });
  check("(e) …and the browser's read then asks whole at once (the same module fact), the same rows", [nlb.used?.cols === ROW_COLUMNS, nlb.rows], [true, nl.answer.rows]);
  const nt = await route(world, { noTrash: true });
  check("(e) the trashed_at column missing: asked again without the filter, trash false", [nt.answer.trash, nt.log.filter((l) => l.table === "generations").map((l) => l.filters.some((f) => f.includes("trashed_at")))], [false, [true, false]]);
}

console.log(`${pass}/${pass + fail} OK`);
if (fail) process.exit(1);

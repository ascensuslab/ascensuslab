// OP9 A2 (2026-12-08): the Studio's open in one read (/api/studio/open, lib/studio/openRead.ts) — every server read
// scoped to the account; the strip key and the ids the same as the page's; openPrimed hands each piece over once.
// `npm run studio-open:golden`.
import { existsSync, readFileSync, statSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { STUDIO_EARLY_BOOT, STUDIO_EARLY_KEYS, STUDIO_HINT_KEY, STUDIO_KEPT_RE, clearStudioHint, takeStudioEarly, writeStudioHint } from "../src/lib/studio/studioEarly";
import { isSessionId } from "../src/lib/studio/session";
import { readStudioOpen, serverTimingOf, type OpenTimings } from "../src/lib/studio/openRead";
import { PostgrestClient } from "@supabase/postgrest-js";
import { readTryViews, splitTryRows, tryViewsOf, type TryRow, type TryRunRow } from "../src/components/blueprints/triesView";
import { plainTryIds, stripKeyOf, triesOfRows, usedViewOf } from "../src/lib/studio/stripRead";
import { filterOfSession, openOf, type StudioSession } from "../src/lib/studio/session";
import { primeOpen, resetPrimed, takeStrip, takeViews } from "../src/components/studio/play/openPrimed";
import { firstRead } from "../src/components/studio/play/firstRead";
import { EARLY_DEADLINE_MS, leadsToStudio, openUrlOf, resetStarted, startOpen, takeStarted, withDeadline } from "../src/components/studio/play/openEarly";

let pass = 0, fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++; else { fail++; console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`); }
};

// ── a fake service-role client: applies user_id / id / run-id filters, records every query ──
type R = Record<string, unknown>;
const ME = "11111111-1111-4111-8111-111111111111", THEM = "22222222-2222-4222-8222-222222222222";
const S1 = "aaaaaaaa-0000-4000-8000-000000000001";
const runOf = (id: string, user: string, at: string, model = "openai/gpt-image-2.6") => ({ id, user_id: user, created_at: at, status: "completed", error: null, parent_run_id: null, started_by: null, params: { source: "studio", studio: { model, session: S1 } } });
const tables: Record<string, R[]> = {
  workflow_presets: [{ id: S1, user_id: ME, workflow_slug: "studio:session", name: "Session 1", values: { studio: "image", earlier: true }, created_at: "2026-12-01T00:00:00Z" }],
  workflow_runs: [runOf("r-mine", ME, "2026-12-07T10:00:00Z"), runOf("r-swap", ME, "2026-12-07T09:00:00Z", "custom:character-swap"), runOf("r-theirs", THEM, "2026-12-07T11:00:00Z")],
  generations: [
    { id: "g-mine", user_id: ME, status: "completed", image_urls: ["https://storage.ascensuslab.com/u/a.png"], error: null, params: { workflow: { runId: "r-mine", final: true } } },
    // another account's row that claims MY run id: never read for me
    { id: "g-theirs", user_id: THEM, status: "completed", image_urls: ["https://storage.ascensuslab.com/u/evil.png"], error: null, params: { workflow: { runId: "r-mine", final: true } } },
    { id: "g-own-theirs", user_id: THEM, status: "completed", image_urls: ["https://storage.ascensuslab.com/u/t.png"], error: null, params: {} },
  ],
};
const log: { table: string; filters: string[] }[] = [];
/** a database without generations.run_id (staging before OP11's file): the column read answers 42703 */
let noRunIdCol = false;
/** every generations read fails (after the 42703 above, so the expression path fails too) */
let genFail = false;
const path = (row: R, col: string): unknown => {
  if (col === "params->workflow->>runId" || col === "run_id") return (row.params as { workflow?: { runId?: string } })?.workflow?.runId;
  return row[col];
};
function fake() {
  return {
    // OP9 (i): no studio_open in this fake's database (the reads below are what it pins; shell: studio-open-one golden)
    rpc: async () => ({ data: null, error: { code: "PGRST202", message: "Could not find the function public.studio_open" } }),
    from(table: string) {
      const entry = { table, filters: [] as string[] };
      log.push(entry);
      let rows = [...(tables[table] ?? [])];
      const q: R & PromiseLike<{ data: R[]; error: null }> = {
        // OP9 (iii): the states' generations read's or(run_id.in.(…),id.in.(…)) is applied (other or()s are not)
        or(expr: string) {
          entry.filters.push(`or:${expr}`);
          const m = [...expr.matchAll(/(run_id|id)\.in\.\(([^)]*)\)/g)];
          if (table === "generations" && m.length) {
            const sets = m.map(([, col, vs]) => [col, new Set(vs.split(",").map((v) => v.replace(/^"|"$/g, "")))] as const);
            rows = rows.filter((r) => sets.some(([col, set]) => (col === "id" ? [...set].some((v) => v.toLowerCase() === String(r.id).toLowerCase()) : set.has(path(r, col) as string))));
          }
          return q;
        },
        select: () => q, not: () => q, order: () => q, limit: () => q, lt: () => q, gt: () => q, is: () => q,
        insert: () => q, single: () => q,
        eq(col: string, v: unknown) { entry.filters.push(`eq:${col}`); if (col === "user_id" || col === "workflow_slug") rows = rows.filter((r) => r[col] === v); return q; },
        in(col: string, vs: unknown[]) { entry.filters.push(`in:${col}`); rows = rows.filter((r) => vs.includes(path(r, col))); return q; },
        then(res: (v: { data: R[] | null; error: unknown }) => unknown) {
          if (noRunIdCol && table === "generations" && entry.filters.some((f) => f === "in:run_id" || f.startsWith("or:run_id.in."))) return Promise.resolve({ data: null, error: { code: "42703", message: "column generations.run_id does not exist" } }).then(res);
          if (genFail && table === "generations") return Promise.resolve({ data: null, error: { code: "XX000", message: "generations boom" } }).then(res);
          const data = rows.map((r) => (table === "generations" ? { ...r, run_id: path(r, "params->workflow->>runId"), final: (r.params as { workflow?: { final?: unknown } })?.workflow?.final } : r));
          return Promise.resolve({ data, error: null }).then(res);
        },
      } as never;
      return q;
    },
  } as never;
}

{
  const got = await readStudioOpen(fake(), ME, "all", null);
  check("sessions as listed", got.sessions.map((s) => s.id), [S1]);
  check("the strip: my runs only, newest first (their run is not read)", got.strip?.tries.map((t) => t.id), ["r-mine", "r-swap"]);
  check("states only for model tries (a Character swap try is read from its steps)", got.viewIds, ["r-mine"]);
  check("my run's state: MY row, never another account's row with the same run id", got.views?.["r-mine"]?.url, "https://storage.ascensuslab.com/u/a.png");
  check("the strip key = the page's", got.stripKey, stripKeyOf("studio", filterOfSession(got.sessions[0])));
  check("every server read is scoped to the account", log.every((e) => e.filters.includes("eq:user_id")), true);
  log.length = 0;
  const theirs = await readTryViews(fake(), ["r-theirs", "g-own-theirs"], ME);
  check("another account's run id / row id reads nothing", theirs, {});
  check("readTryViews with an account: two reads (the runs, ONE generations read), each scoped", log.map((e) => [e.table, e.filters.includes("eq:user_id")]), [["workflow_runs", true], ["generations", true]]);
  log.length = 0;
  await readTryViews(fake(), ["r-mine"]);
  check("the browser's read (no account) adds no user filter (row security does it)", log.some((e) => e.filters.includes("eq:user_id")), false);
  check("no ids: no read", [await readTryViews(fake(), [], ME), log.length], [{}, 2 /* the two reads above only */]);
}

// OP9 (iii), 2026-12-12: the states' two generations reads folded into one — the same answer as the three reads gave
// (before the no-run_id-column block below: that one switches readTryViews to the expression for the module's life)
{
  const U = (n: number) => `bbbbbbbb-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const [R1, R2, R3, G1, X, R5] = [1, 2, 3, 4, 5, 6].map(U);
  const S3 = "https://storage.ascensuslab.com/u";
  const run = (id: string, user: string, status: string, error: string | null = null) => ({ id, user_id: user, created_at: "2026-12-12T00:00:00Z", status, error, parent_run_id: null, started_by: null, params: { source: "studio", studio: { session: S1 } } });
  const gen = (id: string, user: string, status: string, url: string | null, wf?: { runId: string; final?: boolean }) => ({ id, user_id: user, status, image_urls: url ? [url] : null, error: status === "failed" ? "boom" : null, params: wf ? { workflow: wf } : {} });
  const runs0 = tables.workflow_runs, gens0 = tables.generations;
  tables.workflow_runs = [...runs0, run(R1, ME, "completed"), run(R2, ME, "failed", "it broke"), run(R3, ME, "running"), run(X, ME, "running"), run(R5, ME, "completed")];
  tables.generations = [
    ...gens0,
    gen(U(10), ME, "completed", `${S3}/step.png`, { runId: R1, final: false }), // a step's row first
    gen(U(11), ME, "completed", `${S3}/r1.png`, { runId: R1, final: true }),
    gen(U(12), THEM, "completed", `${S3}/evil.png`, { runId: R1, final: true }), // another account's row with my run id
    gen(G1, ME, "completed", `${S3}/own.png`), // a try that is a row of its own
    gen(X, ME, "completed", `${S3}/x-own.png`, { runId: R5, final: true }), // COLLISION: its id is a requested try AND its run_id another
  ];
  const ids = [R1, R2, R3, G1, X, R5, "tmp-local-1"];
  // "today": the three reads before (iii), straight from the tables, in the table's order
  const mine = (t: R[]) => t.filter((r) => r.user_id === ME);
  const runsToday = mine(tables.workflow_runs).filter((r) => ids.includes(r.id as string)).map(({ id, status, error }) => ({ id, status, error })) as TryRunRow[];
  const ownToday = mine(tables.generations).filter((r) => ids.includes(r.id as string)).map(({ id, status, image_urls, error }) => ({ id, status, image_urls, error })) as TryRow[];
  const rowsToday = mine(tables.generations).filter((r) => ids.includes(path(r, "run_id") as string)).map((r) => ({ id: r.id, status: r.status, image_urls: r.image_urls, error: r.error, run_id: path(r, "run_id"), final: (r.params as { workflow?: { final?: unknown } })?.workflow?.final })) as TryRow[];
  log.length = 0;
  const got = await readTryViews(fake(), ids, ME);
  check("(iii) the one read gives exactly the three reads' answer (steps, a result, a failed run with no row, a running one, an own row, a collision, another account's row)", got, tryViewsOf(runsToday, ownToday, rowsToday));
  check("(iii) … and the answers themselves: R1 = its result (not the step, not theirs); R2 failed with its error; R3 working; G1 its own; X = its own row (as before: a row of its own wins over its run); R5 = X's picture", [got[R1]?.url, got[R2]?.status, got[R2]?.error, got[R3]?.status, got[G1]?.url, got[X]?.url, got[R5]?.url], [`${S3}/r1.png`, "failed", "it broke", "working", `${S3}/own.png`, `${S3}/x-own.png`, `${S3}/x-own.png`]);
  const gl = log.find((e) => e.table === "generations");
  const orf = gl?.filters.find((f) => f.startsWith("or:")) ?? "";
  check("(iii) two reads; the generations one asks run_id for every id and id only for the uuid-shaped ones (a local id never fails it)", [log.length, orf.includes(`run_id.in.(${ids.join(",")})`), orf.includes(`id.in.(${ids.slice(0, 6).join(",")})`), /id\.in\.\([^)]*tmp-local-1/.test(orf.replace(/run_id\.in\.\([^)]*\)/, ""))], [2, true, true, false]);
  log.length = 0;
  const lone = await readTryViews(fake(), [R2], ME);
  check("(iii) a run with no generations still answers, from its run", lone, { [R2]: { id: R2, status: "failed", url: null, kind: "image", error: "it broke" } });
  // splitTryRows, pure: a row can be both; the own side by the uuid in any case, the run side exactly
  const both: TryRow = { id: X.toUpperCase(), status: "completed", image_urls: null, error: null, run_id: R5, final: true };
  const sp = splitTryRows([both], [X, R5]);
  check("(iii) splitTryRows: a row in both lists (own: the four columns only; any case for the id)", [sp.rows.length, sp.own.length, Object.keys(sp.own[0] ?? {}).sort()], [1, 1, ["error", "id", "image_urls", "status"]]);
  check("(iii) splitTryRows: the run side compares exactly (a run id in another case is not that run)", splitTryRows([{ ...both, run_id: R5.toUpperCase() }], [R5]).rows.length, 0);
  // the audit's two pins on #359 (2026-12-12): a run id with a comma or a parenthesis is quoted in the or() list exactly
  // as postgrest-js's own in() quoted it before; a failing generations read throws, as before
  log.length = 0;
  const odd = ["a,b", "c(d)", "e)f", R1];
  await readTryViews(fake(), odd, ME);
  const oddOr = (log.find((e) => e.table === "generations")?.filters.find((f) => f.startsWith("or:")) ?? "").slice(3);
  const viaIn = (new PostgrestClient("https://golden.supabase.co/rest/v1").from("generations").select("id").in("run_id", odd) as unknown as { url: URL }).url.searchParams.get("run_id");
  check("(iii) run ids with a comma or a parenthesis are quoted in the or() list as postgrest-js's in() quotes them (the plain uuid not)", [oddOr.split(",id.in.")[0], `run_id.${viaIn}`, oddOr.endsWith(`,id.in.(${R1})`)], [`run_id.in.("a,b","c(d)","e)f",${R1})`, `run_id.in.("a,b","c(d)","e)f",${R1})`, true]);
  genFail = true;
  const threw = await readTryViews(fake(), [R1, G1], ME).then(() => "answered", (e: Error) => e.message);
  genFail = false;
  check("(iii) a failing generations read throws, as before (no states from the runs alone)", threw, "generations boom");
  tables.workflow_runs = runs0;
  tables.generations = gens0;
}

{
  // by the plain column; a database without it: once refused, then by the expression for the page's life
  log.length = 0;
  await readTryViews(fake(), ["r-mine"], ME);
  check("states read by the run_id column (in the one generations read)", log.some((e) => e.filters.some((f) => f.startsWith("or:run_id.in."))), true);
  noRunIdCol = true;
  log.length = 0;
  const v = await readTryViews(fake(), ["r-mine"], ME);
  check("no run_id column: read again by the expression, same answer", [v["r-mine"]?.url, log.filter((e) => e.filters.includes("in:params->workflow->>runId")).length], ["https://storage.ascensuslab.com/u/a.png", 1]);
  log.length = 0;
  await readTryViews(fake(), ["r-mine"], ME);
  check("…and by the expression from then on", log.some((e) => e.filters.some((f) => f === "in:run_id" || f.startsWith("or:run_id.in."))), false);
  genFail = true;
  const threw = await readTryViews(fake(), ["r-mine"], ME).then(() => "answered", (e: Error) => e.message);
  genFail = false;
  check("…where a failing generations read throws too", threw, "generations boom");
  noRunIdCol = false;
}

// stripKeyOf = the key useStudioRuns built before (page:sid|all:merged:cleared)
check("stripKeyOf", [
  stripKeyOf("studio", null),
  stripKeyOf("studio", { id: S1, earlier: true }),
  stripKeyOf("studio", { id: S1, earlier: false, cleared: 5, mergedIds: ["a", "b"], out: ["x"] }),
], ["studio:all::", `studio:${S1}::`, `studio:${S1}:a,b:5`]);
// openOf = useSessions' rule
const L = [{ id: "a" }, { id: "b" }, { id: "c" }] as StudioSession[];
check("openOf: kept / not listed / none / empty", [openOf(L, "a")?.id, openOf(L, "zz")?.id, openOf(L, null)?.id, openOf([], "a")], ["a", "c", "c", null]);
// plainTryIds: model tries only
check("plainTryIds", plainTryIds(triesOfRows([
  { id: "m", created_at: "2026-12-07T00:00:00Z", params: { studio: { model: "openai/gpt-image-2.6" } } },
  { id: "s", created_at: "2026-12-07T00:00:00Z", params: { studio: { model: "custom:character-swap" } } },
  { id: "c", created_at: "2026-12-07T00:00:00Z", params: { studio: { model: "custom:carousel" } } },
])), ["m"]);

// openPrimed: each piece once, only for its key, only while fresh
{
  resetPrimed();
  const page = { tries: [], oldest: null, full: false };
  const view = { id: "r1", status: "done" as const, url: "u", kind: "image" as const, error: null };
  primeOpen({ stripKey: "k1", strip: page, viewIds: ["r1", "r2"], views: { r1: view } }, 1000);
  check("strip: another key → nothing", takeStrip("k2", 1000), null);
  check("strip: its key → the page, once", [takeStrip("k1", 1000), takeStrip("k1", 1000)], [page, null]);
  check("views: read ids given (r2 read, no row), the rest to read", takeViews(["r1", "r2", "r3"], 1000), { byId: { r1: view }, got: ["r1", "r2"], rest: ["r3"] });
  check("views: each id once (a second reader reads it itself)", takeViews(["r1"], 1000), { byId: {}, got: [], rest: ["r1"] });
  primeOpen({ stripKey: "k1", strip: page, viewIds: ["r1"], views: { r1: view } }, 1000);
  check("stale (16 s): nothing", [takeStrip("k1", 17_000), takeViews(["r1"], 17_000).rest], [null, ["r1"]]);
}

// useTries' first round: the primed states, and the ids the open read did not bring read at once (not at the next poll)
{
  resetPrimed();
  const view = { id: "r1", status: "done" as const, url: "u", kind: "image" as const, error: null };
  primeOpen({ stripKey: "k", strip: { tries: [], oldest: null, full: false }, viewIds: ["r1"], views: { r1: view } });
  const asked: string[][] = [];
  const got = await firstRead(["r1", "r9"], async (ids) => { asked.push([...ids]); return { r9: { ...view, id: "r9" } }; });
  check("firstRead: primed r1 + r9 read now", [Object.keys(got).sort(), asked], [["r1", "r9"], [["r9"]]]);
  asked.length = 0;
  await firstRead(["r1"], async (ids) => { asked.push([...ids]); return {}; });
  check("firstRead: nothing primed left → all read", asked, [["r1"]]);
  primeOpen({ stripKey: "k", strip: { tries: [], oldest: null, full: false }, viewIds: ["r1"], views: { r1: view } });
  asked.length = 0;
  await firstRead(["r1"], async (ids) => { asked.push([...ids]); return {}; });
  check("firstRead: all primed → no read", asked, []);
}
{
  // a failed strip read: sessions still answered, the failure logged (message only)
  const errs: unknown[] = [];
  const was = console.error;
  console.error = (...a: unknown[]) => void errs.push(a.join(" "));
  const broken = { from: (t: string) => (t === "workflow_runs" ? { select: () => { throw new Error("boom"); } } : (fake() as { from: (t: string) => unknown }).from(t)) } as never;
  const got = await readStudioOpen(broken, ME, "all", null);
  console.error = was;
  check("strip read fails: sessions only, logged", [got.sessions.length, got.strip === undefined, errs], [1, true, ["studio open read: boom"]]);
  let threw = false;
  try { await readStudioOpen(fake(), "", "all", null); } catch { threw = true; }
  check("no account: refused", threw, true);
}

// Server-Timing: each part as measured, in order; a part not reached is left out
{
  let clock = 0;
  const t: OpenTimings = { gate: 12.34 };
  await readStudioOpen(fake(), ME, "all", null, t, () => (clock += 5));
  check("timings: sessions, strip, states each lapped", t, { gate: 12.34, sessions: 5, strip: 5, states: 5 });
  check("serverTimingOf", [serverTimingOf(t), serverTimingOf({}), serverTimingOf({ strip: 3, gate: Number.NaN })], ["gate;dur=12.3, sessions;dur=5, strip;dur=5, states;dur=5", "", "strip;dur=3"]);
}

// the "Used" read from the strip row = the run view's { studio, inputs } exactly (no run-view request)
{
  const st = (more: Record<string, unknown>) => ({ model: "openai/gpt-image-2.6", session: S1, pictures: [{ url: "https://storage.ascensuslab.com/u/p.png", kind: "image" }], settings: { size: "2K" }, ...more });
  const cases: [string, Record<string, unknown> | null, unknown][] = [
    ["a prompt", st({ prompt: "her on a balcony" }), { seed: 3 }],
    ["an empty prompt", st({ prompt: "" }), null],
    ["no prompt", st({}), { a: 1 }],
    ["a prompt that is not a string", st({ prompt: 42 }), null],
  ];
  for (const [name, studio, inputs] of cases) {
    const [t] = triesOfRows([{ id: "r", created_at: "2026-12-08T00:00:00Z", params: { studio } as never, inputs }]);
    check(`used = run view (${name})`, usedViewOf(t), { studio, inputs });
  }
  const [lean] = triesOfRows([{ id: "r", created_at: "2026-12-08T00:00:00Z", params: { studio: st({ prompt: "x".repeat(500) }) } as never, inputs: null }]);
  check("the stamp is kept without its prompt when the try holds it (no double bytes)", [lean.used?.prompt, "prompt" in (lean.used?.studio ?? {})], [true, false]);
  const [older] = triesOfRows([{ id: "r", created_at: "2026-12-08T00:00:00Z", params: { studio: st({}) } as never }]);
  check("a row read without inputs (older read): no used → read as before", [older.used, usedViewOf(older)], [undefined, null]);
  check("no stamp object: no used", triesOfRows([{ id: "r", created_at: "2026-12-08T00:00:00Z", params: { model: "x" } as never, inputs: null }])[0].used, undefined);
  const strip = readFileSync("src/lib/studio/stripRead.ts", "utf8");
  check("the strip selects inputs", strip.includes('"id, created_at, params, inputs, started_by"') && strip.includes('"id, created_at, params, inputs"'), true);
  const play = readFileSync("src/components/studio/play/StudioPlay.tsx", "utf8");
  check("the try on show: the strip's read when ended, else getRun (a try the strip did not read)", [
    play.includes("const shownRead = shownId ? (usedBy[shownId] ?? (shownEnded ? stripUsed[shownId] : undefined)) : undefined;"),
    play.includes("if (!shownId || !shownEnded || shownRead) return;"),
    play.includes("const lbTryId = lbTry && !readOf(lbTry.id) ? lbTry.id : null;"),
    (play.match(/getRun\((shownId|lbTryId)\)/g) ?? []).length,
    // a read run view wins over the strip; the Lightbox's Made from / Info read the strip too; each with its try's model
    play.includes("const readOf = (id: string) => usedBy[id] ?? stripUsed[id];"),
    /const usedOf = \(id: string, model: string\) => \{\s*const r = readOf\(id\);/.test(play),
    /const inputsOf = \(id: string\): unknown => \{\s*const r = readOf\(id\);/.test(play),
    play.includes("if (view) m[t.id] = { view, model: t.model };"),
  ], [true, true, true, 2, true, true, true, true]);
  // LS2 (2026-12-13; was ET2's one getRun for Seedance creative's prompt): an engine try's steps (its prompt among them)
  // come from its own rows — read once after it ended (kept for the visit), every 3 s only while it runs, never getRun
  const hook = readFileSync("src/components/studio/play/steps/useRunSteps.ts", "utf8");
  check("engine tries: their steps from their own rows, no run-view request", [
    (play.match(/getRun\(ranId\)/g) ?? []).length,
    play.includes("const stepsRun = useRunSteps(stepsOn && shown ? shown.id : null, shownEnded);"),
    hook.includes("if (!runId || (ended && kept.has(runId))) return;"),
    hook.includes('if (settled.length) q = q.not("key", "in", `(${settled.join(",")})`);'),
    hook.includes("getRun"),
  ], [0, true, true, true, false]);
}

// OP9 P: the open read started at the press of a Studio link
{
  const here = { origin: "https://www.ascensuslab.com", pathname: "/feed" };
  const press = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
  check("leadsToStudio", [
    leadsToStudio({ href: "/studio" }, press, here),
    leadsToStudio({ href: "https://www.ascensuslab.com/studio?open=abc&kind=image" }, press, here),
    leadsToStudio({ href: "/studio/templates" }, press, here),
    leadsToStudio({ href: "/studios" }, press, here),
    leadsToStudio({ href: "https://evil.example/studio" }, press, here),
    leadsToStudio({ href: "/studio", target: "_blank" }, press, here),
    leadsToStudio({ href: "/studio", download: true }, press, here),
    leadsToStudio({ href: "/studio" }, { ...press, metaKey: true }, here),
    leadsToStudio({ href: "/studio" }, { ...press, ctrlKey: true }, here),
    leadsToStudio({ href: "/studio" }, { ...press, button: 1 }, here),
    leadsToStudio({ href: "/studio" }, press, { ...here, pathname: "/studio" }),
  ], [true, true, false, false, false, false, false, false, false, false, false]);
  check("openUrlOf = useSessions' URL", [openUrlOf("all", null), openUrlOf("all", S1)], ["/api/studio/open?studio=all", `/api/studio/open?studio=all&kept=${S1}`]);
  const asked: string[] = [];
  const was = globalThis.fetch;
  globalThis.fetch = (async (u: string) => { asked.push(String(u)); return new Response(JSON.stringify({ sessions: [] }), { status: 200 }); }) as typeof fetch;
  resetStarted();
  startOpen("acc~me", S1, 1000);
  startOpen("acc~me", S1, 1500);
  check("a second press within the freshness keeps the first read", asked, [`/api/studio/open?studio=all&kept=${S1}`]);
  check("another keeper / another kept session: not taken", [takeStarted("acc~other", S1, 2000), takeStarted("acc~me", null, 2000)], [null, null]);
  check("same keeper + kept, fresh: taken once", [!!takeStarted("acc~me", S1, 2000), takeStarted("acc~me", S1, 2000)], [true, null]);
  startOpen("acc~me", null, 5000);
  check("stale (over 10 s): not taken", takeStarted("acc~me", null, 15_001), null);
  globalThis.fetch = (async () => new Response(JSON.stringify({ error: "no" }), { status: 500 })) as typeof fetch;
  startOpen("acc~me", null, 20_000);
  let failedEarly = false;
  await takeStarted("acc~me", null, 20_001)!.catch(() => { failedEarly = true; });
  check("a failed early read rejects (useSessions reads again)", failedEarly, true);
  // a failed early read that nobody takes raises no unhandled rejection (behaviour, not text)
  let unhandled = 0;
  const onUnhandled = () => { unhandled++; };
  process.on("unhandledRejection", onUnhandled);
  resetStarted();
  startOpen("acc~me", S1, 30_000);
  resetStarted();
  await new Promise((r) => setTimeout(r, 50));
  process.off("unhandledRejection", onUnhandled);
  check("a failed early read, never taken: no unhandled rejection", unhandled, 0);
  globalThis.fetch = was;
  resetStarted();
  // OP10 repin: the listener is the shell's warmers table (shell/warmers.ts, one listener for every page); its "/studio"
  // row is this read
  const early = readFileSync("src/components/shell/warmers.ts", "utf8");
  check("the listener: both events in capture, the Studio's own scope, the mouse alone on pointerdown", [
    early.includes('document.addEventListener("pointerdown", onPress, true);'),
    early.includes('document.addEventListener("click", onPress, true);'),
    /^\s*"\/studio": \(_url, who\) => startOpen\(who, keptSessionOf\("all", who\)\),/m.test(early),
  ], [true, true, true]);
  const sessSrc = readFileSync("src/components/studio/play/session/useSessions.ts", "utf8");
  const shell = readFileSync("src/components/shell/AppShell.tsx", "utf8");
  check("wiring: useSessions takes the started read, reads again on its failure; the shell listens", [
    sessSrc.includes('const early = studio === "all" ? takeStarted(who, kept) : null;'),
    sessSrc.includes("(early ? early.catch(() => call<StudioOpen>(url)) : call<StudioOpen>(url))"),
    sessSrc.includes("const kept = keptSessionOf(studio, who);"),
    /^\s*useWarmers\(\);/m.test(shell),
    early.includes('if (ev.type === "pointerdown" && ev.pointerType !== "mouse") return null;'),
  ], [true, true, true, true, true]);
}

// OP9 first load: the boot script starts the open read with the document, from the kept-session hint
{
  type Box = Record<string, unknown> & { asked: { url: string; atSet: boolean }[] };
  const boot = (path: string, hint: unknown, answer: () => Promise<Response>, pre: Record<string, unknown> = {}): Box => {
    const box = { ...pre, asked: [] as { url: string; atSet: boolean }[] } as Box;
    const ls = new Map<string, string>(hint === undefined ? [] : [[STUDIO_HINT_KEY, typeof hint === "string" ? hint : JSON.stringify(hint)]]);
    box.location = { pathname: path };
    box.localStorage = { getItem: (k: string) => ls.get(k) ?? null };
    box.fetch = (url: string) => { box.asked.push({ url, atSet: typeof box[STUDIO_EARLY_KEYS.at] === "number" }); return answer(); };
    box.window = box;
    box.JSON = JSON;
    box.Date = Date;
    runInNewContext(STUDIO_EARLY_BOOT, box);
    return box;
  };
  const ok = () => Promise.resolve(new Response(JSON.stringify({ sessions: [] }), { status: 200 }));
  const hint = { who: "acc~me", kept: S1 };
  const b1 = boot("/studio", hint, ok);
  check("boot: /studio with a hint = 1 read, the URL openUrlOf builds, the start time written before the fetch", [b1.asked.length, b1.asked[0]?.url, b1.asked[0]?.atSet, b1[STUDIO_EARLY_KEYS.who], b1[STUDIO_EARLY_KEYS.kept]], [1, openUrlOf("all", S1), true, "acc~me", S1]);
  check("boot: 0 reads elsewhere, without a hint, with a bad hint", [
    boot("/feed", hint, ok).asked.length, boot("/studio/templates", hint, ok).asked.length, boot("/login", hint, ok).asked.length, boot("/library", hint, ok).asked.length,
    boot("/studio", undefined, ok).asked.length, boot("/studio", "not json{", ok).asked.length, boot("/studio", { who: "acc~me", kept: "x" }, ok).asked.length,
    boot("/studio", { who: "", kept: S1 }, ok).asked.length, boot("/studio", { kept: S1 }, ok).asked.length,
    boot("/studio", { who: "acc~me", kept: 7 }, ok).asked.length, boot("/studio", { who: "acc~me" }, ok).asked.length, boot("/studio", "null", ok).asked.length,
  ], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  // a browser that never picked a session tab: kept null → the read without a kept id, as useSessions asks it
  const bn = boot("/studio", { who: "acc~me", kept: null }, ok);
  check("boot: a hint with no kept session = 1 read without kept, the start time before the fetch, kept kept as null", [bn.asked.length, bn.asked[0]?.url, bn.asked[0]?.atSet, bn[STUDIO_EARLY_KEYS.kept]], [1, openUrlOf("all", null), true, null]);
  const tn = takeStudioEarly("acc~me", null, bn, (bn[STUDIO_EARLY_KEYS.at] as number) + 1);
  const bn2 = boot("/studio", { who: "acc~me", kept: null }, ok);
  const tn2 = takeStudioEarly("acc~me", S1, bn2, (bn2[STUDIO_EARLY_KEYS.at] as number) + 1);
  const bn3 = boot("/studio", { who: "acc~me", kept: null }, ok);
  const tn3 = takeStudioEarly("acc~other", null, bn3, (bn3[STUDIO_EARLY_KEYS.at] as number) + 1);
  check("take: null kept matches only null (and the same keeper)", [!!tn, tn2, tn3, bn2[STUDIO_EARLY_KEYS.answer], bn3[STUDIO_EARLY_KEYS.answer]], [true, null, null, undefined, undefined]);
  const settle = (b: Box) => (b[STUDIO_EARLY_KEYS.answer] as Promise<unknown>).then((v) => ({ v }), () => ({ rejected: true }));
  check("boot: the promise never rejects (401, offline, bad JSON → null)", [
    await settle(boot("/studio", hint, () => Promise.resolve(new Response("{}", { status: 401 })))),
    await settle(boot("/studio", hint, () => Promise.reject(new TypeError("offline")))),
    await settle(boot("/studio", hint, () => Promise.resolve(new Response("<html>", { status: 200 })))),
  ], [{ v: null }, { v: null }, { v: null }]);
  check("kept pattern = isSessionId", [S1, "AAAAAAAA-0000-4000-8000-000000000001", "x", "", `${S1}x`].map((v) => STUDIO_KEPT_RE.test(v) === isSessionId(v)), [true, true, true, true, true]);
  // the take: once, same keeper + kept, fresh; every key cleared
  const host = () => { const h = boot("/studio", hint, ok); return h; };
  const h1 = host();
  const at = h1[STUDIO_EARLY_KEYS.at] as number;
  const t1 = takeStudioEarly("acc~me", S1, h1, at + 500);
  const { taken: TAKEN, ...READ_KEYS } = STUDIO_EARLY_KEYS;
  check("take: same keeper + kept, fresh → the promise, then every key cleared (the taken mark left), then none", [!!t1, Object.values(READ_KEYS).map((k) => h1[k]), h1[TAKEN], takeStudioEarly("acc~me", S1, h1, at + 600)], [true, [undefined, undefined, undefined, undefined], true, null]);
  const miss = (who: string, kept: string | null, dt: number) => { const h = host(); const r = takeStudioEarly(who, kept, h, (h[STUDIO_EARLY_KEYS.at] as number) + dt); return [r, h[STUDIO_EARLY_KEYS.answer]]; };
  check("take: another keeper / another kept / none kept / over 10 s / a clock gone back → null, and cleared", [miss("acc~other", S1, 1), miss("acc~me", "bbbbbbbb-0000-4000-8000-000000000002", 1), miss("acc~me", null, 1), miss("acc~me", S1, 10_001), miss("acc~me", S1, -1)], [[null, undefined], [null, undefined], [null, undefined], [null, undefined], [null, undefined]]);
  // takeStarted hands the boot read to useSessions: a clean answer resolves, a null one rejects (useSessions reads again)
  resetStarted();
  const hc = host();
  const clean = await (takeStarted("acc~me", S1, (hc[STUDIO_EARLY_KEYS.at] as number) + 1, hc) ?? Promise.reject(new Error("none taken"))).then((b) => Array.isArray(b.sessions), () => "rejected");
  const hn = boot("/studio", hint, () => Promise.resolve(new Response("{}", { status: 500 })));
  const failedTake = takeStarted("acc~me", S1, (hn[STUDIO_EARLY_KEYS.at] as number) + 1, hn);
  const failed = failedTake ? await failedTake.then(() => "resolved", () => "rejected") : "none taken";
  check("takeStarted: the boot read's clean answer is taken; a failed one rejects for the normal read", [clean, failed], [true, "rejected"]);
  // the audit's follow-up to 327: a boot script that runs AFTER the Studio's first read (a browser that ran the module
  // late) asks nothing — nobody would take its answer. The first read leaves the mark even with nothing to take.
  const marked: Record<string, unknown> = {};
  const nothing = takeStudioEarly("acc~me", S1, marked, 1_000);
  const lateBoot = boot("/studio", hint, ok, marked);
  check("late boot: the first read leaves the taken mark (nothing to take); a boot after it asks nothing and writes no key", [nothing, marked[TAKEN], lateBoot.asked.length, Object.values(READ_KEYS).map((k) => lateBoot[k])], [null, true, 0, [undefined, undefined, undefined, undefined]]);
  const viaStarted: Record<string, unknown> = {};
  resetStarted();
  takeStarted("acc~me", null, 1_000, viaStarted);
  check("late boot: takeStarted (useSessions' first read) leaves the mark too", [viaStarted[TAKEN], boot("/studio", { who: "acc~me", kept: null }, ok, viaStarted).asked.length], [true, 0]);
  // the hint
  const ls = new Map<string, string>();
  const st = { setItem: (k: string, v: string) => void ls.set(k, v), removeItem: (k: string) => void ls.delete(k) };
  writeStudioHint("acc~me", S1, st);
  const kept1 = ls.get(STUDIO_HINT_KEY);
  writeStudioHint("acc~me", null, st);
  const none = ls.get(STUDIO_HINT_KEY);
  writeStudioHint("acc~me", "not-a-session", st);
  const bad = ls.get(STUDIO_HINT_KEY);
  writeStudioHint("", S1, st);
  const noKeeper = ls.has(STUDIO_HINT_KEY);
  writeStudioHint("acc~me", S1, st);
  clearStudioHint(st);
  check("hint: { who, kept } only; none kept → kept null (still a hint); a bad id → null; no keeper → removed; sign-out → removed", [kept1, none, bad, noKeeper, ls.has(STUDIO_HINT_KEY)], [JSON.stringify({ who: "acc~me", kept: S1 }), JSON.stringify({ who: "acc~me", kept: null }), JSON.stringify({ who: "acc~me", kept: null }), false, false]);
  const lay = readFileSync("src/app/layout.tsx", "utf8");
  const sessW = readFileSync("src/components/studio/play/session/useSessions.ts", "utf8");
  const menu = readFileSync("src/components/shell/AccountMenu.tsx", "utf8");
  const earlySrc = readFileSync("src/lib/studio/studioEarly.ts", "utf8");
  check("wiring: the root layout runs the boot script first in its body, as an async module; the Studio writes the hint on read and on pick; sign-out clears it; one URL builder", [
    /<body className="min-h-full flex flex-col">\s*\{\/\*[^]*?\*\/\}\s*<script type="module" async dangerouslySetInnerHTML=\{\{ __html: STUDIO_EARLY_BOOT \}\} \/>/.test(lay),
    sessW.includes('if (studio === "all") writeStudioHint(who, kept);'),
    sessW.includes('if (studio === "all") writeStudioHint(who, id);'),
    /await createClient\(\)\.auth\.signOut\(\);\s*clearStudioHint\(\);/.test(menu),
    earlySrc.includes('fetch(k===null?${j(openUrlOf("all", null))}:${j(openUrlOf("all", MARK))}.replace(${j(MARK)},k),'),
    readFileSync("src/components/studio/play/openEarly.ts", "utf8").includes("const boot = takeStudioEarly(who, kept, host, now);"),
  ], [true, true, true, true, true, true]);
}

// OP9 ahead of the stylesheets (12-12): the boot script is an async inline MODULE, so it does not wait for the page's
// stylesheets (a plain inline script does: on www it left 2–5 ms after the 17th). Pinned here: it runs as a module would
// (strict code, no top-level this), React renders it in place with both attributes, and a build of this source carries it
// ahead of every plain inline script (the theme's waits for the stylesheets and holds the parser, so a script after it waits).
{
  type Box = Record<string, unknown> & { asked: string[] };
  const strictBox = (): Box => {
    const box = { asked: [] as string[] } as Box;
    box.location = { pathname: "/studio" };
    box.localStorage = { getItem: () => JSON.stringify({ who: "acc~me", kept: S1 }) };
    box.fetch = (url: string) => { box.asked.push(url); return Promise.resolve(new Response("{}", { status: 200 })); };
    box.window = box;
    box.JSON = JSON;
    box.Date = Date;
    runInNewContext(`"use strict";${STUDIO_EARLY_BOOT}`, box);
    return box;
  };
  const sb = strictBox();
  check("module: the boot script reads the same in strict code, and uses no top-level this", [sb.asked, /\bthis\b/.test(STUDIO_EARLY_BOOT)], [[openUrlOf("all", S1)], false]);
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { createElement } = await import("react");
  const html = renderToStaticMarkup(createElement("div", null, createElement("script", { type: "module", async: true, dangerouslySetInnerHTML: { __html: STUDIO_EARLY_BOOT } })));
  check("module: React renders it in place, type=module and async kept", html, `<div><script type="module" async="">${STUDIO_EARLY_BOOT}</script></div>`);
  // the built page, when a `next build` newer than the layout and the boot script is in .next (a stale or missing build is
  // not checked: it says nothing about this source): the boot script is there once, as the async module
  const BUILT = ".next/server/app/login.html";
  const builtAt = existsSync(BUILT) ? statSync(BUILT).mtimeMs : 0;
  if (builtAt > Math.max(statSync("src/app/layout.tsx").mtimeMs, statSync("src/lib/studio/studioEarly.ts").mtimeMs)) {
    const built = readFileSync(BUILT, "utf8");
    const mod = built.indexOf(`<script type="module" async="">${STUDIO_EARLY_BOOT}</script>`);
    const firstInline = built.search(/<script>(?!<\/script>)/); // the first plain inline script: the parser waits there
    check("module: the built page carries it once, as the async module, ahead of every plain inline script", [built.split(STUDIO_EARLY_BOOT).length - 1, mod > 0, firstInline > mod], [1, true, true]);
  } else console.log("  (module: no build newer than the layout in .next, the built-page check is not run)");
}

// the 4 s deadline: a taken early read that never answers is abandoned (useSessions reads again); a late answer is ignored
{
  const was = globalThis.fetch;
  globalThis.fetch = (() => new Promise<Response>(() => {})) as typeof fetch; // a stuck connection
  resetStarted();
  startOpen("acc~me", S1, 1000);
  const t0 = Date.now();
  const stuck = await takeStarted("acc~me", S1, 1001, undefined, 40)!.then(() => "answered", (e: Error) => e.message);
  check("press read stuck: the take rejects at its deadline", [stuck, Date.now() - t0 >= 35], ["early open read: no answer in 40 ms", true]);
  const box: Record<string, unknown> = { [STUDIO_EARLY_KEYS.answer]: new Promise(() => {}), [STUDIO_EARLY_KEYS.at]: 5000, [STUDIO_EARLY_KEYS.who]: "acc~me", [STUDIO_EARLY_KEYS.kept]: S1 };
  const bootStuck = await takeStarted("acc~me", S1, 5001, box, 40)!.then(() => "answered", (e: Error) => e.message);
  check("boot read stuck: the take rejects at its deadline", bootStuck, "early open read: no answer in 40 ms");
  globalThis.fetch = was;
  resetStarted();
  let late: (v: number) => void = () => {};
  const slow = new Promise<number>((r) => { late = r; });
  const d = withDeadline(slow, 30).then((v) => `got ${v}`, (e: Error) => e.message);
  const first = await d;
  late(7);
  await new Promise((r) => setTimeout(r, 5));
  check("withDeadline: an answer in time passes; one too late is ignored; a rejection passes through", [await withDeadline(Promise.resolve(3), 30), first, await withDeadline(Promise.reject(new Error("no")), 30).catch((e: Error) => e.message)], [3, "early open read: no answer in 30 ms", "no"]);
  check("the deadline is 4 s, the take's default", [EARLY_DEADLINE_MS, /deadlineMs = EARLY_DEADLINE_MS\): Promise<StudioOpen> \| null \{/.test(readFileSync("src/components/studio/play/openEarly.ts", "utf8")), (readFileSync("src/components/studio/play/openEarly.ts", "utf8").match(/withDeadline\((?:s\.answer|boot\.then)/g) ?? []).length], [4000, true, 2]);
}

// wiring
const sess = readFileSync("src/components/studio/play/session/useSessions.ts", "utf8");
const runs = readFileSync("src/components/studio/play/useStudioRuns.ts", "utf8");
const triesSrc = readFileSync("src/components/blueprints/useTries.ts", "utf8");
const route = readFileSync("src/app/api/studio/open/route.ts", "utf8");
check("wiring: useSessions reads /api/studio/open and primes before the list is set", sess.includes("openUrlOf(studio, kept)") && sess.indexOf("primeOpen(") < sess.indexOf("setList(b.sessions)"), true);
check("wiring: the first strip page from takeStrip(key), else the read", runs.includes("const primed = takeStrip(key);"), true);
check("wiring: useTries' first round only takes the primed states", triesSrc.includes("first ? firstRead(want, readTries) : readTries(want)"), true);
check("wiring: route = the acting account, no-store", route.includes("requireActiveUser()") && route.includes("readStudioOpen(createAdminClient(), user.id, studio, kept, timings)") && route.includes('{ headers: { ...NO_STORE, "Server-Timing": serverTimingOf(timings) } }') && route.includes('const NO_STORE = { "Cache-Control": "no-store" };') && route.includes('"Cache-Control": "no-store"'), true);

console.log(`studio-open golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

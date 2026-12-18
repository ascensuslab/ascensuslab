// SV-seed (2026-12-14, the audit's GO (a)-(f) on b-results/studio-chain-plan2.md; b: the audit's GO (a)-(e) on
// b-results/seed-b-plan.md): the Studio's Saved tags come with the engine tries' views. A views hook's FIRST read asks
// GET /api/workflows/runs?views=1&saved=1; the route reads the asked runs' rows with their folders embedded in ONE read by
// run id with the SESSION client, beside the runs read and the early steps read; after the runs read it keeps only the rows
// of this account's DONE runs, and the answer carries `saved`; useSavedFiles shows it as a first paint until its own
// reads (and useSavedMarks') answer.
//   (a) lib/saved/rowsOfFiles.ts: the one rows reader (the browser's query, moved unchanged), readSeedRows (one read by
//       run id: its shape, the ids it asks, row security, archived out, a failed read throws), seedOfRows (the keep
//       filter, the first row wins, folders once), savedSeedOf, joinSavedSeeds
//   (b) the route by behaviour (fake deps): without saved=1 the answer's body is byte for byte today's and its reads are
//       today's (runs → steps, no seed); with saved=1 the steps read and the seed read start beside the runs read and the
//       answer waits for the last of the three (not their sum); a foreign run id's steps and rows never leave; a live
//       run's steps are read after its tick and its rows never seed; a failed seed → no `saved`, one line logged, the
//       views as ever; Server-Timing parts
//   (c) the client: getRunViews' URL as before, getRunViewsFirst's `&saved=1`, readViews (the first read only, the seed
//       kept when the round that asked has ended)
//   (d) the hooks by behaviour: useSwapViews' first read carries saved=1, a poll and a later read never; useSavedFiles'
//       first paint (the seed's tags before any own read), the own reads still made and replacing it (an own answer of
//       no folder removes the seed's tag; no row for a file removes it; other folders win), no seed = as before
//   (e) the wiring (StudioPlay, the two views hooks, the default seed reader on the session client)
//                                                                  npm run studio-saved-seed:golden   (exit 0 = N/N OK)
import "./fixtures/css-stub.mts";
import * as nodeModule from "node:module";
import { readFileSync } from "node:fs";

type Resolved = { url: string } & Record<string, unknown>;
type ResolveHook = (specifier: string, context: unknown, next: (specifier: string, context: unknown) => Resolved) => Resolved;
const registerHooks = (nodeModule as unknown as { registerHooks?: (hooks: { resolve: ResolveHook }) => void }).registerHooks;
if (!registerHooks) throw new Error("saved-seed golden: node:module registerHooks is missing — run it on Node ≥ 22.15");
const FAKES: Record<string, string> = { "/src/lib/supabase/client.ts": new URL("./fixtures/saved-seed/supabase-client.ts", import.meta.url).href };
registerHooks({
  resolve(specifier, context, next) {
    const r = next(specifier, context);
    const fake = Object.entries(FAKES).find(([live]) => r.url.endsWith(live));
    return fake ? { ...r, url: fake[1] } : r;
  },
});

let pass = 0;
let fail = 0;
function check(name: string, got: unknown, want: unknown) {
  const g = JSON.stringify(got);
  const w = JSON.stringify(want);
  if (g === w) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${g?.slice(0, 900)}\n  want ${w?.slice(0, 900)}`);
  }
}
const src = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const g = globalThis as Record<string, unknown>;
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
type Gate<T> = { p: Promise<T>; open: (v: T) => void; shut: (e: unknown) => void; opened: boolean };
const gate = <T,>(): Gate<T> => {
  let open!: (v: T) => void;
  let shut!: (e: unknown) => void;
  const x = { p: new Promise<T>((a, b) => ((open = a), (shut = b))), open: (v: T) => ((x.opened = true), open(v)), shut: (e: unknown) => ((x.opened = true), shut(e)), opened: false };
  return x;
};

const ACC = "a0000000-0000-4000-8000-000000000001";
const OTHER = "b0000000-0000-4000-8000-000000000002";
const U = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`; // a run
const ROW = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`; // a generations row
const F = (n: number) => `f0000000-0000-4000-8000-${String(n).padStart(12, "0")}`; // a folder
const FILE = (n: number) => `https://storage.ascensuslab.com/characters/${ACC}/c/images/${n}/output_0.png`;

// ── the fake world (row security: every read sees the account's rows only) ──
type Gen = { id: string; user_id: string; run_id: string | null; image_urls: string[]; archived_at: string | null };
type Mark = { user_id: string; generation_id: string; folder_id: string };
type World = { account: string; gens: Gen[]; saved: Mark[] };
type Read = { table: string; n: number; files?: string[]; ids?: string[]; runs?: string[] };
const parseLiteral = (lit: string): string[] => [...lit.slice(1, -1).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, "$1"));
function fakeDb(w: World, opts: { hold?: boolean; failRows?: boolean } = {}) {
  const log: Read[] = [];
  const held: { read: Read; go: () => void }[] = [];
  const answer = <T,>(read: Read, data: () => T) =>
    new Promise<{ data: T | null; error: { message: string } | null }>((resolve) => {
      log.push(read);
      const go = () => resolve(opts.failRows && read.table === "generations" ? { data: null, error: { message: "rows read failed" } } : { data: data(), error: null });
      if (opts.hold) held.push({ read, go });
      else queueMicrotask(go);
    });
  const db = {
    from(table: string) {
      if (table === "generations")
        return {
          select: (cols: string) => ({
            is: (col: string, v: null) => ({
              filter: (fcol: string, op: string, lit: string) => {
                if (cols !== "id, image_urls" || col !== "archived_at" || v !== null || fcol !== "image_urls" || op !== "ov") throw new Error(`unexpected generations read ${cols} ${col} ${fcol} ${op}`);
                const files = parseLiteral(lit);
                const want = new Set(files);
                return answer({ table, n: log.length, files }, () => w.gens.filter((r) => r.user_id === w.account && r.archived_at === null && r.image_urls.some((u) => want.has(u))).map((r) => ({ id: r.id, image_urls: r.image_urls })));
              },
            }),
            // SV-seed b: by run id, the folders embedded (row security on both tables: the account's rows, its own marks)
            in: (col: string, runIds: string[]) => ({
              is: (icol: string, v: null) => {
                if (cols !== "id, run_id, image_urls, saved_items(folder_id)" || col !== "run_id" || icol !== "archived_at" || v !== null) throw new Error(`unexpected generations read ${cols} ${col} ${icol}`);
                const want = new Set(runIds);
                return answer({ table, n: log.length, runs: [...runIds] }, () =>
                  w.gens
                    .filter((r) => r.user_id === w.account && r.archived_at === null && r.run_id !== null && want.has(r.run_id))
                    .map((r) => ({ id: r.id, run_id: r.run_id, image_urls: r.image_urls, saved_items: w.saved.filter((m) => m.user_id === w.account && m.generation_id === r.id).map((m) => ({ folder_id: m.folder_id })) })),
                );
              },
            }),
          }),
        };
      if (table === "saved_items")
        return {
          select: (cols: string) => ({
            in: (col: string, ids: string[]) => {
              if (cols !== "generation_id, folder_id" || col !== "generation_id") throw new Error("unexpected saved_items read");
              const want = new Set(ids);
              return answer({ table, n: log.length, ids }, () => w.saved.filter((s) => s.user_id === w.account && want.has(s.generation_id)).map((s) => ({ generation_id: s.generation_id, folder_id: s.folder_id })));
            },
          }),
        };
      throw new Error(`unexpected table ${table}`);
    },
  };
  const release = async (table?: string) => {
    for (let i = 0; i < held.length; ) {
      if (!table || held[i].read.table === table) held.splice(i, 1)[0].go();
      else i++;
    }
    await wait(1);
  };
  return { db, log, held, release };
}
const WORLD = (): World => ({
  account: ACC,
  gens: [
    { id: ROW(1), user_id: ACC, run_id: U(1), image_urls: [FILE(1), FILE(101)], archived_at: null },
    { id: ROW(2), user_id: ACC, run_id: U(2), image_urls: [FILE(2)], archived_at: null },
    { id: ROW(3), user_id: ACC, run_id: U(1), image_urls: [FILE(3)], archived_at: "2026-12-01" }, // archived: not found
    { id: ROW(4), user_id: OTHER, run_id: U(9), image_urls: [FILE(4)], archived_at: null }, // another account's: not seen
    { id: ROW(5), user_id: ACC, run_id: U(5), image_urls: [FILE(5)], archived_at: null },
  ],
  saved: [
    { user_id: ACC, generation_id: ROW(1), folder_id: F(1) },
    { user_id: ACC, generation_id: ROW(1), folder_id: F(2) },
    { user_id: ACC, generation_id: ROW(5), folder_id: F(3) },
    { user_id: OTHER, generation_id: ROW(2), folder_id: F(9) }, // another account's mark: not seen
  ],
});

const RF = await import("@/lib/saved/rowsOfFiles");

// ── (a) the lib ──
{
  check("(a) the knobs", [RF.ROWS_OF_FILES_MAX, RF.SAVED_SEED_RUNS_MAX, RF.SAVED_SEED_COLS], [50, 100, "id, run_id, image_urls, saved_items(folder_id)"]);
  check("(a) arrayLiteral quotes each file (a comma, a quote, a backslash)", RF.arrayLiteral(["a,b", 'c"d', "e\\f"]), '{"a,b","c\\"d","e\\\\f"}');
  const x = fakeDb(WORLD());
  const got = await RF.readRowsOfFiles(x.db as never, [FILE(1), FILE(2), FILE(3), FILE(4), FILE(101), FILE(9)]);
  check("(a) readRowsOfFiles: own, not archived; another account's and an archived row not found", [...got], [[FILE(1), ROW(1)], [FILE(101), ROW(1)], [FILE(2), ROW(2)]]);
  const many = Array.from({ length: 120 }, (_, i) => FILE(1000 + i));
  const y = fakeDb(WORLD());
  await RF.readRowsOfFiles(y.db as never, many);
  check("(a) readRowsOfFiles: 50 files a read, one after the other, in order", y.log.map((r) => [r.table, r.files?.length, r.files?.[0]]), [["generations", 50, many[0]], ["generations", 50, many[50]], ["generations", 20, many[100]]]);
  // the first row that holds a file wins (two rows holding one file: the read's order)
  const w2 = WORLD();
  w2.gens.push({ id: ROW(6), user_id: ACC, run_id: U(2), image_urls: [FILE(2)], archived_at: null });
  check("(a) readRowsOfFiles: the first row read that holds a file is its row", [...(await RF.readRowsOfFiles(fakeDb(w2).db as never, [FILE(2)]))], [[FILE(2), ROW(2)]]);
  let threw = "";
  await RF.readRowsOfFiles(fakeDb(WORLD(), { failRows: true }).db as never, [FILE(1)]).catch((e: { message: string }) => (threw = e.message));
  check("(a) readRowsOfFiles: a failed read throws", threw, "rows read failed");

  // readSeedRows (b): ONE read by run id, the folders embedded; row security answers the account's rows and its marks
  const z = fakeDb(WORLD());
  const rows = await RF.readSeedRows(z.db as never, [U(1), U(2), U(5), U(9)]);
  check("(a) readSeedRows: one read — select(SAVED_SEED_COLS).in(\"run_id\", ids).is(\"archived_at\", null) (the fake refuses any other shape)", z.log.map((r) => [r.table, r.runs]), [["generations", [U(1), U(2), U(5), U(9)]]]);
  check(
    "(a) readSeedRows: the account's rows not archived, each with its OWN folders embedded (another account's row and mark not seen; a row in no folder has [])",
    rows,
    [
      { id: ROW(1), run_id: U(1), image_urls: [FILE(1), FILE(101)], saved_items: [{ folder_id: F(1) }, { folder_id: F(2) }] },
      { id: ROW(2), run_id: U(2), image_urls: [FILE(2)], saved_items: [] },
      { id: ROW(5), run_id: U(5), image_urls: [FILE(5)], saved_items: [{ folder_id: F(3) }] },
    ],
  );
  const y2 = fakeDb(WORLD());
  const many2 = Array.from({ length: 120 }, (_, i) => U(1000 + i));
  const HX = "abcdef00-0000-4000-8000-0000000000aa"; // a run id with letters
  await RF.readSeedRows(y2.db as never, [` ${HX.toUpperCase()} `, U(2), "not-a-run", "", U(2), ...many2]);
  check("(a) readSeedRows: the ids trimmed, lower case, run ids only, once each, at most SAVED_SEED_RUNS_MAX, in order", [y2.log.length, y2.log[0]?.runs?.length, y2.log[0]?.runs?.slice(0, 3), y2.log[0]?.runs?.[99]], [1, 100, [HX, U(2), U(1000)], U(1097)]);
  const y3 = fakeDb(WORLD());
  check("(a) readSeedRows: no run id → no read, no rows", [await RF.readSeedRows(y3.db as never, ["x", ""]), y3.log.length], [[], 0]);
  let failed = "";
  await RF.readSeedRows(fakeDb(WORLD(), { failRows: true }).db as never, [U(1)]).catch((e: { message: string }) => (failed = e.message));
  check("(a) readSeedRows: a failed read throws (the route then sends no seed)", failed, "rows read failed");

  // seedOfRows: the keep filter (done runs of this account), the first row wins per file, folders once, in order
  check("(a) seedOfRows: the world's rows, every run kept → file → row, row → its folders (only rows in a folder listed)", RF.seedOfRows(rows, new Set([U(1), U(2), U(5)])), { rows: { [FILE(1)]: ROW(1), [FILE(101)]: ROW(1), [FILE(2)]: ROW(2), [FILE(5)]: ROW(5) }, marks: { [ROW(1)]: [F(1), F(2)], [ROW(5)]: [F(3)] } });
  const R = (id: string, run: string | null, files: unknown[], folders: unknown) => ({ id, run_id: run, image_urls: files as string[], saved_items: folders as { folder_id: string }[] | null });
  const mixed = [
    R(ROW(11), HX.toUpperCase(), [FILE(1)], [{ folder_id: F(1) }, { folder_id: F(1) }, { folder_id: F(2) }]), // kept (any case), folders once
    R(ROW(12), U(3), [FILE(3)], [{ folder_id: F(3) }]), // a run not kept (live, or not this account's)
    R(ROW(13), null, [FILE(4)], [{ folder_id: F(4) }]), // no run
    R(ROW(14), HX, [FILE(1), FILE(6), 7, null], null), // FILE(1) already ROW(11)'s; non-strings skipped; no folders
    R(ROW(15), U(2), [FILE(6)], [{ folder_id: F(5) }, null, { folder_id: 3 }]), // FILE(6) already ROW(14)'s; bad marks skipped
  ];
  check(
    "(a) seedOfRows: rows of runs not kept and rows with no run out; the first row read that holds a file wins; folders once; broken entries skipped",
    RF.seedOfRows(mixed, new Set([HX, U(2)])),
    { rows: { [FILE(1)]: ROW(11), [FILE(6)]: ROW(14) }, marks: { [ROW(11)]: [F(1), F(2)], [ROW(15)]: [F(5)] } },
  );
  check("(a) seedOfRows: nothing kept → an empty seed", RF.seedOfRows(mixed, new Set()), { rows: {}, marks: {} });

  check("(a) savedSeedOf: a clean seed", RF.savedSeedOf({ rows: { a: "r" }, marks: { r: ["f"] } }), { rows: { a: "r" }, marks: { r: ["f"] } });
  const bad: unknown[] = [null, undefined, [], "x", {}, { rows: {} }, { marks: {} }, { rows: [], marks: {} }, { rows: { a: 1 }, marks: {} }, { rows: { a: "" }, marks: {} }, { rows: {}, marks: { r: "f" } }, { rows: {}, marks: { r: [1] } }, { rows: {}, marks: { r: [""] } }];
  check("(a) savedSeedOf: every broken shape → null", bad.map((b) => RF.savedSeedOf(b)), bad.map(() => null));
  const s1 = { rows: { a: "r1", b: "r2" }, marks: { r1: ["f1"] } };
  const s2 = { rows: { b: "rX", c: "r3" }, marks: { r1: ["fX"], r3: ["f3"] } };
  check("(a) joinSavedSeeds: none → null; one → itself; several → the earlier ones first", [RF.joinSavedSeeds(null, undefined), RF.joinSavedSeeds(null, s1) === s1, RF.joinSavedSeeds(s1, null, s2)], [null, true, { rows: { a: "r1", b: "r2", c: "r3" }, marks: { r1: ["f1"], r3: ["f3"] } }]);
}

// ── (b) the route by behaviour ──
const H = await import("@/app/api/workflows/_lib/handlers");
const { NextRequest, NextResponse } = await import("next/server");
type RunRow = { id: string; user_id: string; status: string; outputs: unknown; items: unknown };
type StepRow = { id: string; run_id: string; marker: string };
{
  const RUNS: RunRow[] = [
    { id: U(1), user_id: ACC, status: "done", outputs: { swaps: [{ url: FILE(1) }] }, items: null },
    { id: U(2), user_id: ACC, status: "done", outputs: { swaps: [{ url: FILE(2) }] }, items: null },
    { id: U(3), user_id: ACC, status: "running", outputs: { swaps: [{ url: FILE(5) }] }, items: null },
    { id: U(9), user_id: OTHER, status: "done", outputs: { swaps: [{ url: FILE(4) }] }, items: null }, // another account's run
  ];
  const STEPS = (tag: string): StepRow[] => RUNS.map((r) => ({ id: `s-${r.id.slice(-2)}`, run_id: r.id, marker: `${tag}-${r.user_id === OTHER ? "FOREIGN" : r.id.slice(-2)}` }));
  type Ev = string;
  // the seed read's rows (as if row security were off: the route's keep filter alone must hold another account's and a
  // live run's rows back)
  const SEED_ROWS = [
    { id: ROW(1), run_id: U(1), image_urls: [FILE(1)], saved_items: [{ folder_id: F(1) }] },
    { id: ROW(2), run_id: U(2), image_urls: [FILE(2)], saved_items: [] },
    { id: ROW(3), run_id: U(3), image_urls: [FILE(5)], saved_items: [{ folder_id: F(3) }] }, // the live run's partial row
    { id: ROW(4), run_id: U(9), image_urls: [FILE(4)], saved_items: [{ folder_id: F(9) }] }, // another account's run
  ];
  const world = (o: { holdRuns?: boolean; holdSteps?: boolean; holdSeed?: boolean; seedFails?: boolean; stepsFail?: boolean } = {}) => {
    const ev: Ev[] = [];
    const gates = { runs: gate<void>(), steps: gate<void>(), seed: gate<void>() };
    let stepReads = 0;
    let ticked = false;
    const seedRuns: string[][] = [];
    const deps = {
      requireUser: async () => ({ id: ACC }),
      admin: () => ({}) as never,
      getRunsByIds: async (_a: unknown, userId: string, ids: readonly string[]) => {
        ev.push(`runs+${ids.length}`);
        if (o.holdRuns) await gates.runs.p;
        ev.push("runs.");
        return RUNS.filter((r) => r.user_id === userId && ids.includes(r.id)).map((r) => (ticked && r.id === U(3) ? { ...r, status: "done" } : r));
      },
      getStepsByRunIds: async (_a: unknown, ids: readonly string[]) => {
        const k = ++stepReads;
        ev.push(`steps${k}+${[...ids].map((i) => i.slice(-2)).join(",")}`);
        if (o.holdSteps && k === 1) await gates.steps.p;
        if (o.stepsFail) throw Object.assign(new Error("steps read failed"), { status: 500 });
        ev.push(`steps${k}.`);
        const m = new Map<string, StepRow[]>();
        for (const s of STEPS(ticked ? "after" : "before")) if (ids.includes(s.run_id)) m.set(s.run_id, [s]);
        return m;
      },
      tickRuns: async (_a: unknown, x: { runId: string }) => {
        ev.push(`tick ${x.runId.slice(-2)}`);
        ticked = true;
        return {} as never;
      },
      listChildren: async () => [],
      runView: async (r: RunRow, steps: StepRow[]) => ({ id: r.id, status: r.status, steps: steps.map((s) => ({ key: s.marker })) }),
      savedSeed: async (runIds: readonly string[]) => {
        ev.push(`seed+${[...runIds].map((i) => i.slice(-2)).join(",")}`);
        seedRuns.push([...runIds]);
        if (o.holdSeed) await gates.seed.p;
        if (o.seedFails) throw new Error("Could not find a relationship between 'generations' and 'saved_items' in the schema cache");
        ev.push("seed.");
        return SEED_ROWS.filter((r) => runIds.includes(r.run_id));
      },
    };
    return { ev, gates, deps, seedRuns };
  };
  const keysOf = (views: Record<string, { steps: { key: string }[] }>) => Object.fromEntries(Object.entries(views).sort(([a], [b]) => a.localeCompare(b)).map(([id, v]) => [id, v.steps.map((x) => x.key)]));
  const ask = (q: string) => new NextRequest(`https://www.ascensuslab.com/api/workflows/runs?${q}`);
  const IDS = `ids=${[U(1), U(2)].join(",")}`;

  // b1: without saved=1 — today's reads and today's body
  {
    const w = world();
    const res = await H.listRunsRoute(ask(`views=1&${IDS}`), w.deps as never);
    const body = await res.text();
    // today's answer was NextResponse.json({ views: out }) — the same object's text
    const today = await NextResponse.json(JSON.parse(body), { status: 200, headers: { "Cache-Control": "no-store" } }).text();
    check("(b1) no saved=1: the body is byte for byte today's ({ views } as NextResponse.json wrote it), only `views`", [res.status, body === today, Object.keys(JSON.parse(body)), keysOf(JSON.parse(body).views)], [200, true, ["views"], { [U(1)]: ["before-01"], [U(2)]: ["before-02"] }]);
    check("(b1) no saved=1: today's reads — runs, then the steps of the runs found; no seed read", w.ev, ["runs+2", "runs.", "steps1+01,02", "steps1."]);
    check("(b1) no saved=1: content-type and cache as before", [res.headers.get("content-type"), res.headers.get("cache-control")], ["application/json", "no-store"]);
    const st = res.headers.get("server-timing") ?? "";
    check("(b1) Server-Timing: gate, runs, steps, view, json, bytes (no saved, no tick)", st.split(", ").map((p) => p.split(";")[0]), ["gate", "runs", "steps", "view", "json", "bytes"]);
    check("(b1) Server-Timing: bytes = the body's size", st.match(/bytes;dur=(\d+)/)?.[1], String(Buffer.byteLength(body)));
    check("(b1) the knob", H.VIEWS_TIMING_PARTS, ["gate", "runs", "steps", "saved", "tick", "view", "json", "bytes"]);
  }
  // b2: saved=1, every run done — the steps read and the seed read start beside the runs read; the answer waits for the
  // LAST of the three (max, not sum), whichever it is
  for (const order of [["runs", "seed", "steps"], ["steps", "runs", "seed"], ["seed", "steps", "runs"]] as const) {
    const w = world({ holdRuns: true, holdSteps: true, holdSeed: true });
    let answered = false;
    const p = H.listRunsRoute(ask(`views=1&saved=1&${IDS}`), w.deps as never).then((r) => ((answered = true), r));
    await wait(5);
    const asked = [...w.ev];
    const left: boolean[] = [];
    for (const g of order) {
      w.gates[g].open();
      await wait(5);
      left.push(answered);
    }
    const res = await p;
    const b = JSON.parse(await res.text());
    check(`(b2) saved=1 (${order.join(" → ")}): all three reads asked before any answered — the run ids to the seed read`, [asked, w.seedRuns], [["steps1+01,02", "seed+01,02", "runs+2"], [[U(1), U(2)]]]);
    check(`(b2) saved=1 (${order.join(" → ")}): no answer until the last of the three answered`, left, [false, false, true]);
    check(`(b2) saved=1 (${order.join(" → ")}): no read made twice`, [w.ev.filter((e) => e.startsWith("runs+")).length, w.ev.filter((e) => e.startsWith("steps")).length, w.ev.filter((e) => e.startsWith("seed+")).length], [1, 2, 1]);
    if (order[0] === "runs") {
      check("(b2) saved=1: the views as without it, plus saved (the done runs' rows, their folders)", [Object.keys(b), keysOf(b.views), b.saved], [["views", "saved"], { [U(1)]: ["before-01"], [U(2)]: ["before-02"] }, { rows: { [FILE(1)]: ROW(1), [FILE(2)]: ROW(2) }, marks: { [ROW(1)]: [F(1)] } }]);
      check("(b2) Server-Timing with the seed", (res.headers.get("server-timing") ?? "").split(", ").map((x) => x.split(";")[0]), ["gate", "runs", "steps", "saved", "view", "json", "bytes"]);
    }
  }
  // b3: a foreign run id in the ask — its steps are read (by id, before the account is known) but never leave
  {
    const w = world();
    const res = await H.listRunsRoute(ask(`views=1&saved=1&ids=${[U(1), U(9)].join(",")}`), w.deps as never);
    const body = await res.text();
    check("(b3) a foreign run id: the early steps read asked it…", w.ev.filter((e) => e.startsWith("steps")), ["steps1+01,09", "steps1."]);
    check("(b3) …and the seed read asked it (by id, before the account is known)…", w.seedRuns, [[U(1), U(9)]]);
    check("(b3) …but no view of it, no step of it, no row, file or folder of it anywhere in the answer (even had the read returned one)", [Object.keys(JSON.parse(body).views), body.includes("FOREIGN"), body.includes(FILE(4)), body.includes(ROW(4)), body.includes(F(9)), JSON.parse(body).saved], [[U(1)], false, false, false, false, { rows: { [FILE(1)]: ROW(1) }, marks: { [ROW(1)]: [F(1)] } }]);
    const w0 = world();
    const r0 = await H.listRunsRoute(ask(`views=1&ids=${[U(1), U(9)].join(",")}`), w0.deps as never);
    check("(b3) without saved=1: as today (the steps read asks the account's runs only)", [w0.ev.filter((e) => e.startsWith("steps")), Object.keys(JSON.parse(await r0.text()).views)], [["steps1+01", "steps1."], [U(1)]]);
  }
  // b4: a live run with saved=1 — ticked, re-read; its steps read again after the tick, the done runs' from the early read
  {
    const w = world();
    const res = await H.listRunsRoute(ask(`views=1&saved=1&ids=${[U(1), U(3)].join(",")}`), w.deps as never);
    const b = JSON.parse(await res.text());
    check("(b4) a live run: the tick, the runs re-read, the live run's steps read after the tick", w.ev.filter((e) => !e.startsWith("seed")), ["steps1+01,03", "steps1.", "runs+2", "runs.", "tick 03", "runs+2", "runs.", "steps2+03", "steps2."]);
    check("(b4) …its view has the steps after the tick; the done run's are the early read's", [b.views[U(3)].status, keysOf(b.views)], ["done", { [U(1)]: ["before-01"], [U(3)]: ["after-03"] }]);
    check("(b4) …the seed only of the done run's rows: the live run's partial row never seeds (it was live when the runs read answered)", [w.seedRuns, b.saved, JSON.stringify(b.saved).includes(FILE(5))], [[[U(1), U(3)]], { rows: { [FILE(1)]: ROW(1) }, marks: { [ROW(1)]: [F(1)] } }, false]);
    const w0 = world();
    const r0 = await H.listRunsRoute(ask(`views=1&ids=${[U(1), U(3)].join(",")}`), w0.deps as never);
    const b0 = JSON.parse(await r0.text());
    check("(b4) without saved=1: today's order (runs, tick, runs, every step after)", [w0.ev, keysOf(b0.views)], [["runs+2", "runs.", "tick 03", "runs+2", "runs.", "steps1+01,03", "steps1."], { [U(1)]: ["after-01"], [U(3)]: ["after-03"] }]);
    check("(b4) Server-Timing with a tick", (res.headers.get("server-timing") ?? "").split(", ").map((x) => x.split(";")[0]), ["gate", "runs", "steps", "saved", "tick", "view", "json", "bytes"]);
  }
  // b5: the seed read fails → no saved, the views as ever; b6: the steps read fails → 500 as today
  {
    const errs: string[] = [];
    const ce = console.error;
    console.error = (m: string) => errs.push(String(m));
    const w = world({ seedFails: true });
    const res = await H.listRunsRoute(ask(`views=1&saved=1&${IDS}`), w.deps as never);
    const b = JSON.parse(await res.text());
    console.error = ce;
    check("(b5) a failed or refused seed read (an embed not found): 200, no saved, the same views, one line logged naming it", [res.status, "saved" in b, keysOf(b.views), errs.length, /Saved seed read failed: Could not find a relationship/.test(errs[0] ?? "")], [200, false, { [U(1)]: ["before-01"], [U(2)]: ["before-02"] }, 1, true]);
    for (const q of [`views=1&saved=1&${IDS}`, `views=1&${IDS}`]) {
      const w6 = world({ stepsFail: true });
      console.error = () => {};
      const r6 = await H.listRunsRoute(ask(q), w6.deps as never);
      console.error = ce;
      check(`(b6) a failed steps read → 500 with the error (${q.includes("saved") ? "saved=1" : "no saved"})`, [r6.status, (await r6.json()).error], [500, "steps read failed"]);
    }
  }
}

// ── (c) the client ──
const urls: string[] = [];
let viewsAnswer: (url: string) => unknown = () => ({ views: {} });
let respondTree: () => unknown = () => ({ folders: [], reels: 0, outputs: 0, folder_count: 0, trash: { count: 0, ready: true } });
const respond = (body: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
g.fetch = (async (input: unknown) => {
  const url = String(input);
  urls.push(url);
  if (url.startsWith("/api/workflows/runs?")) return respond(viewsAnswer(url));
  if (url.split("?")[0] === "/api/saved/folders") return respond(respondTree());
  return respond({ error: "not in the golden" }, 404);
}) as unknown as typeof fetch;
const C = await import("@/lib/workflows/client");
const SV = await import("@/components/studio/play/swap/useSwapViews");
{
  urls.length = 0;
  const SEED = { rows: { [FILE(1)]: ROW(1) }, marks: { [ROW(1)]: [F(1)] } };
  viewsAnswer = (u) => ({ views: Object.fromEntries(decodeURIComponent(u.split("ids=")[1]).split(",").map((id) => [id, { id, status: "done" }])), ...(u.includes("saved=1") ? { saved: SEED } : {}) });
  const v = await C.getRunViews([U(1), U(2), U(1), ""]);
  check("(c) getRunViews: the URL as before (no saved), the views", [urls, Object.keys(v)], [[`/api/workflows/runs?views=1&ids=${encodeURIComponent([U(1), U(2)].join(","))}`], [U(1), U(2)]]);
  urls.length = 0;
  const f = await C.getRunViewsFirst([U(1)]);
  check("(c) getRunViewsFirst: &saved=1, the views and the seed", [urls, Object.keys(f.views), f.saved], [[`/api/workflows/runs?views=1&saved=1&ids=${encodeURIComponent(U(1))}`], [U(1)], SEED]);
  viewsAnswer = () => ({ views: {}, saved: { rows: { x: 1 } } });
  check("(c) getRunViewsFirst: a broken seed → null", (await C.getRunViewsFirst([U(1)])).saved, null);
  viewsAnswer = () => ({ views: {} });
  check("(c) getRunViewsFirst: no ids → no GET", [await C.getRunViewsFirst([]), urls.length], [{ views: {}, saved: null }, 2]);
  // more than 50 ids: every chunk asks saved=1, the seeds joined
  urls.length = 0;
  viewsAnswer = (u) => ({ views: {}, saved: { rows: { [`f-${u.length}`]: ROW(1) }, marks: {} } });
  const ids60 = Array.from({ length: 60 }, (_, i) => U(100 + i));
  const f60 = await C.getRunViewsFirst(ids60);
  check("(c) getRunViewsFirst: 60 ids → 2 GETs, both with saved=1, seeds joined", [urls.length, urls.every((u) => u.includes("&saved=1&")), Object.keys(f60.saved?.rows ?? {}).length], [2, true, 2]);

  // readViews: the first read only; the seed kept even when its round has ended
  urls.length = 0;
  viewsAnswer = (u) => ({ views: { [U(1)]: { id: U(1), status: "done" } }, ...(u.includes("saved=1") ? { saved: SEED } : {}) });
  const asked = { current: false };
  const kept: unknown[] = [];
  const r1 = await SV.readViews([U(1)], asked, (s) => kept.push(s));
  const r2 = await SV.readViews([U(1)], asked, (s) => kept.push(s));
  check("(c) readViews: the first asks saved=1 and keeps the seed, the second is getRunViews", [urls.map((u) => u.includes("saved=1")), kept, Object.keys(r1 ?? {}), Object.keys(r2 ?? {})], [[true, false], [SEED], [U(1)], [U(1)]]);
  viewsAnswer = () => {
    throw new Error("x");
  };
  const asked2 = { current: false };
  const r3 = await SV.readViews([U(1)], asked2, (s) => kept.push(s));
  check("(c) readViews: a failed first read → null, nothing kept, never asked again with saved", [r3, kept.length, asked2.current], [null, 1, true]);
}

// ── (d) the hooks by behaviour ──
g.IS_REACT_ACT_ENVIRONMENT = true;
const noop = () => {};
const doc = { nodeType: 9, activeElement: null, body: null, visibilityState: "visible", addEventListener: noop, removeEventListener: noop };
g.window ??= globalThis;
g.document ??= doc;
g.HTMLIFrameElement ??= class {};
g.addEventListener ??= noop;
g.removeEventListener ??= noop;
const container = () => ({ nodeType: 1, tagName: "DIV", nodeName: "DIV", namespaceURI: "http://www.w3.org/1999/xhtml", ownerDocument: doc, addEventListener: noop, removeEventListener: noop });
// the views hooks' 4 s poll by hand (every other timer is real)
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
const polls = new Map<number, () => void>();
let pollId = 1e6;
g.setTimeout = ((cb: () => void, ms?: number, ...rest: unknown[]) => {
  if (ms === 4_000) {
    const id = pollId++;
    polls.set(id, cb);
    return id as unknown as ReturnType<typeof setTimeout>;
  }
  return realSetTimeout(cb, ms, ...rest);
}) as typeof setTimeout;
g.clearTimeout = ((id: unknown) => {
  if (typeof id === "number" && polls.has(id)) polls.delete(id);
  else realClearTimeout(id as ReturnType<typeof setTimeout>);
}) as typeof clearTimeout;
const { act, createElement: h, StrictMode } = await import("react");
const { createRoot } = await import("react-dom/client");
const { useSavedFiles } = await import("@/components/feed/useSavedMarks");
const { savedTreeTest } = await import("@/components/saved/useSaved");
const { forgetFinished } = await import("@/components/studio/play/swap/finishedViews");
const tick = (ms = 5) => act(async () => { await new Promise((r) => realSetTimeout(r, ms)); });
const settle = async () => {
  for (let i = 0; i < 6; i++) await tick();
};
const runPolls = async () => {
  const cbs = [...polls.values()];
  polls.clear();
  await act(async () => cbs.forEach((cb) => cb()));
  await settle();
};
{
  // useSwapViews: the first read carries saved=1; a poll (a live run) and a later read (a new id) never do
  let ids: string[] = [U(1), U(3)];
  const status: Record<string, string> = { [U(1)]: "done", [U(3)]: "running" };
  for (const id of [U(1), U(2), U(3)]) forgetFinished(id);
  viewsAnswer = (u) => ({ views: Object.fromEntries(decodeURIComponent(u.split("ids=")[1]).split(",").map((id) => [id, { id, status: status[id] ?? "done", steps: [] }])), ...(u.includes("saved=1") ? { saved: { rows: { [FILE(1)]: ROW(1) }, marks: {} } } : {}) });
  const seen: (unknown | null)[] = [];
  function Views() {
    const v = SV.useSwapViews(ids);
    seen.push(v.saved);
    return null;
  }
  for (const strict of [false, true]) {
    for (const id of [U(1), U(2), U(3)]) forgetFinished(id);
    urls.length = 0;
    seen.length = 0;
    ids = [U(1), U(3)];
    status[U(3)] = "running";
    const root = createRoot(container() as unknown as Element);
    const draw = () => act(async () => root.render(strict ? h(StrictMode, null, h(Views)) : h(Views)));
    await draw();
    await settle();
    const first = urls.filter((u) => u.startsWith("/api/workflows/runs?"));
    check(`(d1) useSwapViews${strict ? " (StrictMode)" : ""}: the first read asks saved=1, the seed is the hook's`, [first.length >= 1, first.filter((u) => u.includes("saved=1")).length, seen[seen.length - 1]], [true, 1, { rows: { [FILE(1)]: ROW(1) }, marks: {} }]);
    urls.length = 0;
    await runPolls();
    check(`(d1) useSwapViews${strict ? " (StrictMode)" : ""}: the 4 s poll of the live run never asks saved`, urls.filter((u) => u.startsWith("/api/workflows/runs?")).map((u) => [u.includes("saved=1"), decodeURIComponent(u.split("ids=")[1])]), [[false, U(3)]]);
    urls.length = 0;
    ids = [U(1), U(3), U(2)];
    await draw();
    await settle();
    check(`(d1) useSwapViews${strict ? " (StrictMode)" : ""}: a later read (a new try) never asks saved`, urls.filter((u) => u.startsWith("/api/workflows/runs?")).map((u) => u.includes("saved=1")), [false]);
    await act(async () => root.unmount());
    polls.clear();
  }
}
{
  // useSavedFiles: the seed as a first paint; the own reads still made and replacing it
  const folder = (n: number, name: string, path: string) => ({ id: F(n), parent_id: null, name, sort: n, character_id: null, level: 1, path, own: 1, total: 1, outputs: 1, children: [] });
  respondTree = () => ({ folders: [folder(1, "Aria", "Aria"), folder(2, "Picks", "Picks"), folder(3, "Old", "Old")], reels: 0, outputs: 3, folder_count: 3, trash: { count: 0, ready: true } });
  type Frame = Record<string, readonly string[]>;
  let frames: Frame[] = [];
  let files: string[] = [];
  let seed: ReturnType<typeof RF.savedSeedOf> = null;
  function Tags() {
    // UN1 REPIN (2026-12-17): useSavedFiles answers { pathsOf, rowsOf } (rowsOf = the one-click Unsave's rows)
    const of = useSavedFiles(files, seed).pathsOf;
    frames.push(Object.fromEntries(files.map((f) => [f, of([f])])));
    return null;
  }
  const run = async (w: World, o: { seed: typeof seed; files: string[] }) => {
    savedTreeTest.reset();
    const x = fakeDb(w, { hold: true });
    g.__savedSeedDb = x.db;
    frames = [];
    files = o.files;
    seed = o.seed;
    const root = createRoot(container() as unknown as Element);
    await act(async () => root.render(h(Tags)));
    await settle();
    return { x, root, last: () => frames[frames.length - 1] };
  };
  const FILES = [FILE(1), FILE(2), FILE(5)];
  const SEED = { rows: { [FILE(1)]: ROW(1), [FILE(2)]: ROW(2), [FILE(5)]: ROW(5) }, marks: { [ROW(1)]: [F(1), F(2)], [ROW(5)]: [F(3)] } };

  // d2: with the seed, the tags show before any own read answered; the own reads are made (rows of every file, marks of
  // the seeded rows at once — not after the rows read) and their answer (the same) keeps the tags
  {
    const r = await run(WORLD(), { seed: SEED, files: FILES });
    check("(d2) the seed's tags before any own read answered", [r.x.held.length > 0, r.last()], [true, { [FILE(1)]: ["Aria", "Picks"], [FILE(2)]: [], [FILE(5)]: ["Old"] }]);
    check("(d2) the own reads are still made: the files' rows, and the seeded rows' marks without waiting for it", r.x.log.map((l) => [l.table, l.files ?? l.ids]), [["generations", [...FILES].sort()], ["saved_items", [ROW(1), ROW(2), ROW(5)].sort()]]);
    await act(async () => r.x.release());
    await settle();
    await act(async () => r.x.release());
    await settle();
    check("(d2) the own answers (the same world) keep the same tags", r.last(), { [FILE(1)]: ["Aria", "Picks"], [FILE(2)]: [], [FILE(5)]: ["Old"] });
    await act(async () => r.root.unmount());
  }
  // d3: an own answer of NO folder removes the seed's tag (withFirstMarks); other folders win
  {
    const w = WORLD();
    w.saved = w.saved.filter((s) => s.generation_id !== ROW(5)); // row 5 taken out of "Old" since the seed was read
    w.saved = w.saved.filter((s) => !(s.generation_id === ROW(1) && s.folder_id === F(2))); // row 1 left "Picks"
    const r = await run(w, { seed: SEED, files: FILES });
    check("(d3) before the own reads: the seed's tags", r.last(), { [FILE(1)]: ["Aria", "Picks"], [FILE(2)]: [], [FILE(5)]: ["Old"] });
    await act(async () => r.x.release("saved_items"));
    await settle();
    check("(d3) the own marks read answers: no folder → the seed's tag gone; fewer folders → the own ones", r.last(), { [FILE(1)]: ["Aria"], [FILE(2)]: [], [FILE(5)]: [] });
    await act(async () => r.x.release());
    await settle();
    check("(d3) …and stays so after the rows read", r.last(), { [FILE(1)]: ["Aria"], [FILE(2)]: [], [FILE(5)]: [] });
    await act(async () => r.root.unmount());
  }
  // d4: the own rows read finds no row for a seeded file (archived since) → its seeded tag goes
  {
    const w = WORLD();
    w.gens = w.gens.map((g0) => (g0.id === ROW(5) ? { ...g0, archived_at: "2026-12-14" } : g0));
    const r = await run(w, { seed: SEED, files: FILES });
    await act(async () => r.x.release("generations"));
    await settle();
    check("(d4) the own rows read found no row for a seeded file → no tag for it (the others as the seed until their marks answer)", r.last(), { [FILE(1)]: ["Aria", "Picks"], [FILE(2)]: [], [FILE(5)]: [] });
    await act(async () => r.x.release());
    await settle();
    await act(async () => r.x.release());
    await settle();
    check("(d4) …after every own read", r.last(), { [FILE(1)]: ["Aria", "Picks"], [FILE(2)]: [], [FILE(5)]: [] });
    await act(async () => r.root.unmount());
  }
  // d5: no seed → as before: no tag until the rows read, then the marks read, then the tags
  {
    const r = await run(WORLD(), { seed: null, files: FILES });
    check("(d5) no seed: no tag before the own reads; only the rows read made at first", [r.last(), r.x.log.map((l) => l.table)], [{ [FILE(1)]: [], [FILE(2)]: [], [FILE(5)]: [] }, ["generations"]]);
    await act(async () => r.x.release());
    await settle();
    check("(d5) no seed: the marks read after the rows read", r.x.log.map((l) => l.table), ["generations", "saved_items"]);
    await act(async () => r.x.release());
    await settle();
    check("(d5) no seed: the tags after the own reads", r.last(), { [FILE(1)]: ["Aria", "Picks"], [FILE(2)]: [], [FILE(5)]: ["Old"] });
    await act(async () => r.root.unmount());
  }
  // d6: the seed names a file the strip does not show → never read nor shown; a file it lacks → read as before
  {
    const r = await run(WORLD(), { seed: { rows: { [FILE(1)]: ROW(1), [FILE(77)]: ROW(5) }, marks: { [ROW(1)]: [F(1)], [ROW(5)]: [F(3)] } }, files: [FILE(1), FILE(2)] });
    check("(d6) only the strip's files: the seeded row of a file not shown is not read; a file the seed lacks waits for its own reads", [r.last(), r.x.log.map((l) => [l.table, l.files ?? l.ids])], [{ [FILE(1)]: ["Aria"], [FILE(2)]: [] }, [["generations", [FILE(1), FILE(2)]], ["saved_items", [ROW(1)]]]]);
    await act(async () => r.root.unmount());
  }
}

// ── (e) the wiring ──
{
  const play = src("src/components/studio/play/StudioPlay.tsx");
  check("(e) StudioPlay: the three views hooks' seeds joined → useSavedFiles(stripFiles, savedSeed)", [
    /const savedSeed = useMemo\(\(\) => joinSavedSeeds\(swapRuns\.saved, carouselRuns\.saved, vswap\.views\.saved\), \[swapRuns\.saved, carouselRuns\.saved, vswap\.views\.saved\]\);/.test(play),
    /const savedFiles = useSavedFiles\(stripFiles, savedSeed\);/.test(play), // UN1 REPIN (2026-12-17): { pathsOf, rowsOf } — the tags and the one-click Unsave
  ], [true, true]);
  const sv = src("src/components/studio/play/swap/useSwapViews.ts");
  const vv = src("src/components/studio/play/swapVideo/useSwapVideo.ts");
  check("(e) both views hooks read through readViews with their own first flag and keep the seed", [
    /const got = await readViews\(want, firstAsked, setSaved\);/.test(sv), /const got = await readViews\(want, firstAsked, setSaved\);/.test(vv),
    (sv.match(/getRunViews\(/g) ?? []).length, /getRunViews\b/.test(vv), /return \{ byId, refresh, saved \};/.test(sv), /return \{ byId, refresh, set, saved \};/.test(vv),
  ], [true, true, 1, false, true, true]);
  const hs = src("src/app/api/workflows/_lib/handlers.ts");
  const seedDep = hs.slice(hs.indexOf("  savedSeed: async (runIds) => {"), hs.indexOf("  actorOf: async (user) => {"));
  check("(e) the default seed reader: the SESSION client (lib/supabase/server createClient), never the service role", [/import\("@\/lib\/supabase\/server"\)/.test(seedDep), /\{ createClient \}/.test(seedDep), /createAdminClient|admin/.test(seedDep), /readSeedRows\(/.test(seedDep), seedDep.length > 0], [true, true, false, true, true]);
  const sm = src("src/components/feed/useSavedMarks.ts");
  check("(e) useSavedFiles reads rows through the one reader (lib/saved/rowsOfFiles.ts), with the browser's client", [
    /import \{ readRowsOfFiles, type RowsOfFilesClient, type SavedSeed \} from "@\/lib\/saved\/rowsOfFiles";/.test(sm),
    /const readRows = \(urls: readonly string\[\]\): Promise<Map<string, string>> => readRowsOfFiles\(createClient\(\) as unknown as RowsOfFilesClient, urls\);/.test(sm),
    /\.from\("generations"\)/.test(sm), /const \{ marks \} = useSavedMarks\(rows, firstMarks\);/.test(sm),
  ], [true, true, false, true]);
  const rf = src("src/lib/saved/rowsOfFiles.ts");
  check("(e) rowsOfFiles.ts imports no client (pure; the browser and the server pass theirs)", [/supabase\/(client|server)/.test(rf.replace(/^\/\/.*$/gm, "")), /^"use client"/.test(rf)], [false, false]);
}

console.log(`studio-saved-seed golden: ${pass}/${pass + fail} OK`);
process.exit(fail ? 1 : 0);

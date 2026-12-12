// OP9 (i) golden (2026-12-12): the Studio's open in ONE call (public.studio_open, supabase/2026-12-12-op9-studio-open.sql)
// gives exactly what the three reads give — the sessions, the open session's first strip page and its tries' states —
// for every scope and kept id, through the same pure shaping. A small PostgREST (scripts/lib/fakePostgrest.mts) answers
// both ways from the same tables: the reads by the filters supabase-js really sends (JSON paths, the or()/and() trees,
// order, limit), and rpc/studio_open by a JS copy of the SQL (its clauses pinned against the file below; the prod parity
// script, scripts/studio-open-parity.mts, runs the real SQL). The function's rows are used only when its open session
// has our filter (a folded first session → the strip and the states read as before). And the fallback: missing
// (PGRST202, 42883), an error, another shape or no answer in time → the reads; each logged once.

import { readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { fakeFetch, micros, type Row, type RpcHandler, type Tables } from "./lib/fakePostgrest.mjs";

let pass = 0;
let fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)?.slice(0, 1500)}\n  want ${JSON.stringify(want)?.slice(0, 1500)}`);
  }
};
const logs: string[] = [];
console.error = (...a: unknown[]) => void logs.push(a.map(String).join(" "));

const O = await import("../src/lib/studio/openRead");

// ── the tables ──────────────────────────────────────────────────────────────────────────────────────────────────────
const u = (n: number) => `a0000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
const ACC = u(1), OTHER = u(2), NEW = u(3), PERSON = u(4);
const [SE_I, SE_V, S2, S3, S4, SO] = [0x11, 0x12, 0x13, 0x14, 0x15, 0x16].map(u);
const at = (min: number, us = 0) => new Date(Date.UTC(2026, 11, 1, 0, min)).toISOString().replace("Z", `${String(us).padStart(3, "0")}+00:00`).replace(".000", ".000");
const ST = "https://storage.ascensuslab.com/u";
const CLEARED_MS = Date.parse("2026-12-01T05:00:00.000Z"); // S2 cleared at minute 300

const sessions: Row[] = [
  { id: SE_I, user_id: ACC, workflow_slug: "studio:session", name: "Session 1", values: { studio: "image", earlier: true }, created_at: at(1) },
  { id: SE_V, user_id: ACC, workflow_slug: "studio:session", name: "Session 1", values: { studio: "video", earlier: true, out: ["kept-out-1"] }, created_at: at(2) },
  { id: u(0x99), user_id: ACC, workflow_slug: "template:prompt", name: "not a session", values: { studio: "image" }, created_at: at(2, 500) },
  { id: S2, user_id: ACC, workflow_slug: "studio:session", name: "Session 2", values: { studio: "image", cleared: CLEARED_MS, out: [u(0x2002)], by: PERSON }, created_at: at(3) },
  { id: S3, user_id: ACC, workflow_slug: "studio:session", name: "Video 1", values: { studio: "video" }, created_at: at(4) },
  { id: S4, user_id: ACC, workflow_slug: "studio:session", name: "Session 3", values: { studio: "image", cleared: "not a number" }, created_at: at(6) },
  { id: SO, user_id: OTHER, workflow_slug: "studio:session", name: "Theirs", values: { studio: "image" }, created_at: at(7) },
];
let n = 0x1000;
const runs: Row[] = [];
const run = (min: number, studio: unknown, o: Partial<Row> = {}) => {
  const id = (o.id as string) ?? u(n++);
  runs.push({ id, user_id: ACC, created_at: at(min, (n % 7) * 111), status: "completed", error: null, parent_run_id: null, started_by: null, params: { source: "studio", ...(studio === undefined ? {} : { studio }) }, inputs: { pictures: [] }, ...o, ...(o.params ? {} : {}) });
  return id;
};
const model = "openai/gpt-image-2.6";
// S4: 45 model tries (the page is 40), every state, with makers and inputs; and what is NOT a try of it
const s4: string[] = [];
for (let i = 0; i < 45; i++) s4.push(run(400 + i, { model, session: S4, prompt: `p${i}` }, { status: i % 9 === 0 ? "failed" : i % 11 === 0 ? "running" : "completed", error: i % 9 === 0 ? "it broke" : null, started_by: i % 2 ? PERSON : null, inputs: i % 5 ? { pictures: [{ url: `${ST}/in${i}.png`, kind: "image" }] } : null }));
const tool = run(446, { page: "helper", tool: "cutout", session: S4 });
run(447, { page: "edit", model, session: S4 }); // the Edit page's: not the Studio's strip
run(448, { model, session: S4 }, { params: { source: "playground", studio: { model, session: S4 } } }); // another source
run(449, { model, session: S4 }, { parent_run_id: s4[0] }); // a child run
const swap = run(450, { model: "custom:character-swap", session: S4, swap: { tries: 2 } });
run(451, { model, session: S4, carousel: { of: s4[1], slide: 1 } }); // a slide made again: part of its run's try
run(452, { model, session: S4 }, { user_id: OTHER }); // another account's run stamped with our session
// the earlier sessions: runs from before sessions (no session stamp), one whose stamp is a JSON null (NOT NULL in SQL)
const pre1 = run(100, { model });
const pre2 = run(101, null, { params: { source: "studio", studio: null, model } });
const pre3 = run(102, { model, page: "helper", tool: "depth" });
// S2: cleared at minute 300 — before it (out), after it (in), one taken out by hand
const s2before = run(290, { model, session: S2 });
const s2after = run(310, { model, session: S2 });
runs.push({ id: u(0x2002), user_id: ACC, created_at: at(320), status: "completed", error: null, parent_run_id: null, started_by: null, params: { source: "studio", studio: { model, session: S2 } }, inputs: null });
const s3a = run(330, { model: "bytedance/seedance-2.5", session: S3 });
void s2before; void tool; void swap; void pre3;

const gens: Row[] = [];
const gen = (id: string, runId: string | null, status: string, url: string | null, final?: boolean, user = ACC) =>
  gens.push({ id, user_id: user, status, image_urls: url ? [url] : null, error: status === "failed" ? "gen failed" : null, run_id: runId, params: runId ? { workflow: { runId, ...(final === undefined ? {} : { final }) } } : {} });
gen(u(0x3001), s4[44], "completed", `${ST}/step.png`, false); // a step's row first
gen(u(0x3002), s4[44], "completed", `${ST}/r44.png`, true);
gen(u(0x3003), s4[43], "completed", `${ST}/r43a.png`, true); // two results of one run: the last one read wins (as today)
gen(u(0x3004), s4[43], "completed", `${ST}/r43b.png`, true);
gen(u(0x3005), s4[42], "failed", null, true);
gen(u(0x3006), s4[41], "completed", `${ST}/theirs.png`, true, OTHER); // another account's row with our run id
gen(s4[40], null, "completed", `${ST}/own-collision.png`); // a row whose id IS a try's id (the own read)
gen(u(0x3007), pre1, "completed", `${ST}/pre1.mp4`, true);
gen(u(0x3008), s2after, "completed", `${ST}/s2.png`);
gen(u(0x3009), u(0x2002), "completed", `${ST}/out.png`, true);
gen(u(0x300a), s3a, "processing", null, true);
gen(u(0x300b), s4[5], "completed", `${ST}/old.png`, true); // past the first page (not read)

const base = (): Tables => ({ workflow_presets: sessions.map((r) => ({ ...r })), workflow_runs: runs.map((r) => ({ ...r })), generations: gens.map((r) => ({ ...r })) });

// ── the SQL of studio_open, clause by clause (pinned against the file below) ────────────────────────────────────────
function studioOpenSql(t: Tables, { p_account, p_scope, p_kept }: Record<string, unknown>) {
  const byAt = (a: Row, b: Row) => Math.sign(micros(String(a.created_at)) - micros(String(b.created_at)));
  const sess = (t.workflow_presets ?? [])
    .filter((s) => s.user_id === p_account && s.workflow_slug === "studio:session" && (p_scope === "all" || (s.values as Row | null)?.studio === p_scope))
    .sort(byAt)
    .slice(0, p_scope === "all" ? 120 : 60)
    .sort((a, b) => byAt(a, b) || (String(a.id) < String(b.id) ? -1 : 1));
  const pickId = (sess.find((s) => s.id === p_kept) ?? sess.at(-1))?.id;
  const o = sess.find((s) => s.id === pickId);
  const ov = (o?.values ?? {}) as Row;
  const open = o ? { id: o.id as string, earlier: ov.earlier === true, cleared: typeof ov.cleared === "number" ? ov.cleared : null } : null;
  const text = (v: unknown) => (v === null || v === undefined ? null : typeof v === "string" ? v : JSON.stringify(v));
  const strip = open
    ? (t.workflow_runs ?? [])
        .filter((r) => {
          const p = (r.params ?? {}) as Row;
          const st = p.studio as Row | null | undefined;
          const page = st && typeof st === "object" ? text(st.page) : null;
          const session = st && typeof st === "object" ? text(st.session) : null;
          return (
            text(p.source) === "studio" && "studio" in p && r.parent_run_id == null && r.user_id === p_account &&
            (open.cleared === null || micros(String(r.created_at)) > open.cleared * 1000) &&
            (page === null || page === "helper") && (session === open.id || (open.earlier && session === null))
          );
        })
        .sort((a, b) => -byAt(a, b))
        .slice(0, 40)
    : [];
  const ids = new Set(strip.map((r) => String(r.id)));
  return {
    sessions: sess.map((s) => ({ id: s.id, name: s.name, values: s.values, created_at: s.created_at })),
    open,
    strip: strip.map((r) => ({ id: r.id, created_at: r.created_at, params: r.params, inputs: r.inputs ?? null, started_by: r.started_by ?? null })),
    runs: strip.map((r) => ({ id: r.id, status: r.status, error: r.error })),
    gens: (t.generations ?? [])
      .filter((g) => (ids.has(String(g.run_id)) || ids.has(String(g.id))) && g.user_id === p_account)
      .map((g) => {
        const wf = (g.params as Row | null)?.workflow as Row | undefined;
        return { id: g.id, status: g.status, image_urls: g.image_urls, error: g.error, run_id: g.run_id, final: wf && typeof wf === "object" && "final" in wf ? wf.final : null };
      }),
  };
}

type FnMode = "ok" | "PGRST202" | "42883" | "error" | "shape" | "hang" | "late-error";
const clientOf = (t: Tables, mode: FnMode, log: { method: string; path: string; query: string }[] = []): SupabaseClient => {
  const rpc: Record<string, RpcHandler> = {};
  if (mode !== "PGRST202") {
    rpc.studio_open = async (body) => {
      if (mode === "42883") return { status: 404, json: { code: "42883", message: "function public.studio_open(uuid, text, uuid) does not exist", details: null, hint: null } };
      if (mode === "error") return { status: 500, json: { code: "XX000", message: "boom", details: null, hint: null } };
      if (mode === "shape") return { json: [] };
      if (mode === "hang") return new Promise(() => {});
      if (mode === "late-error") {
        await new Promise((r) => setTimeout(r, 60));
        return { status: 500, json: { code: "XX000", message: "late boom", details: null, hint: null } };
      }
      return { json: studioOpenSql(t, body) };
    };
  }
  return createClient("https://studioopenonegolden0.supabase.co", "golden-service", { global: { fetch: fakeFetch(t, rpc, log) }, auth: { persistSession: false, autoRefreshToken: false } });
};

async function today(account: string, scope: "all" | "image" | "video", kept: string | null, t = base()) {
  O.resetOpenFn();
  const log: { method: string; path: string; query: string }[] = [];
  const r = await O.readStudioOpen(clientOf(t, "PGRST202", log), account, scope, kept);
  return { r, log };
}
async function oneWay(account: string, scope: "all" | "image" | "video", kept: string | null, t = base(), mode: FnMode = "ok") {
  O.resetOpenFn();
  const log: { method: string; path: string; query: string }[] = [];
  const timings: Record<string, number> = {};
  const r = await O.readStudioOpen(clientOf(t, mode, log), account, scope, kept, timings);
  return { r, log, timings };
}

// ── parity: every scope × kept id ───────────────────────────────────────────────────────────────────────────────────
// `views` is a record by try id: its keys' order follows the runs read's row order, which neither read fixes (no order
// asked; the function's runs come in strip order) — compared by key, every other part as it is
const norm = (r: unknown) => {
  const o = r as { views?: Record<string, unknown> };
  return o && o.views ? { ...o, views: Object.fromEntries(Object.keys(o.views).sort().map((k) => [k, o.views![k]])) } : r;
};
const kepts: [string, string | null][] = [["none", null], ["SE_I", SE_I], ["SE_V", SE_V], ["S2", S2], ["S3", S3], ["S4", S4], ["unknown", u(0xdead)], ["theirs", SO]];
const fast: string[] = [];
const slow: string[] = [];
for (const scope of ["all", "image", "video"] as const) {
  for (const [name, kept] of kepts) {
    const a = await today(ACC, scope, kept);
    const b = await oneWay(ACC, scope, kept);
    check(`parity ${scope} / kept ${name}`, norm(b.r), norm(a.r));
    const fns = b.log.filter((l) => l.path === "rpc/studio_open").length;
    (b.log.length === 1 ? fast : slow).push(`${scope}/${name}`);
    check(`requests ${scope} / kept ${name}: one call (+ the strip and the states only when the rows are another session's)`, [fns, b.log.length === 1 || b.log.slice(1).every((l) => l.path !== "workflow_presets")], [1, true]);
  }
}
check("the fast path is every case but the folded first session (all/SE_I: merged ids; all/SE_V: a folded id is not listed, so the open one is another)", slow, ["all/SE_I", "all/SE_V"]);
{
  const b = (await oneWay(ACC, "all", SE_I)).log.map((l) => l.path);
  check("…the folded case: the one call, then the strip read, then the states' two reads", [b[0], b[1], b.slice(2).sort()], ["rpc/studio_open", "workflow_runs", ["generations", "workflow_runs"]]);
}

// the answers themselves, so a parity of two wrong answers turns red too
{
  const { r } = await oneWay(ACC, "image", S4);
  check("S4: a page of 40 rows (full) → 39 tries (the slide made again is part of its run's try); newest first: the swap's, the tool's; the Edit page / another source / a child run / another account's left out", [r.strip?.tries.length, r.strip?.tries[0]?.id === swap, r.strip?.tries[1]?.id === tool, r.strip?.full], [39, true, true, true]);
  check("S4: the states of the model tries only (not the tool's, not the swap's)", [r.viewIds?.includes(s4[44]), r.viewIds?.some((id) => id === tool || id === swap)], [true, false]);
  check("S4: a step stands in only until the result; two results → the last read; a failed row; another account's row not read; an own row", [r.views?.[s4[44]]?.url, r.views?.[s4[43]]?.url, r.views?.[s4[42]]?.status, r.views?.[s4[41]]?.url ?? null, r.views?.[s4[40]]?.url], [`${ST}/r44.png`, `${ST}/r43b.png`, "failed", null, `${ST}/own-collision.png`]);
  check("S4: a cleared value that is not a number is not a clear", r.strip?.tries.some((t) => t.id === s4[44]), true);
  const { r: e } = await oneWay(ACC, "image", SE_I);
  check("the earlier session (image): the tries from before sessions, the JSON-null stamp's run too, the tool's", [pre1, pre2, pre3].map((id) => e.strip?.tries.some((t) => t.id === id)), [true, true, true]);
  const { r: c } = await oneWay(ACC, "image", S2);
  check("S2 (cleared, one taken out): only what was made after the clear; the taken-out try is on the strip but has no state read", [c.strip?.tries.map((t) => t.id).sort(), c.viewIds?.includes(u(0x2002)), c.viewIds?.includes(s2after)], [[s2after, u(0x2002)].sort(), false, true]);
  const { r: v } = await oneWay(ACC, "video", null);
  check("video, no kept id: the newest video session (S3), its try working", [v.strip?.tries.map((t) => t.id), v.views?.[s3a]?.status], [[s3a], "working"]);
  const { r: th } = await oneWay(ACC, "image", SO);
  check("another account's session id as kept: not ours, so the newest of ours (S4)", th.stripKey?.includes(S4), true);
}

// no session yet: the function answers none, and the first visit makes one as before (a write the function never does)
{
  const t1 = base(), t2 = base();
  const a = await today(NEW, "image", null, t1);
  const b = await oneWay(NEW, "image", null, t2);
  const shape = (r: { sessions: { name: string; earlier: boolean; studio: string }[]; strip?: unknown }) => [r.sessions.map((s) => [s.name, s.earlier, s.studio]), r.strip === undefined];
  check("no session yet: both ways make the first one (\"Session 1\", earlier) and give its empty strip", [shape(b.r as never), b.log[0]?.path, b.log.filter((l) => l.method === "POST" && l.path === "workflow_presets").length], [shape(a.r as never), "rpc/studio_open", 1]);
}

// ── the fallback ────────────────────────────────────────────────────────────────────────────────────────────────────
for (const mode of ["PGRST202", "42883", "error", "shape"] as const) {
  O.resetOpenFn();
  logs.length = 0;
  const t = base();
  const log: { method: string; path: string; query: string }[] = [];
  const c = clientOf(t, mode, log);
  const r1 = await O.readStudioOpen(c, ACC, "image", S4);
  const n1 = log.filter((l) => l.path === "rpc/studio_open").length;
  const r2 = await O.readStudioOpen(c, ACC, "image", S4);
  const n2 = log.filter((l) => l.path === "rpc/studio_open").length - n1;
  const missing = mode === "PGRST202" || mode === "42883";
  const logged = logs.filter((l) => l.includes("studio_open")).length;
  const want = (await today(ACC, "image", S4)).r;
  check(`${mode}: the reads' answer twice; the function asked ${missing ? "once (then held back a minute)" : "each time"}; logged once`, [JSON.stringify(r1) === JSON.stringify(want), JSON.stringify(r2) === JSON.stringify(want), n1, n2, logged], [true, true, 1, missing ? 0 : 1, 1]);
}
{
  O.resetOpenFn();
  logs.length = 0;
  const t = base();
  const log: { method: string; path: string; query: string }[] = [];
  const t0 = Date.now();
  const r = await O.readOpenOne(clientOf(t, "hang", log), ACC, "image", S4, 40);
  const ms = Date.now() - t0;
  const again = await O.readOpenOne(clientOf(t, "hang", log), ACC, "image", S4, 40);
  check("no answer in time → null at its own deadline, logged once, then held back a minute (no request, no wait)", [r, ms >= 35 && ms < 1000, again, log.length, logs.filter((l) => l.includes("studio_open")).length], [null, true, null, 1, 1]);
  const later = await O.readOpenOne(clientOf(t, "ok", log), ACC, "image", S4, 40, () => Date.now() + O.OPEN_FN_RETRY_MS + 1000);
  check("…asked again after the minute; the deadline is 1.5 s by default", [Array.isArray(later?.strip), O.OPEN_FN_MS, O.OPEN_FN_RETRY_MS], [true, 1500, 60_000]);
  // a call that fails after the deadline: no unhandled rejection
  let unhandled = 0;
  const onU = () => void unhandled++;
  process.on("unhandledRejection", onU);
  O.resetOpenFn();
  logs.length = 0;
  const late = await O.readOpenOne(clientOf(t, "late-error", []), ACC, "image", S4, 20);
  await new Promise((res) => setTimeout(res, 120));
  process.off("unhandledRejection", onU);
  check("a call that fails after the deadline: null, no unhandled rejection, only the timeout logged; the call's rejection caught where it is made", [late, unhandled, logs.filter((l) => l.includes("studio_open")).length, /void call\.catch\(\(\) => \{\}\);/.test(readFileSync("src/lib/studio/openRead.ts", "utf8"))], [null, 0, 1, true]);
  O.resetOpenFn();
}
{
  // Server-Timing: `one` when the function is asked; the reads' parts when they run
  const t: Record<string, number> = {};
  O.resetOpenFn();
  await O.readStudioOpen(clientOf(base(), "ok"), ACC, "image", S4, t);
  const t2: Record<string, number> = {};
  await O.readStudioOpen(clientOf(base(), "ok"), ACC, "all", SE_I, t2);
  O.resetOpenFn();
  const t3: Record<string, number> = {};
  const c3 = clientOf(base(), "PGRST202");
  await O.readStudioOpen(c3, ACC, "image", S4, {});
  await O.readStudioOpen(c3, ACC, "image", S4, t3);
  check("timings: the fast path = one; the folded case = one + strip + states; held back = the three reads, no one", [Object.keys(t).sort(), Object.keys(t2).sort(), Object.keys(t3).sort(), O.serverTimingOf({ gate: 1, one: 12.34 })], [["one"], ["one", "states", "strip"], ["sessions", "states", "strip"], "gate;dur=1, one;dur=12.3"]);
}
check("sameOpen: the same session, earlier and cleared, nothing folded in", [
  O.sameOpen({ id: S4, earlier: false, cleared: null }, { id: S4, earlier: false, cleared: undefined }),
  O.sameOpen({ id: S4, earlier: false, cleared: 5 }, { id: S4, earlier: false, cleared: 5, out: ["x"] }),
  O.sameOpen({ id: S4, earlier: false, cleared: null }, { id: S4, earlier: true, cleared: undefined }),
  O.sameOpen({ id: S4, earlier: false, cleared: 5 }, { id: S4, earlier: false, cleared: 6 }),
  O.sameOpen({ id: SE_I, earlier: true, cleared: null }, { id: SE_I, earlier: true, cleared: undefined, mergedIds: [SE_V] }),
  O.sameOpen(null, { id: S4, earlier: false, cleared: undefined }),
], [true, true, false, false, false, false]);
check("the answer's shape is checked", [O.isStudioOpenRows(studioOpenSql(base(), { p_account: ACC, p_scope: "all", p_kept: null })), O.isStudioOpenRows({ sessions: [], open: null, strip: [], runs: [] }), O.isStudioOpenRows([]), O.isStudioOpenRows({ sessions: [], open: { id: 1 }, strip: [], runs: [], gens: [] })], [true, false, false, false]);

// ── the SQL file: the shape the audit asked for, and the clauses the JS copy above follows ──────────────────────────
{
  const sql = readFileSync("supabase/2026-12-12-op9-studio-open.sql", "utf8");
  const code = sql.replace(/--.*$/gm, "").replace(/\s+/g, " ").toLowerCase();
  check("the SQL: header, create or replace, stable, security invoker, search_path = public, pg_temp, json", [
    sql.startsWith("-- FOR DANIEL TO REVIEW AND RUN"),
    code.includes("create or replace function public.studio_open(p_account uuid, p_scope text, p_kept uuid) returns json language sql stable security invoker set search_path = public, pg_temp as $$"),
  ], [true, true]);
  check("the SQL: EXECUTE revoked from public, anon and authenticated, granted to the service role only", [
    code.includes("revoke all on function public.studio_open(uuid, text, uuid) from public, anon, authenticated;"),
    code.includes("grant execute on function public.studio_open(uuid, text, uuid) to service_role;"),
    (code.match(/\bgrant\b/g) ?? []).length,
  ], [true, true, 1]);
  check("the SQL: read only", /\b(insert|update|delete|truncate|alter|drop|security definer)\b/.test(code), false);
  const clauses = [
    "where user_id = p_account and workflow_slug = 'studio:session' and (p_scope = 'all' or values->>'studio' = p_scope) order by created_at asc limit case when p_scope = 'all' then 120 else 60 end",
    "row_number() over (order by s.created_at asc, s.id) as n",
    "select coalesce((select id from sess where id = p_kept), (select id from sess order by n desc limit 1)) as id",
    "coalesce(s.values->'earlier' = 'true'::jsonb, false) as earlier",
    "case when jsonb_typeof(s.values->'cleared') = 'number' then (s.values->>'cleared')::numeric end as cleared",
    "where r.params->>'source' = 'studio' and r.params->'studio' is not null and r.parent_run_id is null and r.user_id = p_account and (o.cleared is null or r.created_at > to_timestamp(o.cleared / 1000.0)) and (r.params->'studio'->>'page' is null or r.params->'studio'->>'page' = 'helper') and (r.params->'studio'->>'session' = o.id::text or (o.earlier and r.params->'studio'->>'session' is null)) order by r.created_at desc limit 40",
    "'final', g.params->'workflow'->'final'",
    "where (g.run_id = any((select t from ids)::text[]) or g.id = any((select u from ids)::uuid[])) and g.user_id = p_account",
  ];
  check("the SQL holds every clause the JS copy follows", clauses.filter((c) => !code.includes(c)), []);
}

console.log(`studio-open-one golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

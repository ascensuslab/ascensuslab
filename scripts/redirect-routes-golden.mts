// OP9 (v) golden (2026-12-13, docs/changes/2026-12-13-op9-real-redirects.md): the addresses that only send the person on
// (`/`, `/?reuse=`, `/runs/<id>`, `/o/<labId>`'s open mode) answer a real 307 from a route handler. Pinned here:
//   (a) the parity matrix: for every input today's pages handled, the new answer ends where today's chain ends. "Today"
//       is the pages' own code as it was at c3f8a56, copied below (their redirect() → the path); the readers they share
//       with the new routes were moved, not changed (resolveRunPathWith, openTargetOf, playgroundRunTargetOf).
//       A fake PostgREST answers both ways from the same rows, as RLS shows them to the person (their account's rows only)
//   (b) the gate (apiRoute.requireActiveUser through setSessionDeps): no session → /login, locked → /login?error=
//       deactivated, any other refusal → /history; a target only when the gate lets the person on
//   (c) reads only: every request both ways is a GET, and the new files hold no write
//   (d) the middleware's rewrite rule (openGoRewriteOf) against openModeOf; ?missing=1 is never rewritten (no loop)
//   (e) the wiring: the route files, the page's not-found flag, the middleware's branch
// The real middleware's rewrite is pinned in scripts/mw-hops-golden.mts.

import { readFileSync } from "node:fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { fakeFetch, type Row, type Tables } from "./lib/fakePostgrest.mjs";
import * as AR from "../src/lib/apiRoute";
import { gatedTarget, redirect307, redirectGate } from "../src/lib/redirectGate";
import { OPEN_MISSING, openGoRewriteOf, openMissingPathOf } from "../src/lib/redirectRoutes";
import { reuseIdOf, reuseTargetOf, runTargetOf } from "../src/lib/redirectTargets";
import { openTargetOf } from "../src/lib/ctExport/openTarget";
import { playgroundRunTargetOf } from "../src/lib/models/playgroundRunTarget";
import { resolveRunPathWith } from "../src/components/history/run/resolveRun";
import { openModeOf } from "../src/lib/ctExport/open";
import { labIdOf } from "../src/lib/ctExport/model";
import { ROW_COLUMNS, type GenRow } from "../src/lib/jobs";
import { isModelRunRow } from "../src/lib/models/types";
import { runHref } from "../src/components/models/modelsView";
import { HOME_HREF } from "../src/components/shell/dest";
import { isRunId } from "../src/components/playground/modelPageView";
import { getCatalogEntry, listCatalog } from "../src/lib/models/catalog";
import { llmHref, modelHref } from "../src/components/playground/catalogView";
import { getLlmModel } from "../src/lib/workflows/llmCatalog";
import { CAROUSEL_STYLES } from "../src/lib/carousel/types";

let pass = 0;
let fail = 0;
const check = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) pass++;
  else {
    fail++;
    console.log(`FAIL ${name}\n  got  ${JSON.stringify(got)}\n  want ${JSON.stringify(want)}`);
  }
};

// ── the rows ────────────────────────────────────────────────────────────────────────────────────────────────────────
const A = "aaaaaaaa-0000-4000-8000-00000000000a"; // the person (an owner: their own account)
const B = "bbbbbbbb-0000-4000-8000-00000000000b"; // another account
const id = (n: number) => `${String(n).padStart(8, "0")}-1111-4000-8000-${String(n).padStart(12, "0")}`;
const S = "https://storage.ascensuslab.com/u";
const CAT = listCatalog()[0]!.id;
const runParams = (model: string) => ({ run: { model, inputs: { prompt: "p" }, kind: "image", endpoint: "generateImage", estimate: { usd: 0.01 } } });
const slide = (idx: number, car = "CAR1") => ({ carousel: { id: car, idx, style: CAROUSEL_STYLES[0] } });

const RS = "abcd1234-0000-4000-8000-000000000001"; // a single run (its outputs a picture set)
const RS2 = "abcd5678-0000-4000-8000-000000000002"; // an older run with the same first four hex
const P = id(10); // a batch parent (clips)
const RC = id(11); // its fifth item
const RI = id(12); // a run with items
const RF = id(13); // another account's run
const GM = id(20), GMX = id(21), GRP = id(22), GW = id(23), GWB = id(24), GWI = id(25), GB = id(26), GBAR = id(27);
const GC1 = id(28), GC2 = id(29), GARCH = id(30), GF = id(31), GFW = id(32), GC3 = id(33), GD1 = id(34), GD2 = id(35), GD3 = id(36);
const gen = (g: string, user: string, mode: string, params: Record<string, unknown>, urls: string[], at: string, extra: Row = {}): Row => ({
  id: g, user_id: user, provider_job_id: null, status: "completed", prompt: "p", mode, model: mode === "model" ? CAT : mode, params, image_urls: urls,
  error: null, created_at: at, completed_at: at, character_id: null, endpoint: null, batch_id: null, archived_at: null, ...extra,
});
const ALL: Tables = {
  generations: [
    gen(GM, A, "model", runParams(CAT), [`${S}/gm.png`], "2026-12-10T10:00:00Z"),
    gen(GMX, A, "model", runParams("no/such-model"), [`${S}/gmx.png`], "2026-12-10T10:00:01Z"),
    gen(GRP, A, "image", runParams(CAT), [`${S}/grp.png`], "2026-12-10T10:00:02Z"),
    gen(GW, A, "workflow", { workflow: { runId: RS, stepId: "s1", key: "k" } }, [`${S}/rs2.png`], "2026-12-10T10:00:03Z"),
    gen(GWB, A, "workflow", { workflow: { runId: RC, stepId: "s1", key: "k" } }, [`${S}/rc.mp4`], "2026-12-10T10:00:04Z"),
    gen(GWI, A, "workflow", { workflow: { runId: RI, stepId: "s1", key: "k" } }, [`${S}/ri.png`], "2026-12-10T10:00:05Z"),
    gen(GB, A, "photo-editor", {}, [`${S}/gb.png`], "2026-12-10T10:00:06Z", { batch_id: "BATCH1" }),
    gen(GBAR, A, "photo-editor", {}, [`${S}/bar.png`], "2026-12-10T10:00:07Z"),
    gen(GC1, A, "carousel", slide(1), [`${S}/c1.png`], "2026-12-10T10:00:08Z"),
    gen(GC2, A, "carousel", slide(2), [`${S}/c2.png`], "2026-12-10T10:00:09Z"),
    gen(GARCH, A, "model", runParams(CAT), [`${S}/arch.png`], "2026-12-10T10:00:10Z", { archived_at: "2026-12-11T00:00:00Z" }),
    // a third slide of the same carousel, archived (in the Trash) and the newest: never one of the slides read
    gen(GC3, A, "carousel", slide(3), [`${S}/c3.png`], "2026-12-10T10:00:20Z", { archived_at: "2026-12-11T00:00:00Z" }),
    // another carousel whose FIRST slide is in the Trash: History's entry is then the second slide's
    gen(GD1, A, "carousel", slide(1, "CAR2"), [`${S}/d1.png`], "2026-12-10T10:00:21Z", { archived_at: "2026-12-11T00:00:00Z" }),
    gen(GD2, A, "carousel", slide(2, "CAR2"), [`${S}/d2.png`], "2026-12-10T10:00:22Z"),
    gen(GD3, A, "carousel", slide(3, "CAR2"), [`${S}/d3.png`], "2026-12-10T10:00:23Z"),
    gen(GF, B, "model", runParams(CAT), [`${S}/gf.png`], "2026-12-10T10:00:11Z"),
    gen(GFW, B, "workflow", { workflow: { runId: RF, stepId: "s1", key: "k" } }, [`${S}/rf.png`], "2026-12-10T10:00:12Z"),
  ],
  workflow_runs: [
    { id: RS, user_id: A, parent_run_id: null, item_index: null, status: "done", workflow_id: null, workflow_slug: "carousel", definition: { steps: [], outputs: [] }, inputs: {}, items: null, concurrency: 1, outputs: { images: [`${S}/rs1.png`, `${S}/rs2.png`] }, error: null, cost: null, params: {}, stop_after: null, created_at: "2026-12-10T09:00:00Z", started_at: null, finished_at: null },
    { id: RS2, user_id: A, parent_run_id: null, item_index: null, status: "done", workflow_id: null, workflow_slug: "carousel", definition: { steps: [], outputs: [] }, inputs: {}, items: null, concurrency: 1, outputs: null, error: null, cost: null, params: {}, stop_after: null, created_at: "2026-12-09T09:00:00Z", started_at: null, finished_at: null },
    { id: P, user_id: A, parent_run_id: null, item_index: null, status: "done", workflow_id: null, workflow_slug: "x", definition: { inputs: [{ type: "video" }], steps: [], outputs: [] }, inputs: {}, items: [{}, {}, {}, {}, {}], concurrency: 1, outputs: null, error: null, cost: null, params: {}, stop_after: null, created_at: "2026-12-10T08:00:00Z", started_at: null, finished_at: null },
    { id: RC, user_id: A, parent_run_id: P, item_index: 4, status: "done", workflow_id: null, workflow_slug: "x", definition: { steps: [], outputs: [] }, inputs: {}, items: null, concurrency: 1, outputs: null, error: null, cost: null, params: {}, stop_after: null, created_at: "2026-12-10T08:00:01Z", started_at: null, finished_at: null },
    { id: RI, user_id: A, parent_run_id: null, item_index: null, status: "done", workflow_id: null, workflow_slug: "x", definition: { steps: [], outputs: [] }, inputs: {}, items: [{}, {}], concurrency: 1, outputs: null, error: null, cost: null, params: {}, stop_after: null, created_at: "2026-12-10T07:00:00Z", started_at: null, finished_at: null },
    { id: RF, user_id: B, parent_run_id: null, item_index: null, status: "done", workflow_id: null, workflow_slug: "x", definition: { steps: [], outputs: [] }, inputs: {}, items: null, concurrency: 1, outputs: null, error: null, cost: null, params: {}, stop_after: null, created_at: "2026-12-10T06:00:00Z", started_at: null, finished_at: null },
  ],
  workflow_steps: [],
};
/** the rows as RLS shows them to the person (select-own: the acting account's rows) */
const asSeenBy = (who: string): Tables => Object.fromEntries(Object.entries(ALL).map(([t, rows]) => [t, rows.filter((r) => r.user_id === undefined || r.user_id === who)]));
const FOREIGN = [B, RF, GF, GFW];

const log: { method: string; path: string; query: string }[] = [];
const clientOf = (tables: Tables): SupabaseClient =>
  createClient("https://redirectroutesgolden0.supabase.co", "golden-anon", { global: { fetch: fakeFetch(tables, {}, log) }, auth: { persistSession: false, autoRefreshToken: false } });
const sbA = clientOf(asSeenBy(A));

// ── "today": the pages' own code at c3f8a56 (redirect(x) → return x; notFound() → NOT_FOUND; a throw → ERROR) ────────
const NOT_FOUND = "NOT_FOUND";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type SP = Record<string, string | string[] | undefined>;
/** src/app/(app)/page.tsx reuseTarget */
async function todayReuseTarget(sb: SupabaseClient, gid: string): Promise<string | null> {
  try {
    const { data } = await sb.from("generations").select(ROW_COLUMNS).eq("id", gid).maybeSingle();
    const row = data as GenRow | null;
    if (!row) return null;
    return isModelRunRow(row) ? runHref(gid) : null;
  } catch {
    return null;
  }
}
/** src/app/(app)/page.tsx Home */
async function todayRoot(sp: SP, sb: SupabaseClient): Promise<string> {
  const reuse = typeof sp.reuse === "string" ? sp.reuse.trim().toLowerCase() : "";
  if (reuse && UUID_RE.test(reuse)) return (await todayReuseTarget(sb, reuse)) ?? "/history";
  return HOME_HREF;
}
/** src/app/(app)/playground/page.tsx playgroundRunHref */
async function todayPlaygroundRunHref(supabase: SupabaseClient, run: string): Promise<string | null> {
  const { data } = await supabase.from("workflow_runs").select("params").eq("id", run).maybeSingle();
  const p = (data as { params?: { source?: unknown; model?: unknown; provider?: unknown } | null } | null)?.params;
  if (!p || p.source !== "playground" || typeof p.model !== "string" || !p.model) return null;
  const q = `?run=${encodeURIComponent(run)}`;
  if (p.provider === "openrouter") return getLlmModel(p.model) ? `${llmHref(p.model)}${q}` : null;
  const entry = getCatalogEntry(p.model);
  return entry ? `${modelHref(entry)}${q}` : null;
}
/** src/app/(app)/playground/page.tsx PlaygroundPage's move; null = the catalogue (the address stays) */
async function todayPlayground(sp: SP, sb: SupabaseClient): Promise<string | null> {
  const run = typeof sp.run === "string" ? sp.run.trim() : "";
  if (isRunId(run)) {
    let to: string | null = null;
    try {
      const { data } = await sb.from("generations").select("run_model:params->run->>model").eq("id", run).eq("mode", "model").maybeSingle();
      const mid = (data as { run_model?: unknown } | null)?.run_model;
      const entry = typeof mid === "string" ? getCatalogEntry(mid) : null;
      if (entry) to = `${modelHref(entry)}?run=${encodeURIComponent(run)}`;
      else if (!data) to = await todayPlaygroundRunHref(sb, run);
    } catch {
      to = null;
    }
    if (to) return to;
  }
  return null;
}
/** src/app/(app)/runs/[id]/page.tsx (resolveRunPath = resolveRunPathWith on the cookie client: wrapped, not changed) */
async function todayRuns(seg: string, sb: SupabaseClient): Promise<string> {
  try {
    return (await resolveRunPathWith(sb, decodeURIComponent(seg))) ?? "/history";
  } catch {
    return "ERROR";
  }
}
/** src/app/(app)/o/[labId]/page.tsx, the open mode (pathOf = openTargetOf: moved, not changed) */
async function todayOpen(labId: string, sb: SupabaseClient): Promise<string> {
  try {
    return (await openTargetOf(sb, labId)) ?? NOT_FOUND;
  } catch {
    return "ERROR";
  }
}
/** where a document ends after today's redirects: `/playground?run=` sends on again (or stays: the catalogue) */
async function todayEnd(url: string, sb: SupabaseClient): Promise<string> {
  const u = new URL(url, "https://www.ascensuslab.com");
  if (u.pathname === "/playground" && u.searchParams.has("run")) return (await todayPlayground(Object.fromEntries(u.searchParams), sb)) ?? url;
  return url;
}

// ── "new": the routes' own calls (the route files are pinned to them in (e)) ───────────────────────────────────────
const GO = { unchecked: "/history", none: "/history" };
async function newRoot(q: string, sb: SupabaseClient): Promise<string> {
  const reuse = reuseIdOf(new URLSearchParams(q));
  if (!reuse) return HOME_HREF;
  return gatedTarget(GO, async () => reuseTargetOf(sb, reuse));
}
const newRuns = (seg: string, sb: SupabaseClient) => gatedTarget(GO, async () => runTargetOf(sb, seg));
const newOpen = (labId: string, sb: SupabaseClient) => gatedTarget({ unchecked: "/history", none: openMissingPathOf(labId) }, async () => openTargetOf(sb, labId));
/** where a document ends after the new answers: `/o/…?missing=1` is the page's not-found; `/playground?run=` as the page */
async function newEnd(url: string, sb: SupabaseClient): Promise<string> {
  const u = new URL(url, "https://www.ascensuslab.com");
  if (/^\/o\/[^/]+$/.test(u.pathname) && u.searchParams.has(OPEN_MISSING) && openGoRewriteOf(u.pathname, u.searchParams) === null) return NOT_FOUND;
  if (u.pathname === "/playground" && u.searchParams.has("run")) {
    const run = (u.searchParams.get("run") ?? "").trim();
    return (isRunId(run) ? await playgroundRunTargetOf(sb, run) : null) ?? url;
  }
  return url;
}

// the gate: an active owner (the fake admin answers the profile and the owner-id read)
type Who = "active" | "none" | "locked" | "noProfile" | "unchecked";
function gateAs(who: Who) {
  const profiles = who === "noProfile" ? [] : [{ id: A, is_active: who !== "locked", username: "golden", account_id: A }];
  const tables: Tables = { profiles, account_members: [], account_file_owners: [] };
  const base = fakeFetch(tables, {}, log);
  const fetchFor: typeof fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (who === "unchecked" && u.pathname.endsWith("/profiles")) return new Response(JSON.stringify({ code: "XX000", message: "down" }), { status: 500, headers: { "content-type": "application/json" } });
    return base(input, init);
  }) as typeof fetch;
  const admin = createClient("https://redirectroutesgolden0.supabase.co", "golden-service", { global: { fetch: fetchFor }, auth: { persistSession: false, autoRefreshToken: false } });
  AR.setSessionDeps({ claims: async () => (who === "none" ? null : { sub: A, email: "golden@example.com" }), admin: () => admin });
}

const errs: unknown[] = [];
const realError = console.error;
console.error = (...a: unknown[]) => void errs.push(a);
try {
  // ── (a) the parity matrix (an active person) ──────────────────────────────────────────────────────────────────────
  gateAs("active");
  const rootCases: [string, SP][] = [
    ["", {}],
    [`reuse=${GM}`, { reuse: GM }],
    [`reuse=${GM.toUpperCase()}`, { reuse: GM.toUpperCase() }],
    [`reuse=%20${GM}%20`, { reuse: ` ${GM} ` }],
    [`reuse=${GMX}`, { reuse: GMX }],
    [`reuse=${GRP}`, { reuse: GRP }],
    [`reuse=${GW}`, { reuse: GW }],
    [`reuse=${GF}`, { reuse: GF }],
    [`reuse=${id(99)}`, { reuse: id(99) }],
    ["reuse=not-a-uuid", { reuse: "not-a-uuid" }],
    [`reuse=${GM}&reuse=${GM}`, { reuse: [GM, GM] }],
    [`other=1`, { other: "1" }],
  ];
  const rootGot: string[] = [], rootWant: string[] = [];
  for (const [q, sp] of rootCases) {
    rootWant.push(await todayEnd(await todayRoot(sp, sbA), sbA));
    rootGot.push(await newEnd(await newRoot(q, sbA), sbA));
  }
  check("(a) `/` and `/?reuse=`: the new answer ends where today's two pages end (12 inputs)", rootGot, rootWant);
  check("(a) the ends themselves: home, the model's page (any case, spaces), the catalogue for a gone model and a non-model run row, History for the rest", rootGot, [
    HOME_HREF, `${modelHref(getCatalogEntry(CAT)!)}?run=${GM}`, `${modelHref(getCatalogEntry(CAT)!)}?run=${GM}`, `${modelHref(getCatalogEntry(CAT)!)}?run=${GM}`,
    runHref(GMX), runHref(GRP), "/history", "/history", "/history", HOME_HREF, HOME_HREF, HOME_HREF,
  ]);
  check("(a) `/?reuse=` of a model run: ONE answer to the model's page (today: `/` → /playground?run= → the model's page)", [await newRoot(`reuse=${GM}`, sbA), await todayRoot({ reuse: GM }, sbA)], [`${modelHref(getCatalogEntry(CAT)!)}?run=${GM}`, runHref(GM)]);

  const runCases = [RS, RS.toUpperCase(), RC, RI, P, "abcd", "ABCD-12", RS2.slice(0, 13), RF, id(98), "zz-not-hex", "%61bcd", "abc"];
  const runGot: string[] = [], runWant: string[] = [];
  for (const seg of runCases) {
    runWant.push(await todayRuns(seg, sbA));
    runGot.push(await newRuns(seg, sbA));
  }
  check("(a) `/runs/<id>`: the same end as today's page (13 inputs: a run, any case, a batch item, a batch, short ids, another account's, unknown, malformed, percent-encoded)", runGot, runWant);
  check("(a) the ends themselves", runGot, [`/history/${RS}`, `/history/${RS}`, `/history/${P}/c-005`, `/history/${RI}`, `/history/${P}`, `/history/${RS}`, `/history/${RS}`, `/history/${RS2}`, "/history", "/history", "/history", `/history/${RS}`, "/history"]);
  check("(a) `/runs/<a segment that does not decode>`: today the page threw (an error page); now History — the one difference, on purpose", [await todayRuns("%E0%A4%A", sbA), await newRuns("%E0%A4%A", sbA)], ["ERROR", "/history"]);

  const L = (g: string, i = 0) => labIdOf(g, i);
  const openCases = [L(GW), L(GWB), L(GWI), L(GB), L(GBAR), L(GC1), L(GC2), L(GM), L(GW).replace(":", "%3A"), L(GW).replace(":", "%3a").toUpperCase(), L(GF), L(GFW), L(id(97)), "xyz", L(GARCH), L(GM, 5)];
  const openGot: string[] = [], openWant: string[] = [];
  for (const seg of openCases) {
    openWant.push(await todayOpen(seg, sbA));
    openGot.push(await newEnd(await newOpen(seg, sbA), sbA));
  }
  check("(a) `/o/<labId>` open mode: the same end as today's page (16 inputs: each kind of output, %3A any case, another account's, unknown, bad, archived, a file index past the row's)", openGot, openWant);
  check("(a) the ends themselves", openGot.map((p) => p.replace(/[0-9a-f-]{36}/gi, (m) => m.slice(0, 2))), [
    `/history/ab/p-002`, `/history/00/c-005`, `/history/00`, `/history?run=BATCH1`, `/history?run=00`, `/history?run=00&item=p-001`, `/history?run=00&item=p-002`, `/history?run=00`,
    `/history/ab/p-002`, `/history/ab/p-002`, NOT_FOUND, NOT_FOUND, NOT_FOUND, NOT_FOUND, NOT_FOUND, NOT_FOUND,
  ]);
  check("(a) a carousel's slides are read without the archived ones (in the Trash): a later slide stays where it is, a carousel whose first slide is in the Trash opens on History's entry (its second slide's id), an archived slide itself is not found", [await openTargetOf(sbA, L(GC1)), await openTargetOf(sbA, L(GC2)), await openTargetOf(sbA, L(GC3)), await openTargetOf(sbA, L(GD3)), await openTargetOf(sbA, L(GD1))], [`/history?run=${GC1}&item=p-001`, `/history?run=${GC1}&item=p-002`, null, `/history?run=${GD2}&item=p-002`, null]);
  check("(a) not one answer names another account's id", [...rootGot, ...runGot, ...openGot].filter((u) => FOREIGN.some((f) => u.toLowerCase().includes(f.toLowerCase()))), []);
  check("(a) an unknown labId goes back to the page with the flag (the segment kept, colon encoded)", [await newOpen(L(id(97)), sbA), openMissingPathOf("x%3A0"), openMissingPathOf("%E0%A4%A")], [`/o/${encodeURIComponent(L(id(97)))}?missing=1`, "/o/x%3A0?missing=1", "/o/%25E0%25A4%25A?missing=1"]);

  // ── (b) the gate ──────────────────────────────────────────────────────────────────────────────────────────────────
  const gateRows: unknown[] = [];
  for (const who of ["none", "locked", "noProfile", "unchecked", "active"] as Who[]) {
    gateAs(who);
    const got = [await newRoot(`reuse=${GM}`, sbA), await newRuns(RS, sbA), await newOpen(L(GW), sbA), await newRoot("", sbA)];
    gateRows.push([who, ...got.map((p) => p.replace(/[0-9a-f-]{36}/gi, (m) => m.slice(0, 2)))]);
  }
  const model = `${modelHref(getCatalogEntry(CAT)!)}?run=20`.replace(/\?run=.*/, "?run=00");
  check("(b) the gate: no session → /login, locked → /login?error=deactivated, no profile or not checkable → /history (nothing of the target); active → the target. `/` with no reuse reads nothing and names nothing: home", gateRows, [
    ["none", "/login", "/login", "/login", HOME_HREF],
    ["locked", "/login?error=deactivated", "/login?error=deactivated", "/login?error=deactivated", HOME_HREF],
    ["noProfile", "/history", "/history", "/history", HOME_HREF],
    ["unchecked", "/history", "/history", "/history", HOME_HREF],
    ["active", model, "/history/ab", "/history/ab/p-002", HOME_HREF],
  ]);
  gateAs("active");
  check("(b) redirectGate alone", [await redirectGate("/x")], [null]);
  gateAs("locked");
  check("(b) a target that is read beside the gate is dropped when the gate refuses", [await gatedTarget({ unchecked: "/u", none: "/n" }, async () => "/secret")], ["/login?error=deactivated"]);
  gateAs("active");
  check("(b) a target that throws → none", [await gatedTarget({ unchecked: "/u", none: "/n" }, async () => { throw new Error("x"); })], ["/n"]);

  // ── (c) reads only ────────────────────────────────────────────────────────────────────────────────────────────────
  check("(c) every request, both ways and the gate's: a GET (no write, no rpc)", [log.length > 100, log.filter((l) => l.method !== "GET" || l.path.startsWith("rpc/")).length], [true, 0]);
} finally {
  console.error = realError;
  AR.setSessionDeps(null);
}

// ── (d) the rewrite rule ────────────────────────────────────────────────────────────────────────────────────────────
{
  const qs = ["", "ne=1", "ne=0", "ne=", "ne=1&ne=0", "ne=0&ne=1", "x=1", "ne=true", "_rsc=abc", "ne=1&_rsc=abc"];
  const rule = qs.map((q) => openGoRewriteOf("/o/x:0", new URLSearchParams(q)) !== null);
  const mode = qs.map((q) => {
    const sp: SP = {};
    for (const [k, v] of new URLSearchParams(q)) sp[k] = sp[k] === undefined ? v : ([] as string[]).concat(sp[k] as string, v);
    return openModeOf(sp) === "open";
  });
  check("(d) the middleware rewrites exactly the queries the page reads as its open mode (openModeOf)", rule, mode);
  check("(d) the path: /o/<seg> only; ?missing never (no loop); the seg kept as it came", [
    openGoRewriteOf("/o/abc:0", new URLSearchParams()), openGoRewriteOf("/o/abc%3A0", new URLSearchParams("y=1")), openGoRewriteOf("/o/abc:0", new URLSearchParams("missing=1")),
    openGoRewriteOf("/o/abc:0", new URLSearchParams("missing=")), openGoRewriteOf("/o/abc:0/go", new URLSearchParams()), openGoRewriteOf("/o/", new URLSearchParams()), openGoRewriteOf("/o", new URLSearchParams()),
    openGoRewriteOf("/ox/abc", new URLSearchParams()), openGoRewriteOf("/history/o/abc", new URLSearchParams()),
  ], ["/o/abc:0/go", "/o/abc%3A0/go", null, null, null, null, null, null, null]);
  check("(d) the not-found answer is never rewritten again", openGoRewriteOf(new URL(openMissingPathOf("g:0"), "https://x").pathname, new URL(openMissingPathOf("g:0"), "https://x").searchParams), null);
}

// ── (e) the wiring ──────────────────────────────────────────────────────────────────────────────────────────────────
{
  const root = readFileSync("src/app/(app)/route.ts", "utf8");
  const runs = readFileSync("src/app/(app)/runs/[id]/route.ts", "utf8");
  const go = readFileSync("src/app/(app)/o/[labId]/go/route.ts", "utf8");
  const page = readFileSync("src/app/(app)/o/[labId]/page.tsx", "utf8");
  const mw = readFileSync("src/middleware.ts", "utf8");
  const files = ["src/lib/redirectGate.ts", "src/lib/redirectRoutes.ts", "src/lib/redirectTargets.ts", "src/lib/ctExport/openTarget.ts", "src/lib/models/playgroundRunTarget.ts"].map((f) => readFileSync(f, "utf8"));
  const exportsOf = (s: string) => [...s.matchAll(/^export (?:async )?(?:function|const) (\w+)/gm)].map((m) => m[1]);
  check("(e) the route files: GET only, each the call pinned above", [
    exportsOf(root), exportsOf(runs), exportsOf(go),
    root.includes("if (!reuse) return redirect307(request, HOME_HREF);") && root.includes('gatedTarget({ unchecked: "/history", none: "/history" }, async () => reuseTargetOf(await createClient(), reuse))'),
    runs.includes('gatedTarget({ unchecked: "/history", none: "/history" }, async () => runTargetOf(await createClient(), id))'),
    go.includes('gatedTarget({ unchecked: "/history", none: openMissingPathOf(labId) }, async () => openTargetOf(await createClient(), labId))'),
    [root, runs, go].every((s) => s.includes("return redirect307(request, to);")),
  ], [["GET"], ["GET"], ["GET"], true, true, true, true]);
  check("(e) the gate is requireActiveUser; a 307 with a relative Location (only a site path), never stored", [
    files[0].includes("({ refusal } = await requireActiveUser());"),
    [307, "/history/x?run=1", "private, no-store"].join() === [redirect307(new Request("https://www.ascensuslab.com/runs/x"), "/history/x?run=1")].map((r) => [r.status, r.headers.get("location"), r.headers.get("cache-control")].join()).join(),
    ["//evil.example/x", "https://evil.example/", "/\\evil.example", "history"].map((p) => redirect307(new Request("https://www.ascensuslab.com/"), p).headers.get("location")).every((l) => l === "/history"),
    files[0].includes("const [stop, to] = await Promise.all([redirectGate(paths.unchecked), target().catch(() => null)]);") && files[0].includes("return stop ?? to ?? paths.none;"),
  ], [true, true, true, true]);
  check("(e) no write in the new files and the routes", [...files, root, runs, go].map((s) => /\.(insert|update|upsert|delete|rpc)\(/.test(s)), [false, false, false, false, false, false, false, false]);
  check("(e) the /o page: ?ne=1 first, then the not-found flag before any read, then the old redirect as a fallback", [
    /openModeOf\(sp\) === "apply"[\s\S]*if \(sp\[OPEN_MISSING\] !== undefined\) notFound\(\);[\s\S]*const path = await openTargetOf\(await createClient\(\), labId\);/.test(page),
  ], [true]);
  const ha1 = mw.indexOf("const autoLink = autoLinkTarget({");
  const rw = mw.indexOf("const openGo = openGoRewriteOf(pathname, request.nextUrl.searchParams);");
  const st = mw.indexOf('if (mwTimedPath(pathname)) response.headers.set("Server-Timing"');
  const branch = mw.slice(rw, st);
  check("(e) the middleware: the rewrite after HA1 and before the timing header; the request and the refresh's cookies go with it; nothing else", [
    ha1 > 0 && rw > ha1 && st > rw,
    branch.includes("response = NextResponse.rewrite(url, { request });") && branch.includes("for (const c of next.cookies.getAll()) response.cookies.set(c);"),
    (mw.match(/NextResponse\.rewrite\(/g) ?? []).length,
    /supabase\.|\.from\(/.test(branch),
  ], [true, true, 1, false]);
}

console.log(`redirect-routes golden: ${pass}/${pass + fail}`);
if (fail) process.exit(1);

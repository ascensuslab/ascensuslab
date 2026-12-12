// OP9 (i) prod parity (2026-12-12), READ ONLY: for every account with Studio sessions, every scope and every kept id (none,
// each of its sessions, an unknown one), the Studio's open through public.studio_open against the open through today's
// reads — both by the real readStudioOpen (src/lib/studio/openRead.ts), end to end:
//   one way    studio_open's answer from prod (the BODY from the SQL file, inline), shaped here. When the function is
//              applied, its stored body (pg_proc.prosrc) must equal the file's, or the run fails. Inline always: the
//              read-only role the script runs as cannot EXECUTE it (EXECUTE is service_role's only, on purpose: 42501)
//   today      the reads (listSessions, selectTries, readTryViews) as supabase-js sends them, answered by
//              scripts/lib/fakePostgrest.mts from the account's own rows, loaded from prod as PostgREST renders them
//              (row_to_json; heap order, as an unordered read gives them)
//   npx tsx scripts/studio-open-parity.mts
// Env: SUPABASE_ACCESS_TOKEN + SUPABASE_PROJECT_REF (the Management API; every statement read_only). Prints counts and
// short ids only — never a prompt, a name or a URL. Exit 1 on any difference.

import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { fakeFetch, type Row, type Tables } from "./lib/fakePostgrest.mjs";

const REF = process.env.SUPABASE_PROJECT_REF ?? "";
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN ?? "";
if (!REF || !TOKEN) {
  console.log("needs SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF in the env");
  process.exit(2);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const lit = (id: string) => {
  if (!UUID.test(id)) throw new Error("not a uuid");
  return `'${id}'::uuid`;
};
async function sql<T = Record<string, unknown>>(query: string): Promise<T[]> {
  for (let i = 0; ; i++) {
    const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ query, read_only: true }),
    });
    if (r.status === 429 && i < 6) {
      await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
      continue;
    }
    if (!r.ok) throw new Error(`the query answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
    return (await r.json()) as T[];
  }
}
const jsonOf = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v);

console.error = () => {}; // the readers' own logs (the fallback's first answer); the counts below say what matters
process.env.CLOUDFLARE_R2_PUBLIC_URL ??= "https://storage.ascensuslab.com";
const O = await import("../src/lib/studio/openRead");

const file = readFileSync(new URL("../supabase/2026-12-12-op9-studio-open.sql", import.meta.url), "utf8");
const body = file.slice(file.indexOf("as $$") + 5, file.indexOf("$$;"));
const scopeLit = (s: string) => {
  if (!["all", "image", "video"].includes(s)) throw new Error("scope");
  return `'${s}'::text`;
};
const inlineOf = (a: string, s: string, k: string | null) =>
  body.replace(/\bp_account\b/g, lit(a)).replace(/\bp_scope\b/g, scopeLit(s)).replace(/\bp_kept\b/g, k ? lit(k) : "null::uuid");

const [{ present }] = await sql<{ present: boolean }>("select to_regprocedure('public.studio_open(uuid,text,uuid)') is not null as present");
if (present) {
  const [{ src }] = await sql<{ src: string }>("select prosrc as src from pg_proc where oid = to_regprocedure('public.studio_open(uuid,text,uuid)')");
  const same = src.replace(/\s+/g, " ").trim() === body.replace(/\s+/g, " ").trim();
  console.log(`applied: yes; its body ${same ? "=" : "DIFFERS FROM"} the file's (run inline: the read-only role cannot execute it)`);
  if (!same) process.exitCode = 1;
} else console.log("applied: no — running the file's body inline (read only)");

const accounts = (await sql<{ id: string }>("select distinct user_id::text as id from public.workflow_presets where workflow_slug = 'studio:session' order by 1")).map((r) => r.id).filter((id) => UUID.test(id));
console.log(`accounts with Studio sessions: ${accounts.length}`);

/** the account's rows as PostgREST renders them, in heap order, in pages */
async function load(table: string, cols: string, where: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let off = 0; ; off += 200) {
    const [r] = await sql<{ rows: unknown }>(`select coalesce(json_agg(t), '[]'::json) as rows from (select ${cols} from public.${table} where ${where} order by ctid limit 200 offset ${off}) t`);
    const rows = jsonOf(r.rows) as Row[];
    out.push(...rows);
    if (rows.length < 200) return out;
  }
}

const norm = (r: unknown) => {
  const o = r as { views?: Record<string, unknown> };
  return o && o.views ? { ...o, views: Object.fromEntries(Object.keys(o.views).sort().map((k) => [k, o.views![k]])) } : r;
};
const short = (id: string | null) => (id ? id.slice(0, 8) : "none");
const diffs: string[] = [];
const tally = { cases: 0, equal: 0, fast: 0, folded: 0, noSession: 0, withViews: 0, tries: 0 };

for (const acc of accounts) {
  const A = lit(acc);
  const presets = await load("workflow_presets", "id, user_id, workflow_slug, name, values, created_at", `user_id = ${A} and workflow_slug = 'studio:session'`);
  const runs = await load("workflow_runs", "id, user_id, created_at, status, error, parent_run_id, started_by, params, inputs", `user_id = ${A} and params->>'source' = 'studio'`);
  // the account's rows of its Studio runs (by run_id) or that are one of them (by id), in heap order — as the states'
  // unordered read returns them (a bitmap scan over the two indexes reads the heap in order)
  const studioIds = `select id from public.workflow_runs where user_id = ${A} and params->>'source' = 'studio'`;
  const gens = await load("generations", "id, user_id, status, image_urls, error, run_id, jsonb_build_object('workflow', params->'workflow') as params", `user_id = ${A} and (run_id in (select id::text from (${studioIds}) s) or id in (${studioIds}))`);
  console.log(`account ${short(acc)}: ${presets.length} sessions, ${runs.length} Studio runs, ${gens.length} of their rows`);
  const tables = (): Tables => ({ workflow_presets: presets.map((r) => ({ ...r })), workflow_runs: runs.map((r) => ({ ...r })), generations: gens.map((r) => ({ ...r })) });
  for (const scope of ["all", "image", "video"] as const) {
    for (const kept of [null, ...presets.map((p) => String(p.id)), "00000000-0000-4000-8000-00000000dead"]) {
      tally.cases++;
      O.resetOpenFn();
      const todayLog: { method: string; path: string; query: string }[] = [];
      const todayClient = createClient("https://parity.supabase.co", "parity", { global: { fetch: fakeFetch(tables(), {}, todayLog) }, auth: { persistSession: false, autoRefreshToken: false } });
      const a = await O.readStudioOpen(todayClient, acc, scope, kept);
      O.resetOpenFn();
      const oneLog: { method: string; path: string; query: string }[] = [];
      const rpc = {
        studio_open: async (b: Record<string, unknown>) => {
          const call = `(${inlineOf(String(b.p_account), String(b.p_scope), (b.p_kept as string | null) ?? null)})`;
          const [r] = await sql<{ fn: unknown }>(`select ${call} as fn`);
          return { json: jsonOf(r.fn) };
        },
      };
      const oneClient = createClient("https://parity.supabase.co", "parity", { global: { fetch: fakeFetch(tables(), rpc, oneLog) }, auth: { persistSession: false, autoRefreshToken: false } });
      const b = await O.readOpenOne(oneClient, acc, scope, kept, 20_000).then(async (rows) => {
        O.resetOpenFn();
        // the same answer readStudioOpen gives with these rows (its own deadline is too short for a Management API trip)
        if (!rows) return { r: null as unknown, path: "none" };
        const r = await O.readStudioOpen(createClient("https://parity.supabase.co", "parity", { global: { fetch: fakeFetch(tables(), { studio_open: async () => ({ json: rows }) }, oneLog) }, auth: { persistSession: false, autoRefreshToken: false } }), acc, scope, kept);
        const reads = oneLog.filter((l) => l.path !== "rpc/studio_open").length;
        return { r, path: rows.sessions.length === 0 ? "no session" : reads ? "folded" : "fast" };
      });
      if (b.path === "fast") tally.fast++;
      else if (b.path === "folded") tally.folded++;
      else if (b.path === "no session") tally.noSession++;
      const ra = a as { views?: Record<string, unknown>; strip?: { tries: unknown[] } };
      if (ra.views && Object.keys(ra.views).length) tally.withViews++;
      tally.tries += ra.strip?.tries.length ?? 0;
      if (JSON.stringify(norm(b.r)) === JSON.stringify(norm(a))) tally.equal++;
      else diffs.push(`${short(acc)} ${scope} kept ${short(kept)} (${b.path})`);
    }
  }
}

console.log(`cases: ${tally.cases} · equal: ${tally.equal}/${tally.cases} · one call: ${tally.fast} · folded first session (strip + states read): ${tally.folded} · no session yet: ${tally.noSession}`);
console.log(`coverage: ${tally.withViews} cases with states · ${tally.tries} strip tries compared`);
if (diffs.length) {
  console.log(`DIFFERENCES (${diffs.length}):\n  ${diffs.join("\n  ")}`);
  process.exitCode = 1;
} else console.log("parity: every case — the same");

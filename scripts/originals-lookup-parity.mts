// OL1 (2026-12-14): run BY HAND, READ ONLY — the new look-ups (lib/originalsServer.ts originalsOfFiles / realIdsOfStored,
// the real code) against what the old ones answer, on the production data. It is not part of the app and no golden runs it.
//   - every agency file any run ever named (its inputs + items): originalsOfFiles(file) vs OG1c's answer (the file's exact
//     URL on either storage host in an item's media, then every media[n] of that item on the file's path — one scan here);
//   - every stored id in any run's params.originals (segId form, not found as it is): realIdsOfStored vs the old LIKE +
//     segId answer (one scan here: the items whose segId is the stored id).
//   - OL2 (2026-12-14): every id the By original view sends (each distinct original id in any run's params.originals), in
//     its pages of 200: GET /api/originals' read (originalItems: the stored ids' candidates beside the read of the ids as
//     sent) vs OL1's (the ids as sent, then the not-found ones' candidates, then their items) — both over the REAL store
//     source (lib/trending/stored.ts storedSource, its copy asks switched off: nothing is written), the items answered
//     compared id by id and in order.
//   - `--time`: EXPLAIN ANALYZE of both forms for every agency file named by a run started today (UTC): OG1c's media
//     query and the read by id, one after the other (each old query is a full scan of trending_items — a few seconds).
// Reads through the Supabase Management API (SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF from the environment; nothing is
// printed of them). Every statement is a SELECT / WITH / EXPLAIN (checked before it is sent).
//     npx tsx scripts/originals-lookup-parity.mts [--time]          (exit 0 = no difference)
import type { SupabaseClient } from "@supabase/supabase-js";
import { originalItems, originalsOfFiles, realIdsOfStored } from "@/lib/originalsServer";
import { storedSource } from "@/lib/trending/stored";
import { candidateIdsOfPath, storagePathOf } from "@/lib/originals";

const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
const REF = process.env.SUPABASE_PROJECT_REF;
if (!TOKEN || !REF) throw new Error("SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF must be set");

async function sql<T = Record<string, unknown>>(query: string): Promise<T[]> {
  if (!/^\s*(select|with|explain)\b/i.test(query)) throw new Error("read-only statements only");
  let res: Response;
  for (let wait = 2000; ; wait *= 2) {
    res = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
      method: "POST",
      headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
    });
    if (res.status !== 429 || wait > 64_000) break; // the Management API's rate limit: wait and ask again
    await new Promise((r) => setTimeout(r, wait));
  }
  const body = (await res.json().catch(() => null)) as T[] | { message?: string } | null;
  if (!res.ok || !Array.isArray(body)) throw new Error(`query failed: HTTP ${res.status} ${(body as { message?: string } | null)?.message ?? ""}`.trim());
  return body;
}
const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** the service client's reads the look-ups make, as SQL (select … in / or … limit) */
function readOnlyClient(): SupabaseClient {
  return {
    from(table: string) {
      if (table !== "trending_items") throw new Error(`unexpected table ${table}`);
      let cols = "*";
      let ids: string[] | null = null;
      let or: string | null = null;
      let limit: number | null = null;
      const also: string[] = [];
      const b = {
        is(col: string, v: null) { if (v !== null || !/^[a-z_]+$/.test(col)) throw new Error("is null only"); also.push(`${col} is null`); return b; },
        gt(col: string, v: number) { if (!Number.isFinite(v) || !/^[a-z_]+$/.test(col)) throw new Error("gt on a number only"); also.push(`${col} > ${v}`); return b; },
        select(c: string) { cols = c; return b; },
        in(col: string, vals: string[]) { if (col !== "id") throw new Error("in on id only"); ids = vals; return b; },
        or(expr: string) { or = expr; return b; },
        limit(n: number) { limit = n; return b; },
        then(res: (v: unknown) => unknown, rej: (e: unknown) => unknown) {
          const where = ids
            ? `id = any(array[${ids.map(lit).join(",")}]::text[])`
            : [...(or ?? "").matchAll(/media\.cs\.(\[\{.*?\}\])/g)].map((m) => `media @> ${lit(m[1])}::jsonb`).join(" or ");
          return sql(`select ${cols} from trending_items where (${where})${also.map((a) => ` and ${a}`).join("")}${limit ? ` limit ${limit}` : ""}`)
            .then((data) => ({ data, error: null }), (e: unknown) => ({ data: null, error: { message: String(e) } }))
            .then(res, rej);
        },
      };
      return b;
    },
  } as unknown as SupabaseClient;
}

const FILES_SQL = `with rf as (
  select w.created_at, m[1] as url
  from workflow_runs w, regexp_matches(w.inputs::text || coalesce(w.items::text, ''), '(https://storage\\.[a-z0-9.-]+/trends/[^"\\s?#\\\\]+)', 'g') m
  where (w.inputs::text || coalesce(w.items::text, '')) like '%/trends/%'
)
select url, max(created_at) >= date_trunc('day', now()) as today from rf group by url order by url`;

const OLD_FILES_SQL = (paths: string[]) => `with f as (select unnest(array[${paths.map(lit).join(",")}]::text[]) as path),
el as (
  select t.id, (e.ord - 1)::int as n, e.m->>'url' as murl, regexp_replace(e.m->>'url', '^https?://[^/]+/', '') as mpath
  from trending_items t, jsonb_array_elements(case when jsonb_typeof(t.media) = 'array' then t.media else '[]'::jsonb end) with ordinality e(m, ord)
  where t.media::text like '%trends/%'
)
select distinct f.path, el2.id, el2.n
from f join el on el.murl in ('https://storage.ascensuslab.com/' || f.path, 'https://storage.realstagram.ai/' || f.path)
       join el el2 on el2.id = el.id and el2.mpath = f.path`;

const STORED_SQL = `with k as (
  select distinct split_part(o, '#', 1) as s
  from workflow_runs, jsonb_array_elements_text(case when jsonb_typeof(params->'originals') = 'array' then params->'originals' else '[]'::jsonb end) o
), st as (select s from k where s like '%\\_%' and s not like '%:%' and not exists (select 1 from trending_items t where t.id = k.s))
select st.s, t.id from st left join trending_items t on left(regexp_replace(t.id, '[^A-Za-z0-9_-]', '_', 'g'), 80) = st.s order by st.s`;

let diffs = 0;
// ── the agency files ──
const files = await sql<{ url: string; today: boolean }>(FILES_SQL);
const paths = [...new Set(files.map((f) => storagePathOf(f.url)))];
const old = new Map<string, Set<string>>(paths.map((p) => [p, new Set()]));
for (const r of await sql<{ path: string; id: string; n: number }>(OLD_FILES_SQL(paths))) old.get(r.path)?.add(`${r.id}#${r.n}`);
const client = readOnlyClient();
let hits = 0;
const unmapped = files.filter((f) => !candidateIdsOfPath(storagePathOf(f.url))).length;
// as the run route calls it: up to MAX_ORIGINALS (40) files a run, one after the other (the API's rate limit)
for (let i = 0; i < files.length; i += 40) {
  const part = files.slice(i, i + 40);
  const got = new Set(await originalsOfFiles(client, part.map((f) => f.url)));
  const want = new Set(part.flatMap((f) => [...(old.get(storagePathOf(f.url)) ?? [])]));
  hits += got.size;
  for (const k of new Set([...got, ...want])) {
    if (got.has(k) !== want.has(k)) {
      diffs++;
      console.log(`DIFF ${k}: ${got.has(k) ? "new only" : "old only"} (files ${i}-${i + part.length - 1})`);
    }
  }
}
const oldHits = [...old.values()].reduce((n, s) => n + s.size, 0);
console.log(`agency files: ${files.length} (${files.filter((f) => f.today).length} today) · hits new ${hits} / old ${oldHits} · unmapped ${unmapped} · found by neither ${paths.filter((p) => !old.get(p)?.size).length}`);

// ── the stored ids ──
const rows = await sql<{ s: string; id: string | null }>(STORED_SQL);
const truth = new Map<string, string | null>();
for (const r of rows) truth.set(r.s, truth.get(r.s) ?? r.id);
const stored = [...truth.keys()];
const real = await realIdsOfStored(client, stored);
stored.forEach((s, i) => {
  if (real[i] !== truth.get(s)) {
    diffs++;
    console.log(`DIFF stored ${s}: new ${real[i]} old ${truth.get(s)}`);
  }
});
console.log(`stored ids: ${stored.length} · found new ${real.filter(Boolean).length} / old (LIKE + segId) ${[...truth.values()].filter(Boolean).length}`);

// ── OL2: GET /api/originals' answer, every id the view sends ──
{
  const sent = (await sql<{ s: string }>(`select distinct split_part(o, '#', 1) as s
    from workflow_runs, jsonb_array_elements_text(case when jsonb_typeof(params->'originals') = 'array' then params->'originals' else '[]'::jsonb end) o
    order by 1`)).map((r) => r.s).filter((s) => /^(?=.*[A-Za-z0-9])[A-Za-z0-9._:-]{1,200}$/.test(s));
  const source = storedSource(client, { ask: () => {} }); // no copy asks: read only
  /** OL1's route, as it was */
  const before = async (ids: string[]) => {
    const got = await source.getMany(ids);
    const missing = ids.filter((id) => !got.has(id) && id.includes("_") && !id.includes("%"));
    if (missing.length) {
      const real = await realIdsOfStored(client, missing);
      const more = await source.getMany(real.filter((x): x is string => !!x));
      for (const [id, it] of more) got.set(id, it);
    }
    return [...got.values()];
  };
  let answered = 0;
  for (let i = 0; i < sent.length; i += 200) {
    const page = sent.slice(i, i + 200);
    const want = (await before(page)).map((it) => it.id);
    const got = (await originalItems(source, client, page)).map((it) => it.id);
    answered += got.length;
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      diffs++;
      const w = new Set(want);
      const g = new Set(got);
      console.log(`DIFF page ${i / 200}: new ${got.length} old ${want.length}; new only ${got.filter((x) => !w.has(x)).slice(0, 5)} · old only ${want.filter((x) => !g.has(x)).slice(0, 5)}${got.length === want.length && got.every((x) => w.has(x)) ? " · same ids, another order" : ""}`);
    }
  }
  console.log(`By original: ${sent.length} ids sent (${sent.filter((s) => !s.includes(":")).length} without a colon) in ${Math.ceil(sent.length / 200)} pages · items answered ${answered}`);
}

// ── --time: today's files, both forms ──
if (process.argv.includes("--time")) {
  const ms = async (q: string) => {
    const plan = await sql<Record<string, string>>(`explain (analyze, format json) ${q}`);
    const v = Object.values(plan[0])[0] as unknown;
    return Math.round(((Array.isArray(v) ? v : JSON.parse(String(v)))[0] as { "Execution Time": number })["Execution Time"]);
  };
  const today = files.filter((f) => f.today).map((f) => storagePathOf(f.url));
  const before: number[] = [];
  const after: number[] = [];
  for (const path of today) {
    before.push(await ms(`select id, media from trending_items where media @> ${lit(JSON.stringify([{ url: `https://storage.ascensuslab.com/${path}` }]))}::jsonb or media @> ${lit(JSON.stringify([{ url: `https://storage.realstagram.ai/${path}` }]))}::jsonb limit 5`));
    after.push(await ms(`select id, media from trending_items where id = any(array[${(candidateIdsOfPath(path) ?? []).map(lit).join(",")}]::text[])`));
  }
  const med = (v: number[]) => [...v].sort((a, b) => a - b)[v.length >> 1];
  console.log(`today's ${today.length} files, execution ms per file — before (media @>): median ${med(before)}, max ${Math.max(...before)}, sum ${before.reduce((a, b) => a + b, 0)} · after (by id): median ${med(after)}, max ${Math.max(...after)}, sum ${after.reduce((a, b) => a + b, 0)}`);
}

console.log(diffs ? `${diffs} difference(s)` : "no difference");
process.exit(diffs ? 1 : 0);

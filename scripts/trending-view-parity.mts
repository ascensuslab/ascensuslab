// Trending view parity on the LIVE store (OP6, 2026-12-07 — lib/trending/view.ts). Read-only. Prints counts and ids'
// lengths only — never names, handles or captions. Needs SUPABASE_ACCESS_TOKEN + SUPABASE_PROJECT_REF (the Management
// API's SQL endpoint, read-only queries) and the account id as the first argument:
//   npx tsx scripts/trending-view-parity.mts <account uuid>
// It reads the Trending tab's whole kind TWICE, the way each path reads it, with the store's own filters
// (stored.ts trendFilters with status=all: not a profile's item, not deleted, a file, visible):
//   TODAY  every row whole (raw + the write-through columns) → itemOut, ordered by order.ts over (agency_created_at,
//          raw->stats) as the list's pages come, then the page's own functions over the full items (reelRowsOf with
//          the profiles, filterRows, todoCount, countsOf, regionsOf, topTags, addedChoices)
//   VIEW   only the light paths (raw->'<key>' for stored.ts LIGHT_KEYS — what PostgREST's `r_<key>:raw-><key>` answers)
//          → lightItemRow → itemOut, order.ts over the light stats, then view.ts viewOf
// with the account's characters (not retired, newest first) and its done marks (newest 5,000), for every combination
// of kind × sort × Status × character × a filter set drawn from the live data. Exit 0 = no difference.
import { itemOut, lightItemRow, type StoredItemRow } from "@/lib/trending/stored";
import { orderIds, LIST_SORTS } from "@/lib/trending/order";
import { viewOf } from "@/lib/trending/view";
import { MAX_COPY_ATTEMPTS } from "@/lib/trending/store";
import { isRetired } from "@/lib/charactersServer";
import {
  addedChoices,
  countsOf,
  filterRows,
  ourCharactersOf,
  reelRowsOf,
  readTrUrl,
  regionsOf,
  todoCount,
  topTags,
  trSortOf,
  type MarkLite,
  type TrFilters,
  type TrStatus,
} from "@/components/trending/trendingModel";
import type { TrendingItem, TrendingProfile } from "@/lib/trending/types";

const account = process.argv[2] ?? "";
if (!/^[0-9a-f-]{36}$/.test(account)) throw new Error("usage: trending-view-parity.mts <account uuid>");
const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF;
if (!token || !ref) throw new Error("SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF are needed");

async function sql<T>(query: string): Promise<T[]> {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const body = (await res.json()) as unknown;
  if (!res.ok || !Array.isArray(body)) throw new Error(`query failed (HTTP ${res.status})`);
  return body as T[];
}

const LIGHT_KEYS = ["id", "type", "network", "country", "status", "author_handle", "original_url", "tags", "model", "models", "models_done", "added_by", "created_at", "updated_at", "source", "profile", "profile_models", "stats"];
// stored.ts trendFilters(status "all") + VISIBLE_FILTER, for one kind
const where = (type: string) =>
  `source <> 'profile' and deleted_at is null and media_count > 0 and (copy_status <> 'failed' or copy_attempts < ${MAX_COPY_ATTEMPTS} or files is not null) and type = '${type}'`;
const t0 = Date.now();
const NOW = Date.now();

type Full = StoredItemRow;
type Light = { id: string; agency_created_at: string; status: string; models_done: string[]; source: string; profile_handle: string | null; profile_models: string[] | null } & Record<string, unknown>;

async function today(type: "reel" | "carousel") {
  const rows = await sql<Full>(`select id, raw, null::jsonb as files, status, models_done, source, profile_handle, profile_models, agency_created_at from trending_items where ${where(type)}`);
  const by = new Map(rows.map((r) => [r.id, r]));
  const ids = orderIdsFor(rows.map((r) => ({ id: r.id, agency_created_at: r.agency_created_at, stats: (r.raw as Record<string, unknown>)?.stats })));
  return { rows, by, ids };
}
const orderIdsFor = (rows: { id: string; agency_created_at: string; stats: unknown }[]) => (sort: (typeof LIST_SORTS)[number]) => orderIds(rows, sort, { now: NOW });

const [reelT, carT, reelL, carL, charRows, marks, profRows] = await Promise.all([
  today("reel"),
  today("carousel"),
  sql<Light>(`select id, agency_created_at, status, models_done, source, profile_handle, profile_models, ${LIGHT_KEYS.map((k) => `raw->'${k}' as r_${k}`).join(", ")} from trending_items where ${where("reel")}`),
  sql<Light>(`select id, agency_created_at, status, models_done, source, profile_handle, profile_models, ${LIGHT_KEYS.map((k) => `raw->'${k}' as r_${k}`).join(", ")} from trending_items where ${where("carousel")}`),
  sql<{ id: string; name: string; settings: unknown; agency_names: unknown }>(`select id, name, settings, agency_names from characters where user_id = '${account}' order by created_at desc`),
  sql<MarkLite>(`select source_key, character_id, run_id, marked_at, handle, network from source_marks where user_id = '${account}' order by marked_at desc limit 5000`),
  sql<{ handle: string; network: string; models: string[] | null }>(`select handle, network, models from trending_profiles where removed_at is null order by position`),
]);
// the API answers marked_at as an ISO string with the database's own format; the page compares them as strings — the
// same strings on both sides, so either format holds
const chars = ourCharactersOf(charRows.filter((c) => !isRetired(c.settings)));
const profiles = profRows.map((p) => ({ handle: p.handle, name: "", avatar_url: null, network: p.network, country: "", reel_count: 0, post_count: 0, last_check_at: null, status: "ready", expected_count: null, ...(p.models ? { models: p.models } : {}) }) as TrendingProfile);
console.log(`read in ${Date.now() - t0} ms: reels ${reelT.rows.length} / light ${reelL.length}, carousels ${carT.rows.length} / light ${carL.length}, characters ${chars.length}, marks ${marks.length}`);

let pass = 0;
let fail = 0;
const kinds = { reel: { t: reelT, l: reelL }, carousel: { t: carT, l: carL } } as const;
function compare(f: TrFilters, name: string) {
  const sort = trSortOf(f);
  const { t, l } = kinds[f.type];
  // TODAY
  const items = t.ids(sort).map((id) => itemOut(t.by.get(id)!)).filter((i): i is TrendingItem => !!i);
  const rows = reelRowsOf(items, chars, profiles, marks);
  const c = f.character ? (chars.find((x) => x.id === f.character) ?? null) : null;
  const shown = filterRows(rows, f, c, true, NOW);
  const want = {
    ids: shown.map((r) => r.item.id),
    summary: { total: rows.length, shown: shown.length, todo: todoCount(rows, f, c, NOW), ...countsOf(rows, NOW), countries: regionsOf(rows.map((r) => r.item.country)), tags: topTags(rows), added: addedChoices(rows) },
  };
  // VIEW
  const lby = new Map(l.map((r) => [r.id, r]));
  const lids = orderIds(l.map((r) => ({ id: r.id, agency_created_at: r.agency_created_at, stats: r.r_stats })), sort, { now: NOW });
  const litems = lids.map((id) => itemOut(lightItemRow(lby.get(id)! as Parameters<typeof lightItemRow>[0]))).filter((i): i is TrendingItem => !!i);
  const got = viewOf({ items: litems, sorted: sort }, f, chars, marks, NOW);
  const same = JSON.stringify(got) === JSON.stringify(want);
  if (same) pass++;
  else {
    fail++;
    const firstDiff = got.ids.findIndex((id, i) => id !== want.ids[i]);
    console.log(`DIFF ${name}: tiles ${got.ids.length} vs ${want.ids.length}, first order difference at ${firstDiff}, summary ${JSON.stringify(got.summary) === JSON.stringify(want.summary) ? "same" : "differs"}`);
  }
  return want.ids.length;
}

// filter sets from the live data (the most common region, tag, network and member; a followed profile)
const sample = reelT.rows.map((r) => itemOut(r)).filter((i): i is TrendingItem => !!i);
const most = (xs: string[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).map(([x]) => x);
const country = most(sample.map((i) => i.country).filter(Boolean))[0] ?? "US";
const tags = most(sample.flatMap((i) => i.tags)).slice(0, 2);
const member = most(sample.map((i) => i.added_by.id).filter((x) => x && !x.startsWith("profile:")))[0] ?? null;
const SETS: { name: string; qs: string }[] = [
  { name: "none", qs: "" },
  { name: "region", qs: `country=${country}` },
  { name: "network tiktok", qs: "network=tiktok" },
  { name: "two tags", qs: tags.map((t) => `tag=${encodeURIComponent(t)}`).join("&") },
  { name: "added by a member", qs: member ? `added_by=${encodeURIComponent(member)}` : "" },
  { name: "added by followed profiles", qs: "added_by=profile" },
  { name: "window week", qs: "window=week" },
  { name: "window day", qs: "window=day" },
];
let combos = 0;
let tiles = 0;
for (const type of ["reels", "carousels"])
  for (const sort of LIST_SORTS)
    for (const status of ["todo", "done", "all"] as TrStatus[])
      for (const ch of ["all", ...chars.slice(0, 3).map((c) => c.id)])
        for (const set of SETS) {
          // the page's own URL → its filters (readTrUrl), as the route reads it
          const qs = [`type=${type}`, `sort=${sort}`, `status=${status}`, `character=${ch}`, set.qs].filter(Boolean).join("&");
          const f = readTrUrl(new URLSearchParams(qs)).tr;
          combos++;
          tiles += compare(f, `${type} ${sort} ${status} ${ch === "all" ? "all characters" : `character ${chars.findIndex((c) => c.id === ch) + 1}`} ${set.name}`) > 0 ? 1 : 0;
        }
console.log(`${combos} combinations (${tiles} with tiles): ${pass} same, ${fail} different · ${Date.now() - t0} ms`);
process.exit(fail ? 1 : 0);

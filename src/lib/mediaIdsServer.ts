// MI1 · each file's id, read from the row that stores it (the rule: lib/mediaIds.ts). SERVER ONLY (service role; every
// account table read is scoped to the acting account, Trending's tables are everyone's). One pass per ask, each table
// asked once for every file still unknown, in this order — a file is stored by one row only (checked 2026-12-14), the
// order only saves reads:
//   Trending      the item ids a key names (its segment's spellings, lib/mediaIds.ts segCandidates) by primary key
//   generations   the UUIDs in the file's path by primary key, then the rest by image_urls (one scan of the account's
//                 rows: ≈ 14 ms for 6.5 k rows on 2026-12-14)
//   references    character_assets.url / nobg_url
//   Library       wardrobe_items.url (unique per account)
//   steps         workflow_steps a file's name points at: a UUID in it (a run's, or the step's own — a grid's cut
//                 "grid-<step>-1-3.png"), or the 8-hex run token of a worker file (a btree range on run_id) — a scan of
//                 every step's outputs is never done (≈ 270 ms)
// A step file two steps name (one did on 2026-12-14) is the earlier step's. A file none of them stores gets its key (keyIdOf). A table that fails to answer is logged and skipped: its files get
// their keys rather than no id.

import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwnStorageUrl } from "@/lib/media";
import {
  fileUrlOf,
  generationMediaId,
  keyIdOf,
  mediaIndexOf,
  pathOf,
  runTokensIn,
  stepFilesOf,
  stepMediaId,
  tokenRange,
  trendingMediaId,
  trendingPlaceOf,
  uuidsIn,
  type TrendingPlace,
} from "@/lib/mediaIds";

type Rows<T> = PromiseLike<{ data: unknown; error: { message: string } | null }> & { _t?: T };
/** files per list filter: a filter's URLs ride in the request's query string (≈ 150 characters each), kept well under
 *  the gateway's limit */
const URLS_PER_READ = 20;
const chunks = <T,>(list: readonly T[]): T[][] => Array.from({ length: Math.ceil(list.length / URLS_PER_READ) }, (_, i) => list.slice(i * URLS_PER_READ, (i + 1) * URLS_PER_READ));
/** a read per chunk of `list`, all at once, their rows together */
const inChunks = async <T,>(list: readonly string[], read: (part: string[]) => Promise<T[]>): Promise<T[]> => (await Promise.all(chunks(list).map(read))).flat();
async function rowsOf<T>(what: string, read: Rows<T>): Promise<T[]> {
  const { data, error } = await read;
  if (error) {
    console.warn(`media ids: ${what} could not be read (${error.message})`);
    return [];
  }
  return (data ?? []) as T[];
}

/** the files' ids (see the header) — every file asked gets one */
export async function resolveMediaIds(admin: SupabaseClient, accountId: string, urls: readonly string[]): Promise<Record<string, string>> {
  const files = [...new Set(urls.map(fileUrlOf))];
  const out = new Map<string, string>();
  // the account's tables store files on our storage only (and a list filter takes no comma or brace unquoted)
  const left = () => files.filter((u) => !out.has(u) && isOwnStorageUrl(u) && !/[,{}"\\\s]/.test(u));
  const byPath = (list: readonly string[]) => new Map(list.map((u) => [pathOf(u), u]));

  // ── Trending ──
  const places = new Map<string, TrendingPlace>();
  for (const u of files) {
    const p = trendingPlaceOf(u);
    if (p) places.set(u, p);
  }
  for (const table of ["trending_items", "trending_highlights"] as const) {
    const mine = [...places].filter(([, p]) => p.table === table);
    const ids = [...new Set(mine.flatMap(([, p]) => p.ids))];
    if (!ids.length) continue;
    const cols = table === "trending_items" ? "id, media, media_count" : "id, media";
    const rows = await rowsOf<{ id: string; media: unknown; media_count?: number | null }>(table, admin.from(table).select(cols).in("id", ids));
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const [u, p] of mine) {
      for (const id of p.ids) {
        const r = byId.get(id);
        if (!r) continue;
        const count = typeof r.media_count === "number" ? r.media_count : Array.isArray(r.media) ? r.media.length : 0;
        const n = p.n ?? mediaIndexOf(r.media, u);
        if (p.n === null && n < 0) continue;
        out.set(u, trendingMediaId(r.id, n, count));
        break;
      }
    }
  }

  // ── generations ──
  const uuids = [...new Set(left().flatMap(uuidsIn))];
  type Gen = { id: string; image_urls: string[] | null };
  const place = (rows: readonly Gen[]) => {
    for (const r of rows) {
      const own = byPath(r.image_urls ?? []);
      for (const u of left()) if (own.has(pathOf(u))) out.set(u, generationMediaId(r.id, r.image_urls, u));
    }
  };
  if (uuids.length) place(await rowsOf<Gen>("generations", admin.from("generations").select("id, image_urls").eq("user_id", accountId).in("id", uuids)));
  const rest = left().filter((u) => !places.has(u));
  if (rest.length) place(await inChunks(rest, (part) => rowsOf<Gen>("generations", admin.from("generations").select("id, image_urls").eq("user_id", accountId).overlaps("image_urls", part))));

  // ── her references, the Library ──
  if (left().length) {
    const ask = left();
    const [byUrl, byCut, lib] = await Promise.all([
      inChunks(ask, (part) => rowsOf<{ id: string; url: string }>("character_assets", admin.from("character_assets").select("id, url").eq("user_id", accountId).in("url", part))),
      inChunks(ask, (part) => rowsOf<{ id: string; nobg_url: string }>("character_assets", admin.from("character_assets").select("id, nobg_url").eq("user_id", accountId).in("nobg_url", part))),
      inChunks(ask, (part) => rowsOf<{ id: string; url: string }>("wardrobe_items", admin.from("wardrobe_items").select("id, url").eq("user_id", accountId).in("url", part))),
    ]);
    for (const r of byUrl) out.set(fileUrlOf(r.url), r.id);
    for (const r of byCut) if (!out.has(fileUrlOf(r.nobg_url))) out.set(fileUrlOf(r.nobg_url), r.id);
    for (const r of lib) if (!out.has(fileUrlOf(r.url))) out.set(fileUrlOf(r.url), r.id);
  }

  // ── a step's own file: the runs its name points at ──
  const stepAsk = left().filter((u) => !places.has(u));
  const runIds = [...new Set(stepAsk.flatMap(uuidsIn))];
  const tokens = [...new Set(stepAsk.flatMap(runTokensIn))];
  if (runIds.length || tokens.length) {
    const ranges = tokens.map(tokenRange).map(([a, b]) => `and(run_id.gte.${a},run_id.lte.${b})`);
    const or = [...(runIds.length ? [`run_id.in.(${runIds.join(",")})`, `id.in.(${runIds.join(",")})`] : []), ...ranges].join(",");
    type Step = { id: string; outputs: unknown };
    const steps = await rowsOf<Step>("workflow_steps", admin.from("workflow_steps").select("id, outputs").eq("user_id", accountId).or(or).order("created_at").limit(2000));
    const wanted = byPath(stepAsk);
    for (const s of steps) {
      for (const f of stepFilesOf(s.outputs)) {
        const u = wanted.get(pathOf(f));
        if (u && !out.has(u)) out.set(u, stepMediaId(s.id, s.outputs, u));
      }
    }
  }

  // ── no row: its key ──
  for (const u of files) if (!out.has(u)) out.set(u, keyIdOf(u));
  return Object.fromEntries(out);
}
